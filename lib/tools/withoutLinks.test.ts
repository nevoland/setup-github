import { expect, test } from "vitest";

import { withoutLinks } from "./withoutLinks.ts";

test("removes the links that GitHub adds, at every depth", () => {
  expect(
    withoutLinks({
      enforce_admins: {
        enabled: false,
        url: "https://api.test/repos/owner/name/branches/main/protection/enforce_admins",
      },
      restrictions: {
        apps: [],
        url: "https://api.test/repos/owner/name/branches/main/protection/restrictions",
        users: [{ html_url: "https://github.test/octocat", login: "octocat" }],
        users_url:
          "https://api.test/repos/owner/name/branches/main/protection/restrictions/users",
      },
      url: "https://api.test/repos/owner/name/branches/main/protection",
    }),
  ).toEqual({
    enforce_admins: { enabled: false },
    restrictions: { apps: [], users: [{ login: "octocat" }] },
  });
});

test("returns other values as they are", () => {
  expect(withoutLinks(["url", null, 1])).toEqual(["url", null, 1]);
});
