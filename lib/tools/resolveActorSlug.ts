import type { Target } from "../types.ts";
import { replacePlaceholders } from "./replacePlaceholders.ts";

/**
 * Returns the slug of the GitHub App that a bypass actor names by `actor_slug`, with its `{owner}` placeholder replaced by the owner of the repository, in lower case like every slug: `{owner}-bot` gives `owner-bot`.
 */
export function resolveActorSlug(actorSlug: string, target: Target): string {
  return replacePlaceholders(actorSlug, { owner: target.owner }).toLowerCase();
}
