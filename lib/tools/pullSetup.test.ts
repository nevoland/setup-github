import { readFile, readdir } from "node:fs/promises";

import { expect, test } from "vitest";

import {
  type FakeRoute,
  changeList,
  createFakeFetch,
} from "../../test/createFakeFetch.ts";
import { createRecordingReporter } from "../../test/createRecordingReporter.ts";
import { createTempDirectory } from "../../test/createTempDirectory.ts";
import { createVariableRouteMap } from "../../test/createVariableRouteMap.ts";
import type { Target } from "../types.ts";
import { createGitHub } from "./createGitHub.ts";
import { pullSetup } from "./pullSetup.ts";
import { readSetup } from "./readSetup.ts";

const LATEST_SCHEMAS =
  "https://cdn.jsdelivr.net/npm/setup-github@latest/schemas";

/**
 * Files described in an order that a literal would sort, as GitHub's rulesets would be written by hand.
 */
const fileMap = {
  "repository-settings.json": { repository: { allow_auto_merge: true } },
  "rulesets/main.json":
    '{"$schema":"ruleset.json","name":"main","enforcement":"active","rules":[{"type":"deletion"},{"type":"creation"}]}',
  "rulesets/old.json": { name: "old" },
  "rulesets/tags.json":
    '{"name":"tags","target":"tag","enforcement":"active","bypass_actors":[{"actor_slug":"{owner}-bot","actor_type":"Integration","bypass_mode":"always"}]}',
};

const personal: Target = {
  fullName: "owner/name",
  isOrganization: false,
  owner: "owner",
};

const routeMap: Record<string, FakeRoute> = {
  "GET apps/owner-bot": {
    body: { client_id: "client", id: 42, owner: { login: "owner" } },
  },
  "GET repos/owner/name/rulesets": {
    body: [
      { id: 1, name: "main", source_type: "Repository" },
      { id: 2, name: "tags", source_type: "Repository" },
      { id: 3, name: "Release branches", source_type: "Repository" },
    ],
  },
  "GET repos/owner/name/rulesets/1": {
    body: {
      _links: {},
      enforcement: "active",
      id: 1,
      name: "main",
      rules: [
        { type: "creation" },
        { type: "non_fast_forward" },
        { type: "deletion" },
      ],
      target: "branch",
    },
  },
  "GET repos/owner/name/rulesets/2": {
    body: {
      bypass_actors: [
        { actor_id: 42, actor_type: "Integration", bypass_mode: "always" },
      ],
      enforcement: "active",
      id: 2,
      name: "tags",
      target: "tag",
    },
  },
  "GET repos/owner/name/rulesets/3": {
    body: {
      bypass_actors: [
        { actor_id: 42, actor_type: "Integration", bypass_mode: "always" },
      ],
      enforcement: "active",
      id: 3,
      name: "Release branches",
      target: "branch",
    },
  },
};

/**
 * Pulls the files of `directory` from GitHub, answered from `routes`, where the repository has no variables unless `routes` lists some.
 */
async function pull(
  directory: string,
  routes: Record<string, FakeRoute>,
  {
    dryRun = false,
    repository = { allow_auto_merge: true },
    target = personal,
  }: {
    dryRun?: boolean;
    repository?: Record<string, unknown>;
    target?: Target;
  } = {},
) {
  const { fetch, requestList } = createFakeFetch({
    ...createVariableRouteMap(),
    "GET repos/owner/name/branches": { body: [] },
    ...routes,
  });
  const { lineList, reporter } = createRecordingReporter();
  await pullSetup({
    dryRun,
    github: createGitHub({
      apiUrl: "https://api.test",
      fetch,
      readOnly: true,
      serverUrl: "https://github.test",
      token: "token",
    }),
    reporter,
    repository,
    setup: await readSetup(directory),
    target,
  });
  return { lineList, requestList };
}

async function readJson(path: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
}

