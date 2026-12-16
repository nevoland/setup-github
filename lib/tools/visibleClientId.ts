import type { GitHub, Target } from "../types.ts";

/**
 * Returns the value of the variable that holds a bot's client identifier, when it reaches the repository.
 */
export async function visibleClientId({
  github,
  name,
  target,
}: {
  github: GitHub;
  name: string;
  target: Target;
}): Promise<string | undefined> {
  if (target.isOrganization) {
    const variableList = await github.requestAll<{
      name: string;
      value: string;
    }>(
      `repos/${target.fullName}/actions/organization-variables`,
      (page: { variables: { name: string; value: string }[] }) =>
        page.variables,
    );
    return variableList.find((variable) => variable.name === name)?.value;
  }
  const result = await github.attempt<{ value: string }>(
    "GET",
    `repos/${target.fullName}/actions/variables/${name}`,
  );
  return result.ok ? result.data?.value : undefined;
}
