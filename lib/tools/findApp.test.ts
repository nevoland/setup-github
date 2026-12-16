import { expect, test } from "vitest";

import { createFakeFetch } from "../../test/createFakeFetch.ts";
import { createGitHub } from "./createGitHub.ts";
import { findApp } from "./findApp.ts";

function github(fetch: typeof globalThis.fetch) {
  return createGitHub({
    apiUrl: "https://api.test",
    fetch,
    serverUrl: "https://github.test",
    token: "token",
  });
}

const organization = {
  fullName: "owner/name",
  isOrganization: true,
  owner: "owner",
};

test("finds an app of the owner through its page", async () => {
  const { fetch } = createFakeFetch({
    "GET apps/owner-bot": {
      body: { client_id: "client", id: 42, owner: { login: "Owner" } },
    },
  });
  expect(
    await findApp({
      github: github(fetch),
      slug: "owner-bot",
      target: organization,
    }),
  ).toEqual({ appId: 42, clientId: "client", slug: "owner-bot" });
});

test("ignores an app of another owner", async () => {
  const { fetch } = createFakeFetch({
    "GET apps/owner-bot": {
      body: { client_id: "client", id: 42, owner: { login: "someone" } },
    },
  });
  expect(
    await findApp({
      github: github(fetch),
      slug: "owner-bot",
      target: { ...organization, isOrganization: false },
    }),
  ).toBeUndefined();
});

test("finds a private app through the installations of the organization", async () => {
  const { fetch } = createFakeFetch({
    "GET orgs/owner/installations": {
      body: {
        installations: [
          { app_id: 1, app_slug: "other", client_id: "other" },
          { app_id: 42, app_slug: "owner-bot", client_id: "client" },
        ],
      },
    },
  });
  expect(
    await findApp({
      github: github(fetch),
      slug: "owner-bot",
      target: organization,
    }),
  ).toEqual({ appId: 42, clientId: "client", slug: "owner-bot" });
});

test("finds nothing when the installations can't be read", async () => {
  const { fetch } = createFakeFetch();
  expect(
    await findApp({
      github: github(fetch),
      slug: "owner-bot",
      target: organization,
    }),
  ).toBeUndefined();
});
