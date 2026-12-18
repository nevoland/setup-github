import type { FakeRoute } from "./createFakeFetch.ts";

/**
 * Returns the routes that list the Actions variables of the `owner/name` repository, from `variableMap`, and the names of its Actions secrets, from `secretList`, none by default.
 */
export function createVariableRouteMap(
  variableMap: Record<string, string> = {},
  secretList: readonly string[] = [],
): Record<string, FakeRoute> {
  return {
    "GET repos/owner/name/actions/secrets": {
      body: {
        secrets: secretList.map((name) => ({ name })),
        total_count: secretList.length,
      },
    },
    "GET repos/owner/name/actions/variables": {
      body: {
        total_count: Object.keys(variableMap).length,
        variables: Object.entries(variableMap).map(([name, value]) => ({
          name,
          value,
        })),
      },
    },
  };
}
