import type { GitHub, Reporter, RulesetSummary, Target } from "../types.ts";

/**
 * Deletes a ruleset of the repository that no file describes.
 */
export async function deleteRuleset(
  { id, name }: RulesetSummary,
  {
    directory,
    github,
    reporter,
    target,
  }: {
    directory: string;
    github: GitHub;
    reporter: Reporter;
    target: Target;
  },
): Promise<void> {
  await github.request("DELETE", `repos/${target.fullName}/rulesets/${id}`);
  reporter.change(
    `Deleted the ${name} ruleset, which has no file in ${directory}/rulesets`,
  );
}
