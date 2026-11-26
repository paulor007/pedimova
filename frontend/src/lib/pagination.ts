export type Page<T> = {
  items: T[];
  /** Current page, already inside the valid range */
  page: number;
  pageCount: number;
  /** Position of the first and last item shown, from 1; 0 when empty */
  first: number;
  last: number;
  total: number;
};

/**
 * The slice of rows shown on one page; an invalid page becomes the nearest
 * valid one. The page size is chosen by the screen and must be a whole
 * number from 1.
 */
export function paginate<T>(
  rows: readonly T[],
  page: number,
  pageSize: number,
): Page<T> {
  // A wrong size is a mistake in the code, not in the address: fail at once.
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new RangeError(`Invalid page size: ${pageSize}`);
  }

  const total = rows.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), pageCount);
  const start = (current - 1) * pageSize;
  const items = rows.slice(start, start + pageSize);

  return {
    items,
    page: current,
    pageCount,
    first: total === 0 ? 0 : start + 1,
    last: start + items.length,
    total,
  };
}
