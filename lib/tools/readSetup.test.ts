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
      { "repository-settings.json": { variables: ["PACKAGE_REGISTRY"] } },
      'must set "variables" to a JSON object',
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