test("writes each ruleset to the file that describes it or to a new one, and deletes the files of the others", async () => {
  const directory = await createTempDirectory(fileMap);
  const { lineList, requestList } = await pull(directory, routeMap);
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([
    `change: Updated ${directory}/rulesets/main.json from the main ruleset, changing rules, target`,
    `change: Deleted ${directory}/rulesets/old.json, since owner/name has no old ruleset`,
    `change: Created ${directory}/rulesets/release-branches.json from the Release branches ruleset`,
  ]);
  expect(await readdir(`${directory}/rulesets`)).toEqual([
    "main.json",
    "release-branches.json",
    "tags.json",
  ]);
  const main = await readJson(`${directory}/rulesets/main.json`);
  expect(Object.keys(main)).toEqual([
    "$schema",
    "name",
    "enforcement",
    "rules",
    "target",
  ]);
  expect(main).toEqual({
    $schema: "ruleset.json",
    enforcement: "active",
    name: "main",
    rules: [
      { type: "deletion" },
      { type: "creation" },
      { type: "non_fast_forward" },
    ],
    target: "branch",
  });
  const release = await readJson(`${directory}/rulesets/release-branches.json`);
  expect(Object.keys(release)).toEqual([
    "$schema",
    "name",
    "target",
    "enforcement",
    "bypass_actors",
  ]);
  expect(release).toEqual({
    $schema: `${LATEST_SCHEMAS}/ruleset.json`,
    bypass_actors: [
      {
        actor_slug: "{owner}-bot",
        actor_type: "Integration",
        bypass_mode: "always",
      },
    ],
    enforcement: "active",
    name: "Release branches",
    target: "branch",
  });
  expect(await readFile(`${directory}/rulesets/tags.json`, "utf8")).toBe(
    fileMap["rulesets/tags.json"],
  );
  expect(await pull(directory, routeMap)).toMatchObject({ lineList: [] });
});

test("shows what a dry run would write, with the diff from each file to GitHub, without writing", async () => {
  const directory = await createTempDirectory(fileMap);
  const { lineList } = await pull(directory, routeMap, { dryRun: true });
  expect(lineList.filter((line) => line.startsWith("change: "))).toEqual([
    `change: Would update ${directory}/rulesets/main.json from the main ruleset, changing rules, target`,
    `change: Would delete ${directory}/rulesets/old.json, since owner/name has no old ruleset`,
    `change: Would create ${directory}/rulesets/release-branches.json from the Release branches ruleset`,
  ]);
  expect(lineList).toEqual(
    expect.arrayContaining([
      `--- ${directory}/rulesets/main.json`,
      "+++ GitHub",
      '+      "type": "non_fast_forward"',
      '+  "target": "branch"',
      `--- ${directory}/rulesets/old.json`,
      "+++ /dev/null",
      '-  "name": "old"',
      "--- /dev/null",
      '+      "actor_slug": "{owner}-bot",',
    ]),
  );
  expect(await readdir(`${directory}/rulesets`)).toEqual([
    "main.json",
    "old.json",
    "tags.json",
  ]);
  expect(await readFile(`${directory}/rulesets/main.json`, "utf8")).toBe(
    fileMap["rulesets/main.json"],
  );
});

test("warns about each classic branch protection rule, which ruleset files can't describe", async () => {
  const directory = await createTempDirectory(fileMap);
  const classicRouteMap: Record<string, FakeRoute> = {
    ...routeMap,
    "GET repos/owner/name/branches": {
      body: [{ name: "main" }, { name: "rulesets-only" }],
    },
    "GET repos/owner/name/branches/main/protection": {
      body: { enforce_admins: { enabled: false } },
    },
  };
  const warning =
    "warn: The main branch of owner/name has a classic branch protection rule, which ruleset files can't describe: setup-github without --pull deletes it, so first describe what it enforces in a ruleset file (setup-github --dry-run shows the rule)";
  const dryRun = await pull(directory, classicRouteMap, { dryRun: true });
  expect(dryRun.lineList.filter((line) => line.startsWith("warn: "))).toEqual([
    warning,
  ]);
  const { lineList, requestList } = await pull(directory, classicRouteMap);
  expect(changeList(requestList)).toEqual([]);
  expect(lineList.filter((line) => !line.startsWith("change: "))).toEqual([
    warning,
  ]);
  expect(await pull(directory, classicRouteMap)).toMatchObject({
    lineList: [warning],
  });
});

