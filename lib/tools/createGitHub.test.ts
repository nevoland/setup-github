import { expect, test } from "vitest";

import { createFakeFetch } from "../../test/createFakeFetch.ts";
import { createGitHub } from "./createGitHub.ts";

function client(fetch: typeof globalThis.fetch, apiUrl = "https://api.test") {
  return createGitHub({
    apiUrl,
    fetch,
    serverUrl: "https://github.test",
    token: "secret",
  });
}

test("sends the token, the API version and a JSON body", async () => {
  const { fetch, requestList } = createFakeFetch({
    "POST repos/owner/name/rulesets": { body: { id: 1 }, status: 201 },
  });
  const data = await client(fetch).request(
    "POST",
    "repos/owner/name/rulesets",
    { name: "main" },
  );
  expect(data).toEqual({ id: 1 });
  expect(requestList[0]?.body).toEqual({ name: "main" });
  expect(requestList[0]?.headers).toMatchObject({
    Authorization: "Bearer secret",
    "Content-Type": "application/json",
    "X-GitHub-Api-Version": "2022-11-28",
  });
});

test("leaves the token out of anonymous requests", async () => {
  const { fetch, requestList } = createFakeFetch({
    "POST app-manifests/code/conversions": { body: {} },
  });
  await client(fetch).request(
    "POST",
    "app-manifests/code/conversions",
    undefined,
    { anonymous: true },
  );
  expect(requestList[0]?.headers.Authorization).toBeUndefined();
});

test("keeps the path of a GitHub Enterprise Server address", async () => {
  const { fetch, requestList } = createFakeFetch({
    "GET api/v3/repos/owner/name": { body: {} },
  });
  await client(fetch, "https://ghe.test/api/v3/").request(
    "GET",
    "repos/owner/name",
  );
  expect(requestList[0]?.url.href).toBe(
    "https://ghe.test/api/v3/repos/owner/name",
  );
});

test("returns the outcome of failed attempts, and throws for failed requests", async () => {
  const { fetch } = createFakeFetch({
    "PUT repos/owner/name/pages": {
      body: { errors: [{ code: "invalid" }], message: "Validation Failed" },
      status: 422,
    },
  });
  const github = client(fetch);
  await expect(
    github.attempt("PUT", "repos/owner/name/pages", {}),
  ).resolves.toMatchObject({
    error: 'Validation Failed [{"code":"invalid"}]',
    ok: false,
    status: 422,
  });
  await expect(github.request("GET", "repos/owner/name")).rejects.toThrow(
    "GET repos/owner/name failed (HTTP 404): Not Found",
  );
});

test("returns no data for empty responses", async () => {
  const { fetch } = createFakeFetch({
    "GET repos/owner/name/vulnerability-alerts": { status: 204 },
  });
  await expect(
    client(fetch).attempt("GET", "repos/owner/name/vulnerability-alerts"),
  ).resolves.toEqual({ data: undefined, error: "", ok: true, status: 204 });
});

test("follows the next pages of lists", async () => {
  const { fetch, requestList } = createFakeFetch({
    "GET repos/owner/name/actions/organization-variables": ({ url }) =>
      url.searchParams.get("page") === "2"
        ? { body: { variables: [{ name: "B" }] } }
        : {
            body: { variables: [{ name: "A" }] },
            headers: {
              link: '<https://api.test/repos/owner/name/actions/organization-variables?page=2>; rel="next"',
            },
          },
  });
  const variableList = await client(fetch).requestAll(
    "repos/owner/name/actions/organization-variables",
    (page: { variables: { name: string }[] }) => page.variables,
  );
  expect(variableList).toEqual([{ name: "A" }, { name: "B" }]);
  expect(requestList[0]?.url.searchParams.get("per_page")).toBe("100");
});

test("throws when a page of a list fails", async () => {
  const { fetch } = createFakeFetch();
  await expect(
    client(fetch).requestAll("repos/owner/name/rulesets"),
  ).rejects.toThrow("GET /repos/owner/name/rulesets failed (HTTP 404)");
});

test("refuses every request other than GET when read-only", async () => {
  const { fetch, requestList } = createFakeFetch({
    "GET repos/owner/name": { body: {} },
  });
  const github = createGitHub({
    apiUrl: "https://api.test",
    fetch,
    readOnly: true,
    serverUrl: "https://github.test",
    token: "secret",
  });
  await expect(
    github.request("PUT", "repos/owner/name/rulesets/1", { name: "main" }),
  ).rejects.toThrow(
    "PUT /repos/owner/name/rulesets/1 refused: a dry run changes nothing.",
  );
  await github.request("GET", "repos/owner/name");
  expect(requestList.map(({ method, path }) => `${method} ${path}`)).toEqual([
    "GET repos/owner/name",
  ]);
});
