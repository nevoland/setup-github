import { expect, test } from "vitest";

import { parseRepository } from "./parseRepository.ts";

test("reads Git remote addresses", () => {
  expect(parseRepository("git@github.com:owner/name.git")).toBe("owner/name");
  expect(parseRepository("https://github.com/owner/name.git")).toBe(
    "owner/name",
  );
  expect(parseRepository("https://github.com/owner/name/")).toBe("owner/name");
  expect(parseRepository("ssh://git@github.com/owner/my.repo.git\n")).toBe(
    "owner/my.repo",
  );
});

test("reads owner and name, with or without a host", () => {
  expect(parseRepository("owner/name")).toBe("owner/name");
  expect(parseRepository("ghe.test/owner/name")).toBe("owner/name");
  expect(parseRepository("name")).toBeUndefined();
});
