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

async function sync(current?: Record<string, unknown>, dryRun = false) {
  const { fetch, requestList } = createFakeFetch({
    "GET repos/owner/name/rulesets/7": { body: current },
    "POST repos/owner/name/rulesets": { body: {}, status: 201 },
    "PUT repos/owner/name/rulesets/7": { body: {} },
  });
  const { lineList, reporter } = createRecordingReporter();
  await syncRuleset({
    dryRun,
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

test("replaces a ruleset that differs from its file, naming the keys that differ", async () => {
  const { lineList, requestList } = await sync({
    ...ruleset,
    rules: [{ type: "creation" }],
  });
  expect(changeList(requestList)).toEqual(["PUT repos/owner/name/rulesets/7"]);
  expect(lineList).toEqual([
    "change: Updated the main ruleset from .github/rulesets/main.json, changing rules",
  ]);
});

test("shows the diff of a ruleset to create in a dry run, without creating it", async () => {
  const { lineList, requestList } = await sync(undefined, true);
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([
    "change: Would create the main ruleset from .github/rulesets/main.json",
    "--- /dev/null",
    "+++ .github/rulesets/main.json",
    "@@ -0,0 +1,12 @@",
    "+{",
    '+  "enforcement": "active",',
    '+  "name": "main",',
    '+  "rules": [',
    "+    {",
    '+      "type": "creation"',
    "+    },",
    "+    {",
    '+      "type": "deletion"',
    "+    }",
    "+  ]",
    "+}",
  ]);
});

test("shows the diff of a ruleset to update in a dry run, without replacing it", async () => {
  const { lineList, requestList } = await sync(
    { ...ruleset, _links: {}, id: 7, rules: [{ type: "creation" }] },
    true,
  );
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([
    "change: Would update the main ruleset from .github/rulesets/main.json, changing rules",
    "--- GitHub",
    "+++ .github/rulesets/main.json",
    "@@ -4,6 +4,9 @@",
    '   "rules": [',
    "     {",
    '       "type": "creation"',
    "+    },",
    "+    {",
    '+      "type": "deletion"',
    "     }",
    "   ]",
    " }",
  ]);
});
