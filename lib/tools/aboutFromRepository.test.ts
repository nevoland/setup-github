import { expect, test } from "vitest";

import { aboutFromRepository } from "./aboutFromRepository.ts";

test("returns the description and topics of the repository", () => {
  expect(
    aboutFromRepository({ description: "Tool", topics: ["cli", "github"] }),
  ).toEqual({ description: "Tool", topicList: ["cli", "github"] });
});

test("returns an empty description and no topics when the repository has none", () => {
  expect(aboutFromRepository({})).toEqual({ description: "", topicList: [] });
  expect(aboutFromRepository({ description: null, topics: null })).toEqual({
    description: "",
    topicList: [],
  });
});
