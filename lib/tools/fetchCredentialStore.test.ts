import { expect, test } from "vitest";

import { type FakeRoute, createFakeFetch } from "../../test/createFakeFetch.ts";
import type { Target } from "../types.ts";
import { createGitHub } from "./createGitHub.ts";
import { fetchCredentialStore } from "./fetchCredentialStore.ts";

const personal: Target = {
  fullName: "owner/name",
  isOrganization: false,
  owner: "owner",
};

function fetchStore(scope: string, target: Target) {
  const routeMap: Record<string, FakeRoute> = {
    [`GET ${scope}/actions/secrets`]: {
      body: { secrets: [{ name: "BOT_PRIVATE_KEY" }] },
    },
    [`GET ${scope}/actions/variables`]: {
      body: {
        variables: [
          { name: "BOT_CLIENT_ID", value: "client" },
          { name: "PACKAGE_REGISTRY", value: "https://registry.npmjs.org" },
        ],
      },
    },
    [`GET ${scope}/dependabot/secrets`]: { body: { secrets: [] } },
  };
  const { fetch } = createFakeFetch(routeMap);
  return fetchCredentialStore({
    github: createGitHub({
      apiUrl: "https://api.test",
      fetch,
      serverUrl: "https://github.test",
      token: "token",
    }),
    target,
  });
}

const store = {
  actionsSecretList: ["BOT_PRIVATE_KEY"],
  dependabotSecretList: [],
  variableMap: {
    BOT_CLIENT_ID: "client",
    PACKAGE_REGISTRY: "https://registry.npmjs.org",
  },
};

test("lists the variables and secrets of an organization", async () => {
  expect(
    await fetchStore("orgs/owner", { ...personal, isOrganization: true }),
  ).toEqual(store);
});

test("lists the variables and secrets of the repository on a personal account", async () => {
  expect(await fetchStore("repos/owner/name", personal)).toEqual(store);
});
