import { mkdir } from "node:fs/promises";

import { expect, test } from "vitest";

import { createTempDirectory } from "../../test/createTempDirectory.ts";
import { readSetup } from "./readSetup.ts";

test("reads rulesets and settings without their $schema key, and no bots", async () => {
  const directory = await createTempDirectory({
    "bots/bot.json": {},
    "repository-settings.json": {
      $schema: "repository-settings.json",
      repository: { allow_auto_merge: true },
      variables: { _PRIVATE: "", PACKAGE_REGISTRY: "https://test" },
      vulnerability_alerts: true,
    },
    "rulesets/main.json": { $schema: "ruleset.json", name: "main" },
    "rulesets/tags.json": {
      bypass_actors: [{ actor_slug: "{owner}-bot", bypass_mode: "always" }],
      name: "tags",
    },
  });
  expect(await readSetup(directory)).toEqual({
    botList: [],
    directory,
    repositorySettings: {
      repository: { allow_auto_merge: true },
      variables: { _PRIVATE: "", PACKAGE_REGISTRY: "https://test" },
      vulnerability_alerts: true,
    },
    rulesetList: [
      { path: `${directory}/rulesets/main.json`, ruleset: { name: "main" } },
      {
        path: `${directory}/rulesets/tags.json`,
        ruleset: {
          bypass_actors: [{ actor_slug: "{owner}-bot", bypass_mode: "always" }],
          name: "tags",
        },
      },
    ],
  });
});

test("reads the package.json next to the folder, whose description and keywords stand for those of the repository", async () => {
  const root = await createTempDirectory({
    ".github/bots/bot.json": { name: "bot" },
    ".github/rulesets/main.json": { name: "main" },
    "package.json": {
      description: "Package",
      keywords: ["github", "State machine", "globalThis"],
      name: "package",
    },
  });
  expect(await readSetup(`${root}/.github`)).toMatchObject({
    packageFile: {
      manifest: {
        description: "Package",
        keywords: ["github", "State machine", "globalThis"],
        name: "package",
      },
      path: `${root}/package.json`,
    },
  });
  expect(
    (await readSetup(`${root}/.github`, { bots: true })).packageFile,
  ).toBeUndefined();
});

test("reads the package.json in the current folder for the .github folder", async () => {
  const { packageFile } = await readSetup();
  expect(packageFile?.path).toBe("package.json");
});

test("rejects a description that isn't a string", async () => {
  const root = await createTempDirectory({
    "package.json": { description: ["Package"] },
  });
  await expect(readSetup(`${root}/.github`)).rejects.toThrow(
    `${root}/package.json must set its description to a string.`,
  );
});

test("reads the description and topics from repository-settings.json without a package.json", async () => {
  const settings = {
    repository: { allow_auto_merge: true, description: "Tool" },
    topics: ["cli", "github"],
  };
  const directory = await createTempDirectory({
    "repository-settings.json": settings,
  });
  expect((await readSetup(directory)).repositorySettings).toEqual(settings);
});

test("rejects the description and topics in repository-settings.json along with a package.json, which sets them", async () => {
  const cases: [Record<string, unknown>, string][] = [
    [
      { repository: { description: "Tool" } },
      'sets "description" in "repository", which {root}/package.json sets instead, in "description".',
    ],
    [
      { topics: ["cli"] },
      'sets "topics", which {root}/package.json sets instead, in "keywords".',
    ],
    [
      { repository: { topics: ["cli"] } },
      'sets "topics" in "repository", which {root}/package.json sets instead, in "keywords".',
    ],
  ];
  await Promise.all(
    cases.map(async ([settings, message]) => {
      const root = await createTempDirectory({
        ".github/repository-settings.json": settings,
        "package.json": { name: "package" },
      });
      await expect(readSetup(`${root}/.github`)).rejects.toThrow(
        `${root}/.github/repository-settings.json ${message.replace("{root}", root)}`,
      );
    }),
  );
});

test("rejects keywords that GitHub can't take as topics", async () => {
  const cases: [unknown, string][] = [
    ["github", "must list its keywords as strings"],
    [["github", 1], "must list its keywords as strings"],
    [
      ["github", "node.js"],
      `lists the "node.js" keyword, which GitHub can't take as a topic, even in lower case with dashes for spaces`,
    ],
    [["-dash"], 'lists the "-dash" keyword'],
    [["a".repeat(51)], `lists the "${"a".repeat(51)}" keyword`],
    [
      Array.from({ length: 21 }, (_, index) => `topic-${index}`),
      "lists 21 keywords, while a GitHub repository takes at most 20 topics",
    ],
  ];
  await Promise.all(
    cases.map(async ([keywords, message]) => {
      const root = await createTempDirectory({ "package.json": { keywords } });
      await expect(readSetup(`${root}/.github`)).rejects.toThrow(message);
    }),
  );
  const root = await createTempDirectory({
    "package.json": {
      keywords: [
        ...Array.from({ length: 20 }, (_, index) => `topic-${index}`),
        "Topic 0",
      ],
    },
  });
  expect(
    (await readSetup(`${root}/.github`)).packageFile?.manifest.keywords,
  ).toHaveLength(21);
});

