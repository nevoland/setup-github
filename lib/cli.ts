#!/usr/bin/env node
import process from "node:process";
import { parseArgs } from "node:util";

import {
  errorMessage,
  helpText,
  readVersion,
  syncRepository,
} from "./tools.ts";

function parseOptions() {
  try {
    return parseArgs({
      options: {
        bots: { type: "boolean" },
        "dry-run": { type: "boolean" },
        help: { short: "h", type: "boolean" },
        "private-key": { multiple: true, type: "string" },
        pull: { type: "boolean" },
        repository: { type: "string" },
        version: { type: "boolean" },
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
} else if (options.version === true) {
  process.stdout.write(`${await readVersion()}\n`);
} else {
  try {
    await syncRepository({
      bots: options.bots,
      dryRun: options["dry-run"],
      privateKeyList: options["private-key"],
      pull: options.pull,
      repository: options.repository,
    });
  } catch (error) {
    console.error(errorMessage(error));
    process.exitCode = 1;
  }
}
