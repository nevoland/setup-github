import type { GitHub, RulesetSummary, Target } from "../types.ts";

/**
 * Lists the rulesets of the repository itself, without those it inherits from its organization.
 */
export async function listRulesets(
  github: GitHub,
  target: Target,
): Promise<RulesetSummary[]> {
  const rulesetList = await github.requestAll<RulesetSummary>(
    `repos/${target.fullName}/rulesets?includes_parents=false`,
  );
  return rulesetList.filter(
    ({ source_type }) =>
      source_type === undefined || source_type === "Repository",
  );
}
