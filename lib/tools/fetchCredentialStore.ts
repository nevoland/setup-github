import type { CredentialStore, GitHub, Target } from "../types.ts";
import { fetchVariableMap } from "./fetchVariableMap.ts";

/**
 * Returns the variables and secrets of the organization, or else of the repository, for Actions and Dependabot, where the credentials of bots are stored. In an organization, it needs the `admin:org` scope.
 */
export async function fetchCredentialStore({
  github,
  target,
}: {
  github: GitHub;
  target: Target;
}): Promise<CredentialStore> {
  const scope = target.isOrganization
    ? `orgs/${target.owner}`
    : `repos/${target.fullName}`;
  const pickSecretList = (page: { secrets: { name: string }[] }) =>
    page.secrets.map(({ name }) => name);
  const [variableMap, actionsSecretList, dependabotSecretList] =
    await Promise.all([
      fetchVariableMap(github, scope),
      github.requestAll<string>(`${scope}/actions/secrets`, pickSecretList),
      github.requestAll<string>(`${scope}/dependabot/secrets`, pickSecretList),
    ]);
  return { actionsSecretList, dependabotSecretList, variableMap };
}
