import { expect, test } from "vitest";

import { type FakeRoute, createFakeFetch } from "../../test/createFakeFetch.ts";
import { createGitHub } from "./createGitHub.ts";
import { fetchRepositorySettings } from "./fetchRepositorySettings.ts";

const target = {
  fullName: "owner/name",
  isOrganization: false,
  owner: "owner",
};

async function fetchSettings(
  routeMap: Record<string, FakeRoute>,
  sectionList: Parameters<typeof fetchRepositorySettings>[0]["sectionList"],
  listedVariableList?: string[],
) {
  const { fetch, requestList } = createFakeFetch(routeMap);
  const settings = await fetchRepositorySettings({
    github: createGitHub({
      apiUrl: "https://api.test",
      fetch,
      serverUrl: "https://github.test",
      token: "token",
    }),
    listedVariableList,
    repository: { allow_auto_merge: true, id: 1 },
    sectionList,
    target,
  });
  return { requestList, settings };
}

test("reads each section in the structure of the settings file", async () => {
  const { settings } = await fetchSettings(
    {
      "GET repos/owner/name/actions/permissions/workflow": {
        body: { default_workflow_permissions: "read" },
      },
      "GET repos/owner/name/actions/secrets": {
        body: { secrets: [], total_count: 0 },
      },
      "GET repos/owner/name/actions/variables": {
        body: {
          total_count: 1,
          variables: [{ name: "PACKAGE_REGISTRY", value: "https://test" }],
        },
      },
      "GET repos/owner/name/automated-security-fixes": {
        body: { enabled: true, paused: true },
      },
      "GET repos/owner/name/pages": { body: { build_type: "workflow" } },
      "GET repos/owner/name/vulnerability-alerts": { status: 204 },
    },
    [
      "repository",
      "workflow_permissions",
      "vulnerability_alerts",
      "automated_security_fixes",
      "pages",
      "variables",
    ],
  );
  expect(Object.keys(settings)).toEqual([
    "repository",
    "workflow_permissions",
    "vulnerability_alerts",
    "automated_security_fixes",
    "pages",
    "variables",
  ]);
  expect(settings).toEqual({
    automated_security_fixes: true,
    pages: { build_type: "workflow" },
    repository: { allow_auto_merge: true, id: 1 },
    variables: { PACKAGE_REGISTRY: "https://test" },
    vulnerability_alerts: true,
    workflow_permissions: { default_workflow_permissions: "read" },
  });
});

test("leaves out GitHub Pages when off, and reads only the requested sections", async () => {
  const { requestList, settings } = await fetchSettings({}, [
    "automated_security_fixes",
    "pages",
    "vulnerability_alerts",
  ]);
  expect(settings).toEqual({
    automated_security_fixes: false,
    vulnerability_alerts: false,
  });
  expect(requestList.map(({ path }) => path)).toEqual([
    "repos/owner/name/automated-security-fixes",
    "repos/owner/name/pages",
    "repos/owner/name/vulnerability-alerts",
  ]);
});

test("leaves out of the variables the credentials of bots that the file doesn't list", async () => {
  const { settings } = await fetchSettings(
    {
      "GET repos/owner/name/actions/secrets": {
        body: {
          secrets: [
            { name: "BOT_PRIVATE_KEY" },
            { name: "NPM_TOKEN" },
            { name: "RELEASE_BOT_PRIVATE_KEY" },
          ],
          total_count: 3,
        },
      },
      "GET repos/owner/name/actions/variables": {
        body: {
          total_count: 4,
          variables: [
            { name: "BOT_CLIENT_ID", value: "client" },
            { name: "OAUTH_CLIENT_ID", value: "oauth" },
            { name: "PACKAGE_REGISTRY", value: "https://test" },
            { name: "RELEASE_BOT_CLIENT_ID", value: "release-client" },
          ],
        },
      },
    },
    ["variables"],
    ["RELEASE_BOT_CLIENT_ID"],
  );
  expect(settings).toEqual({
    variables: {
      OAUTH_CLIENT_ID: "oauth",
      PACKAGE_REGISTRY: "https://test",
      RELEASE_BOT_CLIENT_ID: "release-client",
    },
  });
});
