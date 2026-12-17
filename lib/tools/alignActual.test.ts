import { expect, test } from "vitest";

import { alignActual } from "./alignActual.ts";

test("keeps only the keys that the file sets, in its order, at every depth", () => {
  // Parsed, as a literal would sort its keys
  const expected: unknown = JSON.parse(
    '{"name":"main","target":"branch","conditions":{"ref_name":{"include":["~DEFAULT_BRANCH"]}},"enforcement":"active"}',
  );
  const actual = {
    _links: {},
    conditions: { ref_name: { exclude: [], include: ["~DEFAULT_BRANCH"] } },
    enforcement: "disabled",
    id: 7,
    name: "main",
  };
  expect(JSON.stringify(alignActual(actual, expected))).toBe(
    '{"name":"main","conditions":{"ref_name":{"include":["~DEFAULT_BRANCH"]}},"enforcement":"disabled"}',
  );
});

test("pairs array items whatever their order, and puts GitHub's unpaired items last", () => {
  expect(
    alignActual(
      [
        { type: "creation" },
        { parameters: { count: 1, extra: true }, type: "pull_request" },
        { type: "update" },
      ],
      [
        { parameters: { count: 2 }, type: "pull_request" },
        { type: "creation" },
        { type: "deletion" },
      ],
    ),
  ).toEqual([
    { parameters: { count: 1 }, type: "pull_request" },
    { type: "creation" },
    { type: "update" },
  ]);
  expect(
    alignActual(
      ["refs/heads/main", "~DEFAULT_BRANCH"],
      ["~DEFAULT_BRANCH", "refs/heads/[0-9]*.x"],
    ),
  ).toEqual(["~DEFAULT_BRANCH", "refs/heads/main"]);
});

test("pairs items that share at least half of the plain values of the file's item", () => {
  const admin = {
    actor_id: 1,
    actor_type: "OrganizationAdmin",
    bypass_mode: "always",
  };
  const maintainer = {
    actor_id: 5,
    actor_type: "RepositoryRole",
    bypass_mode: "pull_request",
  };
  expect(
    alignActual(
      [admin, maintainer],
      [{ actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always" }],
    ),
  ).toEqual([maintainer, admin]);
});

test("returns values of another kind as they are", () => {
  expect(alignActual("legacy", { build_type: "workflow" })).toBe("legacy");
  expect(alignActual(undefined, { build_type: "workflow" })).toBeUndefined();
  expect(alignActual({ id: 9, name: "old" }, undefined)).toEqual({
    id: 9,
    name: "old",
  });
});

test("keeps the keys that only GitHub has after those of the file, with allKeys", () => {
  // Parsed, as a literal would sort its keys
  const expected: unknown = JSON.parse(
    '{"name":"main","rules":[{"type":"pull_request","parameters":{"count":2}}]}',
  );
  const actual = {
    enforcement: "active",
    name: "main",
    rules: [{ parameters: { count: 1, extra: true }, type: "pull_request" }],
  };
  expect(JSON.stringify(alignActual(actual, expected, { allKeys: true }))).toBe(
    '{"name":"main","rules":[{"type":"pull_request","parameters":{"count":1,"extra":true}}],"enforcement":"active"}',
  );
});
