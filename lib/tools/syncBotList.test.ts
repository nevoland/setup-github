import { expect, test } from "vitest";

import {
  type FakeRoute,
  changeList,
  createFakeFetch,
} from "../../test/createFakeFetch.ts";
import { createPublicKeyRouteMap } from "../../test/createPublicKeyRouteMap.ts";
import { createRecordingReporter } from "../../test/createRecordingReporter.ts";
import { createTempDirectory } from "../../test/createTempDirectory.ts";
import type { BotFile, Target } from "../types.ts";
import { createGitHub } from "./createGitHub.ts";
import { syncBotList } from "./syncBotList.ts";

const personal: Target = {
  fullName: "owner/name",
  isOrganization: false,
  owner: "owner",
};
const organization: Target = { ...personal, isOrganization: true };
const bot: BotFile = {
  manifest: { name: "{owner}-bot", url: "https://github.com/{owner}" },
  name: "bot",
  path: ".github/bots/bot.json",
};
const botApp = {
  client_id: "client",
  external_url: "https://github.com/owner",
  id: 42,
  name: "owner-bot",
  owner: { login: "owner" },
  permissions: { metadata: "read" },
  slug: "owner-bot",
};
const oldApp = {
  ...botApp,
  client_id: "old-client",
  id: 41,
  name: "owner-old",
  permissions: { contents: "write", metadata: "read" },
  slug: "owner-old",
};
const notFound: FakeRoute = { body: { message: "Not Found" }, status: 404 };
const botInstallation = {
  app_slug: "owner-bot",
  client_id: "client",
  repository_selection: "all",
};
const oldDeletion = `info: Delete the owner-old GitHub App with "Delete GitHub App" at https://github.test/organizations/owner/settings/apps/owner-old/advanced, opening in your browser. Waiting for GitHub (Ctrl+C to cancel)`;

/**
 * Returns the routes that list the variables and secrets of `scope`, such as `orgs/owner`, with the same secrets for Actions and Dependabot.
 */
function storeRouteMap(
  scope: string,
  variableMap: Record<string, string>,
  secretList: string[],
): Record<string, FakeRoute> {
  const secrets = secretList.map((name) => ({ name }));
  return {
    [`GET ${scope}/actions/secrets`]: { body: { secrets } },
    [`GET ${scope}/actions/variables`]: {
      body: {
        variables: Object.entries(variableMap).map(([name, value]) => ({
          name,
          value,
        })),
      },
    },
    [`GET ${scope}/dependabot/secrets`]: { body: { secrets } },
  };
}

async function sync(
  routeMap: Record<string, FakeRoute>,
  {
    botList = [bot],
    dryRun = false,
    openBrowser = () => undefined,
    privateKeyMap = {},
    target = organization,
  }: {
    botList?: BotFile[];
    dryRun?: boolean;
    openBrowser?: (address: string) => void;
    privateKeyMap?: Record<string, string>;
    target?: Target;
  } = {},
) {
  const { fetch, requestList } = createFakeFetch(routeMap);
  const { lineList, reporter } = createRecordingReporter();
  await syncBotList({
    dryRun,
    github: createGitHub({
      apiUrl: "https://api.test",
      fetch,
      serverUrl: "https://github.test",
      token: "token",
    }),
    interval: 0,
    openBrowser,
    privateKeyMap,
    reporter,
    repository: {},
    setup: {
      botList,
      directory: ".github",
      repositorySettings: undefined,
      rulesetList: [],
    },
    target,
  });
  return { lineList, requestList };
}

test("syncs each bot once it reaches the variables and secrets of the organization", async () => {
  const { lineList, requestList } = await sync({
    ...storeRouteMap("orgs/owner", { BOT_CLIENT_ID: "client" }, [
      "BOT_PRIVATE_KEY",
    ]),
    "GET apps/owner-bot": { body: botApp },
    "GET orgs/owner/installations": {
      body: { installations: [botInstallation] },
    },
  });
  expect(requestList[0]?.path).toBe("orgs/owner/actions/variables");
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([]);
});

test("needs the admin:org scope in an organization", async () => {
  await expect(
    sync({
      "GET orgs/owner/actions/variables": {
        body: { message: "Must have admin:org scope" },
        status: 403,
      },
    }),
  ).rejects.toThrow(
    "Syncing the bots of owner needs the admin:org scope, to manage its variables and secrets: Must have admin:org scope",
  );
});