test("reads only the bots for --bots", async () => {
  const directory = await createTempDirectory({
    "bots/bot.json": { $schema: "bot.json", name: "{owner}-bot" },
    "bots/notes.txt": "ignored",
    "repository-settings.json": { merge: true },
    "rulesets/main.json": "{",
  });
  expect(await readSetup(directory, { bots: true })).toEqual({
    botList: [
      {
        manifest: { name: "{owner}-bot" },
        name: "bot",
        path: `${directory}/bots/bot.json`,
      },
    ],
    directory,
    repositorySettings: undefined,
    rulesetList: [],
  });
});

test("reads a folder without files as an empty setup", async () => {
  const directory = await createTempDirectory({});
  expect(await readSetup(directory)).toEqual({
    botList: [],
    directory,
    repositorySettings: undefined,
    rulesetList: [],
  });
  await mkdir(`${directory}/bots`);
  expect(await readSetup(directory, { bots: true })).toMatchObject({
    botList: [],
  });
});

test("stops --bots without a bots folder, rather than delete every bot", async () => {
  const directory = await createTempDirectory({
    "rulesets/main.json": { name: "main" },
  });
  await expect(readSetup(directory, { bots: true })).rejects.toThrow(
    `${directory}/bots doesn't exist: create it with a file per bot, since --bots deletes the bots that have none.`,
  );
});

test("rejects invalid files with their path", async () => {
  const cases: [Record<string, unknown>, string, boolean?][] = [
    [{ "rulesets/main.json": "{" }, "rulesets/main.json: "],
    [{ "rulesets/main.json": [] }, "must hold a JSON object"],
    [{ "rulesets/main.json": {} }, "must set the name of the ruleset"],
    [
      {
        "rulesets/main.json": {
          bypass_actors: [{ actor_slug: 1 }],
          name: "main",
        },
      },
      'whose "actor_slug" is the slug of a GitHub App',
    ],
    [
      { "rulesets/main.json": { bypass_actors: [null], name: "main" } },
      "must list objects in bypass_actors",
    ],
    [
      {
        "rulesets/a.json": { name: "main" },
        "rulesets/b.json": { name: "main" },
      },
      "both describe the main ruleset",
    ],
    [{ "bots/bot.json": {} }, "must set the name of the GitHub App", true],
    [
      { "repository-settings.json": { merge: true } },
      'sets "merge", which is none of',
    ],
    [
      { "repository-settings.json": { vulnerability_alerts: "yes" } },
      'must set "vulnerability_alerts" to a JSON boolean',
    ],
    [
      { "repository-settings.json": { pages: null } },
      'must set "pages" to a JSON object',
    ],
    [
      { "repository-settings.json": { variables: ["PACKAGE_REGISTRY"] } },
      'must set "variables" to a JSON object',
    ],
    [
      { "repository-settings.json": { repository: { keywords: ["cli"] } } },
      'sets "keywords" in "repository": list the topics in "topics" instead.',
    ],
    [
      { "repository-settings.json": { repository: { topics: ["cli"] } } },
      'sets "topics" in "repository": list the topics in "topics" instead.',
    ],
    [
      { "repository-settings.json": { topics: "cli" } },
      'must set "topics" to a JSON array',
    ],
    [
      { "repository-settings.json": { topics: ["cli", "Github"] } },
      `lists "Github" in "topics", which GitHub can't take as a topic`,
    ],
    [{ "repository-settings.json": { topics: [1] } }, 'lists 1 in "topics"'],
    [
      { "repository-settings.json": { topics: ["cli", "cli"] } },
      'lists the "cli" topic twice',
    ],
    [
      {
        "repository-settings.json": {
          topics: Array.from({ length: 21 }, (_, index) => `topic-${index}`),
        },
      },
      "lists 21 topics, while a GitHub repository takes at most 20.",
    ],
    [
      {
        "repository-settings.json": {
          variables: { package_registry: "https://registry.npmjs.org" },
        },
      },
      'sets the "package_registry" variable, whose name must only hold upper case letters',
    ],
    [
      { "repository-settings.json": { variables: { GITHUB_SHA: "sha" } } },
      'sets the "GITHUB_SHA" variable, whose name',
    ],
    [
      { "repository-settings.json": { variables: { "1ST": "first" } } },
      'sets the "1ST" variable, whose name',
    ],
    [
      { "repository-settings.json": { variables: { RETRY_COUNT: 3 } } },
      'must set the "RETRY_COUNT" variable to a string',
    ],
  ];
  await Promise.all(
    cases.map(async ([fileMap, message, bots]) => {
      const directory = await createTempDirectory(fileMap);
      await expect(readSetup(directory, { bots })).rejects.toThrow(message);
    }),
  );
});
