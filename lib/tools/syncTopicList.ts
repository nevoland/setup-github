import type { GitHub, Reporter, Target } from "../types.ts";
import { alignActual } from "./alignActual.ts";
import { diffLineList } from "./diffLineList.ts";
import { matches } from "./matches.ts";

export interface TopicListSync {
  /**
   * The topics of the repository, as GitHub returns them in its `topics`.
   */
  currentList: readonly string[];
  /**
   * Replaces no topic, and reports the diff between GitHub's topics and those of the file instead.
   */
  dryRun?: boolean;
  github: GitHub;
  /**
   * Path of the file that sets the topics, which labels its side of the diff.
   */
  path: string;
  reporter: Reporter;
  target: Target;
  /**
   * The topics that the file sets, whose duplicates count once, such as the keywords of `package.json` turned into topics by `topicFromKeyword`.
   */
  topicList: readonly string[];
}

/**
 * Lists names as in a sentence, such as `cli, github and rulesets`.
 */
function sentenceList(nameList: readonly string[]): string {
  return nameList.length < 2
    ? nameList.join("")
    : `${nameList.slice(0, -1).join(", ")} and ${nameList.at(-1)}`;
}

/**
 * Replaces the topics of the repository with those of `topicList` when they differ, whatever their order, and names the topics it adds and removes. With an empty `topicList`, it removes every topic. A dry run replaces none, and reports the diff between GitHub's topics and those of the file instead.
 */
export async function syncTopicList({
  currentList,
  dryRun = false,
  github,
  path,
  reporter,
  target,
  topicList,
}: TopicListSync): Promise<void> {
  const expectedList = [...new Set(topicList)];
  if (matches(expectedList, currentList)) {
    return;
  }
  const addedList = expectedList.filter(
    (topic) => !currentList.includes(topic),
  );
  const removedList = currentList.filter(
    (topic) => !expectedList.includes(topic),
  );
  const changes = [
    ...(addedList.length === 0 ? [] : [`adding ${sentenceList(addedList)}`]),
    ...(removedList.length === 0
      ? []
      : [`removing ${sentenceList(removedList)}`]),
  ].join(", ");
  if (dryRun) {
    reporter.change(
      `Would update the topics of ${target.fullName} from ${path}, ${changes}`,
      diffLineList({
        after: { label: path, value: expectedList },
        before: {
          label: "GitHub",
          value: alignActual(currentList, expectedList),
        },
      }),
    );
    return;
  }
  await github.request("PUT", `repos/${target.fullName}/topics`, {
    names: expectedList,
  });
  reporter.change(`Updated the topics from ${path}, ${changes}`);
}
