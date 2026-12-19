import type { GitHub, Reporter, Target } from "../types.ts";
import { alignActual } from "./alignActual.ts";
import { diffLineList } from "./diffLineList.ts";
import { matches } from "./matches.ts";
import { topicFromKeyword } from "./topicFromKeyword.ts";

export interface TopicListSync {
  /**
   * The topics of the repository, as GitHub returns them in its `topics`.
   */
  currentList: readonly string[];
  /**
   * Replaces no topic, and reports the diff between GitHub's topics and those of the keywords instead.
   */
  dryRun?: boolean;
  github: GitHub;
  /**
   * The keywords of `package.json`, empty when it has none.
   */
  keywordList: readonly string[];
  /**
   * Path of `package.json`, which labels its side of the diff.
   */
  path: string;
  reporter: Reporter;
  target: Target;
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
 * Replaces the topics of the repository with those that the keywords stand for, as `topicFromKeyword` returns them, when they differ, whatever their order, and names the topics it adds and removes. Without keywords, it removes every topic. A dry run replaces none, and reports the diff between GitHub's topics and those of the keywords instead.
 */
export async function syncTopicList({
  currentList,
  dryRun = false,
  github,
  keywordList,
  path,
  reporter,
  target,
}: TopicListSync): Promise<void> {
  const topicList = [...new Set(keywordList.map(topicFromKeyword))];
  if (matches(topicList, currentList)) {
    return;
  }
  const addedList = topicList.filter((topic) => !currentList.includes(topic));
  const removedList = currentList.filter((topic) => !topicList.includes(topic));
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
        after: { label: path, value: topicList },
        before: { label: "GitHub", value: alignActual(currentList, topicList) },
      }),
    );
    return;
  }
  await github.request("PUT", `repos/${target.fullName}/topics`, {
    names: topicList,
  });
  reporter.change(`Updated the topics from ${path}, ${changes}`);
}
