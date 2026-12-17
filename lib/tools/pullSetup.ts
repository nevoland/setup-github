import { rm } from "node:fs/promises";

import type {
  GitHubRuleset,
  Reporter,
  RepositorySettings,
  Session,
  Target,
} from "../types.ts";
import { alignActual } from "./alignActual.ts";
import { diffLineList } from "./diffLineList.ts";
import { fetchRepositorySettings } from "./fetchRepositorySettings.ts";
import { fetchRulesetList } from "./fetchRulesetList.ts";
import { findApp } from "./findApp.ts";
import { mapInSequence } from "./mapInSequence.ts";
import { readVersion } from "./readVersion.ts";
import { replacePlaceholders } from "./replacePlaceholders.ts";
import { rulesetFromGitHub } from "./rulesetFromGitHub.ts";
import { schemaUrl } from "./schemaUrl.ts";
import { slugify } from "./slugify.ts";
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
   * Name of the JSON Schema of the file, such as `ruleset`, for a new file.
   */
  schemaName: string;
}

/**
 * Returns the keys of the settings that a pull writes when `repository-settings.json` is missing, those of the README's example, in the order of the file, each with `null` for GitHub's value.
 */
function defaultSettingsShape(
  actual: RepositorySettings,
): Record<string, unknown> {
  return Object.fromEntries([
    [
      "repository",
      {
        allow_auto_merge: null,
        allow_merge_commit: null,
        allow_rebase_merge: null,
        allow_squash_merge: null,
        delete_branch_on_merge: null,
      },
    ],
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
 * Lists a change for each ruleset of GitHub, written to the file that describes it or to a new one, and for each file whose ruleset GitHub doesn't have, deleted unless a new ruleset takes over its path.
 */
function rulesetChangeList(
  { directory, rulesetList }: Session["setup"],
  gitHubRulesetList: readonly GitHubRuleset[],
  appMap: Parameters<typeof rulesetFromGitHub>[1],
): FileChange[] {
  const nameList = gitHubRulesetList.map(({ name }) => name);
  const keptPathList = rulesetList
    .filter(({ ruleset }) => nameList.includes(ruleset.name))
    .map(({ path }) => path);
  const writeList = gitHubRulesetList.reduce<
    { gitHubRuleset: GitHubRuleset; path: string }[]
  >(
    (list, gitHubRuleset) => [
      ...list,
      {
        gitHubRuleset,
        path:
          rulesetList.find(({ ruleset }) => ruleset.name === gitHubRuleset.name)
            ?.path ??
          availablePath(
            `${directory}/rulesets`,
            slugify(gitHubRuleset.name) || "ruleset",
            [...keptPathList, ...list.map(({ path }) => path)],
          ),
      },
    ],
    [],
  );
  const writtenPathList = writeList.map(({ path }) => path);
  return [
    ...writeList.map(({ gitHubRuleset, path }): FileChange => {
      const before = rulesetList.find((file) => file.path === path)?.ruleset;
      const content = rulesetFromGitHub(gitHubRuleset, appMap);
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
      schema: schemaUrl(version, schemaName),
      value: after,
    });
  }
  reporter.change(line);
}

/**
 * Makes the files match the GitHub repository, the reverse of `pushSetup`, once it has read everything it needs:
 *
 * - Writes each ruleset of the repository in the format of a ruleset file, to the file that describes it, in the order of its keys and array items, or else to a new file named after it. A bypass actor that is the GitHub App of a bot names that bot.
 * - Deletes the ruleset files whose ruleset GitHub doesn't have.
 * - Refreshes the values of the settings that `repository-settings.json` sets, or writes the settings of the README's example when it's missing.
 *
 * Bot files stay as they are, and files that already match aren't rewritten. A dry run writes nothing, and reports each file that would change, with its diff.
 */
export async function pullSetup({
  dryRun,
  github,
  repository,
  reporter,
  setup,
  target,
}: Session): Promise<void> {
  const gitHubRulesetList = await fetchRulesetList(github, target);
  const appMap = Object.fromEntries(
    await mapInSequence(setup.botList, async (bot) => [
      bot.name,
      await findApp({
        github,
        slug: slugify(
          replacePlaceholders(bot.manifest.name, { owner: target.owner }),
        ),
        target,
      }),
    ]),
  );
  const shape = setup.repositorySettings ?? defaultSettingsShape({});
  const actualSettings = await fetchRepositorySettings({
    github,
    repository,
    sectionList: Object.keys(shape) as (keyof RepositorySettings)[],
    target,
  });
  const settingsChange: FileChange = {
    after: alignActual(
      actualSettings,
      setup.repositorySettings ?? defaultSettingsShape(actualSettings),
    ) as Record<string, unknown>,
    before: setup.repositorySettings as Record<string, unknown> | undefined,
    label: `settings of ${target.fullName}`,
    path: `${setup.directory}/repository-settings.json`,
    schemaName: "repository-settings",
  };
  const version = await readVersion();
  await mapInSequence(
    [...rulesetChangeList(setup, gitHubRulesetList, appMap), settingsChange]
      .filter(
        ({ after, before }) => JSON.stringify(after) !== JSON.stringify(before),
      )
      .toSorted((first, second) => (first.path < second.path ? -1 : 1)),
    (change) => applyFileChange(change, { dryRun, reporter, target, version }),
  );
}