test("updates the settings that repository-settings.json sets, and no others", async () => {
  const directory = await createTempDirectory({
    "repository-settings.json":
      '{"$schema":"settings.json","vulnerability_alerts":true,"repository":{"allow_auto_merge":true},"pages":{"build_type":"workflow"}}',
  });
  const { lineList, requestList } = await pull(
    directory,
    { "GET repos/owner/name/rulesets": { body: [] } },
    { repository: { allow_auto_merge: false, allow_squash_merge: true } },
  );
  expect(lineList).toEqual([
    `change: Updated ${directory}/repository-settings.json from the settings of owner/name, changing vulnerability_alerts, repository, pages`,
  ]);
  expect(requestList.map(({ path }) => path)).toEqual([
    "repos/owner/name/rulesets",
    "repos/owner/name/branches",
    "repos/owner/name/vulnerability-alerts",
    "repos/owner/name/pages",
    "repos/owner/name/actions/variables",
    "repos/owner/name/actions/secrets",
  ]);
  const settings = await readJson(`${directory}/repository-settings.json`);
  expect(Object.keys(settings)).toEqual([
    "$schema",
    "vulnerability_alerts",
    "repository",
  ]);
  expect(settings).toEqual({
    $schema: "settings.json",
    repository: { allow_auto_merge: false },
    vulnerability_alerts: false,
  });
});

test("writes the settings of the README's example when repository-settings.json is missing", async () => {
  const directory = await createTempDirectory({});
  const { lineList } = await pull(
    directory,
    {
      "GET repos/owner/name/actions/permissions/workflow": {
        body: {
          can_approve_pull_request_reviews: false,
          default_workflow_permissions: "read",
        },
      },
      "GET repos/owner/name/actions/secrets": {
        body: { secrets: [{ name: "BOT_PRIVATE_KEY" }], total_count: 1 },
      },
      "GET repos/owner/name/actions/variables": {
        body: {
          total_count: 2,
          variables: [
            { name: "BOT_CLIENT_ID", value: "client" },
            { name: "PACKAGE_REGISTRY", value: "https://registry.npmjs.org" },
          ],
        },
      },
      "GET repos/owner/name/automated-security-fixes": {
        body: { enabled: true, paused: false },
      },
      "GET repos/owner/name/pages": {
        body: {
          build_type: "legacy",
          html_url: "https://owner.github.io/name/",
          source: { branch: "main", path: "/" },
        },
      },
      "GET repos/owner/name/rulesets": { body: [] },
      "GET repos/owner/name/vulnerability-alerts": { status: 204 },
    },
    {
      repository: {
        allow_auto_merge: true,
        allow_merge_commit: false,
        allow_rebase_merge: false,
        allow_squash_merge: true,
        delete_branch_on_merge: true,
        description: "Tool",
        full_name: "owner/name",
        topics: ["github", "cli"],
      },
    },
  );
  expect(lineList).toEqual([
    `change: Created ${directory}/repository-settings.json from the settings of owner/name`,
  ]);
  const settings = await readJson(`${directory}/repository-settings.json`);
  expect(Object.keys(settings)).toEqual([
    "$schema",
    "repository",
    "topics",
    "workflow_permissions",
    "vulnerability_alerts",
    "automated_security_fixes",
    "pages",
    "variables",
  ]);
  expect(settings).toEqual({
    $schema: `${LATEST_SCHEMAS}/repository-settings.json`,
    automated_security_fixes: true,
    pages: { build_type: "legacy", source: { branch: "main", path: "/" } },
    repository: {
      allow_auto_merge: true,
      allow_merge_commit: false,
      allow_rebase_merge: false,
      allow_squash_merge: true,
      delete_branch_on_merge: true,
      description: "Tool",
    },
    topics: ["github", "cli"],
    variables: { PACKAGE_REGISTRY: "https://registry.npmjs.org" },
    vulnerability_alerts: true,
    workflow_permissions: {
      can_approve_pull_request_reviews: false,
      default_workflow_permissions: "read",
    },
  });
  expect(Object.keys(settings.repository as object)[0]).toBe("description");
});

