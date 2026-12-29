import type { FieldProblem as ApiFieldProblem, Problem } from "./masterdataApi";
import { ServiceError, type FieldProblem } from "./serviceCall";

/*
 * The one way the services reach an API: fetch, with the address of the
 * environment, the access token of the session, a time limit, and the
 * answers read as the API writes them (JSON, or RFC 9457 problems for
 * errors). No screen calls fetch, and no screen sees the token.
 */

/**
 * A value of the query string; undefined and "" are left out, and a list
 * repeats its name, once for each value.
 */
type QueryValue = string | number | boolean | readonly string[] | undefined;

export type HttpRequest = Readonly<{
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** From the root of the API, with the ids already in it, as in /products/… */
  path: string;
  query?: Readonly<Record<string, QueryValue>>;
  /** Sent as JSON */
  body?: unknown;
  headers?: Readonly<Record<string, string>>;
  signal?: AbortSignal;
}>;

/** What the API answered, whatever the status. */
export type HttpAnswer = Readonly<{
  status: number;
  /** The JSON of the answer, or null when it has none */
  body: unknown;
  /** The ETag header, which holds the version of a record */
  etag: string | null;
}>;

export type HttpClient = (request: HttpRequest) => Promise<HttpAnswer>;

/**
 * No answer came: the API is not running, the network failed, the answer
 * could not be read or took longer than the limit.
 */
export class NoAnswerError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "NoAnswerError";
  }
}

export type HttpClientOptions = Readonly<{
  /** Address of the API, as in /api or https://api.example.com */
  baseUrl: string;
  /** Longest wait for an answer; a call that waits more gets no answer */
  timeoutMs?: number;
  /** For the tests; the browser's fetch otherwise */
  fetch?: typeof fetch;
  /**
   * The access token of the session, sent in the Authorization header of
   * every call; none is sent when it answers null.
   */
  accessToken?: () => Promise<string | null>;
  /** Told when the API answers 401: it no longer accepts the session. */
  onUnauthorized?: () => void;
}>;

/** Long enough for a slow network, short enough for the person waiting. */
export const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * The address of the API in this build: VITE_API_URL, or /api, which the
 * development server passes on to the services (vite.config.ts).
 */
export function apiBaseUrl(
  configured: string | undefined = import.meta.env.VITE_API_URL,
): string {
  const address = configured?.trim() || "/api";
  return address.replace(/\/+$/, "");
}

