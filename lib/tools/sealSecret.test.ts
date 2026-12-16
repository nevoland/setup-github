import sodium from "libsodium-wrappers";
import { expect, test } from "vitest";

import { sealSecret } from "./sealSecret.ts";

test("seals a secret that the private key opens", async () => {
  await sodium.ready;
  const variant = sodium.base64_variants.ORIGINAL;
  const { privateKey, publicKey } = sodium.crypto_box_keypair();
  const sealed = await sealSecret(
    "-----BEGIN RSA PRIVATE KEY-----",
    sodium.to_base64(publicKey, variant),
  );
  expect(
    sodium.to_string(
      sodium.crypto_box_seal_open(
        sodium.from_base64(sealed, variant),
        publicKey,
        privateKey,
      ),
    ),
  ).toBe("-----BEGIN RSA PRIVATE KEY-----");
});
