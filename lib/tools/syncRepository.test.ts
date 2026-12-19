import { expect, test } from "vitest";

import {
  type FakeRoute,
  changeList,
  createFakeFetch,
} from "../../test/createFakeFetch.ts";
import { createRecordingReporter } from "../../test/createRecordingReporter.ts";
import { createTempDirectory } from "../../test/createTempDirectory.ts";
import { createVariableRouteMap } from "../../test/createVariableRouteMap.ts";
import { syncRepository } from "./syncRepository.ts";

const fileMap = {
  // Only --bots reads the bot files, so this invalid one stops nothing else
  "bots/bot.json": {},
  "repository-settings.json": { repository: { allow_auto_merge: true } },
  "rulesets/main.json": { enforcement: "active", name: "main" },
  "rulesets/reviews.json": {
    bypass_actors: [
      {
        actor_slug: "{owner}-bot",
        actor_type: "Integration",
        bypass_mode: "exempt",
      },
    ],
    enforcement: "active",
    name: "reviews",
  },
};

const appRoute: FakeRoute = {
  body: {
    client_id: "client",
    external_url: "https://github.com/owner",
    id: 42,
    name: "owner-bot",
    owner: { login: "owner" },
    slug: "owner-bot",
  },
};

const botRouteMap: Record<string, FakeRoute> = {
  "GET apps/owner-bot": appRoute,
};

function repositoryRoute(type = "User"): FakeRoute {
  return {
    body: {
      full_name: "owner/name",
      owner: { login: "owner", type },
      permissions: { admin: true },
    },
  };
}

async function sync(
  routeMap: Record<string, FakeRoute>,
  repository: Record<string, unknown> = {},
  dryRun = false,
) {
  const directory = await createTempDirectory(fileMap);
  const { fetch, requestList } = createFakeFetch({
    "GET repos/owner/name": {
      body: {
        full_name: "owner/name",
        owner: { login: "owner", type: "User" },
        permissions: { admin: true },
        ...repository,
      },
    },
    ...botRouteMap,
    ...createVariableRouteMap(),
    "GET repos/owner/name/branches": { body: [] },
    ...routeMap,
  });
  const { lineList, reporter } = createRecordingReporter();
  const changed = await syncRepository({
    directory,
    dryRun,
    env: { GH_TOKEN: "token" },
    fetch,
    reporter,
    repository: "owner/name",
  });
  return { changed, directory, lineList, requestList };
}

test("syncs rulesets and settings in order, then deletes the rulesets without a file and the classic branch protection rules", async () => {
  const { changed, directory, lineList, requestList } = await sync({
    "DELETE repos/owner/name/branches/main/protection": { status: 204 },
    "DELETE repos/owner/name/rulesets/9": { status: 204 },
    "GET repos/owner/name/branches": { body: [{ name: "main" }] },
    "GET repos/owner/name/branches/main/protection": {
      body: { enforce_admins: { enabled: false } },
    },
    "GET repos/owner/name/rulesets": {
      body: [{ id: 9, name: "old", source_type: "Repository" }],
    },
    "GET repos/owner/name/rulesets/9": { body: { id: 9, name: "old" } },
    "PATCH repos/owner/name": { body: {} },
    "POST repos/owner/name/rulesets": { body: {}, status: 201 },
  });
  expect(changed).toBe(true);
  expect(changeList(requestList)).toEqual([
    "POST repos/owner/name/rulesets",
    "POST repos/owner/name/rulesets",
    "PATCH repos/owner/name",
    "DELETE repos/owner/name/rulesets/9",
    "DELETE repos/owner/name/branches/main/protection",
  ]);
  const appLookup = requestList.findIndex(
    ({ path }) => path === "apps/owner-bot",
  );
  const reviews = requestList.findIndex(
    ({ body }) => (body as { name?: string } | undefined)?.name === "reviews",
  );
  expect(appLookup).toBeLessThan(
    requestList.findIndex(({ method }) => method !== "GET"),
  );
  expect(requestList[reviews]?.body).toEqual({
    bypass_actors: [
      { actor_id: 42, actor_type: "Integration", bypass_mode: "exempt" },
    ],
    enforcement: "active",
    name: "reviews",
  });
  expect(lineList).toEqual([
    `info: Syncing owner/name with ${directory}`,
    `change: Created the main ruleset from ${directory}/rulesets/main.json`,
    `change: Created the reviews ruleset from ${directory}/rulesets/reviews.json`,
    "change: Set allow_auto_merge to true",
    `change: Deleted the old ruleset, which has no file in ${directory}/rulesets`,
    "change: Deleted the classic branch protection rule of the main branch, which ruleset files can't describe",
  ]);
});

