import type { GitHub, GitHubRuleset, Reporter, Target } from "../types.ts";
import { diffLineList } from "./diffLineList.ts";
import { rulesetFromGitHub } from "./rulesetFromGitHub.ts";

/**
 * Deletes a ruleset of the repository that no file describes. A dry run shows its content as removed lines instead, in the format of a ruleset file.
 */
export async function deleteRuleset(
  gitHubRuleset: GitHubRuleset,
  {
    directory,
    dryRun = false,
    github,
    reporter,
    target,
  }: {
    directory: string;
    dryRun?: boolean;
    github: GitHub;
    reporter: Reporter;
    target: Target;
  },
): Promise<void> {
  const { id, name } = gitHubRuleset;
  if (dryRun) {
    reporter.change(
      `Would delete the ${name} ruleset, which has no file in ${directory}/rulesets`,
      diffLineList({
        before: { label: "GitHub", value: rulesetFromGitHub(gitHubRuleset) },
      }),
    );
    return;
  }
  await github.request("DELETE", `repos/${target.fullName}/rulesets/${id}`);
  reporter.change(
    `Deleted the ${name} ruleset, which has no file in ${directory}/rulesets`,
  );
}
