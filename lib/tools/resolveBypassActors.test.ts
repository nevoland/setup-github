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
      { actor_type: "Integration", bot: "bot", bypass_mode: "exempt" },
    ],
    name: "reviews",
  },
};

test("replaces bots with their app identifier", () => {
  expect(
    resolveBypassActors(file, {
      appMap: { bot: { appId: 42, clientId: "client", slug: "owner-bot" } },
      directory: ".github",
      target,
    }).bypass_actors,
  ).toEqual([
    { actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always" },
    { actor_id: 42, actor_type: "Integration", bypass_mode: "exempt" },
  ]);
});

test("keeps the bot of an app that a dry run didn't create", () => {
  expect(
    resolveBypassActors(file, {
      appMap: { bot: undefined },
      directory: ".github",
      target,
    }).bypass_actors,
  ).toEqual(file.ruleset.bypass_actors);
});

test("keeps rulesets without bypass actors", () => {
  const ruleset = { name: "main" };
  expect(
    resolveBypassActors(
      { path: "main.json", ruleset },
      { appMap: {}, directory: ".github", target },
    ),
  ).toBe(ruleset);
});

test("explains why a bot can't be resolved", () => {
  expect(() =>
    resolveBypassActors(file, { appMap: {}, directory: ".github", target }),
  ).toThrow('names the bot "bot", which has no .github/bots/bot.json file');
  expect(() =>
    resolveBypassActors(file, {
      appMap: { bot: { clientId: "client", slug: "owner-bot" } },
      directory: ".github",
      target,
    }),
  ).toThrow("run setup-github as an owner of owner");
});
