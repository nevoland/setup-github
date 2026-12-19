import { expect, test } from "vitest";

import { type FakeRoute, createFakeFetch } from "../../test/createFakeFetch.ts";
import { createGitHub } from "./createGitHub.ts";
import { fetchBranchProtectionList } from "./fetchBranchProtectionList.ts";

const target = {
  fullName: "owner/name",
  isOrganization: true,
  owner: "owner",
};

function fetchWith(routeMap: Record<string, FakeRoute>) {
  const { fetch, requestList } = createFakeFetch(routeMap);
  const github = createGitHub({
    apiUrl: "https://api.test",
    fetch,
    serverUrl: "https://github.test",
    token: "token",
  });
  return { promise: fetchBranchProtectionList(github, target), requestList };
}

test("reads the classic rule of each protected branch, skipping those that only rulesets protect", async () => {
  const { promise, requestList } = fetchWith({
    "GET repos/owner/name/branches": {
      body: [
        { name: "main", protected: true },
        { name: "release/1.x", protected: true },
        { name: "rulesets-only", protected: true },
      ],
    },
    "GET repos/owner/name/branches/main/protection": {
      body: { enforce_admins: { enabled: false } },
    },
    "GET repos/owner/name/branches/release%2F1.x/protection": {
      body: { allow_deletions: { enabled: false } },
    },
    "GET repos/owner/name/branches/rulesets-only/protection": {
      body: { message: "Branch not protected" },
      status: 404,
    },
  });
  expect(await promise).toEqual([
    { branch: "main", rule: { enforce_admins: { enabled: false } } },
    { branch: "release/1.x", rule: { allow_deletions: { enabled: false } } },
  ]);
  expect(requestList[0]?.url.searchParams.get("protected")).toBe("true");
});

test("returns no rule when no branch is protected", async () => {
  const { promise, requestList } = fetchWith({
    "GET repos/owner/name/branches": { body: [] },
  });
  expect(await promise).toEqual([]);
  expect(requestList).toHaveLength(1);
});

test("throws GitHub's error when a classic rule can't be read", async () => {
  const { promise } = fetchWith({
    "GET repos/owner/name/branches": { body: [{ name: "main" }] },
    "GET repos/owner/name/branches/main/protection": {
      body: { message: "Upgrade to GitHub Pro" },
      status: 403,
    },
  });
  await expect(promise).rejects.toThrow(
    "GET repos/owner/name/branches/main/protection failed (HTTP 403): Upgrade to GitHub Pro",
  );
});