export function httpClient({
  baseUrl,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetch: send = (...args) => globalThis.fetch(...args),
  accessToken,
  onUnauthorized = () => {},
}: HttpClientOptions): HttpClient {
  return async ({ method, path, query, body, headers, signal }) => {
    signal?.throwIfAborted();
    // Waits only when there is a session to ask; a call given up meanwhile
    // is never sent.
    const token = accessToken === undefined ? null : await accessToken();
    signal?.throwIfAborted();

    // One signal for fetch: the caller's, or the time limit.
    const controller = new AbortController();
    const giveUp = () => controller.abort(signal?.reason);
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    signal?.addEventListener("abort", giveUp, { once: true });

    try {
      const response = await send(urlOf(baseUrl, path, query), {
        method,
        headers: {
          Accept: "application/json, application/problem+json",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...headers,
          ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      if (response.status === 401) {
        onUnauthorized();
      }
      return {
        status: response.status,
        body: await jsonOf(response),
        etag: response.headers.get("ETag"),
      };
    } catch (error) {
      // A call the caller gave up rejects with its reason, as CallOptions
      // promises; anything else means no usable answer came.
      signal?.throwIfAborted();
      throw new NoAnswerError(
        controller.signal.aborted
          ? `No answer from ${method} ${path} in ${timeoutMs} ms`
          : `No answer from ${method} ${path}`,
        { cause: error },
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", giveUp);
    }
  };
}

function urlOf(
  baseUrl: string,
  path: string,
  query: HttpRequest["query"],
): string {
  const parameters = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    const values = Array.isArray(value) ? value : [value];
    for (const one of values) {
      if (one !== undefined && one !== "") {
        parameters.append(name, String(one));
      }
    }
  }
  const search = parameters.toString();
  return `${baseUrl}${path}${search === "" ? "" : `?${search}`}`;
}

// An answer without JSON, such as 204 or the page of a proxy, has no body.
async function jsonOf(response: Response): Promise<unknown> {
  const type = response.headers.get("Content-Type") ?? "";
  if (response.status === 204 || response.status === 304) {
    return null;
  }
  if (!/^application\/(problem\+)?json\b/i.test(type)) {
    await response.body?.cancel();
    return null;
  }
  return response.json();
}

/** The status of a success and the messages of a call, for the person. */
export type CallMessages = Readonly<{
  /** When the API does not answer, or answers something unexpected */
  unavailable: string;
  /** When the API refuses fields of the request */
  invalid?: string;
  /** When the record changed since it was read */
  outdated?: string;
  /** When the record of a change no longer exists */
  notFound?: string;
  /** When the record was already used, and cannot be deleted */
  inUse?: string;
  /** When a rule refuses it, such as a deletion confirmed with another code */
  unconfirmed?: string;
  /** When the key of the request already made something else */
  alreadyRecorded?: string;
  /** When the masterdata service did not answer, and so nothing was made */
  nothingRecorded?: string;
  /** When the customer of an order does not exist, or is inactive */
  customerUnavailable?: string;
  /** When some product of an order does not exist, or is inactive */
  productsUnavailable?: string;
}>;

const INVALID = "Confira os campos destacados.";
const SESSION_ENDED = "Sua sessão terminou. Entre de novo para continuar.";
const FORBIDDEN = "Seu perfil não permite esta ação.";
const OUTDATED =
  "Este cadastro mudou depois que você o abriu. Confira a versão atual antes de salvar.";
const NOT_FOUND = "Este cadastro não existe mais.";
const IN_USE =
  "Este cadastro já foi usado e não pode ser excluído. Você pode desativá-lo.";
const ALREADY_RECORDED =
  "Uma tentativa anterior já foi registrada. Confira antes de repetir.";
export const LAB_ENDED =
  "A sessão de laboratório deste navegador terminou. Inicie outra para continuar.";
const LAB_FULL =
  "Todas as vagas do laboratório estão ocupadas. Tente de novo em instantes.";
const ANOTHER_LAB_SESSION =
  "Isto é de outra sessão de laboratório, e só o navegador que a abriu pode mexer.";
const UNCONFIRMED =
  "O que você digitou não é o código deste cadastro. Nada foi excluído.";

/** The type the API gives the problem of deleting a record already used. */
const RECORD_IN_USE = "urn:pedimova:problem:record-in-use";
/** The type of a key that belongs to a request with other values. */
const IDEMPOTENCY_KEY_REUSED = "urn:pedimova:problem:idempotency-key-reused";
/**
 * The types of a movement, or an order, that was not made because the
 * masterdata service did not mark its records as used (RN17).
 */
const NOTHING_RECORDED: readonly unknown[] = [
  "urn:pedimova:problem:use-not-registered",
  "urn:pedimova:problem:masterdata-unavailable",
];
/** The types of an order whose customer, or products, cannot be used. */
const CUSTOMER_UNAVAILABLE = "urn:pedimova:problem:customer-unavailable";
const PRODUCTS_UNAVAILABLE = "urn:pedimova:problem:products-unavailable";
/** The type of a card that is not one of the tests, from the provider. */
const CARD_NOT_ACCEPTED = "urn:pedimova:problem:card-not-accepted";
/** The types of the lab (ADR 0035): no place, no session, and not one's own. */
const LAB_IS_FULL = "urn:pedimova:problem:lab-full";
const LAB_SESSION_NOT_OPEN = "urn:pedimova:problem:lab-session-not-open";
const OF_ANOTHER_LAB_SESSION = "urn:pedimova:problem:another-lab-session";
/** The rule of the fields of those two, which the API names by their type. */
export const UNAVAILABLE_RECORD = "Unavailable";

/**
 * Turns an answer that is not the success of the call into a ServiceError
 * a screen can act on, with its message:
 *
 * - 400, and 409 with fields (a value already taken): INVALID;
 * - 409 with the type of a record in use: IN_USE;
 * - 409 with the types of the lab: LAB_FULL and LAB_ENDED;
 * - 412 (another version), 428 (no version) and any other 409 (two changes
 *   at the same moment): OUTDATED;
 * - 422 with the type of a key already used: ALREADY_RECORDED;
 * - 422 for a customer or products an order cannot have: INVALID, with
 *   customerId or, for each product, items.<id> as the field;
 * - 422 for a card that is not accepted: INVALID, with its fields;
 * - any other 422 (a deletion confirmed with something else): UNCONFIRMED;
 * - 404: NOT_FOUND;
 * - 401 (no valid token): SESSION_ENDED; 403 (a profile without the
 *   permission): FORBIDDEN;
 * - anything else, such as a server error or a proxy without the API:
 *   UNAVAILABLE.
 */
export function failureOf(
  answer: HttpAnswer,
  messages: CallMessages,
): ServiceError {
  const fields = fieldsOf(answer.body);
  const type = (answer.body as Partial<Problem> | null)?.type;
  const cause = new Error(`The API answered ${answer.status}`);
  switch (answer.status) {
    case 400:
      return new ServiceError("INVALID", messages.invalid ?? INVALID, {
        fields,
        cause,
      });
    case 409:
      if (type === RECORD_IN_USE) {
        return new ServiceError("IN_USE", messages.inUse ?? IN_USE, { cause });
      }
      if (type === LAB_IS_FULL) {
        return new ServiceError("LAB_FULL", LAB_FULL, { cause });
      }
      if (type === LAB_SESSION_NOT_OPEN) {
        return new ServiceError("LAB_ENDED", LAB_ENDED, { cause });
      }
      return fields.length > 0
        ? new ServiceError("INVALID", messages.invalid ?? INVALID, {
            fields,
            cause,
          })
        : new ServiceError("OUTDATED", messages.outdated ?? OUTDATED, {
            cause,
          });
    case 412:
    case 428:
      return new ServiceError("OUTDATED", messages.outdated ?? OUTDATED, {
        cause,
      });
    case 422:
      if (type === IDEMPOTENCY_KEY_REUSED) {
        return new ServiceError(
          "ALREADY_RECORDED",
          messages.alreadyRecorded ?? ALREADY_RECORDED,
          { cause },
        );
      }
      if (type === CUSTOMER_UNAVAILABLE || type === PRODUCTS_UNAVAILABLE) {
        return new ServiceError(
          "INVALID",
          (type === CUSTOMER_UNAVAILABLE
            ? messages.customerUnavailable
            : messages.productsUnavailable) ??
            messages.invalid ??
            INVALID,
          { fields: unavailableRecords(answer.body), cause },
        );
      }
      if (type === CARD_NOT_ACCEPTED) {
        return new ServiceError("INVALID", messages.invalid ?? INVALID, {
          fields,
          cause,
        });
      }
      return new ServiceError(
        "UNCONFIRMED",
        messages.unconfirmed ?? UNCONFIRMED,
        { cause },
      );
    case 404:
      return new ServiceError("NOT_FOUND", messages.notFound ?? NOT_FOUND, {
        cause,
      });
    case 401:
      return new ServiceError("SESSION_ENDED", SESSION_ENDED, { cause });
    case 403:
      return new ServiceError(
        "FORBIDDEN",
        type === OF_ANOTHER_LAB_SESSION ? ANOTHER_LAB_SESSION : FORBIDDEN,
        { cause },
      );
    default:
      return new ServiceError(
        "UNAVAILABLE",
        (NOTHING_RECORDED.includes(type) && messages.nothingRecorded) ||
          messages.unavailable,
        { cause },
      );
  }
}

/**
 * The fields of a problem, from the JSON Pointer of each one: #/address/state
 * becomes address.state, the path the forms use.
 */
export function fieldsOf(body: unknown): FieldProblem[] {
  const errors = (body as Partial<Problem> | null)?.errors;
  if (!Array.isArray(errors)) {
    return [];
  }
  return errors
    .filter(
      (error): error is ApiFieldProblem =>
        typeof error?.pointer === "string" && typeof error?.code === "string",
    )
    .map((error) => ({
      field: error.pointer
        .replace(/^#\//, "")
        .split("/")
        .map((step) => step.replaceAll("~1", "/").replaceAll("~0", "~"))
        .join("."),
      rule: error.code,
    }));
}

/** What an order cannot have: the products of the problem, or its customer. */
function unavailableRecords(body: unknown): FieldProblem[] {
  const products = (body as { productIds?: unknown } | null)?.productIds;
  const fields = Array.isArray(products)
    ? products.map((id) => `items.${id}`)
    : ["customerId"];
  return fields.map((field) => ({ field, rule: UNAVAILABLE_RECORD }));
}

/**
 * Sends a call and answers its body when the status is the success, or one
 * of them; any other answer, or none, rejects with a ServiceError.
 */
export async function call<Body>(
  client: HttpClient,
  request: HttpRequest,
  success: number | readonly number[],
  messages: CallMessages,
): Promise<Readonly<{ status: number; body: Body; etag: string | null }>> {
  let answer: HttpAnswer;
  try {
    answer = await client(request);
  } catch (error) {
    if (error instanceof NoAnswerError) {
      throw new ServiceError("UNAVAILABLE", messages.unavailable, {
        cause: error,
      });
    }
    throw error;
  }
  const { status, body, etag } = answer;
  if (![success].flat().includes(status)) {
    throw failureOf(answer, messages);
  }
  return { status, body: body as Body, etag };
}

/** The version in the ETag of a record, which the API may write as weak. */
export function versionOf(etag: string | null): number {
  const version = /^(?:W\/)?"(\d+)"$/.exec(etag ?? "")?.[1];
  if (version === undefined) {
    throw new Error(`An answer without the version of the record: ${etag}`);
  }
  return Number(version);
}

/** If-Match for a change over this version: the ETag the API gave it. */
export function ifMatch(version: number): Readonly<Record<string, string>> {
  return { "If-Match": `"${version}"` };
}

/**
 * The headers of a deletion (RN17): the version the person read, and what
 * they typed to confirm it, which the API compares with the record. It goes
 * in a header because addresses are kept in logs, and a document is personal
 * data.
 */
export function deletionHeaders(
  version: number,
  confirmation: string,
): Readonly<Record<string, string>> {
  return { ...ifMatch(version), "Deletion-Confirmation": confirmation };
}

/**
 * A read of one record that found none: 404 for an id no record has, and
 * INVALID for a text that is not an id, which no record can have either.
 */
export function isMissing(error: unknown): boolean {
  return (
    error instanceof ServiceError &&
    (error.kind === "NOT_FOUND" || error.kind === "INVALID")
  );
}
