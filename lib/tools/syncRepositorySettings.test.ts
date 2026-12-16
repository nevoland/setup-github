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
) {
  const { fetch, requestList } = createFakeFetch(routeMap);
  const { lineList, reporter } = createRecordingReporter();
  await syncRepositorySettings({
    current,
    github: createGitHub({
      apiUrl: "https://api.test",
      fetch,
      serverUrl: "https://github.test",
      token: "token",
    }),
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
