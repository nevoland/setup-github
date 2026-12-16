import sodium from "libsodium-wrappers";
import { expect, test } from "vitest";

import {
  type FakeRoute,
  changeList,
  createFakeFetch,
} from "../../test/createFakeFetch.ts";
import { createRecordingReporter } from "../../test/createRecordingReporter.ts";
import { createTempDirectory } from "../../test/createTempDirectory.ts";
import type { Target } from "../types.ts";
import { createGitHub } from "./createGitHub.ts";
import { syncBot } from "./syncBot.ts";

const bot = {
  manifest: { name: "{owner}-bot", url: "https://github.com/{owner}" },
  name: "bot",
  path: ".github/bots/bot.json",
};
const personal: Target = {
  fullName: "owner/name",
  isOrganization: false,
  owner: "owner",
};
const organization: Target = { ...personal, isOrganization: true };
const appRoute: FakeRoute = {
  body: { client_id: "client", id: 42, owner: { login: "owner" } },
};

async function publicKeyRouteMap(
  scope: string,
): Promise<Record<string, FakeRoute>> {
  await sodium.ready;
  const key = sodium.to_base64(
    sodium.crypto_box_keypair().publicKey,
    sodium.base64_variants.ORIGINAL,
  );
  return {
    [`GET ${scope}/actions/secrets/public-key`]: { body: { key, key_id: "1" } },
    [`GET ${scope}/dependabot/secrets/public-key`]: {
      body: { key, key_id: "2" },
    },
    [`PATCH ${scope}/actions/variables/BOT_CLIENT_ID`]: { status: 204 },
    [`PUT ${scope}/actions/secrets/BOT_PRIVATE_KEY`]: { status: 204 },
    [`PUT ${scope}/dependabot/secrets/BOT_PRIVATE_KEY`]: { status: 204 },
  };
}

async function sync(
  routeMap: Record<string, FakeRoute>,
  {
    dryRun = false,
    openBrowser = () => undefined,
    privateKeyPath,
    target = personal,
  }: {
    dryRun?: boolean;
    openBrowser?: (address: string) => void;
    privateKeyPath?: string;
    target?: Target;
  } = {},
) {
  const { fetch, requestList } = createFakeFetch(routeMap);
  const { lineList, reporter } = createRecordingReporter();
  const app = await syncBot({
    bot,
    dryRun,
    github: createGitHub({
      apiUrl: "https://api.test",
      fetch,
      serverUrl: "https://github.test",
      token: "token",
    }),
    openBrowser,
    privateKeyPath,
    reporter,
    target,
  });
  return { app, lineList, requestList };
}

test("leaves a bot whose credentials reach the repository", async () => {
  const { app, lineList, requestList } = await sync({
    "GET apps/owner-bot": appRoute,
    "GET repos/owner/name/actions/secrets/BOT_PRIVATE_KEY": { body: {} },
    "GET repos/owner/name/actions/variables/BOT_CLIENT_ID": {
      body: { value: "client" },
    },
    "GET repos/owner/name/dependabot/secrets/BOT_PRIVATE_KEY": { body: {} },
  });
  expect(app).toEqual({ appId: 42, clientId: "client", slug: "owner-bot" });
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([]);
});

test("tells where to install a bot that the organization hasn't installed", async () => {
  const { app, lineList } = await sync(
    {
      "GET orgs/owner/installations": { body: { installations: [] } },
      "GET repos/owner/name/actions/organization-secrets": {
        body: { secrets: [{ name: "BOT_PRIVATE_KEY" }] },
      },
      "GET repos/owner/name/actions/organization-variables": {
        body: { variables: [{ name: "BOT_CLIENT_ID", value: "client" }] },
      },
    },
    { target: organization },
  );
  expect(app).toEqual({ clientId: "client", slug: "owner-bot" });
  expect(lineList).toEqual([
    "info: Install owner-bot on all repositories: https://github.test/apps/owner-bot/installations/new",
  ]);
});

test("asks for the private key of an existing app", async () => {
  await expect(sync({ "GET apps/owner-bot": appRoute })).rejects.toThrow(
    "The owner-bot GitHub App of .github/bots/bot.json exists, but its private key doesn't reach owner/name. Generate a private key at https://github.test/settings/apps/owner-bot, run setup-github again with `--private-key bot=<file>`, then delete the file.",
  );
});

