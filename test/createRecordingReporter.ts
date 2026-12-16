import type { Reporter } from "../lib/types.ts";

/**
 * Returns a reporter that records each line, prefixed with its kind, such as `change: Created the main ruleset`, and the lines of the diffs as they are.
 */
export function createRecordingReporter(): {
  lineList: string[];
  reporter: Reporter;
} {
  const lineList: string[] = [];
  return {
    lineList,
    reporter: {
      change(line, diffLineList = []) {
        lineList.push(`change: ${line}`, ...diffLineList);
      },
      info(line) {
        lineList.push(`info: ${line}`);
      },
      warn(line) {
        lineList.push(`warn: ${line}`);
      },
    },
  };
}
