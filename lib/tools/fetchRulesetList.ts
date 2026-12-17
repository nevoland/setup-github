import type { GitHub, GitHubRuleset, Target } from "../types.ts";

/**
 * Returns the rulesets of the repository itself, without those it inherits from its organization, each as GitHub returns it, with its conditions, bypass actors and rules.
 */
export async function fetchRulesetList(
  github: GitHub,
  target: Target,
): Promise<GitHubRuleset[]> {
  const basePath = `repos/${target.fullName}/rulesets`;
  const summaryList = await github.requestAll<{
    id: number;
    source_type?: string;
  }>(`${basePath}?includes_parents=false`);
  return Promise.all(
    summaryList
      .filter(
        ({ source_type }) =>
          source_type === undefined || source_type === "Repository",
      )
      .map(({ id }) =>
        github.request<GitHubRuleset>("GET", `${basePath}/${id}`),
      ),
  );
}
