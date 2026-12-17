import { expect, test } from "vitest";

import { createFakeFetch } from "../../test/createFakeFetch.ts";
import { createGitHub } from "./createGitHub.ts";
import { fetchRulesetList } from "./fetchRulesetList.ts";

test("reads each ruleset of the repository, without those of its organization", async () => {
  const { fetch, requestList } = createFakeFetch({
    "GET repos/owner/name/rulesets": {
      body: [
        { id: 1, name: "main", source_type: "Repository" },
        { id: 2, name: "organization", source_type: "Organization" },
        { id: 3, name: "tags" },
      ],
    },
    "GET repos/owner/name/rulesets/1": {
      body: { enforcement: "active", id: 1, name: "main" },
    },
    "GET repos/owner/name/rulesets/3": {
      body: { enforcement: "disabled", id: 3, name: "tags" },
    },
  });
  const github = createGitHub({
    apiUrl: "https://api.test",
    fetch,
    serverUrl: "https://github.test",
    token: "token",
  });
  expect(
    await fetchRulesetList(github, {
      fullName: "owner/name",
      isOrganization: true,
      owner: "owner",
    }),
  ).toEqual([
    { enforcement: "active", id: 1, name: "main" },
    { enforcement: "disabled", id: 3, name: "tags" },
  ]);
  expect(requestList[0]?.url.searchParams.get("includes_parents")).toBe(
    "false",
  );
});
