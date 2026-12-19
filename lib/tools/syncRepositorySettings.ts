import type { GitHub, Reporter, RepositorySettings, Target } from "../types.ts";
import { alignSettings } from "./alignSettings.ts";
import { differenceList } from "./differenceList.ts";
import { diffLineList } from "./diffLineList.ts";
import { fetchRepositorySettings } from "./fetchRepositorySettings.ts";
import { mapInSequence } from "./mapInSequence.ts";
import { matches } from "./matches.ts";
import { syncTopicList } from "./syncTopicList.ts";

export interface RepositorySettingsSync {
  /**
   * The repository as GitHub returns it, to compare with the `repository` settings.
   */
  current: Record<string, unknown>;
  /**
   * Applies no setting, and reports the diff between GitHub's settings and the file instead.
   */
  dryRun?: boolean;
  github: GitHub;
  /**
   * Path of the settings file, which labels its side of the diff.
   */
  path: string;
  reporter: Reporter;
  settings: RepositorySettings;
  target: Target;
  /**
   * Leaves the topics out, since the keywords of `package.json` set them instead.
   */
  topicsFromPackage?: boolean;
}

interface SectionWrite {
  /**
   * GitHub's settings before the sync.
   */
  actual: RepositorySettings;
  github: GitHub;
  /**
   * Path of the settings file.
   */
  path: string;
  reporter: Reporter;
  settings: RepositorySettings;
  target: Target;
}

/**
 * Sections in the order they are applied: Dependabot alerts must be on before its security updates turn on.
 */
const SECTION_LIST: (keyof RepositorySettings)[] = [
  "repository",
  "topics",
  "workflow_permissions",
  "vulnerability_alerts",
  "automated_security_fixes",
  "pages",
  "variables",
];

/**
 * Tells whether GitHub's section `key` matches the file's: `variables` holds the same variables as the file, none when the file doesn't set it, `topics` the same topics, whatever their order, none when the file doesn't set it, and the other sections hold at least what the file sets.
 */
function sectionMatches(
  key: keyof RepositorySettings,
  settings: RepositorySettings,
  actual: RepositorySettings,
): boolean {
  if (key === "topics") {
    return matches(settings.topics ?? [], actual.topics ?? []);
  }
  if (key !== "variables") {
    return matches(settings[key], actual[key]);
  }
  const { variables: expectedMap = {} } = settings;
  const { variables: actualMap = {} } = actual;
  return matches(expectedMap, actualMap) && matches(actualMap, expectedMap);
}

function describe(changeList: [string, unknown][]): string {
  return changeList
    .map(([name, value]) => `${name} to ${JSON.stringify(value)}`)
    .join(", ");
}

/**
 * Applies a section of `settings` that differs from GitHub's, and reports it.
 */
const SECTION_WRITER_MAP: Record<
  keyof RepositorySettings,
  (write: SectionWrite) => Promise<void>
