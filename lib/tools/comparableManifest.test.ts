import { expect, test } from "vitest";

import { comparableManifest } from "./comparableManifest.ts";

test("keeps the fields that GitHub returns, in the order of a bot file, without empty ones", () => {
  const manifest = comparableManifest({
    default_events: [],
    default_permissions: { contents: "write", metadata: "read" },
    description: "",
    hook_attributes: { url: "https://github.com/owner" },
    name: "owner-bot",
    public: false,
    url: "https://github.com/owner",
  });
  expect(manifest).toEqual({
    default_permissions: { contents: "write" },
    name: "owner-bot",
    url: "https://github.com/owner",
  });
  expect(Object.keys(manifest)).toEqual(["name", "url", "default_permissions"]);
});

test("keeps the permissions other than the metadata read one as they are", () => {
  expect(
    comparableManifest({
      default_permissions: { metadata: "write" },
      name: "owner-bot",
    }),
  ).toEqual({ default_permissions: { metadata: "write" }, name: "owner-bot" });
  expect(
    comparableManifest({ default_permissions: "all", name: "owner-bot" }),
  ).toEqual({ default_permissions: "all", name: "owner-bot" });
});
