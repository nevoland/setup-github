import process from "node:process";

import { afterEach, expect, test, vi } from "vitest";

import { createReporter } from "./createReporter.ts";

const CHANGE = "Would update the reviews ruleset";

const DIFF_LINE_LIST = [
  "--- GitHub",
  "+++ .github/rulesets/reviews.json",
  "@@ -1,3 +1,3 @@",
  " {",
  '-  "required_approving_review_count": 1',
  '+  "required_approving_review_count": 2',
  " }",
];

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

test("prints the diff of a change in the colors of `git diff` when the standard output shows colors", () => {
  vi.stubEnv("FORCE_COLOR", "1");
  const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  createReporter().change(CHANGE, DIFF_LINE_LIST);
  expect(write.mock.calls).toEqual([
    [`${CHANGE}\n`],
    ["\u001B[1m--- GitHub\u001B[22m\n"],
    ["\u001B[1m+++ .github/rulesets/reviews.json\u001B[22m\n"],
    ["\u001B[36m@@ -1,3 +1,3 @@\u001B[39m\n"],
    [" {\n"],
    ['\u001B[31m-  "required_approving_review_count": 1\u001B[39m\n'],
    ['\u001B[32m+  "required_approving_review_count": 2\u001B[39m\n'],
    [" }\n"],
  ]);
});

test("prints the diff of a change as it is when the standard output shows no colors", () => {
  vi.stubEnv("FORCE_COLOR", "0");
  const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  createReporter().change(CHANGE, DIFF_LINE_LIST);
  expect(write.mock.calls).toEqual(
    [CHANGE, ...DIFF_LINE_LIST].map((line) => [`${line}\n`]),
  );
});
