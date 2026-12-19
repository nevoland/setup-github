import type { PackageManifest, RepositoryAbout } from "../types.ts";
import { topicFromKeyword } from "./topicFromKeyword.ts";

/**
 * Keys of `package.json` that may be added, after the keys that precede them, in the order of npm's documentation.
 */
const PACKAGE_KEY_LIST = ["name", "version", "description", "keywords"];

/**
 * Returns `manifest` with `value` in `key`, in its place when `manifest` has it, or else after the closest key that precedes it in `PACKAGE_KEY_LIST`, or else first.
 */
function withPackageField(
  manifest: PackageManifest,
  key: string,
  value: unknown,
): PackageManifest {
  if (Object.hasOwn(manifest, key)) {
    return { ...manifest, [key]: value };
  }
  const previousKey = PACKAGE_KEY_LIST.slice(
    0,
    PACKAGE_KEY_LIST.indexOf(key),
  ).findLast((name) => Object.hasOwn(manifest, name));
  return previousKey === undefined
    ? { [key]: value, ...manifest }
    : Object.fromEntries(
        Object.entries(manifest).flatMap((entry) =>
          entry[0] === previousKey ? [entry, [key, value]] : [entry],
        ),
      );
}

/**
 * Returns `package.json` as it would be with the description and topics of the repository: its `description` set to that of the repository, and its keywords whose topic the repository has, as `topicFromKeyword` turns them into topics, in their order and spelling, followed by the other topics. It keeps `description` and `keywords` even when the repository has no description or topics, and only adds them when it has some, in the order of npm's documentation, after `name` and `version`.
 */
export function packageManifestFromAbout(
  manifest: PackageManifest,
  { description, topicList }: RepositoryAbout,
): PackageManifest {
  const keptList = (manifest.keywords ?? []).filter((keyword) =>
    topicList.includes(topicFromKeyword(keyword)),
  );
  const keptTopicList = keptList.map(topicFromKeyword);
  const keywordList = [
    ...keptList,
    ...topicList.filter((topic) => !keptTopicList.includes(topic)),
  ];
  const describedManifest =
    manifest.description === undefined && description === ""
      ? manifest
      : withPackageField(manifest, "description", description);
  return manifest.keywords === undefined && keywordList.length === 0
    ? describedManifest
    : withPackageField(describedManifest, "keywords", keywordList);
}
