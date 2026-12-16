export interface FakeRequest {
  body: unknown;
  headers: Record<string, string>;
  method: string;
  /**
   * Path without the leading slash, such as `repos/owner/name`.
   */
  path: string;
  url: URL;
}

export interface FakeResponse {
  body?: unknown;
  headers?: Record<string, string>;
  status?: number;
}

export type FakeRoute = FakeResponse | ((request: FakeRequest) => FakeResponse);

/**
 * Returns a `fetch` that answers from `routeMap`, keyed by method and path such as `GET repos/owner/name`, with 404 for the others, and the list of the requests it received.
 */
export function createFakeFetch(routeMap: Record<string, FakeRoute> = {}): {
  fetch: typeof globalThis.fetch;
  requestList: FakeRequest[];
} {
  const requestList: FakeRequest[] = [];
  function fakeFetch(
    input: string | URL | Request,
    init: RequestInit = {},
  ): Promise<Response> {
    const url = new URL(input instanceof Request ? input.url : input);
    const method = init.method ?? "GET";
    const request: FakeRequest = {
      body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
      headers: (init.headers ?? {}) as Record<string, string>,
      method,
      path: url.pathname.replace(/^\//, ""),
      url,
    };
    requestList.push(request);
    const route = routeMap[`${method} ${request.path}`];
    const response =
      route === undefined
        ? { body: { message: "Not Found" }, status: 404 }
        : typeof route === "function"
          ? route(request)
          : route;
    const status = response.status ?? 200;
    return Promise.resolve(
      new Response(
        response.body === undefined || status === 204
          ? null
          : JSON.stringify(response.body),
        { headers: response.headers, status },
      ),
    );
  }
  return { fetch: fakeFetch as typeof globalThis.fetch, requestList };
}

/**
 * Lists the requests other than `GET` ones, as `METHOD path`.
 */
export function changeList(requestList: FakeRequest[]): string[] {
  return requestList
    .filter(({ method }) => method !== "GET")
    .map(({ method, path }) => `${method} ${path}`);
}
