import { readFile } from "node:fs/promises";

import { expect, test } from "vitest";

import { createTempDirectory } from "../../test/createTempDirectory.ts";
import { writeJsonFile } from "./writeJsonFile.ts";

test("keeps the $schema key of the file it replaces, or its absence", async () => {
  const directory = await createTempDirectory({
    "plain.json": { name: "plain" },
    "schema.json": { $schema: "old.json", name: "schema" },
  });
  await writeJsonFile({
    path: `${directory}/schema.json`,
    schema: "new.json",
    value: { name: "main" },
  });
  await writeJsonFile({
    path: `${directory}/plain.json`,
    schema: "new.json",
    value: { name: "main" },
  });
  expect(await readFile(`${directory}/schema.json`, "utf8")).toBe(
    '{\n  "$schema": "old.json",\n  "name": "main"\n}\n',
  );
  expect(await readFile(`${directory}/plain.json`, "utf8")).toBe(
    '{\n  "name": "main"\n}\n',
  );
});

test("starts a new file with the $schema key, in a new folder if needed", async () => {
  const directory = await createTempDirectory({});
  await writeJsonFile({
    path: `${directory}/rulesets/main.json`,
    schema: "ruleset.json",
    value: { name: "main" },
  });
  expect(await readFile(`${directory}/rulesets/main.json`, "utf8")).toBe(
    '{\n  "$schema": "ruleset.json",\n  "name": "main"\n}\n',
  );
});
