import { spawn } from "node:child_process";
import process from "node:process";

function browserCommand(address: string): [string, string[]] {
  switch (process.platform) {
    case "darwin":
      return ["open", [address]];
    case "win32":
      return ["cmd", ["/c", "start", "", address]];
    default:
      return ["xdg-open", [address]];
  }
}

/**
 * Opens an address in the default browser, and does nothing when that fails: the address is printed anyway.
 */
export function openBrowser(address: string): void {
  const [command, argumentList] = browserCommand(address);
  try {
    spawn(command, argumentList, { detached: true, stdio: "ignore" })
      .on("error", () => undefined)
      .unref();
  } catch {
    // The address is printed anyway
  }
}
