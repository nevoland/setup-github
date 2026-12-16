import { expect, test } from "vitest";

import { resolveContext } from "./resolveContext.ts";

function runCommand(command: string, argumentList: string[]) {
  if (command === "gh" && argumentList.join(" ") === "auth token") {
    return "gh-token";
  }
  if (command === "git") {
    return "git@github.com:owner/from-git.git";
  }
  return undefined;
}

test("prefers the environment and the options", () => {
  expect(
    resolveContext({
      env: {
        GH_REPO: "owner/from-env",
        GH_TOKEN: "env-token",
        GITHUB_API_URL: "https://ghe.test/api/v3",
        GITHUB_SERVER_URL: "https://ghe.test/",
      },
      repository: "owner/from-option",
      runCommand,
    }),
  ).toEqual({
    apiUrl: "https://ghe.test/api/v3",
    repository: "owner/from-option",
    serverUrl: "https://ghe.test",
    token: "env-token",
  });
  expect(
    resolveContext({ env: { GITHUB_TOKEN: "actions-token" }, runCommand })
      .token,
  ).toBe("actions-token");
});

test("falls back on the GitHub command line tool and the origin remote", () => {
  expect(resolveContext({ env: {}, runCommand })).toEqual({
    apiUrl: "https://api.github.com",
    repository: "owner/from-git",
    serverUrl: "https://github.com",
    token: "gh-token",
  });
});

test("explains what is missing", () => {
  expect(() =>
    resolveContext({ env: {}, runCommand: () => undefined }),
  ).toThrow("No GitHub token found");
  expect(() =>
    resolveContext({
      env: { GH_TOKEN: "token" },
      runCommand: () => undefined,
    }),
  ).toThrow("No repository found");
});
