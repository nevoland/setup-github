import { expect, test } from "vitest";

import { changeList, createFakeFetch } from "../../test/createFakeFetch.ts";
import { createRecordingReporter } from "../../test/createRecordingReporter.ts";
import { createGitHub } from "./createGitHub.ts";
import { deleteBranchProtection } from "./deleteBranchProtection.ts";

const branchProtection = {
  branch: "release/1.x",
  rule: {
    enforce_admins: {
      enabled: false,
      url: "https://api.test/repos/owner/name/branches/release%2F1.x/protection/enforce_admins",
    },
    url: "https://api.test/repos/owner/name/branches/release%2F1.x/protection",
  },
};

async function remove(dryRun: boolean) {
  const { fetch, requestList } = createFakeFetch({
    "DELETE repos/owner/name/branches/release%2F1.x/protection": {
      status: 204,
    },
  });
  const { lineList, reporter } = createRecordingReporter();
  await deleteBranchProtection(branchProtection, {
    dryRun,
    github: createGitHub({
      apiUrl: "https://api.test",
      fetch,
      serverUrl: "https://github.test",
      token: "token",
    }),
    reporter,
    target: { fullName: "owner/name", isOrganization: false, owner: "owner" },
  });
  return { lineList, requestList };
}

test("deletes a classic branch protection rule", async () => {
  const { lineList, requestList } = await remove(false);
  expect(changeList(requestList)).toEqual([
    "DELETE repos/owner/name/branches/release%2F1.x/protection",
  ]);
  expect(lineList).toEqual([
    "change: Deleted the classic branch protection rule of the release/1.x branch, which ruleset files can't describe",
  ]);
});

test("shows the rule to delete in a dry run, without its links, and without deleting it", async () => {
  const { lineList, requestList } = await remove(true);
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([
    "change: Would delete the classic branch protection rule of the release/1.x branch, which ruleset files can't describe",
    "--- GitHub",
    "+++ /dev/null",
    "@@ -1,5 +0,0 @@",
    "-{",
    '-  "enforce_admins": {',
    '-    "enabled": false',
    "-  }",
    "-}",
  ]);
});
