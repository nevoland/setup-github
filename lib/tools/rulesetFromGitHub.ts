import type { App, BypassActor, GitHubRuleset, Ruleset } from "../types.ts";

/**
 * Keys of a ruleset file, in the order of GitHub's endpoint that creates a ruleset.
 */
const RULESET_KEY_LIST = [
  "name",
  "target",
  "enforcement",
  "conditions",
  "bypass_actors",
  "rules",
];

/**
 * Returns a ruleset from GitHub in the format of a ruleset file: the keys of GitHub's endpoint that creates a ruleset, in its order. A bypass actor that is the GitHub App of a bot of `appMap`, keyed by bot file name, names that bot instead, as `resolveBypassActors` reads it.
 */
export function rulesetFromGitHub(
  gitHubRuleset: GitHubRuleset,
  appMap: Record<string, App | undefined> = {},
): Ruleset {
  const ruleset = Object.fromEntries(
    RULESET_KEY_LIST.filter((key) => Object.hasOwn(gitHubRuleset, key)).map(
      (key) => [key, gitHubRuleset[key]],
    ),
  ) as Ruleset;
  if (ruleset.bypass_actors === undefined) {
    return ruleset;
  }
  const botNameMap: Record<string, string> = Object.fromEntries(
    Object.entries(appMap).flatMap(([botName, app]) =>
      app?.appId === undefined ? [] : [[String(app.appId), botName]],
    ),
  );
  return {
    ...ruleset,
    bypass_actors: ruleset.bypass_actors.map((actor): BypassActor => {
      const bot =
        actor.actor_type === "Integration" && actor.actor_id != null
          ? botNameMap[String(actor.actor_id)]
          : undefined;
      return bot === undefined
        ? actor
        : { actor_type: "Integration", bot, bypass_mode: actor.bypass_mode };
    }),
  };
}
