import { rm } from "node:fs/promises";

import type {
  App,
  GitHubRuleset,
  PackageFile,
  PackageManifest,
  Reporter,
  RepositoryAbout,
  RepositorySettings,
  Ruleset,
  RulesetFile,
  Session,
  Target,
} from "../types.ts";
import { aboutFromRepository } from "./aboutFromRepository.ts";
import { alignActual } from "./alignActual.ts";
import { alignSettings } from "./alignSettings.ts";
import { diffLineList } from "./diffLineList.ts";
import { fetchBranchProtectionList } from "./fetchBranchProtectionList.ts";
import { fetchRepositorySettings } from "./fetchRepositorySettings.ts";
import { fetchRulesetList } from "./fetchRulesetList.ts";
import { findAppMap } from "./findAppMap.ts";
import { mapInSequence } from "./mapInSequence.ts";
import { readVersion } from "./readVersion.ts";
import { rulesetFromGitHub } from "./rulesetFromGitHub.ts";
import { schemaUrl } from "./schemaUrl.ts";
import { slugify } from "./slugify.ts";
import { topicFromKeyword } from "./topicFromKeyword.ts";
import { writeJsonFile } from "./writeJsonFile.ts";

/**
 * A file to write or delete, with its content before and after the pull, without its `$schema` key.
 */
interface FileChange {
  /**
   * Content to write, missing for a file to delete.
   */
  after?: Record<string, unknown>;
  /**
   * Current content, missing for a file to create.
   */
  before?: Record<string, unknown>;
  /**
   * What the file describes, such as `main ruleset`.
   */
  label: string;
  path: string;
  /**
   * Name of the JSON Schema of the file, such as `ruleset`, for a new file, missing for `package.json`, which a pull never creates.
   */
  schemaName?: string;
}

/**
 * Returns the keys of the settings that a pull writes when `repository-settings.json` is missing, those of the README's example, in the order of the file, each with `null` for GitHub's value, and every variable of the repository. Without a `package.json`, which sets them otherwise, they also hold the description of the repository, first in `repository`, when it has one, and every topic of the repository.
 */
function defaultSettingsShape(
  actual: RepositorySettings,
  hasPackage: boolean,
): Record<string, unknown> {
  const description = actual.repository?.description;
  return Object.fromEntries([
    [
      "repository",
      {
        // The schema takes no null description
        ...(hasPackage || typeof description !== "string" || description === ""
          ? {}
          : { description: null }),
        allow_auto_merge: null,
        allow_merge_commit: null,
        allow_rebase_merge: null,
        allow_squash_merge: null,
        delete_branch_on_merge: null,
      },
    ],
    ...(hasPackage ? [] : [["topics", []]]),
    [
      "workflow_permissions",
      {
        can_approve_pull_request_reviews: null,
        default_workflow_permissions: null,
      },
    ],
    ["vulnerability_alerts", null],
    ["automated_security_fixes", null],
    [
      "pages",
      // A legacy build also needs the branch it publishes
      actual.pages?.build_type === "legacy"
        ? { build_type: null, source: null }
        : { build_type: null },
    ],
    ["variables", {}],
  ]);
}

/**
 * Returns the path of a new ruleset file in `folder`, named after `slug`, followed by a number when that name is taken.
 */
function availablePath(
  folder: string,
  slug: string,
  takenPathList: readonly string[],
  number = 1,
): string {
  const path = `${folder}/${slug}${number === 1 ? "" : `-${number}`}.json`;
  // Some file systems ignore the case of file names
  return takenPathList.some(
    (takenPath) => takenPath.toLowerCase() === path.toLowerCase(),
  )
    ? availablePath(folder, slug, takenPathList, number + 1)
    : path;
}

/**
 * Returns the slug that a ruleset file writes for each GitHub App that it names by `actor_slug`, keyed by the app's identifier, taken from `appMap`, as `findAppMap` returns it.
 */
function fileAppSlugMap(
  ruleset: Ruleset,
  appMap: Record<string, App | undefined>,
): Record<string, string> {
  return Object.fromEntries(
    (ruleset.bypass_actors ?? []).flatMap(
      ({ actor_slug: slug }): [string, string][] => {
        const app = slug === undefined ? undefined : appMap[slug];
        return app === undefined || slug === undefined
          ? []
          : [[String(app.appId), slug]];
      },
    ),
  );
}

/**
 * Lists a change for each ruleset of GitHub, written to the file that describes it or to a new one, and for each file whose ruleset GitHub doesn't have, deleted unless a new ruleset takes over its path. A file names by `actor_slug` the GitHub Apps that it already names so, and a new file those of `newAppSlugMap`, keyed by app identifier.
 */
