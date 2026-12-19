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

test("lists every variable of GitHub after the other settings when the file doesn't set them", () => {
  const settings = alignSettings(actual, { vulnerability_alerts: false });
  expect(settings).toEqual({
    variables: { PACKAGE_REGISTRY: "https://test", SITE_URL: "https://site" },
    vulnerability_alerts: true,
  });
  expect(Object.keys(settings)).toEqual(["vulnerability_alerts", "variables"]);
});

test("leaves out the variables only when GitHub has none and the file doesn't set them", () => {
  expect(
    alignSettings(
      { variables: {}, vulnerability_alerts: true },
      { vulnerability_alerts: false },
    ),
  ).toEqual({ vulnerability_alerts: true });
  expect(
    alignSettings(
      { vulnerability_alerts: true },
      { vulnerability_alerts: false },
    ),
  ).toEqual({ vulnerability_alerts: true });
  expect(alignSettings({ variables: {} }, { variables: {} })).toEqual({
    variables: {},
  });
});

test("lists every topic of GitHub, those of the file first, after the other settings when the file doesn't set them", () => {
  const topicActual = {
    topics: ["github", "cli", "old"],
    vulnerability_alerts: true,
  };
  expect(alignSettings(topicActual, { topics: ["cli", "github"] })).toEqual({
    topics: ["cli", "github", "old"],
  });
  const settings = alignSettings(topicActual, { vulnerability_alerts: false });
  expect(Object.keys(settings)).toEqual(["vulnerability_alerts", "topics"]);
  expect(alignSettings({ topics: [] }, {})).toEqual({});
});
