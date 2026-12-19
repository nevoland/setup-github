import { expect, test } from "vitest";

import { packageManifestFromAbout } from "./packageManifestFromAbout.ts";

test("sets the description, and keeps the keywords whose topic the repository has, in their order and spelling, before the other topics", () => {
  expect(
    packageManifestFromAbout(
      {
        description: "Old",
        keywords: ["State machine", "cli", "removed"],
        name: "tool",
      },
      { description: "New", topicList: ["cli", "new", "state-machine"] },
    ),
  ).toEqual({
    description: "New",
    keywords: ["State machine", "cli", "new"],
    name: "tool",
  });
});

test("adds a description and keywords in the order of npm's documentation, only when the repository has them", () => {
  const about = { description: "Tool", topicList: ["cli"] };
  expect(
    Object.keys(
      packageManifestFromAbout(
        Object.fromEntries([
          ["name", "tool"],
          ["version", "1.0.0"],
          ["license", "MIT"],
        ]),
        about,
      ),
    ),
  ).toEqual(["name", "version", "description", "keywords", "license"]);
  expect(
    Object.keys(packageManifestFromAbout({ license: "MIT" }, about)),
  ).toEqual(["description", "keywords", "license"]);
  expect(
    packageManifestFromAbout(
      { name: "tool" },
      { description: "", topicList: [] },
    ),
  ).toEqual({ name: "tool" });
});

test("keeps an empty description and keywords when the repository has none", () => {
  expect(
    packageManifestFromAbout(
      { description: "Tool", keywords: ["cli"] },
      { description: "", topicList: [] },
    ),
  ).toEqual({ description: "", keywords: [] });
});
