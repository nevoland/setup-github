import { expect, test } from "vitest";

import { schemaUrl } from "./schemaUrl.ts";

test("points to the schema of the major version, or of the latest one for 0.0.0", () => {
  expect(schemaUrl("2.3.1", "ruleset")).toBe(
    "https://cdn.jsdelivr.net/npm/setup-github@2/schemas/ruleset.json",
  );
  expect(schemaUrl("0.0.0", "bot")).toBe(
    "https://cdn.jsdelivr.net/npm/setup-github@latest/schemas/bot.json",
  );
});
