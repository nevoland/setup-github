import { expect, test } from "vitest";

import {
  type FakeRoute,
  changeList,
  createFakeFetch,
} from "../../test/createFakeFetch.ts";
import { createPublicKeyRouteMap } from "../../test/createPublicKeyRouteMap.ts";
import { createRecordingReporter } from "../../test/createRecordingReporter.ts";
import { createTempDirectory } from "../../test/createTempDirectory.ts";
import type { CredentialStore, Target } from "../types.ts";
import { createGitHub } from "./createGitHub.ts";
import { syncBot } from "./syncBot.ts";

const bot = {
  manifest: {
    default_permissions: { contents: "write" },
    name: "{owner}-bot",
    url: "https://github.com/{owner}",
  },
  name: "bot",
  path: ".github/bots/bot.json",
};
const personal: Target = {
  fullName: "owner/name",
  isOrganization: false,
  owner: "owner",
};
const organization: Target = { ...personal, isOrganization: true };
const app = {
  client_id: "client",
  description: null,
  events: [],
  external_url: "https://github.com/owner",
  id: 42,
  name: "owner-bot",
  owner: { login: "owner" },
  permissions: { contents: "write", metadata: "read" },
  slug: "owner-bot",
};
const changedApp = {
  ...app,
  description: "Old",
  permissions: { ...app.permissions, issues: "write" },
};
const notFound: FakeRoute = { body: { message: "Not Found" }, status: 404 };
const emptyStore: CredentialStore = {
  actionsSecretList: [],
  dependabotSecretList: [],
  variableMap: {},
};
const store: CredentialStore = {
  actionsSecretList: ["BOT_PRIVATE_KEY"],
  dependabotSecretList: ["BOT_PRIVATE_KEY"],
  variableMap: { BOT_CLIENT_ID: "client" },
};
const installation =
  "install it on all repositories in the page that just opened";

/**
 * Confirms the creation of the app in place of the browser: reads the local page that `createApp` opens, then sends GitHub's callback with `code`.
 */
