import { expect, test } from "vitest";

import { createFakeFetch } from "../../test/createFakeFetch.ts";
import { createGitHub } from "./createGitHub.ts";
import { fetchVariableMap } from "./fetchVariableMap.ts";

test("returns the value of each variable of the scope, keyed by name, from every page", async () => {
  const { fetch, requestList } = createFakeFetch({
    "GET orgs/owner/actions/variables": ({ url }) =>
      url.searchParams.get("page") === "2"
        ? {
            body: {
              total_count: 2,
              variables: [{ name: "SITE_URL", value: "https://example.test" }],
            },
          }
        : {
            body: {
              total_count: 2,
              variables: [
                {
                  created_at: "2026-01-01T00:00:00Z",
                  name: "PACKAGE_REGISTRY",
                  value: "https://registry.npmjs.org",
                },
              ],
            },
            headers: {
              link: '<https://api.test/orgs/owner/actions/variables?page=2>; rel="next"',
            },
          },
  });
  const github = createGitHub({
    apiUrl: "https://api.test",
    fetch,
    serverUrl: "https://github.test",
    token: "token",
  });
  expect(await fetchVariableMap(github, "orgs/owner")).toEqual({
    PACKAGE_REGISTRY: "https://registry.npmjs.org",
    SITE_URL: "https://example.test",
  });
  expect(requestList).toHaveLength(2);
});