test("stores a given private key", async () => {
  const directory = await createTempDirectory({ "key.pem": "pem" });
  const { app, lineList, requestList } = await sync(
    {
      ...(await publicKeyRouteMap("repos/owner/name")),
      "GET apps/owner-bot": appRoute,
    },
    { privateKeyPath: `${directory}/key.pem` },
  );
  expect(app?.appId).toBe(42);
  expect(changeList(requestList)).toHaveLength(3);
  expect(lineList).toEqual([
    `change: Stored BOT_CLIENT_ID and BOT_PRIVATE_KEY of owner-bot: delete ${directory}/key.pem now`,
    "info: Make sure owner-bot is installed on owner/name: https://github.test/apps/owner-bot/installations/new",
  ]);
});

test("refuses a private key without an app", async () => {
  await expect(sync({}, { privateKeyPath: "key.pem" })).rejects.toThrow(
    "No owner-bot GitHub App found",
  );
});

test("asks for access to the organization's variables", async () => {
  await expect(
    sync(
      {
        "GET orgs/owner/actions/variables": {
          body: { message: "Must have admin:org scope" },
          status: 403,
        },
        "GET repos/owner/name/actions/organization-secrets": {
          body: { secrets: [] },
        },
        "GET repos/owner/name/actions/organization-variables": {
          body: { variables: [] },
        },
      },
      { target: organization },
    ),
  ).rejects.toThrow("needs more access: Must have admin:org scope");
});

test("creates a missing app from its manifest in the browser", async () => {
  let page = "";
  const { app, lineList, requestList } = await sync(
    {
      ...(await publicKeyRouteMap("repos/owner/name")),
      "POST app-manifests/the-code/conversions": {
        body: { client_id: "client", id: 42, pem: "pem", slug: "owner-bot" },
        status: 201,
      },
    },
    {
      async openBrowser(address) {
        page = await (await fetch(address)).text();
        const state = /state=([^"]+)"/.exec(page)?.[1] ?? "";
        const wrong = await fetch(`${address}/callback?code=x&state=wrong`);
        expect(wrong.status).toBe(400);
        const response = await fetch(
          `${address}/callback?code=the-code&state=${state}`,
          { redirect: "manual" },
        );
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
  expect(app).toEqual({ appId: 42, clientId: "client", slug: "owner-bot" });
  expect(
    requestList.find(({ path }) => path.startsWith("app-manifests"))?.headers
      .Authorization,
  ).toBeUndefined();
  expect(lineList.at(-1)).toBe(
    "change: Created owner-bot from .github/bots/bot.json and stored BOT_CLIENT_ID and BOT_PRIVATE_KEY: install it on all repositories in the page that just opened",
  );
});

test("explains how to recover when GitHub refuses the creation code", async () => {
  await expect(
    sync(
      {},
      {
        async openBrowser(address) {
          const page = await (await fetch(address)).text();
          const state = /state=([^"]+)"/.exec(page)?.[1] ?? "";
          const response = await fetch(
            `${address}/callback?code=expired&state=${state}`,
          );
          expect(response.status).toBe(500);
        },
      },
    ),
  ).rejects.toThrow(
    "If GitHub created the app: Generate a private key at https://github.test/settings/apps/owner-bot",
  );
});

test("tells which app a dry run would create, without opening the browser", async () => {
  const { app, lineList, requestList } = await sync(
    {},
    {
      dryRun: true,
      openBrowser() {
        throw new Error("The browser opened");
      },
    },
  );
  expect(app).toBeUndefined();
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([
    "change: Would create the owner-bot GitHub App from .github/bots/bot.json in the browser, and store BOT_CLIENT_ID and BOT_PRIVATE_KEY",
  ]);
});

test("reads a given private key in a dry run, without storing it", async () => {
  const directory = await createTempDirectory({ "key.pem": "pem" });
  const { app, lineList, requestList } = await sync(
    { "GET apps/owner-bot": appRoute },
    { dryRun: true, privateKeyPath: `${directory}/key.pem` },
  );
  expect(app?.appId).toBe(42);
  expect(changeList(requestList)).toEqual([]);
  expect(lineList).toEqual([
    `change: Would store BOT_CLIENT_ID and BOT_PRIVATE_KEY of owner-bot from ${directory}/key.pem`,
    "info: Make sure owner-bot is installed on owner/name: https://github.test/apps/owner-bot/installations/new",
  ]);
  await expect(
    sync(
      { "GET apps/owner-bot": appRoute },
      { dryRun: true, privateKeyPath: `${directory}/missing.pem` },
    ),
  ).rejects.toThrow("ENOENT");
});
