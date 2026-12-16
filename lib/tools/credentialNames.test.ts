import { expect, test } from "vitest";

import { credentialNames } from "./credentialNames.ts";

test("derives the names from the bot's file name", () => {
  expect(credentialNames("bot")).toEqual({
    clientId: "BOT_CLIENT_ID",
    privateKey: "BOT_PRIVATE_KEY",
  });
  expect(credentialNames("release-bot")).toEqual({
    clientId: "RELEASE_BOT_CLIENT_ID",
    privateKey: "RELEASE_BOT_PRIVATE_KEY",
  });
});