function rulesetChangeList(
  { directory, rulesetList }: Session["setup"],
  gitHubRulesetList: readonly GitHubRuleset[],
  {
    appMap,
    newAppSlugMap,
  }: {
    appMap: Record<string, App | undefined>;
    newAppSlugMap: Record<string, string>;
  },
): FileChange[] {
  const nameList = gitHubRulesetList.map(({ name }) => name);
  const keptPathList = rulesetList
    .filter(({ ruleset }) => nameList.includes(ruleset.name))
    .map(({ path }) => path);
  const writeList = gitHubRulesetList.reduce<
    { file?: RulesetFile; gitHubRuleset: GitHubRuleset; path: string }[]
  >((list, gitHubRuleset) => {
    const file = rulesetList.find(
      ({ ruleset }) => ruleset.name === gitHubRuleset.name,
    );
    return [
      ...list,
      {
        file,
        gitHubRuleset,
        path:
          file?.path ??
          availablePath(
            `${directory}/rulesets`,
            slugify(gitHubRuleset.name) || "ruleset",
            [...keptPathList, ...list.map(({ path }) => path)],
          ),
      },
    ];
  }, []);
  const writtenPathList = writeList.map(({ path }) => path);
  return [
    ...writeList.map(({ file, gitHubRuleset, path }): FileChange => {
      const before = rulesetList.find((item) => item.path === path)?.ruleset;
      const content = rulesetFromGitHub(
        gitHubRuleset,
        file === undefined
          ? newAppSlugMap
          : fileAppSlugMap(file.ruleset, appMap),
      );
      return {
        after:
          before === undefined
            ? content
            : (alignActual(content, before, { allKeys: true }) as Record<
                string,
                unknown
              >),
        before,
        label: `${gitHubRuleset.name} ruleset`,
        path,
        schemaName: "ruleset",
      };
    }),
    ...rulesetList
      .filter(({ path }) => !writtenPathList.includes(path))
      .map(({ path, ruleset }): FileChange => ({
        before: ruleset,
        label: `${ruleset.name} ruleset`,
        path,
        schemaName: "ruleset",
      })),
  ];
}

/**
 * Keys of `package.json` that a pull may add, after the keys that precede them, in the order of npm's documentation.
 */
const PACKAGE_KEY_LIST = ["name", "version", "description", "keywords"];

/**
 * Returns `manifest` with `value` in `key`, in its place when `manifest` has it, or else after the closest key that precedes it in `PACKAGE_KEY_LIST`, or else first.
 */
function withPackageField(
  manifest: PackageManifest,
  key: string,
  value: unknown,
): PackageManifest {
  if (Object.hasOwn(manifest, key)) {
    return { ...manifest, [key]: value };
  }
  const previousKey = PACKAGE_KEY_LIST.slice(
    0,
    PACKAGE_KEY_LIST.indexOf(key),
  ).findLast((name) => Object.hasOwn(manifest, name));
  return previousKey === undefined
    ? { [key]: value, ...manifest }
    : Object.fromEntries(
        Object.entries(manifest).flatMap((entry) =>
          entry[0] === previousKey ? [entry, [key, value]] : [entry],
        ),
      );
}

/**
 * Returns the change of `package.json` that gives it the description of the repository, and makes its keywords stand for the topics of the repository: its keywords whose topic GitHub has, in their order, as `topicFromKeyword` turns them into topics, then the other topics. It keeps `description` and `keywords` even when the repository has no description or topics, and only adds them when it has some.
 */
function packageChange(
  { manifest, path }: PackageFile,
  { description, topicList }: RepositoryAbout,
  target: Target,
): FileChange {
  const keptList = (manifest.keywords ?? []).filter((keyword) =>
    topicList.includes(topicFromKeyword(keyword)),
  );
  const keptTopicList = keptList.map(topicFromKeyword);
  const keywordList = [
    ...keptList,
    ...topicList.filter((topic) => !keptTopicList.includes(topic)),
  ];
  const describedManifest =
    manifest.description === undefined && description === ""
      ? manifest
      : withPackageField(manifest, "description", description);
  return {
    after:
      manifest.keywords === undefined && keywordList.length === 0
        ? describedManifest
        : withPackageField(describedManifest, "keywords", keywordList),
    before: manifest,
    label: `description and topics of ${target.fullName}`,
    path,
  };
}

/**
 * Lists the keys whose value differs between `before` and `after`, those of `after` first.
 */
function changedKeyList(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): string[] {
  return [...new Set([...Object.keys(after), ...Object.keys(before)])].filter(
    (key) => JSON.stringify(after[key]) !== JSON.stringify(before[key]),
  );
}

function changeLine(
  { after, before, label, path }: FileChange,
  dryRun: boolean,
  target: Target,
): string {
  if (after === undefined) {
    return `${dryRun ? "Would delete" : "Deleted"} ${path}, since ${target.fullName} has no ${label}`;
  }
  if (before === undefined) {
    return `${dryRun ? "Would create" : "Created"} ${path} from the ${label}`;
  }
  return `${dryRun ? "Would update" : "Updated"} ${path} from the ${label}, changing ${changedKeyList(before, after).join(", ")}`;
}

/**
 * Writes or deletes the file of a change, and reports it. A dry run reports it with the diff from the file to GitHub instead.
 */
