import { readFile } from "node:fs/promises";

import { expect, test } from "vitest";

test("runs as setup-github or sgh", async () => {
  const { bin } = JSON.parse(await readFile("package.json", "utf8")) as {
    bin: Record<string, string>;
  };
  expect(bin).toEqual({ "setup-github": "dist/cli.js", sgh: "dist/cli.js" });
});
