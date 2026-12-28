import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeApi, problem } from "./fakeApi";
import {
  NoAnswerError,
  apiBaseUrl,
  call,
  failureOf,
  deletionHeaders,
  fieldsOf,
  httpClient,
  ifMatch,
  isMissing,
} from "./httpClient";
import { ServiceError } from "./serviceCall";

afterEach(() => {
  vi.useRealTimers();
});

const MESSAGES = { unavailable: "Não foi possível salvar agora." };

describe("the address of the API", () => {
  it.each([
    [undefined, "/api"],
    ["", "/api"],
    ["  ", "/api"],
    ["https://api.example.com/", "https://api.example.com"],
    ["http://127.0.0.1:8081", "http://127.0.0.1:8081"],
    ["/gateway/api//", "/gateway/api"],
  ])("is %j → %s", (configured, address) => {
    expect(apiBaseUrl(configured)).toBe(address);
  });
});

describe("a request", () => {
  it("goes to the address of the API, with the query it was given", async () => {
    const api = fakeApi(() => ({ status: 200, body: { ok: true } }));

    const answer = await api.client({
      method: "GET",
      path: "/products",
      query: {
        search: "café",
        category: undefined,
        active: false,
        page: 2,
        x: "",
        productId: ["a", "b"],
        none: [],
      },
    });

    expect(answer).toEqual({ status: 200, body: { ok: true }, etag: null });
    expect(api.requests).toEqual([
      {
        method: "GET",
        path: "/products",
        query: {
          search: "café",
          active: "false",
          page: "2",
          productId: ["a", "b"],
        },
        headers: { accept: "application/json, application/problem+json" },
        body: undefined,
      },
    ]);
  });

  it("sends its body as JSON, with the headers it was given", async () => {
    const api = fakeApi(() => ({
      status: 201,
      body: {},
      headers: { ETag: '"0"' },
    }));

    const answer = await api.client({
      method: "PUT",
      path: "/products/1",
      body: { name: "Grampeador" },
      headers: ifMatch(3),
    });

    expect(answer.etag).toBe('"0"');
    expect(api.requests[0]).toMatchObject({
      method: "PUT",
      headers: { "content-type": "application/json", "if-match": '"3"' },
      body: { name: "Grampeador" },
    });
  });

  it("reads no body from 204, nor from an answer that is not JSON", async () => {
    const answers = [
      new Response(null, { status: 204 }),
      new Response("<html>Bad Gateway</html>", {
        status: 502,
        headers: { "Content-Type": "text/html" },
      }),
    ];
    const client = httpClient({
      baseUrl: "/api",
      fetch: async () => answers.shift()!,
    });

    expect(await client({ method: "DELETE", path: "/a" })).toEqual({
      status: 204,
      body: null,
      etag: null,
    });
    expect(await client({ method: "GET", path: "/a" })).toEqual({
      status: 502,
      body: null,
      etag: null,
    });
  });

  it("gets no answer when the network fails or the JSON is broken", async () => {
    const answers: (() => Promise<Response>)[] = [
      () => Promise.reject(new TypeError("Failed to fetch")),
      async () =>
        new Response("{ broken", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    ];
    const client = httpClient({
      baseUrl: "/api",
      fetch: () => answers.shift()!(),
    });

    await expect(client({ method: "GET", path: "/a" })).rejects.toThrow(
      NoAnswerError,
    );
    await expect(client({ method: "GET", path: "/a" })).rejects.toThrow(
      NoAnswerError,
    );
  });

  it("gives up an answer that takes longer than the limit", async () => {
    vi.useFakeTimers();
    let received: AbortSignal | undefined;
    const client = httpClient({
      baseUrl: "/api",
      timeoutMs: 1000,
      fetch: (_input, init) => {
        received = init?.signal ?? undefined;
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(init.signal?.reason),
          );
        });
      },
    });

    const request = client({ method: "GET", path: "/slow" });
    const outcome = expect(request).rejects.toThrow(
      "No answer from GET /slow in 1000 ms",
    );
    await vi.advanceTimersByTimeAsync(1000);

    await outcome;
    expect(received?.aborted).toBe(true);
  });

  // React Router gives up the calls of a page the person left: the call
  // rejects with the reason of the signal, and the request stops too.
  it("stops when the caller gives up, with the caller's reason", async () => {
    const controller = new AbortController();
    let received: AbortSignal | undefined;
    const client = httpClient({
      baseUrl: "/api",
      fetch: (_input, init) => {
        received = init?.signal ?? undefined;
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        });
      },
    });

    const request = client({
      method: "GET",
      path: "/a",
      signal: controller.signal,
    });
    controller.abort(new Error("left the page"));

    await expect(request).rejects.toThrow("left the page");
    expect(received?.aborted).toBe(true);
  });

  it("is not sent when the caller already gave up", async () => {
    const api = fakeApi(() => ({ status: 200, body: {} }));

    await expect(
      api.client({
        method: "GET",
        path: "/a",
        signal: AbortSignal.abort("gone"),
      }),
    ).rejects.toBe("gone");
    expect(api.requests).toEqual([]);
  });
});

