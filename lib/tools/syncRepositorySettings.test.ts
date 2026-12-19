import { expect, test } from "vitest";

import {
  type FakeRoute,
  changeList,
  createFakeFetch,
} from "../../test/createFakeFetch.ts";
import { createRecordingReporter } from "../../test/createRecordingReporter.ts";
import { createVariableRouteMap } from "../../test/createVariableRouteMap.ts";
import type { RepositorySettings } from "../types.ts";
import { createGitHub } from "./createGitHub.ts";
import { syncRepositorySettings } from "./syncRepositorySettings.ts";

const target = {
  fullName: "owner/name",
  isOrganization: false,
  owner: "owner",
};

const variablesPath = "repos/owner/name/actions/variables";

/**
 * Routes that answer the variables of the repository from `variableMap`, and its Actions secrets with `BOT_PRIVATE_KEY`, so that `BOT_CLIENT_ID` holds the credentials of a bot.
 */
function variableRouteMap(
  variableMap: Record<string, string>,
): Record<string, FakeRoute> {
  return createVariableRouteMap(variableMap, ["BOT_PRIVATE_KEY"]);
}

/**
 * Syncs `settings` with GitHub's, answered from `routeMap`, where the repository has no variables unless `routeMap` lists some.
 */
async function sync(
  settings: RepositorySettings,
  routeMap: Record<string, FakeRoute>,
  current: Record<string, unknown> = {},
  dryRun = false,
  topicsFromPackage = false,
) {
  const { fetch, requestList } = createFakeFetch({
    ...createVariableRouteMap(),
    ...routeMap,
  });
  const { lineList, reporter } = createRecordingReporter();
  await syncRepositorySettings({
    current,
    dryRun,
    github: createGitHub({
      apiUrl: "https://api.test",
      fetch,
      serverUrl: "https://github.test",
      token: "token",
    }),
    path: ".github/repository-settings.json",
    reporter,
    settings,
    target,
    topicsFromPackage,
  });
  return { lineList, requestList };
}

test("patches only the repository settings that differ", async () => {
  const { lineList, requestList } = await sync(
    {
      repository: {
        allow_auto_merge: true,
        allow_squash_merge: true,
        delete_branch_on_merge: true,
      },
    },
    { "PATCH repos/owner/name": { body: {} } },
    { allow_auto_merge: false, allow_squash_merge: true },
  );
  expect(changeList(requestList)).toEqual(["PATCH repos/owner/name"]);
  expect(requestList.find(({ method }) => method === "PATCH")?.body).toEqual({
    allow_auto_merge: true,
    delete_branch_on_merge: true,
  });
  expect(lineList).toEqual([
    "change: Set allow_auto_merge to true, delete_branch_on_merge to true",
  ]);
});

test("applies the workflow token permissions, or warns when the organization sets them", async () => {
  const workflowPath = "repos/owner/name/actions/permissions/workflow";
  const current = {
    body: {
      can_approve_pull_request_reviews: true,
      default_workflow_permissions: "read",
    },
  };
  const settings = {
    workflow_permissions: { can_approve_pull_request_reviews: false },
  };
  const applied = await sync(settings, {
    [`GET ${workflowPath}`]: current,
    [`PUT ${workflowPath}`]: { status: 204 },
  });
  expect(
    applied.requestList.find(({ method }) => method === "PUT")?.body,
  ).toEqual({
    can_approve_pull_request_reviews: false,
    default_workflow_permissions: "read",
  });
  expect(applied.lineList).toEqual([
    "change: Set the default workflow token's can_approve_pull_request_reviews to false",
  ]);
  const refused = await sync(settings, {
    [`GET ${workflowPath}`]: current,
    [`PUT ${workflowPath}`]: { body: { message: "Conflict" }, status: 409 },
  });
  expect(refused.lineList).toEqual([
    "warn: Default workflow token unchanged, probably set by the organization: Conflict",
  ]);
});

