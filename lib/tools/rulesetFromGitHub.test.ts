import { expect, test } from "vitest";

import { rulesetFromGitHub } from "./rulesetFromGitHub.ts";

test("keeps the keys of a ruleset file, in the order of GitHub's endpoint", () => {
  const ruleset = rulesetFromGitHub({
    _links: {},
    conditions: { ref_name: { exclude: [], include: ["~DEFAULT_BRANCH"] } },
    enforcement: "active",
    id: 7,
    name: "main",
    rules: [{ type: "deletion" }],
    source_type: "Repository",
    target: "branch",
  });
  expect(Object.keys(ruleset)).toEqual([
    "name",
    "target",
    "enforcement",
    "conditions",
    "rules",
  ]);
  expect(ruleset).toEqual({
    conditions: { ref_name: { exclude: [], include: ["~DEFAULT_BRANCH"] } },
    enforcement: "active",
    name: "main",
    rules: [{ type: "deletion" }],
    target: "branch",
  });
});

test("names the bot of each bypass actor that is its GitHub App", () => {
  const ruleset = rulesetFromGitHub(
    {
      bypass_actors: [
        { actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always" },
        { actor_id: 42, actor_type: "Integration", bypass_mode: "exempt" },
        { actor_id: 43, actor_type: "Integration", bypass_mode: "always" },
        {
          actor_id: null,
          actor_type: "OrganizationAdmin",
          bypass_mode: "always",
        },
      ],
      id: 7,
      name: "reviews",
    },
    {
      bot: { appId: 42, clientId: "client", slug: "owner-bot" },
      missing: undefined,
      unseen: { clientId: "other", slug: "owner-other" },
    },
  );
  expect(ruleset.bypass_actors).toEqual([
    { actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always" },
    { actor_type: "Integration", bot: "bot", bypass_mode: "exempt" },
    { actor_id: 43, actor_type: "Integration", bypass_mode: "always" },
    { actor_id: null, actor_type: "OrganizationAdmin", bypass_mode: "always" },
  ]);
});