describe("the access token", () => {
  function answering(status: number) {
    const requests: Headers[] = [];
    const fetch: typeof globalThis.fetch = async (_input, init = {}) => {
      requests.push(new Headers(init.headers));
      return new Response(null, { status });
    };
    return { fetch, requests };
  }

  it("goes in the Authorization header of every call", async () => {
    const api = answering(204);
    const client = httpClient({
      baseUrl: "/api",
      fetch: api.fetch,
      accessToken: async () => "token-da-sessao",
    });

    await client({ method: "GET", path: "/products" });
    await client({ method: "DELETE", path: "/products/1/active" });

    expect(api.requests.map((headers) => headers.get("Authorization"))).toEqual(
      ["Bearer token-da-sessao", "Bearer token-da-sessao"],
    );
  });

  it("is left out when there is no session", async () => {
    const api = answering(204);
    const client = httpClient({
      baseUrl: "/api",
      fetch: api.fetch,
      accessToken: async () => null,
    });

    await client({ method: "GET", path: "/products" });

    expect(api.requests[0]?.has("Authorization")).toBe(false);
  });

  // The header of the call cannot replace the token of the session.
  it("is not replaced by a header of the call", async () => {
    const api = answering(204);
    const client = httpClient({
      baseUrl: "/api",
      fetch: api.fetch,
      accessToken: async () => "token-da-sessao",
    });

    await client({
      method: "GET",
      path: "/products",
      headers: { Authorization: "Bearer outro" },
    });

    expect(api.requests[0]?.get("Authorization")).toBe(
      "Bearer token-da-sessao",
    );
  });

  it("is not sent when the caller gives up while the token renews", async () => {
    const api = answering(204);
    const controller = new AbortController();
    const client = httpClient({
      baseUrl: "/api",
      fetch: api.fetch,
      accessToken: () =>
        new Promise((resolve) => setTimeout(() => resolve("renovado"), 20)),
    });

    const request = client({
      method: "GET",
      path: "/products",
      signal: controller.signal,
    });
    controller.abort(new Error("left the page"));

    await expect(request).rejects.toThrow("left the page");
    expect(api.requests).toEqual([]);
  });

  it("tells the session when the API refuses it with 401", async () => {
    const onUnauthorized = vi.fn();
    const refused = httpClient({
      baseUrl: "/api",
      fetch: answering(401).fetch,
      accessToken: async () => "vencido",
      onUnauthorized,
    });
    const forbidden = httpClient({
      baseUrl: "/api",
      fetch: answering(403).fetch,
      accessToken: async () => "valido",
      onUnauthorized,
    });

    await forbidden({ method: "POST", path: "/products", body: {} });
    expect(onUnauthorized).not.toHaveBeenCalled();

    await refused({ method: "GET", path: "/products" });
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });
});

