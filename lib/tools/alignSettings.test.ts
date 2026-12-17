import { expect, test } from "vitest";

import { alignSettings } from "./alignSettings.ts";

const actual = {
  repository: { allow_auto_merge: true, id: 1 },
  variables: { PACKAGE_REGISTRY: "https://test", SITE_URL: "https://site" },
  vulnerability_alerts: true,
};

test("lists every variable of GitHub, those of the file first, and the other settings that the file sets", () => {
  const settings = alignSettings(actual, {
    repository: { allow_auto_merge: false },
    variables: { SITE_URL: "https://example.test" },
  });
  expect(settings).toEqual({
    repository: { allow_auto_merge: true },
    variables: { PACKAGE_REGISTRY: "https://test", SITE_URL: "https://site" },
  });
  expect(Object.keys(settings.variables as object)).toEqual([
    "SITE_URL",
    "PACKAGE_REGISTRY",
  ]);
});

test("leaves out the variables when the file doesn't set them", () => {
  expect(alignSettings(actual, { vulnerability_alerts: false })).toEqual({
    vulnerability_alerts: true,
  });
});
