import type { BranchProtection, GitHub, Target } from "../types.ts";

/**
 * Returns the classic branch protection rules of the repository, each with the branch it protects. GitHub lists as protected the branches that a classic rule or a ruleset protects, and answers 404 for the classic rule of a branch that only rulesets protect.
 */
export async function fetchBranchProtectionList(
  github: GitHub,
  target: Target,
): Promise<BranchProtection[]> {
  const basePath = `repos/${target.fullName}/branches`;
  const branchList = await github.requestAll<{ name: string }>(
    `${basePath}?protected=true`,
  );
  const protectionList = await Promise.all(
    branchList.map(async ({ name }): Promise<BranchProtection[]> => {
      const path = `${basePath}/${encodeURIComponent(name)}/protection`;
      const { data, error, ok, status } = await github.attempt<
        Record<string, unknown>
      >("GET", path);
      if (status === 404) {
        return [];
      }
      if (!ok) {
        throw new Error(`GET ${path} failed (HTTP ${status}): ${error}`);
      }
      return [{ branch: name, rule: data as Record<string, unknown> }];
    }),
  );
  return protectionList.flat();
}