test("writes every variable of the repository, those of the file first, apart from the credentials of bots that it doesn't list", async () => {
  const directory = await createTempDirectory({
    "repository-settings.json":
      '{"variables":{"SITE_URL":"https://example.test","PACKAGE_REGISTRY":"https://npm.pkg.github.com","REMOVED":"value","RELEASE_BOT_CLIENT_ID":"release-client"}}',
  });
  const { lineList } = await pull(directory, {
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
        total_count: 5,
        variables: [
          { name: "BOT_CLIENT_ID", value: "client" },
          { name: "OAUTH_CLIENT_ID", value: "oauth" },
          { name: "PACKAGE_REGISTRY", value: "https://registry.npmjs.org" },
          { name: "RELEASE_BOT_CLIENT_ID", value: "release-client" },
          { name: "SITE_URL", value: "https://example.test" },
        ],
      },
    },
    "GET repos/owner/name/rulesets": { body: [] },
  });
  expect(lineList).toEqual([
    `change: Updated ${directory}/repository-settings.json from the settings of owner/name, changing variables`,
  ]);
  const settings = await readJson(`${directory}/repository-settings.json`);
  expect(Object.keys(settings.variables as object)).toEqual([
    "SITE_URL",
    "PACKAGE_REGISTRY",
    "RELEASE_BOT_CLIENT_ID",
    "OAUTH_CLIENT_ID",
  ]);
  expect(settings.variables).toEqual({
    OAUTH_CLIENT_ID: "oauth",
    PACKAGE_REGISTRY: "https://registry.npmjs.org",
    RELEASE_BOT_CLIENT_ID: "release-client",
    SITE_URL: "https://example.test",
  });
});

test("adds the variables of the repository when repository-settings.json doesn't set them, apart from the credentials of bots", async () => {
  const directory = await createTempDirectory({
    "repository-settings.json":
      '{"$schema":"settings.json","repository":{"allow_auto_merge":true}}',
  });
  const { lineList } = await pull(directory, {
    ...createVariableRouteMap(
      {
        BOT_CLIENT_ID: "client",
        PACKAGE_REGISTRY: "https://registry.npmjs.org",
      },
      ["BOT_PRIVATE_KEY"],
    ),
    "GET repos/owner/name/rulesets": { body: [] },
  });
  expect(lineList).toEqual([
    `change: Updated ${directory}/repository-settings.json from the settings of owner/name, changing variables`,
  ]);
  const settings = await readJson(`${directory}/repository-settings.json`);
  expect(Object.keys(settings)).toEqual(["$schema", "repository", "variables"]);
  expect(settings).toEqual({
    $schema: "settings.json",
    repository: { allow_auto_merge: true },
    variables: { PACKAGE_REGISTRY: "https://registry.npmjs.org" },
  });
});

test("names the file of a new ruleset after it, unless another ruleset still holds that name", async () => {
  const directory = await createTempDirectory({
    "repository-settings.json": { repository: { allow_auto_merge: true } },
    "rulesets/main.json": { name: "main" },
    "rulesets/release.json": { name: "release" },
  });
  const { lineList } = await pull(directory, {
    "GET repos/owner/name/rulesets": {
      body: [
        { id: 1, name: "main" },
        { id: 2, name: "Main" },
        { id: 3, name: "Release" },
        { id: 4, name: "🚀" },
      ],
    },
    "GET repos/owner/name/rulesets/1": { body: { id: 1, name: "main" } },
    "GET repos/owner/name/rulesets/2": { body: { id: 2, name: "Main" } },
    "GET repos/owner/name/rulesets/3": { body: { id: 3, name: "Release" } },
    "GET repos/owner/name/rulesets/4": { body: { id: 4, name: "🚀" } },
  });
  expect(lineList).toEqual([
    `change: Created ${directory}/rulesets/main-2.json from the Main ruleset`,
    `change: Updated ${directory}/rulesets/release.json from the Release ruleset, changing name`,
    `change: Created ${directory}/rulesets/ruleset.json from the 🚀 ruleset`,
  ]);
  expect(await readdir(`${directory}/rulesets`)).toEqual([
    "main-2.json",
    "main.json",
    "release.json",
    "ruleset.json",
  ]);
});

