import process from "node:process";

import type { Reporter, RulesetFile, Target } from "../types.ts";
import { createGitHub } from "./createGitHub.ts";
import { createReporter } from "./createReporter.ts";
import { deleteRuleset } from "./deleteRuleset.ts";
import { listRulesets } from "./listRulesets.ts";
import { mapInSequence } from "./mapInSequence.ts";
import { namesBot } from "./namesBot.ts";
import { openBrowser as defaultOpenBrowser } from "./openBrowser.ts";
import { parsePrivateKeyList } from "./parsePrivateKeyList.ts";
import { readSetup } from "./readSetup.ts";
import { resolveBypassActors } from "./resolveBypassActors.ts";
import { type ContextOptions, resolveContext } from "./resolveContext.ts";
import { syncBot } from "./syncBot.ts";
import { syncRepositorySettings } from "./syncRepositorySettings.ts";
import { syncRuleset } from "./syncRuleset.ts";

export interface SyncOptions extends ContextOptions {
  /**
   * Folder of the JSON files, `.github` by default.
   */
  directory?: string;
  /**
   * Changes nothing: reports each change that a run would make, with the diff between GitHub and its file, through a client that refuses every request other than `GET`.
   */
  dryRun?: boolean;
  /**
   * Replaces the global `fetch`, for tests.
   */
  fetch?: typeof globalThis.fetch;
  /**
   * Replaces the browser opener, for tests.
   */
  openBrowser?: (address: string) => void;
  /**
   * Values of `--private-key`, such as `bot=key.pem`.
   */
  privateKeyList?: readonly string[];
  reporter?: Reporter;
}

interface RepositoryData {
  [name: string]: unknown;
  full_name: string;
  owner: { login: string; type: string };
  permissions?: { admin?: boolean };
}

/**
 * Makes the GitHub repository match the JSON files of `.github`: rulesets that name no bot, then repository settings, then bots, then rulesets that name a bot, then deletes the rulesets of the repository that have no file. Each step skips what already matches. Returns whether anything changed, or would change in a dry run.
 */
export async function syncRepository({
  directory = ".github",
  dryRun = false,
  fetch,
  openBrowser = defaultOpenBrowser,
  privateKeyList = [],
  reporter = createReporter(),
  ...contextOptions
}: SyncOptions = {}): Promise<boolean> {
  const context = resolveContext(contextOptions);
  const github = createGitHub({ ...context, fetch, readOnly: dryRun });
  const setup = await readSetup(directory);
  const privateKeyMap = parsePrivateKeyList(
    privateKeyList,
    setup.botList.map(({ name }) => name),
    (contextOptions.env ?? process.env).INIT_CWD ?? process.cwd(),
  );
  const repository = await github.request<RepositoryData>(
    "GET",
    `repos/${context.repository}`,
  );
  const target: Target = {
    fullName: repository.full_name,
    isOrganization: repository.owner.type === "Organization",
    owner: repository.owner.login,
  };
  reporter.info(
    dryRun
      ? `Comparing ${target.fullName} with ${directory} (dry run: nothing changes)`
      : `Syncing ${target.fullName} with ${directory}`,
  );
  if (repository.permissions?.admin !== true) {
    throw new Error(`Syncing ${target.fullName} needs admin access to it.`);
  }
  let changeCount = 0;
  const counter: Reporter = {
    ...reporter,
    change(line, diffLineList) {
      changeCount += 1;
      reporter.change(line, diffLineList);
    },
  };
  const existingList = await listRulesets(github, target);
  const sync = (
    { path }: RulesetFile,
    ruleset: RulesetFile["ruleset"],
  ): Promise<void> =>
    syncRuleset({
      dryRun,
      existingList,
      github,
      path,
      reporter: counter,
      ruleset,
      target,
    });
  await mapInSequence(
    setup.rulesetList.filter(({ ruleset }) => !namesBot(ruleset)),
    (file) => sync(file, file.ruleset),
  );
  if (setup.repositorySettings !== undefined) {
    await syncRepositorySettings({
      current: repository,
      dryRun,
      github,
      path: `${directory}/repository-settings.json`,
      reporter: counter,
      settings: setup.repositorySettings,
      target,
    });
  }
  const appMap = Object.fromEntries(
    await mapInSequence(setup.botList, async (bot) => [
      bot.name,
      await syncBot({
        bot,
        dryRun,
        github,
        openBrowser,
        privateKeyPath: privateKeyMap[bot.name],
        reporter: counter,
        target,
      }),
    ]),
  );
  await mapInSequence(
    setup.rulesetList.filter(({ ruleset }) => namesBot(ruleset)),
    (file) =>
      sync(file, resolveBypassActors(file, { appMap, directory, target })),
  );
  const nameList = setup.rulesetList.map(({ ruleset }) => ruleset.name);
  await mapInSequence(
    existingList.filter(({ name }) => !nameList.includes(name)),
    (summary) =>
      deleteRuleset(summary, {
        directory,
        dryRun,
        github,
        reporter: counter,
        target,
      }),
  );
  if (changeCount === 0) {
    reporter.info(`Everything already matches ${directory}`);
  } else if (dryRun) {
    reporter.info(
      "Nothing changed: run setup-github without --dry-run to make these changes",
    );
  }
  return changeCount > 0;
}
