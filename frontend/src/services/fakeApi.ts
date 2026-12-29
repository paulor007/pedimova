import { httpClient, type HttpClient } from "./httpClient";
import type { LabKey } from "./labKey";

/*
 * An API for the tests of the HTTP services: a fetch that records each
 * request and answers what the test says, as the masterdata service would.
 */

/** A request as the fake API received it. */
export type ReceivedRequest = Readonly<{
  method: string;
  /** Without the address of the API, as in /products/… */
  path: string;
  /** A name that repeats has all its values */
  query: Readonly<Record<string, string | string[]>>;
  headers: Readonly<Record<string, string>>;
  body: unknown;
}>;

/** What the fake API answers: a status with JSON, or a failure of the network. */
export type FakeAnswer =
  | Readonly<{
      status: number;
      body?: unknown;
      headers?: Readonly<Record<string, string>>;
    }>
  | Error;

export type FakeApi = Readonly<{
  fetch: typeof fetch;
  client: HttpClient;
  requests: readonly ReceivedRequest[];
}>;

export const FAKE_API_URL = "/api";

function queryOf(params: URLSearchParams) {
  return Object.fromEntries(
    [...new Set(params.keys())].map((name) => {
      const values = params.getAll(name);
      return [name, values.length > 1 ? values : values[0]];
    }),
  );
}

export function fakeApi(
  answer: (request: ReceivedRequest) => FakeAnswer | Promise<FakeAnswer>,
): FakeApi {
  const requests: ReceivedRequest[] = [];

  const fetch: typeof globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input), "http://pedimova.test");
    const request: ReceivedRequest = {
      method: init.method ?? "GET",
      path: url.pathname.replace(/^\/api/, ""),
      query: queryOf(url.searchParams),
      headers: Object.fromEntries(new Headers(init.headers)),
      body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
    };
    requests.push(request);
    init.signal?.throwIfAborted();

    const result = await answer(request);
    if (result instanceof Error) {
      throw result;
    }
    const json = result.body !== undefined;
    const type =
      result.status >= 400 ? "application/problem+json" : "application/json";
    return new Response(json ? JSON.stringify(result.body) : null, {
      status: result.status,
      headers: { ...(json ? { "Content-Type": type } : {}), ...result.headers },
    });
  };

  return {
    fetch,
    client: httpClient({ baseUrl: FAKE_API_URL, fetch }),
    requests,
  };
}

/** A problem of RFC 9457, as the API writes it. */
export function problem(
  status: number,
  errors?: readonly Readonly<{ pointer: string; code: string }>[],
  type?: string,
) {
  return {
    status,
    body: {
      ...(type ? { type } : {}),
      title: "Problem",
      status,
      detail: "What the API says, for developers",
      ...(errors
        ? { errors: errors.map((e) => ({ ...e, detail: "A rule" })) }
        : {}),
    },
  };
}

/** A key of the lab kept only in the test. */
export function fakeLabKey(initial: string | null = null): LabKey {
  let kept = initial;
  return {
    read: () => kept,
    keep: (key) => {
      kept = key;
    },
    forget: () => {
      kept = null;
    },
    subscribe: () => () => {},
  };
}
