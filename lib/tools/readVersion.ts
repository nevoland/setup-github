import { readFile } from "node:fs/promises";

/**
 * Returns the version of the package, read from its `package.json`, or `0.0.0` when it can't be read.
 */
export async function readVersion(): Promise<string> {
  try {
    const { version } = JSON.parse(
      await readFile(new URL("../../package.json", import.meta.url), "utf8"),
    ) as { version: string };
    return version;
  } catch {
    return "0.0.0";
  }
}