test("keeps the actor_id that a file gives a GitHub App, and names the apps that the organization installed by their slug in a new file", async () => {
  const integration = { actor_type: "Integration", bypass_mode: "always" };
  const main =
    '{"name":"main","bypass_actors":[{"actor_id":42,"actor_type":"Integration","bypass_mode":"always"}]}';
  const directory = await createTempDirectory({
    "repository-settings.json": { repository: { allow_auto_merge: true } },
    "rulesets/main.json": main,
  });
  const { lineList } = await pull(
    directory,
    {
      "GET orgs/owner/installations": {
        body: { installations: [{ app_id: 42, app_slug: "owner-bot" }] },
      },
      "GET repos/owner/name/rulesets": {
        body: [
          { id: 1, name: "main" },
          { id: 2, name: "release" },
        ],
      },
      "GET repos/owner/name/rulesets/1": {
        body: {
          bypass_actors: [{ ...integration, actor_id: 42 }],
          id: 1,
          name: "main",
        },
      },
      "GET repos/owner/name/rulesets/2": {
        body: {
          bypass_actors: [
            { ...integration, actor_id: 42 },
            { ...integration, actor_id: 7 },
          ],
          id: 2,
          name: "release",
        },
      },
    },
    { target: { ...personal, isOrganization: true } },
  );
  expect(lineList).toEqual([
    `change: Created ${directory}/rulesets/release.json from the release ruleset`,
  ]);
  expect(await readFile(`${directory}/rulesets/main.json`, "utf8")).toBe(main);
  expect(await readJson(`${directory}/rulesets/release.json`)).toMatchObject({
    bypass_actors: [
      { ...integration, actor_slug: "owner-bot" },
      { ...integration, actor_id: 7 },
    ],
  });
});

test("names the GitHub Apps of a new file by their identifier when the installations of the organization can't be read", async () => {
  const directory = await createTempDirectory({
    "repository-settings.json": { repository: { allow_auto_merge: true } },
  });
  const bypassActor = {
    actor_id: 42,
    actor_type: "Integration",
    bypass_mode: "always",
  };
  await pull(
    directory,
    {
      "GET repos/owner/name/rulesets": { body: [{ id: 1, name: "release" }] },
      "GET repos/owner/name/rulesets/1": {
        body: { bypass_actors: [bypassActor], id: 1, name: "release" },
      },
    },
    { target: { ...personal, isOrganization: true } },
  );
  expect(await readJson(`${directory}/rulesets/release.json`)).toMatchObject({
    bypass_actors: [bypassActor],
  });
});

test("gives package.json the description of the repository, and makes its keywords stand for the topics, keeping those whose topic GitHub has", async () => {
  const root = await createTempDirectory({
    ".github/repository-settings.json": {
      repository: { allow_auto_merge: true },
    },
    "package.json":
      '{"name":"package","description":"Old","keywords":["State machine","cli","removed"],"license":"MIT"}',
  });
  const { lineList } = await pull(
    `${root}/.github`,
    { "GET repos/owner/name/rulesets": { body: [] } },
    {
      repository: {
        allow_auto_merge: true,
        description: "New",
        topics: ["cli", "new", "state-machine"],
      },
    },
  );
  expect(lineList).toEqual([
    `change: Updated ${root}/package.json from the description and topics of owner/name, changing description, keywords`,
  ]);
  expect(Object.entries(await readJson(`${root}/package.json`))).toEqual([
    ["name", "package"],
    ["description", "New"],
    ["keywords", ["State machine", "cli", "new"]],
    ["license", "MIT"],
  ]);
});

