import type { Ruleset } from "../types.ts";

/**
 * Tells whether a bypass actor of the ruleset names a bot.
 */
export function namesBot(ruleset: Ruleset): boolean {
  return (
    ruleset.bypass_actors?.some((actor) => actor.bot !== undefined) ?? false
  );
}
