import { expect, test } from "vitest";

import { diffLineList } from "./diffLineList.ts";

test("returns no lines when only what a run leaves alone differs", () => {
  expect(
    diffLineList({
      actual: { id: 7, name: "main", rules: [{ type: "b" }, { type: "a" }] },
      expected: { name: "main", rules: [{ type: "a" }, { type: "b" }] },
      path: "main.json",
    }),
  ).toEqual([]);
});

test("shows each change with 3 lines of context, in separate hunks when far apart", () => {
  const expected = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8, i: 9 };
  expect(
    diffLineList({
      actual: { ...expected, a: 0, i: 0 },
      expected,
      path: "numbers.json",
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

test("labels a missing side /dev/null, with every line added or removed", () => {
  expect(
    diffLineList({ expected: { name: "tags" }, path: "tags.json" }),
  ).toEqual([
    "--- /dev/null",
    "+++ tags.json",
    "@@ -0,0 +1,3 @@",
    "+{",
    '+  "name": "tags"',
    "+}",
  ]);
  expect(diffLineList({ actual: { name: "old" } })).toEqual([
    "--- GitHub",
    "+++ /dev/null",
    "@@ -1,3 +0,0 @@",
    "-{",
    '-  "name": "old"',
    "-}",
  ]);
});
