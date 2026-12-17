import { expect, test } from "vitest";

import { diffLineList } from "./diffLineList.ts";

test("returns no lines when both sides render the same", () => {
  expect(
    diffLineList({
      after: { label: "main.json", value: { name: "main" } },
      before: { label: "GitHub", value: { name: "main" } },
    }),
  ).toEqual([]);
});

test("shows each change with 3 lines of context, in separate hunks when far apart", () => {
  const value = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8, i: 9 };
  expect(
    diffLineList({
      after: { label: "numbers.json", value },
      before: { label: "GitHub", value: { ...value, a: 0, i: 0 } },
    }),
  ).toEqual([
    "--- GitHub",
    "+++ numbers.json",
    "@@ -1,5 +1,5 @@",
    " {",
    '-  "a": 0,',
    '+  "a": 1,',
    '   "b": 2,',
    '   "c": 3,',
    '   "d": 4,',
    "@@ -7,5 +7,5 @@",
    '   "f": 6,',
    '   "g": 7,',
    '   "h": 8,',
    '-  "i": 0',
    '+  "i": 9',
    " }",
  ]);
});

test("labels each side, from a file to GitHub as well", () => {
  expect(
    diffLineList({
      after: { label: "GitHub", value: { name: "main", target: "tag" } },
      before: { label: "main.json", value: { name: "main" } },
    }),
  ).toEqual([
    "--- main.json",
    "+++ GitHub",
    "@@ -1,3 +1,4 @@",
    " {",
    '-  "name": "main"',
    '+  "name": "main",',
    '+  "target": "tag"',
    " }",
  ]);
});

test("labels a missing side /dev/null, with every line added or removed", () => {
  expect(
    diffLineList({ after: { label: "tags.json", value: { name: "tags" } } }),
  ).toEqual([
    "--- /dev/null",
    "+++ tags.json",
    "@@ -0,0 +1,3 @@",
    "+{",
    '+  "name": "tags"',
    "+}",
  ]);
  expect(
    diffLineList({ before: { label: "GitHub", value: { name: "old" } } }),
  ).toEqual([
    "--- GitHub",
    "+++ /dev/null",
    "@@ -1,3 +0,0 @@",
    "-{",
    '-  "name": "old"',
    "-}",
  ]);
});
