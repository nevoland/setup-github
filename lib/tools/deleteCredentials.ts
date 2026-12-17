import type { GitHub, Target } from "../types.ts";

/**
 * Deletes the variable that holds a bot's client identifier and the secrets that hold its private key, for Actions and Dependabot, from the organization or else the repository: the reverse of `storeCredentials`. Those already gone are skipped.
 */
export async function deleteCredentials({
  github,
  names,
  target,
}: {
  github: GitHub;
  names: { clientId: string; privateKey: string };
  target: Target;
}): Promise<void> {
  const scope = target.isOrganization
    ? `orgs/${target.owner}`
    : `repos/${target.fullName}`;
  await Promise.all(
    [
      `${scope}/actions/variables/${names.clientId}`,
      `${scope}/actions/secrets/${names.privateKey}`,
      `${scope}/dependabot/secrets/${names.privateKey}`,
    ].map(async (path) => {
      const result = await github.attempt("DELETE", path);
      if (!result.ok && result.status !== 404) {
        throw new Error(
          `DELETE ${path} failed (HTTP ${result.status}): ${result.error}`,
        );
      }
    }),
  );
}
