import { expect, test } from "vitest";

import {
  type FakeRoute,
  changeList,
  createFakeFetch,
} from "../../test/createFakeFetch.ts";
import { createRecordingReporter } from "../../test/createRecordingReporter.ts";
import type { RepositorySettings } from "../types.ts";
import { createGitHub } from "./createGitHub.ts";
import { syncRepositorySettings } from "./syncRepositorySettings.ts";

const target = {
  fullName: "owner/name",
  isOrganization: false,
  owner: "owner",
};

async function sync(
  settings: RepositorySettings,
  routeMap: Record<string, FakeRoute>,
  current: Record<string, unknown> = {},
  dryRun = false,
) {
  const { fetch, requestList } = createFakeFetch(routeMap);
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
  expect(requestList[0]?.body).toEqual({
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
  expect(applied.requestList[1]?.body).toEqual({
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

test("creates the missing variables and updates those that differ, leaving the others", async () => {
  const variablesPath = "repos/owner/name/actions/variables";
  const { lineList, requestList } = await sync(
    {
      variables: {
        PACKAGE_REGISTRY: "https://registry.npmjs.org",
        SITE_URL: "https://example.test",
        UNCHANGED: "value",
      },
    },
    {
      [`GET ${variablesPath}`]: {
        body: {
          total_count: 3,
          variables: [
            { name: "BOT_CLIENT_ID", value: "client" },
            { name: "PACKAGE_REGISTRY", value: "https://npm.pkg.github.com" },
            { name: "UNCHANGED", value: "value" },
          ],
        },
      },
      [`PATCH ${variablesPath}/PACKAGE_REGISTRY`]: { status: 204 },
      [`POST ${variablesPath}`]: { status: 201 },
    },
  );
  expect(changeList(requestList)).toEqual([
    `PATCH ${variablesPath}/PACKAGE_REGISTRY`,
    `POST ${variablesPath}`,
  ]);
  expect(requestList.slice(1).map(({ body }) => body)).toEqual([
    { name: "PACKAGE_REGISTRY", value: "https://registry.npmjs.org" },
    { name: "SITE_URL", value: "https://example.test" },
  ]);
  expect(lineList).toEqual([
    'change: Set the PACKAGE_REGISTRY variable to "https://registry.npmjs.org"',
    'change: Created the SITE_URL variable, set to "https://example.test"',
  ]);
});

test("shows only the variables that the file lists in the diff of a dry run", async () => {
  const { lineList, requestList } = await sync(
    { variables: { PACKAGE_REGISTRY: "https://registry.npmjs.org" } },
    {
      "GET repos/owner/name/actions/variables": {
        body: {
          total_count: 1,
          variables: [{ name: "BOT_CLIENT_ID", value: "client" }],
        },
      },
    },
    {},
    true,
  );
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([
    "change: Would update the settings of owner/name from .github/repository-settings.json",
    "--- GitHub",
    "+++ .github/repository-settings.json",
    "@@ -1,3 +1,5 @@",
    " {",
    '-  "variables": {}',
    '+  "variables": {',
    '+    "PACKAGE_REGISTRY": "https://registry.npmjs.org"',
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
