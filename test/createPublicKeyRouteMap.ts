import sodium from "libsodium-wrappers";

import type { FakeRoute } from "./createFakeFetch.ts";

/**
 * Returns the routes that storing the credentials of the `bot` bot needs, in `scope`, such as `orgs/owner`: the public keys of Actions and Dependabot, and the requests that store the variable and the secrets.
 */
export async function createPublicKeyRouteMap(
  scope: string,
): Promise<Record<string, FakeRoute>> {
  await sodium.ready;
  const key = sodium.to_base64(
    sodium.crypto_box_keypair().publicKey,
    sodium.base64_variants.ORIGINAL,
  );
  return {
    [`GET ${scope}/actions/secrets/public-key`]: { body: { key, key_id: "1" } },
    [`GET ${scope}/dependabot/secrets/public-key`]: {
      body: { key, key_id: "2" },
    },
    [`PATCH ${scope}/actions/variables/BOT_CLIENT_ID`]: { status: 204 },
    [`PUT ${scope}/actions/secrets/BOT_PRIVATE_KEY`]: { status: 204 },
    [`PUT ${scope}/dependabot/secrets/BOT_PRIVATE_KEY`]: { status: 204 },
  };
}
