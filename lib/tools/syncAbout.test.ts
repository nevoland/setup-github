import { expect, test } from "vitest";

import { changeList, createFakeFetch } from "../../test/createFakeFetch.ts";
import { createRecordingReporter } from "../../test/createRecordingReporter.ts";
import type { PackageManifest, RepositoryAbout } from "../types.ts";
import { createGitHub } from "./createGitHub.ts";
import { syncAbout } from "./syncAbout.ts";

/**
 * Syncs the description and topics `current` of the repository with `manifest`, the content of `package.json`, where GitHub accepts every change.
 */
async function sync(
  manifest: PackageManifest,
  current: RepositoryAbout,
  dryRun = false,
) {
  const { fetch, requestList } = createFakeFetch({
    "PATCH repos/owner/name": { body: {} },
    "PUT repos/owner/name/topics": { body: { names: [] } },
  });
  const { lineList, reporter } = createRecordingReporter();
  await syncAbout({
    current,
    dryRun,
    github: createGitHub({
      apiUrl: "https://api.test",
      fetch,
      readOnly: dryRun,
      serverUrl: "https://github.test",
      token: "token",
    }),
    packageFile: { manifest, path: "package.json" },
    reporter,
    target: { fullName: "owner/name", isOrganization: false, owner: "owner" },
  });
  return { lineList, requestList };
}

test("leaves a description and topics that match, whatever the spelling and order of the keywords", async () => {
  const { lineList, requestList } = await sync(
    { description: "Tool", keywords: ["State machine", "cli"] },
    { description: "Tool", topicList: ["cli", "state-machine"] },
  );
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([]);
});

test("sets the description, then the topics that the keywords stand for", async () => {
  const { lineList, requestList } = await sync(
    { description: 'A "tool"', keywords: ["State machine", "cli"] },
    { description: "Old", topicList: ["cli", "old"] },
  );
  expect(changeList(requestList)).toEqual([
    "PATCH repos/owner/name",
    "PUT repos/owner/name/topics",
  ]);
  expect(requestList.map(({ body }) => body).filter(Boolean)).toEqual([
    { description: 'A "tool"' },
    { names: ["state-machine", "cli"] },
  ]);
  expect(lineList).toEqual([
    'change: Set the description to "A \\"tool\\"" from package.json',
    "change: Updated the topics from package.json, adding state-machine, removing old",
  ]);
});

test("leaves a description that matches when only the topics differ", async () => {
  const { lineList, requestList } = await sync(
    { description: "Tool", keywords: ["cli"] },
    { description: "Tool", topicList: [] },
  );
  expect(changeList(requestList)).toEqual(["PUT repos/owner/name/topics"]);
  expect(lineList).toEqual([
    "change: Updated the topics from package.json, adding cli",
  ]);
});

test("removes the description and topics when package.json has none", async () => {
  const { lineList, requestList } = await sync(
    { name: "tool" },
    { description: "Old", topicList: ["cli"] },
  );
  expect(requestList.map(({ body }) => body).filter(Boolean)).toEqual([
    { description: "" },
    { names: [] },
  ]);
  expect(lineList).toEqual([
    "change: Removed the description, which package.json doesn't set",
    "change: Updated the topics from package.json, removing cli",
  ]);
});

test("shows one diff from GitHub to the description and keywords of package.json in a dry run, in the terms of the file", async () => {
  const { lineList, requestList } = await sync(
    Object.fromEntries([
      ["name", "tool"],
      ["keywords", ["State machine", "event", "Finite automata"]],
    ]),
    {
      description: "Old",
      topicList: ["event", "state-machine", "transition"],
    },
    true,
  );
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([
    "change: Would update the description and topics of owner/name from package.json",
    "--- GitHub",
    "+++ package.json",
    "@@ -1,8 +1,7 @@",
    " {",
    '-  "description": "Old",',
    '   "keywords": [',
    '     "State machine",',
    '     "event",',
    '-    "transition"',
    '+    "Finite automata"',
    "   ]",
    " }",
  ]);
});

test("names only what differs in a dry run", async () => {
  const { lineList } = await sync(
    { description: "Tool", keywords: ["cli"] },
    { description: "Tool", topicList: [] },
    true,
  );
  expect(lineList[0]).toBe(
    "change: Would update the topics of owner/name from package.json",
  );
});
