import type {
  GitHub,
  Reporter,
  Ruleset,
  RulesetSummary,
  Target,
} from "../types.ts";
import { matches } from "./matches.ts";

export interface RulesetSync {
  existingList: RulesetSummary[];
  github: GitHub;
  path: string;
  reporter: Reporter;
  ruleset: Ruleset;
  target: Target;
}

/**
 * Creates the ruleset when the repository has none of its name, or replaces it when it differs from the file. Only the keys that the file sets are compared.
 */
export async function syncRuleset({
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
    await github.request("POST", basePath, ruleset);
    reporter.change(`Created the ${ruleset.name} ruleset from ${path}`);
    return;
  }
  const current = await github.request("GET", `${basePath}/${existing.id}`);
  if (matches(ruleset, current)) {
    return;
  }
  await github.request("PUT", `${basePath}/${existing.id}`, ruleset);
  reporter.change(`Updated the ${ruleset.name} ruleset from ${path}`);
}