test("sets the description and topics from the package.json next to the folder, after the settings and before the deletions", async () => {
  const root = await createTempDirectory({
    ".github/repository-settings.json": {
      repository: { allow_auto_merge: true },
    },
    "package.json": {
      description: "Package",
      keywords: ["github", "State machine"],
      name: "package",
    },
  });
  const directory = `${root}/.github`;
  const { fetch, requestList } = createFakeFetch({
    "DELETE repos/owner/name/rulesets/9": { status: 204 },
    "GET repos/owner/name": {
      body: {
        description: "Old",
        full_name: "owner/name",
        owner: { login: "owner", type: "User" },
        permissions: { admin: true },
        topics: ["github", "old"],
      },
    },
    ...createVariableRouteMap(),
    "GET repos/owner/name/branches": { body: [] },
    "GET repos/owner/name/rulesets": {
      body: [{ id: 9, name: "old", source_type: "Repository" }],
    },
    "GET repos/owner/name/rulesets/9": { body: { id: 9, name: "old" } },
    "PATCH repos/owner/name": { body: {} },
    "PUT repos/owner/name/topics": { body: { names: [] } },
  });
  const { lineList, reporter } = createRecordingReporter();
  await syncRepository({
    directory,
    env: { GH_TOKEN: "token" },
    fetch,
    reporter,
    repository: "owner/name",
  });
  expect(changeList(requestList)).toEqual([
    "PATCH repos/owner/name",
    "PATCH repos/owner/name",
    "PUT repos/owner/name/topics",
    "DELETE repos/owner/name/rulesets/9",
  ]);
  expect(
    requestList.filter(({ method }) => method === "PATCH").at(-1)?.body,
  ).toEqual({ description: "Package" });
  expect(requestList.find(({ method }) => method === "PUT")?.body).toEqual({
    names: ["github", "state-machine"],
  });
  expect(lineList).toEqual([
    `info: Syncing owner/name with ${directory}`,
    "change: Set allow_auto_merge to true",
    `change: Set the description to "Package" from ${root}/package.json`,
    `change: Updated the topics from ${root}/package.json, adding state-machine, removing old`,
    `change: Deleted the old ruleset, which has no file in ${directory}/rulesets`,
  ]);
});

test("sets the description and topics from repository-settings.json without a package.json", async () => {
  const directory = await createTempDirectory({
    "repository-settings.json": {
      repository: { description: "Tool" },
      topics: ["cli"],
    },
  });
  const { fetch, requestList } = createFakeFetch({
    "GET repos/owner/name": {
      body: {
        description: "Old",
        full_name: "owner/name",
        owner: { login: "owner", type: "User" },
        permissions: { admin: true },
        topics: ["old"],
      },
    },
    ...createVariableRouteMap(),
    "GET repos/owner/name/branches": { body: [] },
    "GET repos/owner/name/rulesets": { body: [] },
    "PATCH repos/owner/name": { body: {} },
    "PUT repos/owner/name/topics": { body: { names: [] } },
  });
  const { lineList, reporter } = createRecordingReporter();
  await syncRepository({
    directory,
    env: { GH_TOKEN: "token" },
    fetch,
    reporter,
    repository: "owner/name",
  });
  expect(changeList(requestList)).toEqual([
    "PATCH repos/owner/name",
    "PUT repos/owner/name/topics",
  ]);
  expect(lineList).toEqual([
    `info: Syncing owner/name with ${directory}`,
    'change: Set description to "Tool"',
    `change: Updated the topics from ${directory}/repository-settings.json, adding cli, removing old`,
  ]);
});

