export type SortDirection = "asc" | "desc";

/** Compares text the way people expect: accents and numbers in order. */
const collator = new Intl.Collator("pt-BR", {
  numeric: true,
  sensitivity: "base",
});

/** New array with the rows in order of the given value; the original stays. */
export function sortRows<T>(
  rows: readonly T[],
  getValue: (row: T) => string | number,
  direction: SortDirection,
): T[] {
  const sign = direction === "asc" ? 1 : -1;

  // Copy first, then sort: toSorted() is missing in Firefox 114, which is
  // still inside the browsers Vite builds for.
  return [...rows].sort((a, b) => {
    const first = getValue(a);
    const second = getValue(b);

    const order =
      typeof first === "number" && typeof second === "number"
        ? first - second
        : collator.compare(String(first), String(second));

    return order * sign;
  });
}
