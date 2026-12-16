import { expect, test } from "vitest";

import { parsePrivateKeyList } from "./parsePrivateKeyList.ts";

test("maps each private key to its bot", () => {
  expect(
    parsePrivateKeyList(
      ["bot=key.pem", "release=/keys/release.pem"],
      ["bot", "release"],
      "/project",
    ),
  ).toEqual({ bot: "/project/key.pem", release: "/keys/release.pem" });
});

test("takes the only bot when the value names none", () => {
  expect(parsePrivateKeyList(["a=b.pem"], ["bot"], "/project")).toEqual({
    bot: "/project/a=b.pem",
  });
});

test("asks to name the bot when it's ambiguous", () => {
  expect(() =>
    parsePrivateKeyList(["key.pem"], ["bot", "release"], "/project"),
  ).toThrow(
    "name its bot, as in --private-key <bot>=<file>, among bot, release",
  );
  expect(() => parsePrivateKeyList(["key.pem"], [], "/project")).toThrow(
    "there is no bot to store it for",
  );
});