test("turns Dependabot alerts and security updates on or off", async () => {
  const turnedOn = await sync(
    { automated_security_fixes: true, vulnerability_alerts: true },
    {
      "GET repos/owner/name/automated-security-fixes": {
        body: { enabled: false, paused: false },
      },
      "PUT repos/owner/name/automated-security-fixes": { status: 204 },
      "PUT repos/owner/name/vulnerability-alerts": { status: 204 },
    },
  );
  expect(changeList(turnedOn.requestList)).toEqual([
    "PUT repos/owner/name/vulnerability-alerts",
    "PUT repos/owner/name/automated-security-fixes",
  ]);
  const turnedOff = await sync(
    { automated_security_fixes: false, vulnerability_alerts: false },
    {
      "DELETE repos/owner/name/automated-security-fixes": { status: 204 },
      "DELETE repos/owner/name/vulnerability-alerts": { status: 204 },
      "GET repos/owner/name/automated-security-fixes": {
        body: { enabled: true, paused: false },
      },
      "GET repos/owner/name/vulnerability-alerts": { status: 204 },
    },
  );
  expect(turnedOff.lineList).toEqual([
    "change: Turned off Dependabot alerts",
    "change: Turned off Dependabot security updates",
  ]);
});

test("leaves security updates that are already on, even when paused", async () => {
  const { requestList } = await sync(
    { automated_security_fixes: true },
    {
      "GET repos/owner/name/automated-security-fixes": {
        body: { enabled: true, paused: true },
      },
    },
  );
  expect(changeList(requestList)).toEqual([]);
});

test("turns on GitHub Pages, or updates its settings when they differ", async () => {
  const settings = { pages: { build_type: "workflow" } };
  const created = await sync(settings, {
    "POST repos/owner/name/pages": { body: {}, status: 201 },
  });
  expect(created.lineList).toEqual([
    'change: Turned on GitHub Pages, setting build_type to "workflow"',
  ]);
  const updated = await sync(settings, {
    "GET repos/owner/name/pages": { body: { build_type: "legacy" } },
    "PUT repos/owner/name/pages": { status: 204 },
  });
  expect(changeList(updated.requestList)).toEqual([
    "PUT repos/owner/name/pages",
  ]);
  const unchanged = await sync(settings, {
    "GET repos/owner/name/pages": { body: { build_type: "workflow" } },
  });
  expect(changeList(unchanged.requestList)).toEqual([]);
  const refused = await sync(settings, {
    "POST repos/owner/name/pages": {
      body: { message: "Plan required" },
      status: 422,
    },
  });
  expect(refused.lineList).toEqual([
    "warn: GitHub Pages unchanged: Plan required",
  ]);
});

test("makes the variables match the file, apart from the credentials of bots that it doesn't list", async () => {
  const { lineList, requestList } = await sync(
    {
      variables: {
        PACKAGE_REGISTRY: "https://registry.npmjs.org",
        SITE_URL: "https://example.test",
        UNCHANGED: "value",
      },
    },
    {
      ...variableRouteMap({
        BOT_CLIENT_ID: "client",
        OLD: "value",
        PACKAGE_REGISTRY: "https://npm.pkg.github.com",
        UNCHANGED: "value",
      }),
      [`DELETE ${variablesPath}/OLD`]: { status: 204 },
      [`PATCH ${variablesPath}/PACKAGE_REGISTRY`]: { status: 204 },
      [`POST ${variablesPath}`]: { status: 201 },
    },
  );
  expect(changeList(requestList)).toEqual([
    `PATCH ${variablesPath}/PACKAGE_REGISTRY`,
    `POST ${variablesPath}`,
    `DELETE ${variablesPath}/OLD`,
  ]);
  expect(
    requestList
      .filter(({ method }) => method !== "GET" && method !== "DELETE")
      .map(({ body }) => body),
  ).toEqual([
    { name: "PACKAGE_REGISTRY", value: "https://registry.npmjs.org" },
    { name: "SITE_URL", value: "https://example.test" },
  ]);
  expect(lineList).toEqual([
    'change: Set the PACKAGE_REGISTRY variable to "https://registry.npmjs.org"',
    'change: Created the SITE_URL variable, set to "https://example.test"',
    "change: Deleted the OLD variable, which .github/repository-settings.json doesn't list",
  ]);
});

