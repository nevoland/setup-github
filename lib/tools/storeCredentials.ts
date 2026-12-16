import type { GitHub, Target } from "../types.ts";
import { sealSecret } from "./sealSecret.ts";

const APPLICATION_LIST = ["actions", "dependabot"] as const;

/**
 * Stores a bot's client identifier as a variable and its private key as a secret, for Actions and Dependabot, since the runs that Dependabot triggers only see Dependabot secrets. They go to the organization, visible to all its repositories, or else to the repository.
 */
export async function storeCredentials({
  clientId,
  github,
  names,
  privateKey,
  target,
}: {
  clientId: string;
  github: GitHub;
  names: { clientId: string; privateKey: string };
  privateKey: string;
  target: Target;
}): Promise<void> {
  const scope = target.isOrganization
    ? `orgs/${target.owner}`
    : `repos/${target.fullName}`;
  const visibility = target.isOrganization ? { visibility: "all" } : {};
  const variable = { name: names.clientId, value: clientId, ...visibility };
  const updated = await github.attempt(
    "PATCH",
    `${scope}/actions/variables/${names.clientId}`,
    variable,
  );
  if (updated.status === 404) {
    await github.request("POST", `${scope}/actions/variables`, variable);
  } else if (!updated.ok) {
    throw new Error(
      `Storing ${names.clientId} failed (HTTP ${updated.status}): ${updated.error}`,
    );
  }
  await Promise.all(
    APPLICATION_LIST.map(async (application) => {
      const { key, key_id } = await github.request<{
        key: string;
        key_id: string;
      }>("GET", `${scope}/${application}/secrets/public-key`);
      await github.request(
        "PUT",
        `${scope}/${application}/secrets/${names.privateKey}`,
        {
          encrypted_value: await sealSecret(privateKey, key),
          key_id,
          ...visibility,
        },
      );
    }),
  );
}
