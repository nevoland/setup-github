import { expect, test } from "vitest";

import { createFakeFetch } from "../../test/createFakeFetch.ts";
import { createGitHub } from "./createGitHub.ts";
import { findAppMap } from "./findAppMap.ts";

test("finds the GitHub App of each slug that the rulesets name, once each", async () => {
  const { fetch, requestList } = createFakeFetch({
    "GET apps/owner-bot": {
      body: { client_id: "client", id: 42, owner: { login: "Owner" } },
    },
  });
  const appMap = await findAppMap({
    github: createGitHub({
      apiUrl: "https://api.test",
      fetch,
      serverUrl: "https://github.test",
      token: "token",
    }),
    rulesetList: [
      {
        path: "a.json",
        ruleset: {
          bypass_actors: [{ actor_slug: "{owner}-bot" }, { actor_id: 5 }],
          name: "a",
        },
      },
      {
        path: "b.json",
        ruleset: {
          bypass_actors: [
            { actor_slug: "{owner}-bot" },
            { actor_slug: "missing" },
          ],
          name: "b",
        },
      },
      { path: "c.json", ruleset: { name: "c" } },
    ],
    target: { fullName: "Owner/name", isOrganization: false, owner: "Owner" },
  });
  expect(appMap).toEqual({
    "{owner}-bot": { appId: 42, clientId: "client", slug: "owner-bot" },
    missing: undefined,
  });
  expect(requestList.map(({ path }) => path)).toEqual([
    "apps/owner-bot",
    "apps/missing",
  ]);
});
