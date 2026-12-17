import { expect, test } from "vitest";

import { type FakeRoute, createFakeFetch } from "../../test/createFakeFetch.ts";
import { createGitHub } from "./createGitHub.ts";
import { fetchOwnedApp } from "./fetchOwnedApp.ts";

const target = { fullName: "owner/name", isOrganization: true, owner: "owner" };

function fetchApp(route?: FakeRoute) {
  const { fetch } = createFakeFetch(
    route === undefined ? {} : { "GET apps/owner-bot": route },
  );
  return fetchOwnedApp({
    github: createGitHub({
      apiUrl: "https://api.test",
      fetch,
      serverUrl: "https://github.test",
      token: "token",
    }),
    slug: "owner-bot",
    target,
  });
}

test("returns the GitHub App of the owner with this slug", async () => {
  const app = { client_id: "client", id: 42, owner: { login: "Owner" } };
  expect(await fetchApp({ body: app })).toEqual(app);
});

test("ignores an app of another owner, or one that this account can't see", async () => {
  expect(
    await fetchApp({
      body: { client_id: "client", id: 42, owner: { login: "someone" } },
    }),
  ).toBeUndefined();
  expect(await fetchApp()).toBeUndefined();
});
