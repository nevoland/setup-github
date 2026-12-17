import { expect, test } from "vitest";

import {
  type FakeRoute,
  changeList,
  createFakeFetch,
} from "../../test/createFakeFetch.ts";
import { createRecordingReporter } from "../../test/createRecordingReporter.ts";
import { createTempDirectory } from "../../test/createTempDirectory.ts";
import { syncRepository } from "./syncRepository.ts";

const fileMap = {
  "bots/bot.json": { name: "{owner}-bot", url: "https://github.com/{owner}" },
  "repository-settings.json": { repository: { allow_auto_merge: true } },
  "rulesets/main.json": { enforcement: "active", name: "main" },
  "rulesets/reviews.json": {
    bypass_actors: [
      { actor_type: "Integration", bot: "bot", bypass_mode: "exempt" },
    ],
    enforcement: "active",
    name: "reviews",
  },
};

const botRouteMap: Record<string, FakeRoute> = {
  "GET apps/owner-bot": {
    body: { client_id: "client", id: 42, owner: { login: "owner" } },
  },
  "GET repos/owner/name/actions/secrets/BOT_PRIVATE_KEY": { body: {} },
  "GET repos/owner/name/actions/variables/BOT_CLIENT_ID": {
    body: { value: "client" },
  },
  "GET repos/owner/name/dependabot/secrets/BOT_PRIVATE_KEY": { body: {} },
};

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

test("syncs rulesets, settings and bots in order, then deletes the rulesets without a file", async () => {
  const { changed, directory, lineList, requestList } = await sync({
    "DELETE repos/owner/name/rulesets/9": { status: 204 },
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
    "PATCH repos/owner/name",
    "POST repos/owner/name/rulesets",
    "DELETE repos/owner/name/rulesets/9",
  ]);
  const botCheck = requestList.findIndex(({ path }) =>
    path.includes("BOT_CLIENT_ID"),
  );
  const reviews = requestList.findIndex(
    ({ body }) => (body as { name?: string } | undefined)?.name === "reviews",
  );
  expect(botCheck).toBeLessThan(reviews);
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
    "change: Set allow_auto_merge to true",
    `change: Created the reviews ruleset from ${directory}/rulesets/reviews.json`,
    `change: Deleted the old ruleset, which has no file in ${directory}/rulesets`,
  ]);
});

test("says so when everything already matches", async () => {
  const { changed, directory, lineList, requestList } = await sync(
    {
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
    `change: Would update the settings of owner/name from ${directory}/repository-settings.json`,
    `change: Would create the reviews ruleset from ${directory}/rulesets/reviews.json`,
    deletion,
    "info: Nothing changed: run setup-github without --dry-run to make these changes",
  ]);
  expect(lineList).toContain('+      "actor_id": 42');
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

test("names the bot that a dry run would create in the rulesets that name it", async () => {
  const notFound: FakeRoute = { body: { message: "Not Found" }, status: 404 };
  const { directory, lineList, requestList } = await sync(
    {
      "GET apps/owner-bot": notFound,
      "GET repos/owner/name/actions/variables/BOT_CLIENT_ID": notFound,
      "GET repos/owner/name/rulesets": { body: [] },
    },
    { allow_auto_merge: true },
    true,
  );
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toContain(
    `change: Would create the owner-bot GitHub App from ${directory}/bots/bot.json in the browser, and store BOT_CLIENT_ID and BOT_PRIVATE_KEY`,
  );
  expect(lineList).toContain('+      "bot": "bot",');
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
    `change: Would update ${directory}/repository-settings.json from the settings of owner/name, changing repository`,
    `change: Would update ${directory}/rulesets/main.json from the main ruleset, changing enforcement, target`,
    "info: Nothing changed: run setup-github --pull without --dry-run to make these changes",
  ]);
  expect(await run({ pull: true })).toEqual([
    `info: Syncing ${directory} with owner/name`,
    `change: Updated ${directory}/repository-settings.json from the settings of owner/name, changing repository`,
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

test("refuses to store a private key in a pull, which leaves GitHub as it is", async () => {
  await expect(
    syncRepository({
      env: { GH_TOKEN: "token" },
      privateKeyList: ["key.pem"],
      pull: true,
      repository: "owner/name",
    }),
  ).rejects.toThrow(
    "--private-key stores a private key on GitHub, which --pull leaves as it is.",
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
