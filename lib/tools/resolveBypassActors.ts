import type {
  App,
  BypassActor,
  Ruleset,
  RulesetFile,
  Target,
} from "../types.ts";
import { resolveActorSlug } from "./resolveActorSlug.ts";

/**
 * Returns the ruleset of a file with each GitHub App that its bypass actors name by `actor_slug` named by its identifier instead, as `actor_id`, taken from `appMap`, keyed by slug as the file writes it, as `findAppMap` returns it. Throws when an app is missing from `appMap`.
 */
export function resolveBypassActors(
  { path, ruleset }: RulesetFile,
  {
    appMap,
    target,
  }: {
    appMap: Record<string, App | undefined>;
    target: Target;
  },
): Ruleset {
  if (ruleset.bypass_actors === undefined) {
    return ruleset;
  }
  return {
    ...ruleset,
    bypass_actors: ruleset.bypass_actors.map((bypassActor): BypassActor => {
      const { actor_slug: actorSlug } = bypassActor;
      if (actorSlug === undefined) {
        return bypassActor;
      }
      const app = appMap[actorSlug];
      if (app === undefined) {
        throw new Error(
          `${path} names the ${resolveActorSlug(actorSlug, target)} GitHub App, which doesn't exist, or which this account can't see: create it with setup-github --bots, or run setup-github as an owner of ${target.owner}.`,
        );
      }
      // `actor_id` takes the place of `actor_slug`, for the diff of a dry run
      return {
        ...Object.fromEntries(
          Object.entries(bypassActor)
            .filter(([key]) => key !== "actor_id")
            .map(([key, value]) =>
              key === "actor_slug" ? ["actor_id", app.appId] : [key, value],
            ),
        ),
        actor_type: "Integration",
      };
    }),
  };
}
