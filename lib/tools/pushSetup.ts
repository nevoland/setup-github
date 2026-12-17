import type { Ruleset, RulesetFile, Session } from "../types.ts";
import { deleteRuleset } from "./deleteRuleset.ts";
import { fetchRulesetList } from "./fetchRulesetList.ts";
import { mapInSequence } from "./mapInSequence.ts";
import { namesBot } from "./namesBot.ts";
import { resolveBypassActors } from "./resolveBypassActors.ts";
import { syncBot } from "./syncBot.ts";
import { syncRepositorySettings } from "./syncRepositorySettings.ts";
import { syncRuleset } from "./syncRuleset.ts";

export interface SetupPush extends Session {
  openBrowser: (address: string) => void;
  /**
   * Private key file of each bot, keyed by bot file name, to store.
   */
  privateKeyMap: Record<string, string>;
}

/**
 * Makes the GitHub repository match the files: rulesets that name no bot, then repository settings, then bots, then rulesets that name a bot, then deletes the rulesets of the repository that have no file. Each step skips what already matches, and a dry run reports each change instead of making it.
 */
export async function pushSetup({
  dryRun,
  github,
  openBrowser,
  privateKeyMap,
  repository,
  reporter,
  setup,
  target,
}: SetupPush): Promise<void> {
  const { directory } = setup;
  const gitHubRulesetList = await fetchRulesetList(github, target);
  const sync = ({ path }: RulesetFile, ruleset: Ruleset): Promise<void> =>
    syncRuleset({
      dryRun,
      existing: gitHubRulesetList.find(({ name }) => name === ruleset.name),
      github,
      path,
      reporter,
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
      reporter,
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
        reporter,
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
    gitHubRulesetList.filter(({ name }) => !nameList.includes(name)),
    (gitHubRuleset) =>
      deleteRuleset(gitHubRuleset, {
        directory,
        dryRun,
        github,
        reporter,
        target,
      }),
  );
}
