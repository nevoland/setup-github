import { expect, test } from "vitest";

import { changeList, createFakeFetch } from "../../test/createFakeFetch.ts";
import { createRecordingReporter } from "../../test/createRecordingReporter.ts";
import { createGitHub } from "./createGitHub.ts";
import { syncDescription } from "./syncDescription.ts";

/**
 * Syncs the description `current` of the repository with `description`, where GitHub accepts every update.
 */
async function sync(description: string, current: string, dryRun = false) {
  const { fetch, requestList } = createFakeFetch({
    "PATCH repos/owner/name": { body: {} },
  });
  const { lineList, reporter } = createRecordingReporter();
  await syncDescription({
    current,
    description,
    dryRun,
    github: createGitHub({
      apiUrl: "https://api.test",
      fetch,
      readOnly: dryRun,
      serverUrl: "https://github.test",
      token: "token",
    }),
    path: "package.json",
    reporter,
    target: { fullName: "owner/name", isOrganization: false, owner: "owner" },
  });
  return { lineList, requestList };
}

test("leaves a description that matches", async () => {
  const { lineList, requestList } = await sync("Tool", "Tool");
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([]);
});

test("sets the description of package.json", async () => {
  const { lineList, requestList } = await sync('A "tool"', "Old");
  expect(changeList(requestList)).toEqual(["PATCH repos/owner/name"]);
  expect(requestList.at(-1)?.body).toEqual({ description: 'A "tool"' });
  expect(lineList).toEqual([
    'change: Set the description to "A \\"tool\\"" from package.json',
  ]);
});

test("removes the description when package.json has none", async () => {
  const { lineList, requestList } = await sync("", "Old");
  expect(requestList.at(-1)?.body).toEqual({ description: "" });
  expect(lineList).toEqual([
    "change: Removed the description, which package.json doesn't set",
  ]);
});

test("shows the diff from GitHub's description to that of package.json in a dry run", async () => {
  const { lineList, requestList } = await sync("Tool", "", true);
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([
    "change: Would update the description of owner/name from package.json",
    "--- GitHub",
    "+++ package.json",
    "@@ -1,1 +1,1 @@",
    '-""',
    '+"Tool"',
  ]);
});
