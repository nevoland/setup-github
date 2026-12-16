import type {
  GitHub,
  Reporter,
  Ruleset,
  RulesetSummary,
  Target,
} from "../types.ts";
import { differenceList } from "./differenceList.ts";
import { diffLineList } from "./diffLineList.ts";

export interface RulesetSync {
  /**
   * Reports the change without making it, with the diff between GitHub's ruleset and the file's.
   */
  dryRun?: boolean;
  existingList: RulesetSummary[];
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
  existingList,
  github,
  path,
  reporter,
  ruleset,
  target,
}: RulesetSync): Promise<void> {
  const basePath = `repos/${target.fullName}/rulesets`;
  const existing = existingList.find(({ name }) => name === ruleset.name);
  if (existing === undefined) {
    if (dryRun) {
      reporter.change(
        `Would create the ${ruleset.name} ruleset from ${path}`,
        diffLineList({ expected: ruleset, path }),
      );
      return;
    }
    await github.request("POST", basePath, ruleset);
    reporter.change(`Created the ${ruleset.name} ruleset from ${path}`);
    return;
  }
  const current = await github.request<Record<string, unknown>>(
    "GET",
    `${basePath}/${existing.id}`,
  );
  const changeList = differenceList(ruleset, current);
  if (changeList.length === 0) {
    return;
  }
  const changedKeys = changeList.map(([name]) => name).join(", ");
  if (dryRun) {
    reporter.change(
      `Would update the ${ruleset.name} ruleset from ${path}, changing ${changedKeys}`,
      diffLineList({ actual: current, expected: ruleset, path }),
    );
    return;
  }
  await github.request("PUT", `${basePath}/${existing.id}`, ruleset);
  reporter.change(
    `Updated the ${ruleset.name} ruleset from ${path}, changing ${changedKeys}`,
  );
}
