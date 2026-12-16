import process from "node:process";

import type { Context } from "../types.ts";
import { parseRepository } from "./parseRepository.ts";
import { runCommand as defaultRunCommand } from "./runCommand.ts";

export interface ContextOptions {
  env?: Record<string, string | undefined>;
  /**
   * The repository to sync, as `owner/name`, instead of `GH_REPO` or the `origin` remote.
   */
  repository?: string;
  /**
   * Replaces the command runner, for tests.
   */
  runCommand?: (command: string, argumentList: string[]) => string | undefined;
}

/**
 * Returns the token, the repository and the addresses of GitHub to use. The token comes from `GH_TOKEN`, `GITHUB_TOKEN`, or else `gh auth token`. The repository comes from `repository`, `GH_REPO`, or else the `origin` remote. `GITHUB_API_URL` and `GITHUB_SERVER_URL` point to GitHub Enterprise Server.
 */
export function resolveContext({
  env = process.env,
  repository,
  runCommand = defaultRunCommand,
}: ContextOptions = {}): Context {
  const token =
    env.GH_TOKEN || env.GITHUB_TOKEN || runCommand("gh", ["auth", "token"]);
  if (!token) {
    throw new Error(
      "No GitHub token found: set GH_TOKEN, or sign in with `gh auth login`.",
    );
  }
  const source =
    repository ||
    env.GH_REPO ||
    runCommand("git", ["config", "--get", "remote.origin.url"]);
  const fullName = source === undefined ? undefined : parseRepository(source);
  if (fullName === undefined) {
    throw new Error(
      "No repository found: pass --repository <owner>/<name>, or run this command in a clone of the repository.",
    );
  }
  return {
    apiUrl: env.GITHUB_API_URL || "https://api.github.com",
    repository: fullName,
    serverUrl: (env.GITHUB_SERVER_URL || "https://github.com").replace(
      /\/+$/,
      "",
    ),
    token,
  };
}
