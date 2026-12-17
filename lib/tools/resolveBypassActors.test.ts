import { expect, test } from "vitest";

import type { Target } from "../types.ts";
import { resolveBypassActors } from "./resolveBypassActors.ts";

const target: Target = {
  fullName: "owner/name",
  isOrganization: true,
  owner: "owner",
};

const file = {
  path: ".github/rulesets/reviews.json",
  ruleset: {
    bypass_actors: [
      { actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always" },
      {
        actor_slug: "{owner}-bot",
        actor_type: "Integration",
        bypass_mode: "exempt",
      },
      { actor_slug: "renovate", bypass_mode: "always" },
    ],
    name: "reviews",
  },
};

const appMap = {
  "{owner}-bot": { appId: 42, clientId: "client", slug: "owner-bot" },
  renovate: { appId: 7, clientId: "other", slug: "renovate" },
};

test("replaces the slug of each GitHub App with its identifier, in its place", () => {
  const { bypass_actors: bypassActorList = [] } = resolveBypassActors(file, {
    appMap,
    target,
  });
  expect(bypassActorList).toEqual([
    { actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always" },
    { actor_id: 42, actor_type: "Integration", bypass_mode: "exempt" },
    { actor_id: 7, actor_type: "Integration", bypass_mode: "always" },
  ]);
  expect(bypassActorList.map((actor) => Object.keys(actor))).toEqual([
    ["actor_id", "actor_type", "bypass_mode"],
    ["actor_id", "actor_type", "bypass_mode"],
    ["actor_id", "bypass_mode", "actor_type"],
  ]);
});

test("keeps rulesets without bypass actors", () => {
  const ruleset = { name: "main" };
  expect(
    resolveBypassActors({ path: "main.json", ruleset }, { appMap, target }),
  ).toBe(ruleset);
});

test("explains why a GitHub App can't be found", () => {
  expect(() =>
    resolveBypassActors(file, {
      appMap: { ...appMap, "{owner}-bot": undefined },
      target,
    }),
  ).toThrow(
    ".github/rulesets/reviews.json names the owner-bot GitHub App, which doesn't exist, or which this account can't see: create it with setup-github --bots, or run setup-github as an owner of owner.",
  );
});