test("shows in a dry run that the topics go away when package.json has no keywords", async () => {
  const root = await createTempDirectory({
    ".github/rulesets/main.json": { name: "main" },
    "package.json": { name: "package" },
  });
  const directory = `${root}/.github`;
  const { fetch, requestList } = createFakeFetch({
    "GET repos/owner/name": {
      body: {
        full_name: "owner/name",
        owner: { login: "owner", type: "User" },
        permissions: { admin: true },
        topics: ["cli"],
      },
    },
    "GET repos/owner/name/branches": { body: [] },
    "GET repos/owner/name/rulesets": {
      body: [{ id: 1, name: "main", source_type: "Repository" }],
    },
    "GET repos/owner/name/rulesets/1": { body: { id: 1, name: "main" } },
  });
  const { lineList, reporter } = createRecordingReporter();
  const changed = await syncRepository({
    directory,
    dryRun: true,
    env: { GH_TOKEN: "token" },
    fetch,
    reporter,
    repository: "owner/name",
  });
  expect(changed).toBe(true);
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([
    `info: Comparing owner/name with ${directory} (dry run: nothing changes)`,
    `change: Would update the topics of owner/name from ${root}/package.json`,
    "--- GitHub",
    `+++ ${root}/package.json`,
    "@@ -1,5 +1,1 @@",
    "-{",
    '-  "keywords": [',
    '-    "cli"',
    "-  ]",
    "-}",
    "+{}",
    "info: Nothing changed: run setup-github without --dry-run to make these changes",
  ]);
});

test("stops before any change when a ruleset names a GitHub App that can't be found", async () => {
  const directory = await createTempDirectory(fileMap);
  const { fetch, requestList } = createFakeFetch({
    "GET repos/owner/name": repositoryRoute(),
  });
  await expect(
    syncRepository({
      directory,
      env: { GH_TOKEN: "token" },
      fetch,
      reporter: createRecordingReporter().reporter,
      repository: "owner/name",
    }),
  ).rejects.toThrow(
    `${directory}/rulesets/reviews.json names the owner-bot GitHub App, which doesn't exist, or which this account can't see: create it with setup-github --bots, or run setup-github as an owner of owner.`,
  );
  expect(changeList(requestList)).toEqual([]);
});

test("says so when everything already matches", async () => {
  const { changed, directory, lineList, requestList } = await sync(
    {
      // Protected by the rulesets only
      "GET repos/owner/name/branches": { body: [{ name: "main" }] },
      "GET repos/owner/name/branches/main/protection": {
        body: { message: "Branch not protected" },
        status: 404,
      },
      "GET repos/owner/name/rulesets": {
        body: [
          { id: 1, name: "main", source_type: "Repository" },
          { id: 2, name: "reviews", source_type: "Repository" },
        ],
      },
      "GET repos/owner/name/rulesets/1": {
        body: { enforcement: "active", id: 1, name: "main" },
      },
      "GET repos/owner/name/rulesets/2": {
        body: {
          bypass_actors: [
            { actor_id: 42, actor_type: "Integration", bypass_mode: "exempt" },
          ],
          enforcement: "active",
          id: 2,
          name: "reviews",
        },
      },
    },
    { allow_auto_merge: true },
  );
  expect(changed).toBe(false);
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([
    `info: Syncing owner/name with ${directory}`,
    `info: Everything already matches ${directory}`,
  ]);
});

test("needs admin access to the repository", async () => {
  await expect(sync({}, { permissions: { admin: false } })).rejects.toThrow(
    "Syncing owner/name needs admin access to it.",
  );
});

