import type { Attempt, GitHub, RequestOptions } from "../types.ts";

export interface GitHubOptions {
  apiUrl: string;
  /**
   * Replaces the global `fetch`, for tests.
   */
  fetch?: typeof globalThis.fetch;
  /**
   * Refuses every request other than `GET`, for dry runs.
   */
  readOnly?: boolean;
  serverUrl: string;
  token: string;
}

const API_VERSION = "2022-11-28";
const PAGE_SIZE = "100";

async function parseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text === "") {
    return undefined;
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function errorText(data: unknown): string {
  if (typeof data === "string") {
    return data;
  }
  if (typeof data !== "object" || data == null || !("message" in data)) {
    return "";
  }
  const { errors, message } = data as { errors?: unknown; message?: unknown };
  const details =
    Array.isArray(errors) && errors.length > 0
      ? ` ${JSON.stringify(errors)}`
      : "";
  return `${String(message)}${details}`;
}

function nextPage(link: string | null): string | undefined {
  return link == null ? undefined : /<([^>]+)>;\s*rel="next"/.exec(link)?.[1];
}

/**
 * Returns a client of GitHub's REST endpoints that only relies on `fetch`.
 */
export function createGitHub({
  apiUrl,
  fetch = globalThis.fetch,
  readOnly = false,
  serverUrl,
  token,
}: GitHubOptions): GitHub {
  const baseUrl = `${apiUrl.replace(/\/+$/, "")}/`;

  function send(
    method: string,
    url: URL,
    body: unknown,
    { anonymous = false }: RequestOptions = {},
  ): Promise<Response> {
    if (readOnly && method !== "GET") {
      return Promise.reject(
        new Error(
          `${method} ${url.pathname} refused: a dry run changes nothing.`,
        ),
      );
    }
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "setup-github",
      "X-GitHub-Api-Version": API_VERSION,
    };
    if (!anonymous) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    return fetch(url, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers,
      method,
    });
  }

  async function attempt<Data>(
    method: string,
    path: string,
    body?: unknown,
    options?: RequestOptions,
  ): Promise<Attempt<Data>> {
    const response = await send(method, new URL(path, baseUrl), body, options);
    const data = (await parseBody(response)) as Data | undefined;
    return {
      data,
      error: response.ok ? "" : errorText(data) || response.statusText,
      ok: response.ok,
      status: response.status,
    };
  }

  async function request<Data>(
    method: string,
    path: string,
    body?: unknown,
    options?: RequestOptions,
  ): Promise<Data> {
    const result = await attempt<Data>(method, path, body, options);
    if (!result.ok) {
      throw new Error(
        `${method} ${path} failed (HTTP ${result.status}): ${result.error}`,
      );
    }
    return result.data as Data;
  }

  async function requestPage<Item>(
    url: URL,
    pick: (page: any) => Item[],
  ): Promise<Item[]> {
    const response = await send("GET", url, undefined);
    const data = await parseBody(response);
    if (!response.ok) {
      throw new Error(
        `GET ${url.pathname} failed (HTTP ${response.status}): ${errorText(data) || response.statusText}`,
      );
    }
    const next = nextPage(response.headers.get("link"));
    return [
      ...pick(data),
      ...(next === undefined ? [] : await requestPage(new URL(next), pick)),
    ];
  }

  function requestAll<Item>(
    path: string,
    pick: (page: any) => Item[] = (page) => page as Item[],
  ): Promise<Item[]> {
    const url = new URL(path, baseUrl);
    url.searchParams.set("per_page", PAGE_SIZE);
    return requestPage(url, pick);
  }

  return { apiUrl, attempt, request, requestAll, serverUrl };
}
