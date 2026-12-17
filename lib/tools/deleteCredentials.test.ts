import { expect, test } from "vitest";

import {
  type FakeRoute,
  changeList,
  createFakeFetch,
} from "../../test/createFakeFetch.ts";
import type { Target } from "../types.ts";
import { createGitHub } from "./createGitHub.ts";
import { deleteCredentials } from "./deleteCredentials.ts";

const personal: Target = {
  fullName: "owner/name",
  isOrganization: false,
  owner: "owner",
};

async function remove(routeMap: Record<string, FakeRoute>, target: Target) {
  const { fetch, requestList } = createFakeFetch(routeMap);
  await deleteCredentials({
    github: createGitHub({
      apiUrl: "https://api.test",
      fetch,
      serverUrl: "https://github.test",
      token: "token",
    }),
    names: { clientId: "BOT_CLIENT_ID", privateKey: "BOT_PRIVATE_KEY" },
    target,
  });
  return changeList(requestList).toSorted();
}

test("deletes the credentials of an organization, skipping those already gone", async () => {
  expect(
    await remove(
      {
        "DELETE orgs/owner/actions/secrets/BOT_PRIVATE_KEY": { status: 204 },
        "DELETE orgs/owner/actions/variables/BOT_CLIENT_ID": { status: 204 },
      },
      { ...personal, isOrganization: true },
    ),
  ).toEqual([
    "DELETE orgs/owner/actions/secrets/BOT_PRIVATE_KEY",
    "DELETE orgs/owner/actions/variables/BOT_CLIENT_ID",
    "DELETE orgs/owner/dependabot/secrets/BOT_PRIVATE_KEY",
  ]);
});

test("deletes the credentials of a repository", async () => {
  expect(await remove({}, personal)).toEqual([
    "DELETE repos/owner/name/actions/secrets/BOT_PRIVATE_KEY",
    "DELETE repos/owner/name/actions/variables/BOT_CLIENT_ID",
    "DELETE repos/owner/name/dependabot/secrets/BOT_PRIVATE_KEY",
  ]);
});

test("reports a deletion that GitHub refuses", async () => {
  await expect(
    remove(
      {
        "DELETE repos/owner/name/actions/variables/BOT_CLIENT_ID": {
          body: { message: "Forbidden" },
          status: 403,
        },
      },
      personal,
    ),
  ).rejects.toThrow(
    "DELETE repos/owner/name/actions/variables/BOT_CLIENT_ID failed (HTTP 403): Forbidden",
  );
});