test("deletes the variables that the file doesn't list, even when the others match", async () => {
  const deleted = await sync(
    { variables: { PACKAGE_REGISTRY: "https://registry.npmjs.org" } },
    {
      ...variableRouteMap({
        PACKAGE_REGISTRY: "https://registry.npmjs.org",
        SITE_URL: "https://example.test",
      }),
      [`DELETE ${variablesPath}/SITE_URL`]: { status: 204 },
    },
  );
  expect(changeList(deleted.requestList)).toEqual([
    `DELETE ${variablesPath}/SITE_URL`,
  ]);
  const emptied = await sync(
    { variables: {} },
    {
      ...variableRouteMap({ BOT_CLIENT_ID: "client", SITE_URL: "value" }),
      [`DELETE ${variablesPath}/SITE_URL`]: { status: 204 },
    },
  );
  expect(changeList(emptied.requestList)).toEqual([
    `DELETE ${variablesPath}/SITE_URL`,
  ]);
  const unchanged = await sync(
    { variables: { PACKAGE_REGISTRY: "https://registry.npmjs.org" } },
    variableRouteMap({
      BOT_CLIENT_ID: "client",
      PACKAGE_REGISTRY: "https://registry.npmjs.org",
    }),
  );
  expect(changeList(unchanged.requestList)).toEqual([]);
});

test("deletes every variable of the repository when the file doesn't set variables, apart from the credentials of bots", async () => {
  const { lineList, requestList } = await sync(
    { repository: { allow_auto_merge: true } },
    {
      ...variableRouteMap({
        BOT_CLIENT_ID: "client",
        PACKAGE_REGISTRY: "https://registry.npmjs.org",
      }),
      [`DELETE ${variablesPath}/PACKAGE_REGISTRY`]: { status: 204 },
    },
    { allow_auto_merge: true },
  );
  expect(changeList(requestList)).toEqual([
    `DELETE ${variablesPath}/PACKAGE_REGISTRY`,
  ]);
  expect(lineList).toEqual([
    "change: Deleted the PACKAGE_REGISTRY variable, which .github/repository-settings.json doesn't list",
  ]);
});

test("syncs the credentials of a bot like any variable when the file lists them", async () => {
  const { requestList } = await sync(
    { variables: { BOT_CLIENT_ID: "new-client" } },
    {
      ...variableRouteMap({ BOT_CLIENT_ID: "client" }),
      [`PATCH ${variablesPath}/BOT_CLIENT_ID`]: { status: 204 },
    },
  );
  expect(changeList(requestList)).toEqual([
    `PATCH ${variablesPath}/BOT_CLIENT_ID`,
  ]);
});

test("shows the variables to delete as removed lines in the diff of a dry run", async () => {
  const { lineList, requestList } = await sync(
    { variables: { PACKAGE_REGISTRY: "https://registry.npmjs.org" } },
    variableRouteMap({
      BOT_CLIENT_ID: "client",
      SITE_URL: "https://example.test",
    }),
    {},
    true,
  );
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([
    "change: Would update the settings of owner/name from .github/repository-settings.json",
    "--- GitHub",
    "+++ .github/repository-settings.json",
    "@@ -1,5 +1,5 @@",
    " {",
    '   "variables": {',
    '-    "SITE_URL": "https://example.test"',
    '+    "PACKAGE_REGISTRY": "https://registry.npmjs.org"',
    "   }",
    " }",
  ]);
});

test("shows the variables to delete in a dry run when the file doesn't set variables", async () => {
  const { lineList, requestList } = await sync(
    { repository: { allow_auto_merge: true } },
    variableRouteMap({
      BOT_CLIENT_ID: "client",
      PACKAGE_REGISTRY: "https://registry.npmjs.org",
    }),
    { allow_auto_merge: true },
    true,
  );
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([
    "change: Would update the settings of owner/name from .github/repository-settings.json",
    "--- GitHub",
    "+++ .github/repository-settings.json",
    "@@ -1,8 +1,5 @@",
    " {",
    '   "repository": {',
    '     "allow_auto_merge": true',
    "-  },",
    '-  "variables": {',
    '-    "PACKAGE_REGISTRY": "https://registry.npmjs.org"',
    "   }",
    " }",
  ]);
});

