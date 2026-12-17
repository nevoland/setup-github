import type { GitHub, GitHubApp, Target } from "../types.ts";

/**
 * Returns the GitHub App of the owner with this slug, as GitHub returns it, or `undefined` when there is none, when another account owns it, or when this account can't see it, as GitHub only shows a private app to the accounts that manage it.
 */
export async function fetchOwnedApp({
  github,
  slug,
  target,
}: {
  github: GitHub;
  slug: string;
  target: Target;
}): Promise<GitHubApp | undefined> {
  const result = await github.attempt<GitHubApp>("GET", `apps/${slug}`);
  return result.ok &&
    result.data?.owner?.login?.toLowerCase() === target.owner.toLowerCase()
    ? result.data
    : undefined;
}