test("adds a description and keywords to package.json in the order of npm's documentation, only when the repository has them", async () => {
  const settings = { repository: { allow_auto_merge: true } };
  const root = await createTempDirectory({
    "described/.github/repository-settings.json": settings,
    "described/package.json":
      '{"name":"package","version":"1.0.0","license":"MIT"}',
    "plain/.github/repository-settings.json": settings,
    "plain/package.json": '{"name":"plain","license":"MIT"}',
    "unnamed/.github/repository-settings.json": settings,
    "unnamed/package.json": '{"license":"MIT"}',
  });
  const rulesetRouteMap = { "GET repos/owner/name/rulesets": { body: [] } };
  await pull(`${root}/described/.github`, rulesetRouteMap, {
    repository: {
      allow_auto_merge: true,
      description: "Package",
      topics: ["cli"],
    },
  });
  expect(
    Object.entries(await readJson(`${root}/described/package.json`)),
  ).toEqual([
    ["name", "package"],
    ["version", "1.0.0"],
    ["description", "Package"],
    ["keywords", ["cli"]],
    ["license", "MIT"],
  ]);
  await pull(`${root}/unnamed/.github`, rulesetRouteMap, {
    repository: { allow_auto_merge: true, topics: ["cli"] },
  });
  expect(
    Object.entries(await readJson(`${root}/unnamed/package.json`)),
  ).toEqual([
    ["keywords", ["cli"]],
    ["license", "MIT"],
  ]);
  const { lineList } = await pull(`${root}/plain/.github`, rulesetRouteMap, {
    repository: { allow_auto_merge: true, description: null, topics: [] },
  });
  expect(lineList).toEqual([]);
  expect(await readFile(`${root}/plain/package.json`, "utf8")).toBe(
    '{"name":"plain","license":"MIT"}',
  );
});

test("shows the diff from package.json to the description and topics of the repository in a dry run", async () => {
  const root = await createTempDirectory({
    ".github/repository-settings.json": {
      repository: { allow_auto_merge: true },
    },
    "package.json": {
      description: "Package",
      keywords: ["cli", "removed"],
      name: "package",
    },
  });
  const { lineList } = await pull(
    `${root}/.github`,
    { "GET repos/owner/name/rulesets": { body: [] } },
    { dryRun: true, repository: { allow_auto_merge: true } },
  );
  expect(lineList).toEqual([
    `change: Would update ${root}/package.json from the description and topics of owner/name, changing description, keywords`,
    `--- ${root}/package.json`,
    "+++ GitHub",
    "@@ -1,8 +1,5 @@",
    " {",
    '-  "description": "Package",',
    '-  "keywords": [',
    '-    "cli",',
    '-    "removed"',
    "-  ],",
    '+  "description": "",',
    '+  "keywords": [],',
    '   "name": "package"',
    " }",
  ]);
  expect(await readJson(`${root}/package.json`)).toEqual({
    description: "Package",
    keywords: ["cli", "removed"],
    name: "package",
  });
});

test("adds the topics of the repository to repository-settings.json without a package.json", async () => {
  const directory = await createTempDirectory({
    "repository-settings.json":
      '{"repository":{"allow_auto_merge":true,"description":"Old"}}',
  });
  const { lineList } = await pull(
    directory,
    { "GET repos/owner/name/rulesets": { body: [] } },
    {
      repository: {
        allow_auto_merge: true,
        description: "Tool",
        topics: ["cli"],
      },
    },
  );
  expect(lineList).toEqual([
    `change: Updated ${directory}/repository-settings.json from the settings of owner/name, changing repository, topics`,
  ]);
  expect(await readJson(`${directory}/repository-settings.json`)).toEqual({
    repository: { allow_auto_merge: true, description: "Tool" },
    topics: ["cli"],
  });
});

test("leaves the description and topics out of a new repository-settings.json when package.json sets them or the repository has none", async () => {
  const root = await createTempDirectory({
    "package.json": { description: "Tool", keywords: ["cli"], name: "tool" },
    "plain/.github/.gitkeep": "",
  });
  const routeMap: Record<string, FakeRoute> = {
    "GET repos/owner/name/actions/permissions/workflow": {
      body: { default_workflow_permissions: "read" },
    },
    "GET repos/owner/name/rulesets": { body: [] },
  };
  await pull(`${root}/.github`, routeMap, {
    repository: { description: "Tool", topics: ["cli"] },
  });
  await pull(`${root}/plain/.github`, routeMap, {
    repository: { description: "", topics: [] },
  });
  const packagedSettings = await readJson(
    `${root}/.github/repository-settings.json`,
  );
  const plainSettings = await readJson(
    `${root}/plain/.github/repository-settings.json`,
  );
  expect(packagedSettings.topics).toBeUndefined();
  expect(packagedSettings.repository).not.toHaveProperty("description");
  expect(plainSettings.topics).toEqual([]);
  expect(plainSettings.repository).not.toHaveProperty("description");
});
