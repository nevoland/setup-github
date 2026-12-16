import { expect, test } from "vitest";

import { createTempDirectory } from "../../test/createTempDirectory.ts";
import { readSetup } from "./readSetup.ts";

test("reads rulesets, bots and settings without their $schema key", async () => {
  const directory = await createTempDirectory({
    "bots/bot.json": { $schema: "bot.json", name: "{owner}-bot" },
    "bots/notes.txt": "ignored",
    "repository-settings.json": {
      $schema: "repository-settings.json",
      repository: { allow_auto_merge: true },
      vulnerability_alerts: true,
    },
    "rulesets/main.json": { $schema: "ruleset.json", name: "main" },
    "rulesets/tags.json": {
      bypass_actors: [{ bot: "bot", bypass_mode: "always" }],
      name: "tags",
    },
  });
  expect(await readSetup(directory)).toEqual({
    botList: [
      {
        manifest: { name: "{owner}-bot" },
        name: "bot",
        path: `${directory}/bots/bot.json`,
      },
    ],
    directory,
    repositorySettings: {
      repository: { allow_auto_merge: true },
      vulnerability_alerts: true,
    },
    rulesetList: [
      { path: `${directory}/rulesets/main.json`, ruleset: { name: "main" } },
      {
        path: `${directory}/rulesets/tags.json`,
        ruleset: {
          bypass_actors: [{ bot: "bot", bypass_mode: "always" }],
          name: "tags",
        },
      },
    ],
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
});

test("rejects invalid files with their path", async () => {
  const cases: [Record<string, unknown>, string][] = [
    [{ "rulesets/main.json": "{" }, "rulesets/main.json: "],
    [{ "rulesets/main.json": [] }, "must hold a JSON object"],
    [{ "rulesets/main.json": {} }, "must set the name of the ruleset"],
    [
      { "rulesets/main.json": { bypass_actors: [{ bot: 1 }], name: "main" } },
      'whose "bot" names a file of .github/bots',
    ],
    [
      {
        "rulesets/a.json": { name: "main" },
        "rulesets/b.json": { name: "main" },
      },
      "both describe the main ruleset",
    ],
    [{ "bots/bot.json": {} }, "must set the name of the GitHub App"],
    [
      { "repository-settings.json": { merge: true } },
      'sets "merge", which is none of',
    ],
    [
      { "repository-settings.json": { vulnerability_alerts: "yes" } },
      'must set "vulnerability_alerts" to a JSON boolean',
    ],
  ];
  await Promise.all(
    cases.map(async ([fileMap, message]) => {
      const directory = await createTempDirectory(fileMap);
      await expect(readSetup(directory)).rejects.toThrow(message);
    }),
  );
});
