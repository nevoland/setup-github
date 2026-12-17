import type {
  GitHub,
  GitHubRuleset,
  Reporter,
  Ruleset,
  Target,
} from "../types.ts";
import { alignActual } from "./alignActual.ts";
import { differenceList } from "./differenceList.ts";
import { diffLineList } from "./diffLineList.ts";

export interface RulesetSync {
  /**
   * Reports the change without making it, with the diff between GitHub's ruleset and the file's.
   */
  dryRun?: boolean;
  /**
   * The ruleset of the same name on GitHub, missing when the repository has none.
   */
  existing?: GitHubRuleset;
  github: GitHub;
  path: string;
  reporter: Reporter;
  ruleset: Ruleset;
  target: Target;
}

/**
 * Creates the ruleset when the repository has none of its name, or replaces it when it differs from the file, naming the keys that differ. Only the keys that the file sets are compared.
 */
export async function syncRuleset({
  dryRun = false,
  existing,
  github,
  path,
  reporter,
  ruleset,
  target,
}: RulesetSync): Promise<void> {
  const basePath = `repos/${target.fullName}/rulesets`;
  if (existing === undefined) {
    if (dryRun) {
      reporter.change(
        `Would create the ${ruleset.name} ruleset from ${path}`,
        diffLineList({ after: { label: path, value: ruleset } }),
      );
      return;
    }
    await github.request("POST", basePath, ruleset);
    reporter.change(`Created the ${ruleset.name} ruleset from ${path}`);
    return;
  }
  const changeList = differenceList(ruleset, existing);
  if (changeList.length === 0) {
    return;
  }
  const changedKeys = changeList.map(([name]) => name).join(", ");
  if (dryRun) {
    reporter.change(
      `Would update the ${ruleset.name} ruleset from ${path}, changing ${changedKeys}`,
      diffLineList({
        after: { label: path, value: ruleset },
        before: { label: "GitHub", value: alignActual(existing, ruleset) },
      }),
    );
    return;
  }
  await github.request("PUT", `${basePath}/${existing.id}`, ruleset);
  reporter.change(
    `Updated the ${ruleset.name} ruleset from ${path}, changing ${changedKeys}`,
  );
}
