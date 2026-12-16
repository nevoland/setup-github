import { expect, test } from "vitest";

import { mapInSequence } from "./mapInSequence.ts";

test("maps one item after the other", async () => {
  const eventList: string[] = [];
  const resultList = await mapInSequence([30, 10, 20], async (delay) => {
    eventList.push(`start ${delay}`);
    await new Promise((resolve) => setTimeout(resolve, delay));
    eventList.push(`end ${delay}`);
    return delay * 2;
  });
  expect(resultList).toEqual([60, 20, 40]);
  expect(eventList).toEqual([
    "start 30",
    "end 30",
    "start 10",
    "end 10",
    "start 20",
    "end 20",
  ]);
});
