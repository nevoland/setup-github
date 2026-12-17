import { readFile } from "node:fs/promises";

import { expect, test } from "vitest";

import { readVersion } from "./readVersion.ts";

test("reads the version of the package", async () => {
  const { version } = JSON.parse(await readFile("package.json", "utf8")) as {
    version: string;
  };
  expect(await readVersion()).toBe(version);
});
