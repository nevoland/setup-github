import type { GitHub, Target } from "../types.ts";

const APPLICATION_LIST = ["actions", "dependabot"] as const;

/**
 * Tells whether the secret that holds a bot's private key reaches the repository, for Actions and Dependabot. For an organization, only the Actions copy can be checked without the `admin:org` scope.
 */
export async function privateKeyReaches({
  github,
  name,
  target,
}: {
  github: GitHub;
  name: string;
  target: Target;
}): Promise<boolean> {
  if (target.isOrganization) {
    const secretList = await github.requestAll<{ name: string }>(
      `repos/${target.fullName}/actions/organization-secrets`,
      (page: { secrets: { name: string }[] }) => page.secrets,
    );
    return secretList.some((secret) => secret.name === name);
  }
  const resultList = await Promise.all(
    APPLICATION_LIST.map((application) =>
      github.attempt(
        "GET",
        `repos/${target.fullName}/${application}/secrets/${name}`,
      ),
    ),
  );
  return resultList.every((result) => result.ok);
}
