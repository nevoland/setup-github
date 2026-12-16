import type { App, Ruleset, RulesetFile, Target } from "../types.ts";

/**
 * Returns the ruleset of a file with the bots of its bypass actors replaced by their GitHub App identifier, taken from `appMap`, keyed by bot file name. A bot whose app a dry run didn't create, `undefined` in `appMap`, stays as the file names it.
 */
export function resolveBypassActors(
  { path, ruleset }: RulesetFile,
  {
    appMap,
    directory,
    target,
  }: {
    appMap: Record<string, App | undefined>;
    directory: string;
    target: Target;
  },
): Ruleset {
  if (ruleset.bypass_actors === undefined) {
    return ruleset;
  }
  return {
    ...ruleset,
    bypass_actors: ruleset.bypass_actors.map((bypassActor) => {
      const { bot, ...actor } = bypassActor;
      if (bot === undefined) {
        return actor;
      }
      if (!Object.hasOwn(appMap, bot)) {
        throw new Error(
          `${path} names the bot "${bot}", which has no ${directory}/bots/${bot}.json file.`,
        );
      }
      const app = appMap[bot];
      if (app === undefined) {
        return bypassActor;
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
