import { expect, test } from "vitest";

import { resolveActorSlug } from "./resolveActorSlug.ts";

test("replaces the owner placeholder, in lower case like every slug", () => {
  const target = {
    fullName: "Owner/name",
    isOrganization: true,
    owner: "Owner",
  };
  expect(resolveActorSlug("{owner}-bot", target)).toBe("owner-bot");
  expect(resolveActorSlug("renovate", target)).toBe("renovate");
});