async function applyFileChange(
  change: FileChange,
  {
    dryRun,
    reporter,
    target,
    version,
  }: { dryRun: boolean; reporter: Reporter; target: Target; version: string },
): Promise<void> {
  const { after, before, path, schemaName } = change;
  const line = changeLine(change, dryRun, target);
  if (dryRun) {
    reporter.change(
      line,
      diffLineList({
        after:
          after === undefined ? undefined : { label: "GitHub", value: after },
        before:
          before === undefined ? undefined : { label: path, value: before },
      }),
    );
    return;
  }
  if (after === undefined) {
    await rm(path);
  } else {
    await writeJsonFile({
      path,
      schema:
        schemaName === undefined ? undefined : schemaUrl(version, schemaName),
      value: after,
    });
  }
  reporter.change(line);
}

/**
 * Makes the files match the GitHub repository, the reverse of `pushSetup`, once it has read everything it needs:
 *
 * - Writes each ruleset of the repository in the format of a ruleset file, to the file that describes it, in the order of its keys and array items, or else to a new file named after it. A bypass actor that is a GitHub App that the file names by `actor_slug` keeps that slug. In a new file, a GitHub App that another file names by `actor_slug`, or that the organization installed, is named by its slug.
 * - Deletes the ruleset files whose ruleset GitHub doesn't have.
 * - Refreshes the values of the settings that `repository-settings.json` sets, or writes the settings of the README's example when it's missing. Its `variables` take every variable of the repository, those that it lists first, apart from the credentials of bots that it doesn't list, and are added when it doesn't set them but the repository has variables. Unless `package.json` exists, its `topics` take every topic of the repository in the same way, and a new file holds the description of the repository.
 * - Gives `package.json`, when it exists, the description of the repository, and makes its keywords stand for the topics of the repository: it keeps those whose topic the repository has, as `topicFromKeyword` turns them into topics, and adds the other topics after them.
 *
 * It never writes bot files, nor creates `package.json`, and files that already match aren't rewritten. A dry run writes nothing, and reports each file that would change, with its diff. Since ruleset files can't describe classic branch protection rules, it warns about each one that the repository has, which `pushSetup` deletes.
 */
export async function pullSetup({
  dryRun,
  github,
  repository,
  reporter,
  setup,
  target,
}: Session): Promise<void> {
  const [gitHubRulesetList, branchProtectionList] = await Promise.all([
    fetchRulesetList(github, target),
    fetchBranchProtectionList(github, target),
  ]);
  const appMap = await findAppMap({
    github,
    rulesetList: setup.rulesetList,
    target,
  });
  const hasNewRuleset = gitHubRulesetList.some(
    ({ name }) =>
      !setup.rulesetList.some(({ ruleset }) => ruleset.name === name),
  );
  const installationList =
    target.isOrganization && hasNewRuleset
      ? await github
          .requestAll<{ app_id: number; app_slug: string }>(
            `orgs/${target.owner}/installations`,
            (page: { installations: { app_id: number; app_slug: string }[] }) =>
              page.installations,
          )
          .catch(() => [])
      : [];
  const newAppSlugMap = Object.fromEntries([
    ...installationList.map(({ app_id, app_slug }) => [
      String(app_id),
      app_slug,
    ]),
    ...setup.rulesetList.flatMap(({ ruleset }) =>
      Object.entries(fileAppSlugMap(ruleset, appMap)),
    ),
  ]);
  const hasPackage = setup.packageFile !== undefined;
  const shape =
    setup.repositorySettings ?? defaultSettingsShape({}, hasPackage);
  const actualSettings = await fetchRepositorySettings({
    github,
    listedVariableList: Object.keys(setup.repositorySettings?.variables ?? {}),
    repository,
    // The file lists every variable of the repository, even without `variables`, and every topic, unless package.json sets them
    sectionList: [
      ...new Set([
        ...Object.keys(shape),
        "variables",
        ...(hasPackage ? [] : ["topics"]),
      ]),
    ] as (keyof RepositorySettings)[],
    target,
  });
  const settingsChange: FileChange = {
    after: alignSettings(
      actualSettings,
      setup.repositorySettings ??
        defaultSettingsShape(actualSettings, hasPackage),
    ),
    before: setup.repositorySettings as Record<string, unknown> | undefined,
    label: `settings of ${target.fullName}`,
    path: `${setup.directory}/repository-settings.json`,
    schemaName: "repository-settings",
  };
  const version = await readVersion();
  await mapInSequence(
    [
      ...rulesetChangeList(setup, gitHubRulesetList, { appMap, newAppSlugMap }),
      settingsChange,
      ...(setup.packageFile === undefined
        ? []
        : [
            packageChange(
              setup.packageFile,
              aboutFromRepository(repository),
              target,
            ),
          ]),
    ]
      .filter(
        ({ after, before }) => JSON.stringify(after) !== JSON.stringify(before),
      )
      .toSorted((first, second) => (first.path < second.path ? -1 : 1)),
    (change) => applyFileChange(change, { dryRun, reporter, target, version }),
  );
  branchProtectionList.forEach(({ branch }) => {
    reporter.warn(
      `The ${branch} branch of ${target.fullName} has a classic branch protection rule, which ruleset files can't describe: setup-github without --pull deletes it, so first describe what it enforces in a ruleset file (setup-github --dry-run shows the rule)`,
    );
  });
}
