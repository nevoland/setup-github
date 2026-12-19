import { expect, test } from "vitest";

import { topicFromKeyword } from "./topicFromKeyword.ts";

test("keeps a keyword that is already a topic", () => {
  expect(topicFromKeyword("configuration-as-code")).toBe(
    "configuration-as-code",
  );
});

test("turns a keyword into lower case, with a dash for each run of spaces", () => {
  expect(topicFromKeyword(" Finite  state machine ")).toBe(
    "finite-state-machine",
  );
  expect(topicFromKeyword("globalThis")).toBe("globalthis");
});
