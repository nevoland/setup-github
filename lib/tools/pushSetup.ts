import type { Session } from "../types.ts";
import { aboutFromRepository } from "./aboutFromRepository.ts";
import { deleteBranchProtection } from "./deleteBranchProtection.ts";
import { deleteRuleset } from "./deleteRuleset.ts";
import { fetchBranchProtectionList } from "./fetchBranchProtectionList.ts";
import { fetchRulesetList } from "./fetchRulesetList.ts";
import { findAppMap } from "./findAppMap.ts";
import { mapInSequence } from "./mapInSequence.ts";
import { resolveBypassActors } from "./resolveBypassActors.ts";
import { syncDescription } from "./syncDescription.ts";
import { syncRepositorySettings } from "./syncRepositorySettings.ts";
import { syncRuleset } from "./syncRuleset.ts";
import { syncTopicList } from "./syncTopicList.ts";
import { topicFromKeyword } from "./topicFromKeyword.ts";

/**
 * Makes the GitHub repository match the files: rulesets, then repository settings, then the description and topics, which the description and keywords of `package.json` stand for, then deletes the rulesets of the repository that have no file, then its classic branch protection rules, which ruleset files can't describe. It first finds the GitHub App that each bypass actor names by its slug, so that a missing one stops the run before any change. Each step skips what already matches, and a dry run reports each change instead of making it.
 */
export async function pushSetup({
  dryRun,
  github,
  repository,
  reporter,
  setup,
  target,
}: Session): Promise<void> {
  const { directory } = setup;
  const appMap = await findAppMap({
    github,
    rulesetList: setup.rulesetList,
    target,
  });
  const rulesetList = setup.rulesetList.map((file) => ({
    path: file.path,
    ruleset: resolveBypassActors(file, { appMap, target }),
  }));
  const [gitHubRulesetList, branchProtectionList] = await Promise.all([
    fetchRulesetList(github, target),
    fetchBranchProtectionList(github, target),
  ]);
  await mapInSequence(rulesetList, ({ path, ruleset }) =>
    syncRuleset({
      dryRun,
      existing: gitHubRulesetList.find(({ name }) => name === ruleset.name),
      github,
      path,
      reporter,
      ruleset,
      target,
    }),
  );
  if (setup.repositorySettings !== undefined) {
    await syncRepositorySettings({
      current: repository,
      dryRun,
      github,
      path: `${directory}/repository-settings.json`,
      reporter,
      settings: setup.repositorySettings,
      target,
      topicsFromPackage: setup.packageFile !== undefined,
    });
  }
  if (setup.packageFile !== undefined) {
    const { manifest, path } = setup.packageFile;
    const about = aboutFromRepository(repository);
    await syncDescription({
      current: about.description,
      description: manifest.description ?? "",
      dryRun,
      github,
      path,
      reporter,
      target,
    });
    await syncTopicList({
      currentList: about.topicList,
      dryRun,
      github,
      path,
      reporter,
      target,
      topicList: (manifest.keywords ?? []).map(topicFromKeyword),
    });
  }
  const nameList = setup.rulesetList.map(({ ruleset }) => ruleset.name);
  await mapInSequence(
    gitHubRulesetList.filter(({ name }) => !nameList.includes(name)),
    (gitHubRuleset) =>
      deleteRuleset(gitHubRuleset, {
        directory,
        dryRun,
        github,
        reporter,
        target,
      }),
  );
  await mapInSequence(branchProtectionList, (branchProtection) =>
    deleteBranchProtection(branchProtection, {
      dryRun,
      github,
      reporter,
      target,
    }),
  );
}