async function confirmCreation(address: string, code = "the-code") {
  const page = await (await fetch(address)).text();
  const state = /state=([^"]+)"/.exec(page)?.[1] ?? "";
  const response = await fetch(
    `${address}/callback?code=${code}&state=${state}`,
    { redirect: "manual" },
  );
  return { response };
}

async function sync(
  routeMap: Record<string, FakeRoute>,
  {
    dryRun = false,
    openBrowser = () => undefined,
    privateKeyPath,
    store: credentialStore = emptyStore,
    target = personal,
  }: {
    dryRun?: boolean;
    openBrowser?: (address: string) => void;
    privateKeyPath?: string;
    store?: CredentialStore;
    target?: Target;
  } = {},
) {
  const { fetch, requestList } = createFakeFetch(routeMap);
  const { lineList, reporter } = createRecordingReporter();
  const replaced = await syncBot({
    bot,
    dryRun,
    github: createGitHub({
      apiUrl: "https://api.test",
      fetch,
      serverUrl: "https://github.test",
      token: "token",
    }),
    interval: 0,
    openBrowser,
    privateKeyPath,
    reporter,
    store: credentialStore,
    target,
  });
  return { lineList, replaced, requestList };
}

test("leaves an app that matches its file, once its credentials are stored", async () => {
  const { lineList, replaced, requestList } = await sync(
    { "GET apps/owner-bot": { body: app } },
    { store },
  );
  expect(replaced).toBe(false);
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([]);
});

test("tells where to install a matching app that the organization hasn't installed", async () => {
  const { lineList } = await sync(
    {
      "GET apps/owner-bot": { body: app },
      "GET orgs/owner/installations": { body: { installations: [] } },
    },
    { store, target: organization },
  );
  expect(lineList).toEqual([
    "info: Install owner-bot on all repositories: https://github.test/apps/owner-bot/installations/new",
  ]);
});

test("asks for the private key of a matching app whose credentials aren't stored", async () => {
  const routeMap = { "GET apps/owner-bot": { body: app } };
  await expect(sync(routeMap)).rejects.toThrow(
    "The owner-bot GitHub App of .github/bots/bot.json exists, but its credentials aren't stored in owner/name, as BOT_CLIENT_ID and BOT_PRIVATE_KEY. Generate a private key at https://github.test/settings/apps/owner-bot, run `setup-github --bots --private-key bot=<file>`, then delete the file.",
  );
  await expect(
    sync(routeMap, {
      store: { ...store, variableMap: { BOT_CLIENT_ID: "other" } },
      target: organization,
    }),
  ).rejects.toThrow(
    "exists, but its credentials aren't stored in the owner organization, as BOT_CLIENT_ID and BOT_PRIVATE_KEY. Generate a private key at https://github.test/organizations/owner/settings/apps/owner-bot,",
  );
  await expect(
    sync(routeMap, { store: { ...store, actionsSecretList: [] } }),
  ).rejects.toThrow("its credentials aren't stored");
  await expect(
    sync(routeMap, { store: { ...store, dependabotSecretList: [] } }),
  ).rejects.toThrow("its credentials aren't stored");
});

test("stores a given private key", async () => {
  const directory = await createTempDirectory({ "key.pem": "pem" });
  const { lineList, replaced, requestList } = await sync(
    {
      ...(await createPublicKeyRouteMap("repos/owner/name")),
      "GET apps/owner-bot": { body: app },
    },
    { privateKeyPath: `${directory}/key.pem` },
  );
  expect(replaced).toBe(true);
  expect(changeList(requestList)).toHaveLength(3);
  expect(lineList).toEqual([
    `change: Stored BOT_CLIENT_ID and BOT_PRIVATE_KEY of owner-bot: delete ${directory}/key.pem now`,
    "info: Make sure owner-bot is installed on owner/name: https://github.test/apps/owner-bot/installations/new",
  ]);
});

test("stores a given private key in the organization", async () => {
  const directory = await createTempDirectory({ "key.pem": "pem" });
  const { lineList, requestList } = await sync(
    {
      ...(await createPublicKeyRouteMap("orgs/owner")),
      "GET apps/owner-bot": { body: app },
      "GET orgs/owner/installations": {
        body: {
          installations: [{ client_id: "client", repository_selection: "all" }],
        },
      },
    },
    { privateKeyPath: `${directory}/key.pem`, target: organization },
  );
  expect(changeList(requestList).toSorted()).toEqual([
    "PATCH orgs/owner/actions/variables/BOT_CLIENT_ID",
    "PUT orgs/owner/actions/secrets/BOT_PRIVATE_KEY",
    "PUT orgs/owner/dependabot/secrets/BOT_PRIVATE_KEY",
  ]);
  expect(lineList).toEqual([
    `change: Stored BOT_CLIENT_ID and BOT_PRIVATE_KEY of owner-bot: delete ${directory}/key.pem now`,
  ]);
});

test("refuses a private key without an app that matches its file", async () => {
  await expect(sync({}, { privateKeyPath: "key.pem" })).rejects.toThrow(
    "No owner-bot GitHub App found: run setup-github --bots without --private-key to create it from .github/bots/bot.json.",
  );
  await expect(
    sync(
      { "GET apps/owner-bot": { body: changedApp } },
      { privateKeyPath: "key.pem" },
    ),
  ).rejects.toThrow(
    "The owner-bot GitHub App differs from .github/bots/bot.json, so setup-github --bots creates it again, with a new private key: run it without --private-key.",
  );
});

test("creates a missing app from its manifest in the browser", async () => {
  let page = "";
  const { lineList, replaced, requestList } = await sync(
    {
      ...(await createPublicKeyRouteMap("repos/owner/name")),
      "POST app-manifests/the-code/conversions": {
        body: { client_id: "client", id: 42, pem: "pem", slug: "owner-bot" },
        status: 201,
      },
    },
    {
      async openBrowser(address) {
        page = await (await fetch(address)).text();
        const wrong = await fetch(`${address}/callback?code=x&state=wrong`);
        expect(wrong.status).toBe(400);
        const { response } = await confirmCreation(address);
        expect(response.headers.get("location")).toBe(
          "https://github.test/apps/owner-bot/installations/new",
        );
      },
    },
  );
  expect(page).toContain(
    'action="https://github.test/settings/apps/new?state=',
  );
  expect(page).toContain("&quot;name&quot;:&quot;owner-bot&quot;");
  expect(page).toContain("&quot;redirect_url&quot;:&quot;http://127.0.0.1:");
  expect(replaced).toBe(true);
  expect(
    requestList.find(({ path }) => path.startsWith("app-manifests"))?.headers
      .Authorization,
  ).toBeUndefined();
  expect(lineList.at(-1)).toBe(
    `change: Created owner-bot from .github/bots/bot.json and stored BOT_CLIENT_ID and BOT_PRIVATE_KEY: ${installation}`,
  );
});

test("explains how to recover when GitHub refuses the creation code", async () => {
  await expect(
    sync(
      {},
      {
        async openBrowser(address) {
          const { response } = await confirmCreation(address, "expired");
          expect(response.status).toBe(500);
        },
      },
    ),
  ).rejects.toThrow(
    "If GitHub created the app: Generate a private key at https://github.test/settings/apps/owner-bot",
  );
});

test("creates again an app that differs from its file, once deleted in the browser", async () => {
  const addressList: string[] = [];
  let deleted = false;
  const { lineList, replaced, requestList } = await sync(
    {
      ...(await createPublicKeyRouteMap("repos/owner/name")),
      "GET apps/owner-bot": () => (deleted ? notFound : { body: changedApp }),
      "POST app-manifests/the-code/conversions": {
        body: { client_id: "new", id: 43, pem: "pem", slug: "owner-bot" },
        status: 201,
      },
    },
    {
      async openBrowser(address) {
        addressList.push(address);
        if (address.endsWith("/advanced")) {
          deleted = true;
          return;
        }
        await confirmCreation(address);
      },
      store,
    },
  );
  expect(replaced).toBe(true);
  expect(addressList[0]).toBe(
    "https://github.test/settings/apps/owner-bot/advanced",
  );
  expect(changeList(requestList).toSorted()).toEqual([
    "PATCH repos/owner/name/actions/variables/BOT_CLIENT_ID",
    "POST app-manifests/the-code/conversions",
    "PUT repos/owner/name/actions/secrets/BOT_PRIVATE_KEY",
    "PUT repos/owner/name/dependabot/secrets/BOT_PRIVATE_KEY",
  ]);
  expect(lineList.at(-1)).toBe(
    `change: Recreated owner-bot from .github/bots/bot.json, changing default_permissions, description, and stored BOT_CLIENT_ID and BOT_PRIVATE_KEY: ${installation}`,
  );
});

test("shows the manifest of an app that a dry run would create, without opening the browser", async () => {
  const { lineList, replaced, requestList } = await sync(
    {},
    {
      dryRun: true,
      openBrowser() {
        throw new Error("The browser opened");
      },
    },
  );
  expect(replaced).toBe(true);
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([
    "change: Would create the owner-bot GitHub App from .github/bots/bot.json in the browser, and store BOT_CLIENT_ID and BOT_PRIVATE_KEY",
    "--- /dev/null",
    "+++ .github/bots/bot.json",
    "@@ -0,0 +1,7 @@",
    "+{",
    '+  "default_permissions": {',
    '+    "contents": "write"',
    "+  },",
    '+  "name": "owner-bot",',
    '+  "url": "https://github.com/owner"',
    "+}",
  ]);
});

test("shows the diff from the app to its file of an app that a dry run would create again", async () => {
  const { lineList, replaced, requestList } = await sync(
    { "GET apps/owner-bot": { body: changedApp } },
    { dryRun: true, store },
  );
  expect(replaced).toBe(true);
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([
    "change: Would recreate the owner-bot GitHub App from .github/bots/bot.json in the browser, changing default_permissions, description, and store BOT_CLIENT_ID and BOT_PRIVATE_KEY",
    "--- GitHub",
    "+++ .github/bots/bot.json",
    "@@ -2,8 +2,6 @@",
    '   "name": "owner-bot",',
    '   "url": "https://github.com/owner",',
    '   "default_permissions": {',
    '-    "contents": "write",',
    '-    "issues": "write"',
    "-  },",
    '-  "description": "Old"',
    '+    "contents": "write"',
    "+  }",
    " }",
  ]);
});

test("reads a given private key in a dry run, without storing it", async () => {
  const directory = await createTempDirectory({ "key.pem": "pem" });
  const routeMap = { "GET apps/owner-bot": { body: app } };
  const { lineList, replaced, requestList } = await sync(routeMap, {
    dryRun: true,
    privateKeyPath: `${directory}/key.pem`,
  });
  expect(replaced).toBe(true);
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([
    `change: Would store BOT_CLIENT_ID and BOT_PRIVATE_KEY of owner-bot from ${directory}/key.pem`,
    "info: Make sure owner-bot is installed on owner/name: https://github.test/apps/owner-bot/installations/new",
  ]);
  await expect(
    sync(routeMap, {
      dryRun: true,
      privateKeyPath: `${directory}/missing.pem`,
    }),
  ).rejects.toThrow("ENOENT");
});
