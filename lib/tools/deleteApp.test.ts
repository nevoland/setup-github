import { expect, test } from "vitest";

import { type FakeRoute, createFakeFetch } from "../../test/createFakeFetch.ts";
import { createRecordingReporter } from "../../test/createRecordingReporter.ts";
import type { Target } from "../types.ts";
import { createGitHub } from "./createGitHub.ts";
import { deleteApp } from "./deleteApp.ts";

const personal: Target = {
  fullName: "owner/name",
  isOrganization: false,
  owner: "owner",
};

async function remove(route: FakeRoute, target: Target) {
  const { fetch, requestList } = createFakeFetch({
    "GET apps/owner-bot": route,
  });
  const { lineList, reporter } = createRecordingReporter();
  const addressList: string[] = [];
  await deleteApp({
    github: createGitHub({
      apiUrl: "https://api.test",
      fetch,
      serverUrl: "https://github.test",
      token: "token",
    }),
    interval: 0,
    openBrowser(address) {
      addressList.push(address);
    },
    reporter,
    slug: "owner-bot",
    target,
  });
  return { addressList, lineList, requestList };
}

test("opens the advanced settings page of the app, then waits until GitHub no longer has it", async () => {
  let checkCount = 0;
  const { addressList, lineList, requestList } = await remove(
    () => {
      checkCount += 1;
      return checkCount < 3
        ? { body: { id: 42 } }
        : { body: { message: "Not Found" }, status: 404 };
    },
    { ...personal, isOrganization: true },
  );
  const address =
    "https://github.test/organizations/owner/settings/apps/owner-bot/advanced";
  expect(addressList).toEqual([address]);
  expect(requestList).toHaveLength(3);
  expect(lineList).toEqual([
    `info: Delete the owner-bot GitHub App with "Delete GitHub App" at ${address}, opening in your browser. Waiting for GitHub (Ctrl+C to cancel)`,
  ]);
});

test("opens the page of an app of a personal account", async () => {
  const { addressList } = await remove(
    { body: { message: "Not Found" }, status: 404 },
    personal,
  );
  expect(addressList).toEqual([
    "https://github.test/settings/apps/owner-bot/advanced",
  ]);
});
