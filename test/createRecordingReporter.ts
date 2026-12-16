import type { Reporter } from "../lib/types.ts";

/**
 * Returns a reporter that records each line, prefixed with its kind, such as `change: Created the main ruleset`.
 */
export function createRecordingReporter(): {
  lineList: string[];
  reporter: Reporter;
} {
  const lineList: string[] = [];
  return {
    lineList,
    reporter: {
      change(line) {
        lineList.push(`change: ${line}`);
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
