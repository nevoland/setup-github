import { expect, test } from "vitest";

import { differenceList } from "./differenceList.ts";

test("lists the entries whose values differ", () => {
  expect(
    differenceList(
      {
        allow_auto_merge: true,
        allow_squash_merge: true,
        rules: [{ type: "creation" }],
      },
      {
        allow_auto_merge: false,
        allow_squash_merge: true,
        id: 7,
        rules: [{ type: "deletion" }],
      },
    ),
  ).toEqual([
    ["allow_auto_merge", true],
    ["rules", [{ type: "creation" }]],
  ]);
  expect(differenceList({ enabled: true }, undefined)).toEqual([
    ["enabled", true],
  ]);
});