test("deletes a GitHub App of the organization whose credentials no file goes with, along with them", async () => {
  const addressList: string[] = [];
  const routeMap = {
    ...storeRouteMap(
      "orgs/owner",
      { BOT_CLIENT_ID: "client", OLD_CLIENT_ID: "old-client" },
      ["BOT_PRIVATE_KEY", "OLD_PRIVATE_KEY"],
    ),
    "DELETE orgs/owner/actions/secrets/OLD_PRIVATE_KEY": { status: 204 },
    "DELETE orgs/owner/actions/variables/OLD_CLIENT_ID": { status: 204 },
    "DELETE orgs/owner/dependabot/secrets/OLD_PRIVATE_KEY": { status: 204 },
    "GET apps/owner-bot": { body: botApp },
    "GET apps/owner-old": () =>
      addressList.length > 0 ? notFound : { body: oldApp },
    "GET orgs/owner/installations": {
      body: {
        installations: [
          botInstallation,
          { app_slug: "owner-old", client_id: "old-client" },
        ],
      },
    },
  };
  const dryRun = await sync(routeMap, {
    dryRun: true,
    openBrowser() {
      throw new Error("The browser opened");
    },
  });
  expect(changeList(dryRun.requestList)).toEqual([]);
  expect(dryRun.lineList).toEqual([
    "change: Would delete the owner-old GitHub App in the browser, with OLD_CLIENT_ID and OLD_PRIVATE_KEY, since .github/bots has no file for them",
    "--- GitHub",
    "+++ /dev/null",
    "@@ -1,7 +0,0 @@",
    "-{",
    '-  "name": "owner-old",',
    '-  "url": "https://github.com/owner",',
    '-  "default_permissions": {',
    '-    "contents": "write"',
    "-  }",
    "-}",
  ]);
  const { lineList, requestList } = await sync(routeMap, {
    openBrowser(address) {
      addressList.push(address);
    },
  });
  expect(changeList(requestList).toSorted()).toEqual([
    "DELETE orgs/owner/actions/secrets/OLD_PRIVATE_KEY",
    "DELETE orgs/owner/actions/variables/OLD_CLIENT_ID",
    "DELETE orgs/owner/dependabot/secrets/OLD_PRIVATE_KEY",
  ]);
  expect(lineList).toEqual([
    oldDeletion,
    "change: Deleted the owner-old GitHub App, with OLD_CLIENT_ID and OLD_PRIVATE_KEY, since .github/bots has no file for them",
  ]);
});

test("only deletes the credentials of a GitHub App that another file describes", async () => {
  const routeMap = {
    ...storeRouteMap(
      "orgs/owner",
      { BOT_CLIENT_ID: "client", OLD_CLIENT_ID: "client" },
      ["BOT_PRIVATE_KEY", "OLD_PRIVATE_KEY"],
    ),
    "GET apps/owner-bot": { body: botApp },
    "GET orgs/owner/installations": {
      body: { installations: [botInstallation] },
    },
  };
  const dryRun = await sync(routeMap, { dryRun: true });
  expect(dryRun.lineList).toEqual([
    "change: Would delete OLD_CLIENT_ID and OLD_PRIVATE_KEY, since .github/bots has no file for them",
  ]);
  expect(changeList(dryRun.requestList)).toEqual([]);
  const { lineList, requestList } = await sync(routeMap);
  expect(lineList).toEqual([
    "change: Deleted OLD_CLIENT_ID and OLD_PRIVATE_KEY, since .github/bots has no file for them",
  ]);
  expect(changeList(requestList)).toHaveLength(3);
});

test("leaves the credentials that no GitHub App of the organization goes with", async () => {
  const { lineList, requestList } = await sync({
    ...storeRouteMap(
      "orgs/owner",
      {
        BOT_CLIENT_ID: "client",
        LONE_CLIENT_ID: "lone",
        OTHER_CLIENT_ID: "unknown",
        PACKAGE_REGISTRY: "https://registry.npmjs.org",
        STALE_CLIENT_ID: "stale",
      },
      ["BOT_PRIVATE_KEY", "OTHER_PRIVATE_KEY", "STALE_PRIVATE_KEY"],
    ),
    "GET apps/owner-bot": { body: botApp },
    "GET apps/owner-stale": {
      body: { ...oldApp, client_id: "recreated", slug: "owner-stale" },
    },
    "GET orgs/owner/installations": {
      body: {
        installations: [
          botInstallation,
          { app_slug: "owner-stale", client_id: "stale" },
        ],
      },
    },
  });
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([]);
});

