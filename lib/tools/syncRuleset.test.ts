import { expect, test } from "vitest";

import { changeList, createFakeFetch } from "../../test/createFakeFetch.ts";
import { createRecordingReporter } from "../../test/createRecordingReporter.ts";
import { createGitHub } from "./createGitHub.ts";
import { syncRuleset } from "./syncRuleset.ts";

const target = {
  fullName: "owner/name",
  isOrganization: false,
  owner: "owner",
};
const ruleset = {
  enforcement: "active",
  name: "main",
  rules: [{ type: "creation" }, { type: "deletion" }],
};

async function sync(current?: Record<string, unknown>) {
  const { fetch, requestList } = createFakeFetch({
    "GET repos/owner/name/rulesets/7": { body: current },
    "POST repos/owner/name/rulesets": { body: {}, status: 201 },
    "PUT repos/owner/name/rulesets/7": { body: {} },
  });
  const { lineList, reporter } = createRecordingReporter();
  await syncRuleset({
    existingList: current === undefined ? [] : [{ id: 7, name: "main" }],
    github: createGitHub({
      apiUrl: "https://api.test",
      fetch,
      serverUrl: "https://github.test",
      token: "token",
    }),
    path: ".github/rulesets/main.json",
    reporter,
    ruleset,
    target,
  });
  return { lineList, requestList };
}

test("creates a missing ruleset", async () => {
  const { lineList, requestList } = await sync();
  expect(changeList(requestList)).toEqual(["POST repos/owner/name/rulesets"]);
  expect(requestList[0]?.body).toEqual(ruleset);
  expect(lineList).toEqual([
    "change: Created the main ruleset from .github/rulesets/main.json",
  ]);
});

test("skips a ruleset that matches its file", async () => {
  const { lineList, requestList } = await sync({
    ...ruleset,
    _links: {},
    id: 7,
    rules: [{ type: "deletion" }, { type: "creation" }],
  });
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([]);
});

test("replaces a ruleset that differs from its file", async () => {
  const { lineList, requestList } = await sync({
    ...ruleset,
    rules: [{ type: "creation" }],
  });
  expect(changeList(requestList)).toEqual(["PUT repos/owner/name/rulesets/7"]);
  expect(lineList).toEqual([
    "change: Updated the main ruleset from .github/rulesets/main.json",
  ]);
});
