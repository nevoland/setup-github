import { expect, test } from "vitest";

import { slugify } from "./slugify.ts";

test("turns an app name into its slug", () => {
  expect(slugify("nevoland-bot")).toBe("nevoland-bot");
  expect(slugify("My Release Bot!")).toBe("my-release-bot");
});
