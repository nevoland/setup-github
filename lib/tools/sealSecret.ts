import sodium from "libsodium-wrappers";

/**
 * Encrypts a secret value for GitHub with the base64 public key of the repository or organization, as a libsodium sealed box, and returns it in base64.
 */
export async function sealSecret(
  value: string,
  publicKey: string,
): Promise<string> {
  await sodium.ready;
  const variant = sodium.base64_variants.ORIGINAL;
  return sodium.to_base64(
    sodium.crypto_box_seal(
      sodium.from_string(value),
      sodium.from_base64(publicKey, variant),
    ),
    variant,
  );
}
