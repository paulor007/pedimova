/** Tells whether a text is one of the allowed values, narrowing its type. */
export function isOneOf<T extends string>(
  value: string,
  allowed: readonly T[],
): value is T {
  return (allowed as readonly string[]).includes(value);
}

/** Page from the address; anything that is not a whole number from 1 is page 1. */
export function readPage(params: URLSearchParams, key = "pagina"): number {
  const page = Number(params.get(key));

  return Number.isInteger(page) && page >= 1 ? page : 1;
}

/** Allowed values of a repeated key, such as ?situacao=PAID&situacao=SHIPPED. */
export function readChoices<T extends string>(
  params: URLSearchParams,
  key: string,
  allowed: readonly T[],
): T[] {
  const unique = new Set(params.getAll(key));

  return [...unique].filter((value) => isOneOf(value, allowed));
}

/** One allowed value, or the fallback when it is missing or unknown. */
export function readChoice<T extends string>(
  params: URLSearchParams,
  key: string,
  allowed: readonly T[],
  fallback: T,
): T {
  const value = params.get(key);

  return value !== null && isOneOf(value, allowed) ? value : fallback;
}
