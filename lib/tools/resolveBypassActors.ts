import type { App, Ruleset, RulesetFile, Target } from "../types.ts";

/**
 * Returns the ruleset of a file with the bots of its bypass actors replaced by their GitHub App identifier, taken from `appMap`, keyed by bot file name.
 */
export function resolveBypassActors(
  { path, ruleset }: RulesetFile,
  {
    appMap,
    directory,
    target,
  }: { appMap: Record<string, App>; directory: string; target: Target },
): Ruleset {
  if (ruleset.bypass_actors === undefined) {
    return ruleset;
  }
  return {
    ...ruleset,
    bypass_actors: ruleset.bypass_actors.map(({ bot, ...actor }) => {
      if (bot === undefined) {
        return actor;
      }
      const app = appMap[bot];
      if (app === undefined) {
        throw new Error(
          `${path} names the bot "${bot}", which has no ${directory}/bots/${bot}.json file.`,
        );
      }
      if (app.appId === undefined) {
        throw new Error(
          `${path} names the ${app.slug} GitHub App, which this account can't see: run setup-github as an owner of ${target.owner}.`,
        );
      }
      return { ...actor, actor_id: app.appId, actor_type: "Integration" };
    }),
  };
}