describe("an answer that is not the success", () => {
  it.each([
    [
      400,
      [{ pointer: "#/name", code: "NotBlank" }],
      "INVALID",
      "Confira os campos destacados.",
    ],
    [400, undefined, "INVALID", "Confira os campos destacados."],
    [
      409,
      [{ pointer: "#/sku", code: "Unique" }],
      "INVALID",
      "Confira os campos destacados.",
    ],
    [
      409,
      undefined,
      "OUTDATED",
      "Este cadastro mudou depois que você o abriu. Confira a versão atual antes de salvar.",
    ],
    [
      412,
      undefined,
      "OUTDATED",
      "Este cadastro mudou depois que você o abriu. Confira a versão atual antes de salvar.",
    ],
    [
      428,
      undefined,
      "OUTDATED",
      "Este cadastro mudou depois que você o abriu. Confira a versão atual antes de salvar.",
    ],
    [404, undefined, "NOT_FOUND", "Este cadastro não existe mais."],
    [
      401,
      undefined,
      "SESSION_ENDED",
      "Sua sessão terminou. Entre de novo para continuar.",
    ],
    [403, undefined, "FORBIDDEN", "Seu perfil não permite esta ação."],
    [405, undefined, "UNAVAILABLE", "Não foi possível salvar agora."],
    [
      422,
      undefined,
      "UNCONFIRMED",
      "O que você digitou não é o código deste cadastro. Nada foi excluído.",
    ],
    [500, undefined, "UNAVAILABLE", "Não foi possível salvar agora."],
    [503, undefined, "UNAVAILABLE", "Não foi possível salvar agora."],
  ] as const)("%i with fields %j is %s", (status, errors, kind, message) => {
    const { body } = problem(status, errors);
    const error = failureOf({ status, body, etag: null }, MESSAGES);

    expect(error).toBeInstanceOf(ServiceError);
    expect([error.kind, error.message]).toEqual([kind, message]);
  });

  // The one 409 that reading the record again does not solve.
  it("tells a record in use by the type of the problem", () => {
    const { body } = problem(
      409,
      undefined,
      "urn:pedimova:problem:record-in-use",
    );

    expect(
      failureOf({ status: 409, body, etag: null }, MESSAGES),
    ).toMatchObject({
      kind: "IN_USE",
      message:
        "Este cadastro já foi usado e não pode ser excluído. Você pode desativá-lo.",
    });
  });

  it("tells an earlier attempt recorded by the type of the problem", () => {
    const { body } = problem(
      422,
      undefined,
      "urn:pedimova:problem:idempotency-key-reused",
    );

    expect(
      failureOf({ status: 422, body, etag: null }, MESSAGES),
    ).toMatchObject({
      kind: "ALREADY_RECORDED",
      message:
        "Uma tentativa anterior já foi registrada. Confira antes de repetir.",
    });
  });

  // Nothing was written, which is not certain of any other 503.
  it("says why a movement waited for the masterdata service", () => {
    const { body } = problem(
      503,
      undefined,
      "urn:pedimova:problem:use-not-registered",
    );
    const answer = { status: 503, body, etag: null };

    expect(
      failureOf(answer, { ...MESSAGES, nothingRecorded: "Nada foi feito." }),
    ).toMatchObject({ kind: "UNAVAILABLE", message: "Nada foi feito." });
    expect(failureOf(answer, MESSAGES)).toMatchObject({
      kind: "UNAVAILABLE",
      message: MESSAGES.unavailable,
    });
  });

  it("uses the messages of the call, when it has them", () => {
    const messages = {
      unavailable: "Não foi possível salvar o produto agora.",
      invalid: "Confira o produto.",
      outdated: "Este produto mudou.",
      notFound: "Este produto não existe mais.",
    };
    const messageOf = (status: number, fields?: boolean) =>
      failureOf(
        {
          ...problem(
            status,
            fields ? [{ pointer: "#/sku", code: "Unique" }] : undefined,
          ),
          etag: null,
        },
        messages,
      ).message;

    expect([400, 412, 404, 500].map((status) => messageOf(status))).toEqual([
      "Confira o produto.",
      "Este produto mudou.",
      "Este produto não existe mais.",
      "Não foi possível salvar o produto agora.",
    ]);
    expect(messageOf(409, true)).toBe("Confira o produto.");
  });

  it("points at each field the API refused, nested ones too", () => {
    const { body } = problem(400, [
      { pointer: "#/address/postalCode", code: "Pattern" },
      { pointer: "#/document", code: "ValidDocument" },
      { pointer: "#/items/0/sku", code: "NotBlank" },
      { pointer: "#/a~1b/c~0d", code: "Size" },
    ]);

    expect(fieldsOf(body)).toEqual([
      { field: "address.postalCode", rule: "Pattern" },
      { field: "document", rule: "ValidDocument" },
      { field: "items.0.sku", rule: "NotBlank" },
      { field: "a/b.c~d", rule: "Size" },
    ]);
  });

  it.each([null, "text", {}, { errors: "no" }, { errors: [{ pointer: 1 }] }])(
    "has no fields in %j",
    (body) => {
      expect(fieldsOf(body)).toEqual([]);
    },
  );
});

describe("a call", () => {
  it("answers the body of the success", async () => {
    const api = fakeApi(() => ({ status: 201, body: { id: "1" } }));

    await expect(
      call(api.client, { method: "POST", path: "/a", body: {} }, 201, MESSAGES),
    ).resolves.toEqual({ status: 201, body: { id: "1" }, etag: null });
  });

  it("rejects another status, even a success, with a ServiceError", async () => {
    const api = fakeApi(() => ({ status: 200, body: {} }));

    await expect(
      call(api.client, { method: "POST", path: "/a" }, 201, MESSAGES),
    ).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message: MESSAGES.unavailable,
    });
  });

  it("says the API is unavailable when no answer comes", async () => {
    const api = fakeApi(() => new TypeError("Failed to fetch"));

    const failure = call(
      api.client,
      { method: "GET", path: "/a" },
      200,
      MESSAGES,
    );

    await expect(failure).rejects.toBeInstanceOf(ServiceError);
    await expect(failure).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message: MESSAGES.unavailable,
      cause: expect.any(NoAnswerError),
    });
  });

  it("lets the reason of a call given up through", async () => {
    const api = fakeApi(() => ({ status: 200, body: {} }));

    await expect(
      call(
        api.client,
        { method: "GET", path: "/a", signal: AbortSignal.abort("gone") },
        200,
        MESSAGES,
      ),
    ).rejects.toBe("gone");
  });
});

describe("the headers of a deletion", () => {
  it("are the version read and what the person typed", () => {
    expect(deletionHeaders(7, "ESC-010")).toEqual({
      "If-Match": '"7"',
      "Deletion-Confirmation": "ESC-010",
    });
  });
});

describe("a record that is missing", () => {
  it.each([
    [new ServiceError("NOT_FOUND", "x"), true],
    [new ServiceError("INVALID", "x"), true],
    [new ServiceError("OUTDATED", "x"), false],
    [new ServiceError("UNAVAILABLE", "x"), false],
    [new Error("x"), false],
  ])("%s is missing: %s", (error, missing) => {
    expect(isMissing(error)).toBe(missing);
  });
});