test("only reports the credentials that no file goes with on a personal account", async () => {
  const directory = await createTempDirectory({ "key.pem": "pem" });
  const { lineList, requestList } = await sync(
    {
      ...(await createPublicKeyRouteMap("repos/owner/name")),
      ...storeRouteMap(
        "repos/owner/name",
        { BOT_CLIENT_ID: "previous", OLD_CLIENT_ID: "old-client" },
        ["BOT_PRIVATE_KEY", "OLD_PRIVATE_KEY"],
      ),
      "GET apps/owner-bot": { body: botApp },
    },
    { privateKeyMap: { bot: `${directory}/key.pem` }, target: personal },
  );
  expect(requestList.some(({ path }) => path.startsWith("orgs/"))).toBe(false);
  expect(lineList).toEqual([
    `change: Stored BOT_CLIENT_ID and BOT_PRIVATE_KEY of owner-bot: delete ${directory}/key.pem now`,
    "info: Make sure owner-bot is installed on owner/name: https://github.test/apps/owner-bot/installations/new",
    "info: .github/bots has no file for OLD_CLIENT_ID and OLD_PRIVATE_KEY: delete them, along with their GitHub App at https://github.test/settings/apps once no repository uses it",
  ]);
});

test("deletes the GitHub App whose credentials a bot held before, unless a file describes it", async () => {
  const directory = await createTempDirectory({ "key.pem": "pem" });
  const addressList: string[] = [];
  const { lineList, requestList } = await sync(
    {
      ...(await createPublicKeyRouteMap("orgs/owner")),
      ...storeRouteMap("orgs/owner", { BOT_CLIENT_ID: "old-client" }, [
        "BOT_PRIVATE_KEY",
      ]),
      "GET apps/owner-bot": { body: botApp },
      "GET apps/owner-old": () =>
        addressList.length > 0 ? notFound : { body: oldApp },
      "GET orgs/owner/installations": {
        body: {
          installations: [
            botInstallation,
            { app_slug: "owner-old", client_id: "old-client" },
          ],
        },
      },
    },
    {
      openBrowser(address) {
        addressList.push(address);
      },
      privateKeyMap: { bot: `${directory}/key.pem` },
    },
  );
  expect(changeList(requestList).toSorted()).toEqual([
    "PATCH orgs/owner/actions/variables/BOT_CLIENT_ID",
    "PUT orgs/owner/actions/secrets/BOT_PRIVATE_KEY",
    "PUT orgs/owner/dependabot/secrets/BOT_PRIVATE_KEY",
  ]);
  expect(lineList).toEqual([
    `change: Stored BOT_CLIENT_ID and BOT_PRIVATE_KEY of owner-bot: delete ${directory}/key.pem now`,
    oldDeletion,
    "change: Deleted the owner-old GitHub App, whose credentials BOT_CLIENT_ID and BOT_PRIVATE_KEY held, since no file of .github/bots describes it",
  ]);
});

test("replaces the GitHub App of a renamed bot in a dry run, and keeps the one of a bot to create again", async () => {
  const routeMap = {
    ...storeRouteMap("orgs/owner", { BOT_CLIENT_ID: "client" }, [
      "BOT_PRIVATE_KEY",
    ]),
    "GET apps/owner-bot": { body: { ...botApp, description: "Old" } },
    "GET orgs/owner/installations": {
      body: { installations: [botInstallation] },
    },
  };
  const renamed = await sync(routeMap, {
    botList: [{ ...bot, manifest: { ...bot.manifest, name: "{owner}-robot" } }],
    dryRun: true,
  });
  expect(
    renamed.lineList.filter((line) => line.startsWith("change: ")),
  ).toEqual([
    "change: Would create the owner-robot GitHub App from .github/bots/bot.json in the browser, and store BOT_CLIENT_ID and BOT_PRIVATE_KEY",
    "change: Would delete the owner-bot GitHub App in the browser, whose credentials BOT_CLIENT_ID and BOT_PRIVATE_KEY held, since no file of .github/bots describes it",
  ]);
  const recreated = await sync(routeMap, { dryRun: true });
  expect(
    recreated.lineList.filter((line) => line.startsWith("change: ")),
  ).toEqual([
    "change: Would recreate the owner-bot GitHub App from .github/bots/bot.json in the browser, changing description, and store BOT_CLIENT_ID and BOT_PRIVATE_KEY",
  ]);
});
