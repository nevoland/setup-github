import process from "node:process";
import { styleText } from "node:util";

import type { Reporter } from "../types.ts";

/**
 * Format of the diff lines that start with each prefix, in the colors of `git diff`. File headers come first, since removed and added lines start with their first character.
 */
const DIFF_FORMAT_LIST = [
  ["--- ", "bold"],
  ["+++ ", "bold"],
  ["@@ ", "cyan"],
  ["-", "red"],
  ["+", "green"],
] as const;

/**
 * Returns `line` of a unified diff in the colors of `git diff`, when the standard output shows colors.
 */
function styleDiffLine(line: string): string {
  const format = DIFF_FORMAT_LIST.find(([prefix]) =>
    line.startsWith(prefix),
  )?.[1];
  return format === undefined
    ? line
    : styleText(format, line, { stream: process.stdout });
}

/**
 * Returns a reporter that prints changes, with their diff, and information on the standard output, and warnings on the standard error. Diffs are in the colors of `git diff` when the standard output shows colors, as a terminal does unless `NO_COLOR` is set.
 */
export function createReporter(): Reporter {
  function write(line: string): void {
    process.stdout.write(`${line}\n`);
  }
  return {
    change(line, diffLineList = []) {
      [line, ...diffLineList.map(styleDiffLine)].forEach(write);
    },
    info: write,
    warn(line) {
      console.warn(line);
    },
  };
}
