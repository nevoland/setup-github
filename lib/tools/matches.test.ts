import { expect, test } from "vitest";

import { matches } from "./matches.ts";

test("ignores the keys that only the actual value has", () => {
  expect(
    matches(
      { conditions: { ref_name: { include: ["~DEFAULT_BRANCH"] } } },
      {
        conditions: { ref_name: { exclude: [], include: ["~DEFAULT_BRANCH"] } },
        id: 1,
      },
    ),
  ).toBe(true);
});

test("compares arrays regardless of their order", () => {
  expect(
    matches(
      [{ type: "creation" }, { type: "deletion" }],
      [{ type: "deletion" }, { type: "creation" }],
    ),
  ).toBe(true);
  expect(
    matches([{ type: "creation" }], [{ type: "creation" }, { type: "update" }]),
  ).toBe(false);
  expect(
    matches(
      [{ type: "creation" }, { type: "creation" }],
      [{ type: "creation" }, { type: "update" }],
    ),
  ).toBe(false);
});

test("tells differences apart", () => {
  expect(matches({ enforcement: "active" }, { enforcement: "evaluate" })).toBe(
    false,
  );
  expect(matches({ rules: [] }, {})).toBe(false);
  expect(matches({ parameters: {} }, { parameters: null })).toBe(false);
  expect(matches({ list: [] }, { list: {} })).toBe(false);
  expect(matches(null, null)).toBe(true);
});
