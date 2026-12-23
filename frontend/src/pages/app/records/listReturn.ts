import { useLocation, type To } from "react-router";

/**
 * What a list leaves in the history entry of the record it opens: its own
 * filters, order and page, as they are in the address. A reload keeps the
 * entry; a link opened in another tab, or shared, has none.
 */
export type ListReturn = Readonly<{ listSearch: string }>;

/** For the links of a list to its records: the state that brings back here. */
export function useListState(): ListReturn {
  return { listSearch: useLocation().search };
}

/**
 * The way back from a record to its list, with the filters the person had
 * there, and the state to pass on when the record changes address, as a new
 * one does once saved. The path is always the one given: the history entry
 * only fills in the filters, which the list reads as any others.
 */
export function useListReturn(listPath: string): {
  to: To;
  state: ListReturn;
} {
  const { state } = useLocation();
  const listSearch = searchOf(state);

  return {
    to: { pathname: listPath, search: listSearch },
    state: { listSearch },
  };
}

function searchOf(state: unknown): string {
  return typeof state === "object" &&
    state !== null &&
    "listSearch" in state &&
    typeof state.listSearch === "string"
    ? state.listSearch
    : "";
}
