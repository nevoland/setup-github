#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import process from "node:process";
import { parseArgs } from "node:util";

import { errorMessage, helpText, syncRepository } from "./tools.ts";

async function readVersion(): Promise<string> {
  try {
    const { version } = JSON.parse(
      await readFile(new URL("../package.json", import.meta.url), "utf8"),
    ) as { version: string };
    return version;
  } catch {
    return "0.0.0";
  }
}

function parseOptions() {
  try {
    return parseArgs({
      options: {
        "dry-run": { type: "boolean" },
        help: { short: "h", type: "boolean" },
        "private-key": { multiple: true, type: "string" },
        repository: { type: "string" },
      },
    }).values;
  } catch (error) {
    console.error(errorMessage(error));
    return undefined;
  }
}

const options = parseOptions();
if (options === undefined) {
  console.error(helpText(await readVersion()));
  process.exitCode = 2;
} else if (options.help === true) {
  process.stdout.write(helpText(await readVersion()));
} else {
  try {
    await syncRepository({
      dryRun: options["dry-run"],
      privateKeyList: options["private-key"],
      repository: options.repository,
    });
  } catch (error) {
    console.error(errorMessage(error));
    process.exitCode = 1;
  }
}
