import { expect, test } from "vitest";

import { changeList, createFakeFetch } from "../../test/createFakeFetch.ts";
import { createRecordingReporter } from "../../test/createRecordingReporter.ts";
import { createGitHub } from "./createGitHub.ts";
import { syncTopicList } from "./syncTopicList.ts";

/**
 * Syncs the topics `currentList` of the repository with `topicList`, where GitHub accepts every replacement.
 */
async function sync(
  topicList: readonly string[],
  currentList: readonly string[],
) {
  const { fetch, requestList } = createFakeFetch({
    "PUT repos/owner/name/topics": { body: { names: [] } },
  });
  const { lineList, reporter } = createRecordingReporter();
  await syncTopicList({
    currentList,
    github: createGitHub({
      apiUrl: "https://api.test",
      fetch,
      serverUrl: "https://github.test",
      token: "token",
    }),
    path: "package.json",
    reporter,
    target: { fullName: "owner/name", isOrganization: false, owner: "owner" },
    topicList,
  });
  return { lineList, requestList };
}

test("leaves the same topics, whatever their order and duplicates", async () => {
  const { lineList, requestList } = await sync(
    ["state-machine", "cli", "state-machine"],
    ["cli", "state-machine"],
  );
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([]);
});

test("replaces the topics, naming those it adds and removes", async () => {
  const { lineList, requestList } = await sync(
    ["github", "state-machine", "cli", "state-machine"],
    ["cli", "old", "older", "oldest"],
  );
  expect(changeList(requestList)).toEqual(["PUT repos/owner/name/topics"]);
  expect(requestList.at(-1)?.body).toEqual({
    names: ["github", "state-machine", "cli"],
  });
  expect(lineList).toEqual([
    "change: Updated the topics from package.json, adding github and state-machine, removing old, older and oldest",
  ]);
});

test("adds the topics of new keywords", async () => {
  const { lineList, requestList } = await sync(["cli"], []);
  expect(requestList.at(-1)?.body).toEqual({ names: ["cli"] });
  expect(lineList).toEqual([
    "change: Updated the topics from package.json, adding cli",
  ]);
});

test("removes every topic without topics to set", async () => {
  const { lineList, requestList } = await sync([], ["cli"]);
  expect(requestList.at(-1)?.body).toEqual({ names: [] });
  expect(lineList).toEqual([
    "change: Updated the topics from package.json, removing cli",
  ]);
});