const topicRouteMap: Record<string, FakeRoute> = {
  "PUT repos/owner/name/topics": { body: { names: [] } },
};

test("makes the topics match the file, whatever their order", async () => {
  const { lineList, requestList } = await sync(
    { topics: ["cli", "github"] },
    topicRouteMap,
    { topics: ["github", "old"] },
  );
  expect(changeList(requestList)).toEqual(["PUT repos/owner/name/topics"]);
  expect(requestList.at(-1)?.body).toEqual({ names: ["cli", "github"] });
  expect(lineList).toEqual([
    "change: Updated the topics from .github/repository-settings.json, adding cli, removing old",
  ]);
  const unchanged = await sync({ topics: ["cli", "github"] }, topicRouteMap, {
    topics: ["github", "cli"],
  });
  expect(changeList(unchanged.requestList)).toEqual([]);
});

test("removes every topic when the file doesn't set topics, unless package.json sets them", async () => {
  const { lineList, requestList } = await sync({}, topicRouteMap, {
    topics: ["cli"],
  });
  expect(requestList.at(-1)?.body).toEqual({ names: [] });
  expect(lineList).toEqual([
    "change: Updated the topics from .github/repository-settings.json, removing cli",
  ]);
  const fromPackage = await sync(
    {},
    topicRouteMap,
    { topics: ["cli"] },
    false,
    true,
  );
  expect(changeList(fromPackage.requestList)).toEqual([]);
  expect(fromPackage.lineList).toEqual([]);
});

test("shows the topics to remove in a dry run when the file doesn't set topics", async () => {
  const { lineList, requestList } = await sync(
    { repository: { allow_auto_merge: true } },
    topicRouteMap,
    { allow_auto_merge: true, topics: ["cli"] },
    true,
  );
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([
    "change: Would update the settings of owner/name from .github/repository-settings.json",
    "--- GitHub",
    "+++ .github/repository-settings.json",
    "@@ -1,8 +1,5 @@",
    " {",
    '   "repository": {',
    '     "allow_auto_merge": true',
    "-  },",
    '-  "topics": [',
    '-    "cli"',
    "-  ]",
    "+  }",
    " }",
  ]);
});

test("shows the diff of the whole file in a dry run, without applying it", async () => {
  const { lineList, requestList } = await sync(
    {
      automated_security_fixes: true,
      pages: { build_type: "workflow" },
      repository: { allow_auto_merge: true, allow_squash_merge: true },
      vulnerability_alerts: true,
      workflow_permissions: { default_workflow_permissions: "read" },
    },
    {
      "GET repos/owner/name/actions/permissions/workflow": {
        body: {
          can_approve_pull_request_reviews: false,
          default_workflow_permissions: "write",
        },
      },
      "GET repos/owner/name/automated-security-fixes": {
        body: { enabled: false, paused: false },
      },
    },
    { allow_auto_merge: false, allow_squash_merge: true, id: 1 },
    true,
  );
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([
    "change: Would update the settings of owner/name from .github/repository-settings.json",
    "--- GitHub",
    "+++ .github/repository-settings.json",
    "@@ -1,11 +1,14 @@",
    " {",
    '-  "automated_security_fixes": false,',
    '+  "automated_security_fixes": true,',
    '+  "pages": {',
    '+    "build_type": "workflow"',
    "+  },",
    '   "repository": {',
    '-    "allow_auto_merge": false,',
    '+    "allow_auto_merge": true,',
    '     "allow_squash_merge": true',
    "   },",
    '-  "vulnerability_alerts": false,',
    '+  "vulnerability_alerts": true,',
    '   "workflow_permissions": {',
    '-    "default_workflow_permissions": "write"',
    '+    "default_workflow_permissions": "read"',
    "   }",
    " }",
  ]);
});

test("reports nothing in a dry run when the settings match", async () => {
  const { lineList } = await sync(
    { repository: { allow_auto_merge: true }, vulnerability_alerts: false },
    {},
    { allow_auto_merge: true },
    true,
  );
  expect(lineList).toEqual([]);
});
