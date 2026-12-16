import { expect, test } from "vitest";

import { replacePlaceholders } from "./replacePlaceholders.ts";

test("replaces the placeholders of every string", () => {
  expect(
    replacePlaceholders(
      {
        hook_attributes: { active: false, url: "https://github.com/{owner}" },
        name: "{owner}-bot",
        public: false,
        tags: ["{owner}", "{unknown}"],
      },
      { owner: "nevoland" },
    ),
  ).toEqual({
    hook_attributes: { active: false, url: "https://github.com/nevoland" },
    name: "nevoland-bot",
    public: false,
    tags: ["nevoland", "{unknown}"],
  });
});
