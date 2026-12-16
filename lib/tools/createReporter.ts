import process from "node:process";

import type { Reporter } from "../types.ts";

/**
 * Returns a reporter that prints changes, with their diff, and information on the standard output, and warnings on the standard error.
 */
export function createReporter(): Reporter {
  function write(line: string): void {
    process.stdout.write(`${line}\n`);
  }
  return {
    change(line, diffLineList = []) {
      [line, ...diffLineList].forEach(write);
    },
    info: write,
    warn(line) {
      console.warn(line);
    },
  };
}
