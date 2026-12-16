import type { GitHub, NewApp } from "../types.ts";

/**
 * Exchanges the code GitHub sends back once it created a GitHub App from a manifest for the app's identifiers and private key.
 */
export async function convertManifest({
  code,
  github,
}: {
  code: string;
  github: GitHub;
}): Promise<NewApp> {
  const {
    client_id: clientId,
    id: appId,
    pem: privateKey,
    slug,
  } = await github.request<{
    client_id: string;
    id: number;
    pem: string;
    slug: string;
  }>(
    "POST",
    `app-manifests/${encodeURIComponent(code)}/conversions`,
    undefined,
    { anonymous: true },
  );
  return { appId, clientId, privateKey, slug };
}
