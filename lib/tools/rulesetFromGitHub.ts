import type { BypassActor, GitHubRuleset, Ruleset } from "../types.ts";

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
 * Returns a ruleset from GitHub in the format of a ruleset file: the keys of GitHub's endpoint that creates a ruleset, in its order. A bypass actor that is a GitHub App of `appSlugMap`, which gives the slug to write for each app, keyed by its identifier, names it by `actor_slug` instead, as `resolveBypassActors` reads it.
 */
export function rulesetFromGitHub(
  gitHubRuleset: GitHubRuleset,
  appSlugMap: Record<string, string> = {},
): Ruleset {
  const ruleset = Object.fromEntries(
    RULESET_KEY_LIST.filter((key) => Object.hasOwn(gitHubRuleset, key)).map(
      (key) => [key, gitHubRuleset[key]],
    ),
  ) as Ruleset;
  if (ruleset.bypass_actors === undefined) {
    return ruleset;
  }
  return {
    ...ruleset,
    bypass_actors: ruleset.bypass_actors.map((actor): BypassActor => {
      const slug =
        actor.actor_type === "Integration" && actor.actor_id != null
          ? appSlugMap[String(actor.actor_id)]
          : undefined;
      return slug === undefined
        ? actor
        : {
            actor_slug: slug,
            actor_type: "Integration",
            bypass_mode: actor.bypass_mode,
          };
    }),
  };
}