test("shows what a dry run would change, with GET requests only", async () => {
  const { changed, directory, lineList, requestList } = await sync(
    {
      "GET repos/owner/name/branches": { body: [{ name: "main" }] },
      "GET repos/owner/name/branches/main/protection": {
        body: {
          enforce_admins: { enabled: false, url: "https://api.test" },
          url: "https://api.test",
        },
      },
      "GET repos/owner/name/rulesets": {
        body: [{ id: 9, name: "old", source_type: "Repository" }],
      },
      "GET repos/owner/name/rulesets/9": {
        body: {
          _links: {},
          enforcement: "active",
          id: 9,
          name: "old",
          rules: [{ type: "deletion" }],
          source_type: "Repository",
        },
      },
    },
    {},
    true,
  );
  expect(changed).toBe(true);
  expect(changeList(requestList)).toEqual([]);
  const deletion = `change: Would delete the old ruleset, which has no file in ${directory}/rulesets`;
  expect(lineList.filter((line) => /^(change|info): /.test(line))).toEqual([
    `info: Comparing owner/name with ${directory} (dry run: nothing changes)`,
    `change: Would create the main ruleset from ${directory}/rulesets/main.json`,
    `change: Would create the reviews ruleset from ${directory}/rulesets/reviews.json`,
    `change: Would update the settings of owner/name from ${directory}/repository-settings.json`,
    deletion,
    "change: Would delete the classic branch protection rule of the main branch, which ruleset files can't describe",
    "info: Nothing changed: run setup-github without --dry-run to make these changes",
  ]);
  expect(lineList).toContain('+      "actor_id": 42,');
  const index = lineList.indexOf(deletion);
  expect(lineList.slice(index + 1, index + 13)).toEqual([
    "--- GitHub",
    "+++ /dev/null",
    "@@ -1,9 +0,0 @@",
    "-{",
    '-  "name": "old",',
    '-  "enforcement": "active",',
    '-  "rules": [',
    "-    {",
    '-      "type": "deletion"',
    "-    }",
    "-  ]",
    "-}",
  ]);
});

test("pulls the files from GitHub, after which a run finds nothing to change", async () => {
  const directory = await createTempDirectory(fileMap);
  const { fetch, requestList } = createFakeFetch({
    "GET repos/owner/name": {
      body: {
        allow_auto_merge: false,
        full_name: "owner/name",
        owner: { login: "owner", type: "User" },
        permissions: { admin: true },
      },
    },
    ...botRouteMap,
    // A variable that the settings file doesn't list yet
    ...createVariableRouteMap({
      PACKAGE_REGISTRY: "https://registry.npmjs.org",
    }),
    "GET repos/owner/name/branches": { body: [] },
    "GET repos/owner/name/rulesets": {
      body: [
        { id: 1, name: "main", source_type: "Repository" },
        { id: 2, name: "reviews", source_type: "Repository" },
      ],
    },
    "GET repos/owner/name/rulesets/1": {
      body: { enforcement: "disabled", id: 1, name: "main", target: "branch" },
    },
    "GET repos/owner/name/rulesets/2": {
      body: {
        bypass_actors: [
          { actor_id: 42, actor_type: "Integration", bypass_mode: "exempt" },
        ],
        enforcement: "active",
        id: 2,
        name: "reviews",
      },
    },
  });
  async function run(options: { dryRun?: boolean; pull?: boolean }) {
    const { lineList, reporter } = createRecordingReporter();
    await syncRepository({
      directory,
      env: { GH_TOKEN: "token" },
      fetch,
      reporter,
      repository: "owner/name",
      ...options,
    });
    return lineList.filter((line) => /^(change|info): /.test(line));
  }
  expect(await run({ dryRun: true, pull: true })).toEqual([
    `info: Comparing ${directory} with owner/name (dry run: nothing changes)`,
    `change: Would update ${directory}/repository-settings.json from the settings of owner/name, changing repository, variables`,
    `change: Would update ${directory}/rulesets/main.json from the main ruleset, changing enforcement, target`,
    "info: Nothing changed: run setup-github --pull without --dry-run to make these changes",
  ]);
  expect(await run({ pull: true })).toEqual([
    `info: Syncing ${directory} with owner/name`,
    `change: Updated ${directory}/repository-settings.json from the settings of owner/name, changing repository, variables`,
    `change: Updated ${directory}/rulesets/main.json from the main ruleset, changing enforcement, target`,
  ]);
  expect(await run({ dryRun: true })).toEqual([
    `info: Comparing owner/name with ${directory} (dry run: nothing changes)`,
    `info: Everything already matches ${directory}`,
  ]);
  expect(await run({ pull: true })).toEqual([
    `info: Syncing ${directory} with owner/name`,
    "info: Everything already matches owner/name",
  ]);
  expect(changeList(requestList)).toEqual([]);
});

