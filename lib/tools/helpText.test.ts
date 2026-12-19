import { expect, test } from "vitest";

import { helpText } from "./helpText.ts";

test("points to the schemas of the installed major version", () => {
  expect(helpText("2.3.1")).toContain(
    "https://cdn.jsdelivr.net/npm/setup-github@2/schemas/ruleset.json",
  );
  expect(helpText("0.0.0")).toContain(
    "https://cdn.jsdelivr.net/npm/setup-github@latest/schemas/bot.json",
  );
});

test("describes the dry run", () => {
  expect(helpText("1.0.0")).toContain("--dry-run");
});

test("describes the pull", () => {
  expect(helpText("1.0.0")).toContain("--pull");
});

test("describes the topic sync", () => {
  expect(helpText("1.0.0")).toContain("package.json");
});

test("describes the bot sync", () => {
  expect(helpText("1.0.0")).toContain("--bots");
});

test("describes the version option", () => {
  expect(helpText("1.0.0")).toContain("--version");
});

test("describes the sgh alias", () => {
  expect(helpText("1.0.0")).toContain("sgh");
});
