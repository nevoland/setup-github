import type { GitHub, Reporter, RulesetSummary, Target } from "../types.ts";
import { diffLineList } from "./diffLineList.ts";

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
 * Deletes a ruleset of the repository that no file describes. A dry run reads it instead, and shows its content as removed lines, in the format of a ruleset file.
 */
export async function deleteRuleset(
  { id, name }: RulesetSummary,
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
  const rulesetPath = `repos/${target.fullName}/rulesets/${id}`;
  if (dryRun) {
    const current = await github.request<Record<string, unknown>>(
      "GET",
      rulesetPath,
    );
    reporter.change(
      `Would delete the ${name} ruleset, which has no file in ${directory}/rulesets`,
      diffLineList({
        actual: Object.fromEntries(
          RULESET_KEY_LIST.filter((key) => Object.hasOwn(current, key)).map(
            (key) => [key, current[key]],
          ),
        ),
      }),
    );
    return;
  }
  await github.request("DELETE", rulesetPath);
  reporter.change(
    `Deleted the ${name} ruleset, which has no file in ${directory}/rulesets`,
  );
}