test("syncs only the bots with --bots", async () => {
  const directory = await createTempDirectory({
    "bots/bot.json": { name: "{owner}-bot", url: "https://github.com/{owner}" },
    "rulesets/main.json": "{",
  });
  const { fetch, requestList } = createFakeFetch({
    "GET repos/owner/name": repositoryRoute(),
    "GET repos/owner/name/actions/secrets": {
      body: { secrets: [{ name: "BOT_PRIVATE_KEY" }] },
    },
    "GET repos/owner/name/actions/variables": {
      body: { variables: [{ name: "BOT_CLIENT_ID", value: "client" }] },
    },
    "GET repos/owner/name/dependabot/secrets": {
      body: { secrets: [{ name: "BOT_PRIVATE_KEY" }] },
    },
    ...botRouteMap,
  });
  const { lineList, reporter } = createRecordingReporter();
  const changed = await syncRepository({
    bots: true,
    directory,
    env: { GH_TOKEN: "token" },
    fetch,
    reporter,
    repository: "owner/name",
  });
  expect(changed).toBe(false);
  expect(requestList.some(({ path }) => path.includes("rulesets"))).toBe(false);
  expect(lineList).toEqual([
    `info: Syncing the bots of owner/name with ${directory}/bots`,
    `info: Everything already matches ${directory}/bots`,
  ]);
});

test("shows what --bots would change in a dry run", async () => {
  const directory = await createTempDirectory({
    "bots/bot.json": { name: "{owner}-bot", url: "https://github.com/{owner}" },
  });
  const emptyList: FakeRoute = { body: { secrets: [], variables: [] } };
  const { fetch, requestList } = createFakeFetch({
    "GET orgs/owner/actions/secrets": emptyList,
    "GET orgs/owner/actions/variables": emptyList,
    "GET orgs/owner/dependabot/secrets": emptyList,
    "GET repos/owner/name": repositoryRoute("Organization"),
  });
  const { lineList, reporter } = createRecordingReporter();
  const changed = await syncRepository({
    bots: true,
    directory,
    dryRun: true,
    env: { GH_TOKEN: "token" },
    fetch,
    reporter,
    repository: "owner/name",
  });
  expect(changed).toBe(true);
  expect(changeList(requestList)).toEqual([]);
  expect(lineList.filter((line) => /^(change|info): /.test(line))).toEqual([
    `info: Comparing the bots of owner with ${directory}/bots (dry run: nothing changes)`,
    `change: Would create the owner-bot GitHub App from ${directory}/bots/bot.json in the browser, and store BOT_CLIENT_ID and BOT_PRIVATE_KEY`,
    "info: Nothing changed: run setup-github --bots without --dry-run to make these changes",
  ]);
});

test("refuses --bots with --pull, and a private key without --bots", async () => {
  await expect(
    syncRepository({
      bots: true,
      env: { GH_TOKEN: "token" },
      pull: true,
      repository: "owner/name",
    }),
  ).rejects.toThrow(
    "--pull never writes bot files, so it doesn't go with --bots.",
  );
  await Promise.all(
    [false, true].map((pull) =>
      expect(
        syncRepository({
          env: { GH_TOKEN: "token" },
          privateKeyList: ["key.pem"],
          pull,
          repository: "owner/name",
        }),
      ).rejects.toThrow(
        "--private-key stores the private key of a bot, which only --bots syncs.",
      ),
    ),
  );
});

test("needs admin access to the repository to pull", async () => {
  const directory = await createTempDirectory({});
  const { fetch } = createFakeFetch({
    "GET repos/owner/name": {
      body: {
        full_name: "owner/name",
        owner: { login: "owner", type: "User" },
        permissions: { admin: false },
      },
    },
  });
  await expect(
    syncRepository({
      directory,
      env: { GH_TOKEN: "token" },
      fetch,
      pull: true,
      reporter: createRecordingReporter().reporter,
      repository: "owner/name",
    }),
  ).rejects.toThrow(
    "Reading the setup of owner/name needs admin access to it.",
  );
});
