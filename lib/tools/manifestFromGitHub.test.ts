import { expect, test } from "vitest";

import { manifestFromGitHub } from "./manifestFromGitHub.ts";

test("returns the fields that GitHub returns for an app in the format of a bot file", () => {
  expect(
    manifestFromGitHub({
      client_id: "client",
      description: null,
      events: ["push"],
      external_url: "https://github.com/owner",
      id: 42,
      name: "owner-bot",
      owner: { login: "owner" },
      permissions: { contents: "write", metadata: "read" },
      slug: "owner-bot",
    }),
  ).toEqual({
    default_events: ["push"],
    default_permissions: { contents: "write" },
    name: "owner-bot",
    url: "https://github.com/owner",
  });
});
