import { execFileSync } from "node:child_process";

/**
 * Runs a command and returns its trimmed output, or `undefined` when it fails or prints nothing.
 */
export function runCommand(
  command: string,
  argumentList: string[],
): string | undefined {
  try {
    const output = execFileSync(command, argumentList, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return output === "" ? undefined : output;
  } catch {
    return undefined;
  }
}
