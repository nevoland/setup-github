import type { App, GitHub, RulesetFile, Target } from "../types.ts";
import { findApp } from "./findApp.ts";
import { mapInSequence } from "./mapInSequence.ts";
import { resolveActorSlug } from "./resolveActorSlug.ts";

/**
 * Finds the GitHub App that each bypass actor of the ruleset files names by `actor_slug`, keyed by that slug as the files write it, with its placeholders. An app that doesn't exist, or that this account can't see, is `undefined`.
 */
export async function findAppMap({
  github,
  rulesetList,
  target,
}: {
  github: GitHub;
  rulesetList: readonly RulesetFile[];
  target: Target;
}): Promise<Record<string, App | undefined>> {
  const slugList = [
    ...new Set(
      rulesetList.flatMap(({ ruleset }) =>
        (ruleset.bypass_actors ?? []).flatMap(({ actor_slug }) =>
          actor_slug === undefined ? [] : [actor_slug],
        ),
      ),
    ),
  ];
  return Object.fromEntries(
    await mapInSequence(slugList, async (slug) => [
      slug,
      await findApp({ github, slug: resolveActorSlug(slug, target), target }),
    ]),
  );
}
