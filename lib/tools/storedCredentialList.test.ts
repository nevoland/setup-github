import { expect, test } from "vitest";

import { storedCredentialList } from "./storedCredentialList.ts";

test("lists each client identifier variable that goes with a private key secret for Actions", () => {
  expect(
    storedCredentialList({
      actionsSecretList: ["BOT_PRIVATE_KEY", "NPM_TOKEN", "OTHER_PRIVATE_KEY"],
      variableMap: {
        BOT_CLIENT_ID: "client",
        OAUTH_CLIENT_ID: "oauth",
        OTHER: "value",
        PACKAGE_REGISTRY: "https://registry.npmjs.org",
      },
    }),
  ).toEqual([
    {
      clientId: "client",
      names: { clientId: "BOT_CLIENT_ID", privateKey: "BOT_PRIVATE_KEY" },
    },
  ]);
});
