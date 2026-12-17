import type { GitHub } from "../types.ts";

interface Variable {
  name: string;
  value: string;
}

/**
 * Returns the value of each variable for GitHub Actions of `scope`, such as `repos/owner/name` or `orgs/owner`, keyed by name.
 */
export async function fetchVariableMap(
  github: GitHub,
  scope: string,
): Promise<Record<string, string>> {
  const variableList = await github.requestAll<Variable>(
    `${scope}/actions/variables`,
    (page: { variables: Variable[] }) => page.variables,
  );
  return Object.fromEntries(
    variableList.map(({ name, value }) => [name, value]),
  );
}
