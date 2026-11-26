import { useLocation, useSearchParams } from "react-router";

import { ORDER_STATUSES, type OrderStatus } from "../../domain/orderStatus";
import { readChoice, readChoices, readPage } from "../../lib/searchParams";
import type { SortDirection } from "../../lib/sort";

export const ORDER_SORT_COLUMNS = ["createdAt", "total"] as const;

export type OrderSortColumn = (typeof ORDER_SORT_COLUMNS)[number];

const SORT_DIRECTIONS = ["asc", "desc"] as const;

export type OrderFilters = {
  search: string;
  statuses: OrderStatus[];
  sortColumn: OrderSortColumn;
  direction: SortDirection;
  page: number;
};

/** Newest orders first: the order a working day needs. */
const DEFAULT_SORT_COLUMN: OrderSortColumn = "createdAt";
const DEFAULT_DIRECTION: SortDirection = "desc";

/**
 * Filters, order and page of the order list, kept in the page address:
 * the link can be shared, survives a reload and works with Back.
 */
export function useOrderFilters() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();

  // Marks the history entries written by typing in the search.
  const isTypingEntry =
    (location.state as { searchTyping?: boolean } | null)?.searchTyping ===
    true;

  const filters: OrderFilters = {
    search: params.get("busca") ?? "",
    statuses: readChoices(params, "situacao", ORDER_STATUSES),
    sortColumn: readChoice(
      params,
      "ordem",
      ORDER_SORT_COLUMNS,
      DEFAULT_SORT_COLUMN,
    ),
    direction: readChoice(
      params,
      "sentido",
      SORT_DIRECTIONS,
      DEFAULT_DIRECTION,
    ),
    page: readPage(params),
  };

  /**
   * Writes the changes to the address. Letters typed in a row share one
   * history entry, so Back undoes the whole search and not one letter.
   */
  function update(
    changes: Partial<OrderFilters>,
    { typing = false }: { typing?: boolean } = {},
  ) {
    const next = { ...filters, ...changes };

    // A new filter or order starts again from the first page.
    if (changes.page === undefined) {
      next.page = 1;
    }

    // Default values stay out of the address, to keep links short.
    const nextParams = new URLSearchParams();

    if (next.search.trim() !== "") {
      nextParams.set("busca", next.search);
    }

    for (const status of next.statuses) {
      nextParams.append("situacao", status);
    }

    if (
      next.sortColumn !== DEFAULT_SORT_COLUMN ||
      next.direction !== DEFAULT_DIRECTION
    ) {
      nextParams.set("ordem", next.sortColumn);
      nextParams.set("sentido", next.direction);
    }

    if (next.page > 1) {
      nextParams.set("pagina", String(next.page));
    }

    // flushSync: the fields read their values from the address, so it must
    // change at once; as a transition, fast typing would lose letters.
    setParams(nextParams, {
      // Replace only when the previous change was also typing; a letter after
      // a click on a filter must not erase that click from the history.
      replace: typing && isTypingEntry,
      state: typing ? { searchTyping: true } : null,
      preventScrollReset: true,
      flushSync: true,
    });
  }

  /** Removes search and situations; the chosen order stays. */
  function clear() {
    update({ search: "", statuses: [] });
  }

  return { filters, update, clear };
}
