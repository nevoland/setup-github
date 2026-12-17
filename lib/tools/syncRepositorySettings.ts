import type { GitHub, Reporter, RepositorySettings, Target } from "../types.ts";
import { alignActual } from "./alignActual.ts";
import { differenceList } from "./differenceList.ts";
import { diffLineList } from "./diffLineList.ts";
import { fetchRepositorySettings } from "./fetchRepositorySettings.ts";
import { mapInSequence } from "./mapInSequence.ts";
import { matches } from "./matches.ts";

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
}

interface SectionWrite {
  /**
   * GitHub's settings before the sync.
   */
  actual: RepositorySettings;
  github: GitHub;
  reporter: Reporter;
  settings: RepositorySettings;
  target: Target;
}

/**
 * Sections in the order they are applied: Dependabot alerts must be on before its security updates turn on.
 */
const SECTION_LIST: (keyof RepositorySettings)[] = [
  "repository",
  "workflow_permissions",
  "vulnerability_alerts",
  "automated_security_fixes",
  "pages",
  "variables",
];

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
  async variables({ actual, github, reporter, settings, target }) {
    const { variables: actualMap = {} } = actual;
    const { variables: expectedMap = {} } = settings;
    await mapInSequence(
      differenceList(expectedMap, actualMap),
      async ([name, value]) => {
        if (Object.hasOwn(actualMap, name)) {
          await github.request(
            "PATCH",
            `repos/${target.fullName}/actions/variables/${name}`,
            { name, value },
          );
          reporter.change(
            `Set the ${name} variable to ${JSON.stringify(value)}`,
          );
        } else {
          await github.request(
            "POST",
            `repos/${target.fullName}/actions/variables`,
            { name, value },
          );
          reporter.change(
            `Created the ${name} variable, set to ${JSON.stringify(value)}`,
          );
        }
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
 * Applies the repository settings that differ from the current ones, in this order: `repository`, `workflow_permissions`, `vulnerability_alerts`, `automated_security_fixes`, `pages` and `variables`, which creates or updates each variable that differs. Settings that `settings` doesn't mention stay as they are, variables included, and Dependabot security updates that are already on aren't turned on again, which would wake a paused Dependabot. A dry run applies none, and reports the diff between GitHub's settings and the file instead, when they differ.
 */
export async function syncRepositorySettings({
  current,
  dryRun = false,
  github,
  path,
  reporter,
  settings,
  target,
}: RepositorySettingsSync): Promise<void> {
  const sectionList = SECTION_LIST.filter((key) => settings[key] !== undefined);
  const actual = await fetchRepositorySettings({
    github,
    repository: current,
    sectionList,
    target,
  });
  if (dryRun) {
    if (!matches(settings, actual)) {
      reporter.change(
        `Would update the settings of ${target.fullName} from ${path}`,
        diffLineList({
          after: { label: path, value: settings },
          before: { label: "GitHub", value: alignActual(actual, settings) },
        }),
      );
    }
    return;
  }
  await mapInSequence(
    sectionList.filter((key) => !matches(settings[key], actual[key])),
    (key) =>
      SECTION_WRITER_MAP[key]({ actual, github, reporter, settings, target }),
  );
}