> = {
  async automated_security_fixes({ github, reporter, settings, target }) {
    const isOn = settings.automated_security_fixes === true;
    await github.request(
      isOn ? "PUT" : "DELETE",
      `repos/${target.fullName}/automated-security-fixes`,
    );
    reporter.change(
      `Turned ${isOn ? "on" : "off"} Dependabot security updates`,
    );
  },
  async pages({ actual, github, reporter, settings, target }) {
    const expected = settings.pages ?? {};
    const changeList = differenceList(expected, actual.pages);
    const result = await github.attempt(
      actual.pages === undefined ? "POST" : "PUT",
      `repos/${target.fullName}/pages`,
      expected,
    );
    if (!result.ok) {
      reporter.warn(`GitHub Pages unchanged: ${result.error}`);
    } else if (actual.pages === undefined) {
      reporter.change(
        `Turned on GitHub Pages, setting ${describe(changeList)}`,
      );
    } else {
      reporter.change(`Set GitHub Pages' ${describe(changeList)}`);
    }
  },
  async repository({ actual, github, reporter, settings, target }) {
    const changeList = differenceList(
      settings.repository ?? {},
      actual.repository,
    );
    await github.request(
      "PATCH",
      `repos/${target.fullName}`,
      Object.fromEntries(changeList),
    );
    reporter.change(`Set ${describe(changeList)}`);
  },
  topics({ actual, github, path, reporter, settings, target }) {
    return syncTopicList({
      currentList: actual.topics ?? [],
      github,
      path,
      reporter,
      target,
      topicList: settings.topics ?? [],
    });
  },
  async variables({ actual, github, path, reporter, settings, target }) {
    const { variables: actualMap = {} } = actual;
    const { variables: expectedMap = {} } = settings;
    const variablesPath = `repos/${target.fullName}/actions/variables`;
    await mapInSequence(
      differenceList(expectedMap, actualMap),
      async ([name, value]) => {
        if (Object.hasOwn(actualMap, name)) {
          await github.request("PATCH", `${variablesPath}/${name}`, {
            name,
            value,
          });
          reporter.change(
            `Set the ${name} variable to ${JSON.stringify(value)}`,
          );
        } else {
          await github.request("POST", variablesPath, { name, value });
          reporter.change(
            `Created the ${name} variable, set to ${JSON.stringify(value)}`,
          );
        }
      },
    );
    await mapInSequence(
      Object.keys(actualMap).filter(
        (name) => !Object.hasOwn(expectedMap, name),
      ),
      async (name) => {
        await github.request("DELETE", `${variablesPath}/${name}`);
        reporter.change(
          `Deleted the ${name} variable, which ${path} doesn't list`,
        );
      },
    );
  },
  async vulnerability_alerts({ github, reporter, settings, target }) {
    const isOn = settings.vulnerability_alerts === true;
    await github.request(
      isOn ? "PUT" : "DELETE",
      `repos/${target.fullName}/vulnerability-alerts`,
    );
    reporter.change(`Turned ${isOn ? "on" : "off"} Dependabot alerts`);
  },
  async workflow_permissions({ actual, github, reporter, settings, target }) {
    const expected = settings.workflow_permissions ?? {};
    const changeList = differenceList(expected, actual.workflow_permissions);
    const result = await github.attempt(
      "PUT",
      `repos/${target.fullName}/actions/permissions/workflow`,
      { ...actual.workflow_permissions, ...expected },
    );
    if (result.ok) {
      reporter.change(
        `Set the default workflow token's ${describe(changeList)}`,
      );
    } else {
      reporter.warn(
        `Default workflow token unchanged, probably set by the organization: ${result.error}`,
      );
    }
  },
};

/**
 * Applies the repository settings that differ from the current ones, in this order: `repository`, `topics`, `workflow_permissions`, `vulnerability_alerts`, `automated_security_fixes`, `pages` and `variables`. Settings that `settings` doesn't mention stay as they are, apart from the variables and topics, and Dependabot security updates that are already on aren't turned on again, which would wake a paused Dependabot. The variables of the repository match `variables` exactly, or none when `settings` doesn't set it: each one it lists is created or updated, and each other one is deleted, apart from the credentials of bots that it doesn't list, which `--bots` manages. The topics of the repository match `topics` exactly, whatever their order, or none when `settings` doesn't set it, unless `topicsFromPackage` leaves them to `package.json`. A dry run applies none, and reports the diff between GitHub's settings and the file instead, when they differ.
 */
export async function syncRepositorySettings({
  current,
  dryRun = false,
  github,
  path,
  reporter,
  settings,
  target,
  topicsFromPackage = false,
}: RepositorySettingsSync): Promise<void> {
  // The file lists every variable and topic of the repository, even without `variables` or `topics`
  const sectionList = SECTION_LIST.filter(
    (key) =>
      key === "variables" ||
      (key === "topics" && !topicsFromPackage) ||
      settings[key] !== undefined,
  );
  const actual = await fetchRepositorySettings({
    github,
    listedVariableList: Object.keys(settings.variables ?? {}),
    repository: current,
    sectionList,
    target,
  });
  const changedList = sectionList.filter(
    (key) => !sectionMatches(key, settings, actual),
  );
  if (dryRun) {
    if (changedList.length > 0) {
      reporter.change(
        `Would update the settings of ${target.fullName} from ${path}`,
        diffLineList({
          after: { label: path, value: settings },
          before: { label: "GitHub", value: alignSettings(actual, settings) },
        }),
      );
    }
    return;
  }
  await mapInSequence(changedList, (key) =>
    SECTION_WRITER_MAP[key]({
      actual,
      github,
      path,
      reporter,
      settings,
      target,
    }),
  );
}
