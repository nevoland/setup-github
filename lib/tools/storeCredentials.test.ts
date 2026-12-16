import sodium from "libsodium-wrappers";
import { expect, test } from "vitest";

import { changeList, createFakeFetch } from "../../test/createFakeFetch.ts";
import { createGitHub } from "./createGitHub.ts";
import { storeCredentials } from "./storeCredentials.ts";

const names = { clientId: "BOT_CLIENT_ID", privateKey: "BOT_PRIVATE_KEY" };

async function keyPair() {
  await sodium.ready;
  const pair = sodium.crypto_box_keypair();
  return {
    ...pair,
    publicKeyText: sodium.to_base64(
      pair.publicKey,
      sodium.base64_variants.ORIGINAL,
    ),
  };
}

function github(fetch: typeof globalThis.fetch) {
  return createGitHub({
    apiUrl: "https://api.test",
    fetch,
    serverUrl: "https://github.test",
    token: "token",
  });
}

test("stores the credentials on a personal repository, for Actions and Dependabot", async () => {
  const { privateKey, publicKey, publicKeyText } = await keyPair();
  const scope = "repos/owner/name";
  const { fetch, requestList } = createFakeFetch({
    [`GET ${scope}/actions/secrets/public-key`]: {
      body: { key: publicKeyText, key_id: "actions-key" },
    },
    [`GET ${scope}/dependabot/secrets/public-key`]: {
      body: { key: publicKeyText, key_id: "dependabot-key" },
    },
    [`POST ${scope}/actions/variables`]: { status: 201 },
    [`PUT ${scope}/actions/secrets/BOT_PRIVATE_KEY`]: { status: 201 },
    [`PUT ${scope}/dependabot/secrets/BOT_PRIVATE_KEY`]: { status: 201 },
  });
  await storeCredentials({
    clientId: "client",
    github: github(fetch),
    names,
    privateKey: "pem",
    target: { fullName: "owner/name", isOrganization: false, owner: "owner" },
  });
  expect(changeList(requestList).sort()).toEqual([
    `PATCH ${scope}/actions/variables/BOT_CLIENT_ID`,
    `POST ${scope}/actions/variables`,
    `PUT ${scope}/actions/secrets/BOT_PRIVATE_KEY`,
    `PUT ${scope}/dependabot/secrets/BOT_PRIVATE_KEY`,
  ]);
  const variable = requestList.find(({ method }) => method === "POST");
  expect(variable?.body).toEqual({ name: "BOT_CLIENT_ID", value: "client" });
  const secret = requestList.find(
    ({ method, path }) => method === "PUT" && path.includes("dependabot"),
  )?.body as { encrypted_value: string; key_id: string };
  expect(secret.key_id).toBe("dependabot-key");
  expect(
    sodium.to_string(
      sodium.crypto_box_seal_open(
        sodium.from_base64(
          secret.encrypted_value,
          sodium.base64_variants.ORIGINAL,
        ),
        publicKey,
        privateKey,
      ),
    ),
  ).toBe("pem");
});

test("updates the credentials of an organization, visible to all its repositories", async () => {
  const { publicKeyText } = await keyPair();
  const scope = "orgs/owner";
  const { fetch, requestList } = createFakeFetch({
    [`GET ${scope}/actions/secrets/public-key`]: {
      body: { key: publicKeyText, key_id: "key" },
    },
    [`GET ${scope}/dependabot/secrets/public-key`]: {
      body: { key: publicKeyText, key_id: "key" },
    },
    [`PATCH ${scope}/actions/variables/BOT_CLIENT_ID`]: { status: 204 },
    [`PUT ${scope}/actions/secrets/BOT_PRIVATE_KEY`]: { status: 204 },
    [`PUT ${scope}/dependabot/secrets/BOT_PRIVATE_KEY`]: { status: 204 },
  });
  await storeCredentials({
    clientId: "client",
    github: github(fetch),
    names,
    privateKey: "pem",
    target: { fullName: "owner/name", isOrganization: true, owner: "owner" },
  });
  expect(changeList(requestList)).toHaveLength(3);
  expect(requestList[0]?.body).toEqual({
    name: "BOT_CLIENT_ID",
    value: "client",
    visibility: "all",
  });
  expect(
    requestList
      .filter(({ method }) => method === "PUT")
      .map(({ body }) => body),
  ).toEqual([
    expect.objectContaining({ visibility: "all" }),
    expect.objectContaining({ visibility: "all" }),
  ]);
});

test("explains a refused variable", async () => {
  const { fetch } = createFakeFetch({
    "PATCH repos/owner/name/actions/variables/BOT_CLIENT_ID": {
      body: { message: "Must have admin rights" },
      status: 403,
    },
  });
  await expect(
    storeCredentials({
      clientId: "client",
      github: github(fetch),
      names,
      privateKey: "pem",
      target: { fullName: "owner/name", isOrganization: false, owner: "owner" },
    }),
  ).rejects.toThrow(
    "Storing BOT_CLIENT_ID failed (HTTP 403): Must have admin rights",
  );
});
