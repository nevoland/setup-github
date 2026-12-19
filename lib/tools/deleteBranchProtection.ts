import type { BranchProtection, GitHub, Reporter, Target } from "../types.ts";
import { diffLineList } from "./diffLineList.ts";
import { withoutLinks } from "./withoutLinks.ts";

/**
 * Deletes a classic branch protection rule of the repository, which ruleset files can't describe, so that only rulesets protect its branch. A dry run shows the rule as removed lines instead, without the links that GitHub adds to it.
 */
export async function deleteBranchProtection(
  { branch, rule }: BranchProtection,
  {
    dryRun = false,
    github,
    reporter,
    target,
  }: {
    dryRun?: boolean;
    github: GitHub;
    reporter: Reporter;
    target: Target;
  },
): Promise<void> {
  const description = `the classic branch protection rule of the ${branch} branch, which ruleset files can't describe`;
  if (dryRun) {
    reporter.change(
      `Would delete ${description}`,
      diffLineList({ before: { label: "GitHub", value: withoutLinks(rule) } }),
    );
    return;
  }
  await github.request(
    "DELETE",
    `repos/${target.fullName}/branches/${encodeURIComponent(branch)}/protection`,
  );
  reporter.change(`Deleted ${description}`);
}
