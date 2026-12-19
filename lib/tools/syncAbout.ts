import type {
  GitHub,
  PackageFile,
  PackageManifest,
  Reporter,
  RepositoryAbout,
  Target,
} from "../types.ts";
import { diffLineList } from "./diffLineList.ts";
import { matches } from "./matches.ts";
import { packageManifestFromAbout } from "./packageManifestFromAbout.ts";
import { syncTopicList } from "./syncTopicList.ts";
import { topicFromKeyword } from "./topicFromKeyword.ts";

export interface AboutSync {
  /**
   * The description and topics of the repository.
   */
  current: RepositoryAbout;
  /**
   * Changes nothing, and reports the diff between GitHub's description and topics and the `description` and `keywords` of `package.json` instead.
   */
  dryRun?: boolean;
  github: GitHub;
  packageFile: PackageFile;
  reporter: Reporter;
  target: Target;
}

/**
 * Returns the `description` and `keywords` of `manifest`, in its order.
 */
function aboutKeysOf(manifest: PackageManifest): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(manifest).filter(
      ([key]) => key === "description" || key === "keywords",
    ),
  );
}

/**
 * Makes the description and topics of the repository match the `description` and `keywords` of `package.json`, as `topicFromKeyword` turns them into topics: sets the description when it differs, or removes it when `package.json` has none, then replaces the topics as `syncTopicList` does. A dry run changes nothing, and reports the diff from GitHub to the `description` and `keywords` of `package.json` instead, GitHub's side written as `package.json` would be with its description and topics, as `packageManifestFromAbout` returns it, so that a keyword that stands for a topic of the repository shows as it is.
 */
export async function syncAbout({
  current,
  dryRun = false,
  github,
  packageFile: { manifest, path },
  reporter,
  target,
}: AboutSync): Promise<void> {
  const description = manifest.description ?? "";
  const topicList = (manifest.keywords ?? []).map(topicFromKeyword);
  const changedList = [
    ...(description === current.description ? [] : ["description"]),
    ...(matches([...new Set(topicList)], current.topicList) ? [] : ["topics"]),
  ];
  if (changedList.length === 0) {
    return;
  }
  if (dryRun) {
    reporter.change(
      `Would update the ${changedList.join(" and ")} of ${target.fullName} from ${path}`,
      diffLineList({
        after: { label: path, value: aboutKeysOf(manifest) },
        before: {
          label: "GitHub",
          value: aboutKeysOf(packageManifestFromAbout(manifest, current)),
        },
      }),
    );
    return;
  }
  if (changedList.includes("description")) {
    await github.request("PATCH", `repos/${target.fullName}`, { description });
    reporter.change(
      description === ""
        ? `Removed the description, which ${path} doesn't set`
        : `Set the description to ${JSON.stringify(description)} from ${path}`,
    );
  }
  await syncTopicList({
    currentList: current.topicList,
    github,
    path,
    reporter,
    target,
    topicList,
  });
}
