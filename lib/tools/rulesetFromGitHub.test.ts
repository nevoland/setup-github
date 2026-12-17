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

test("names by its slug each bypass actor that is a GitHub App of the map", () => {
  const ruleset = rulesetFromGitHub(
    {
      bypass_actors: [
        { actor_id: 42, actor_type: "Team", bypass_mode: "always" },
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
    { 42: "{owner}-bot" },
  );
  expect(ruleset.bypass_actors).toEqual([
    { actor_id: 42, actor_type: "Team", bypass_mode: "always" },
    {
      actor_slug: "{owner}-bot",
      actor_type: "Integration",
      bypass_mode: "exempt",
    },
    { actor_id: 43, actor_type: "Integration", bypass_mode: "always" },
    { actor_id: null, actor_type: "OrganizationAdmin", bypass_mode: "always" },
  ]);
});
