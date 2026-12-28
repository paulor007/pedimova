import { useLocation, useNavigation, useSearchParams } from "react-router";

/** What every list keeps in the address, besides its own filters. */
export type ListAddress = Readonly<{ search: string; page: number }>;

type UpdateOptions = Readonly<{
  typing?: boolean;
  /** Leaves no entry in the history, as for a window that opens or closes */
  replace?: boolean;
}>;

/**
 * Filters, order and page of a list, kept in the page address: the link can
 * be shared, survives a reload and works with Back. `read` takes them from
 * the address and `write` puts them back, leaving the defaults out.
 */
export function useListAddress<Filters extends ListAddress>(
  read: (params: URLSearchParams) => Filters,
  write: (filters: Filters) => URLSearchParams,
) {
  const [, setParams] = useSearchParams();
  const location = useLocation();
  const navigation = useNavigation();

  // Marks the history entries written by typing in the search.
  const isTypingEntry =
    (location.state as { searchTyping?: boolean } | null)?.searchTyping ===
    true;

  // The router changes the address only after the loaders run. A change
  // made meanwhile, such as a second filter chosen at once, starts from
  // the address on its way; from the old one, it would undo the first.
  const current =
    navigation.location?.pathname === location.pathname
      ? navigation.location
      : location;
  const filters = read(new URLSearchParams(current.search));

  /**
   * Writes the changes to the address. Letters typed in a row share one
   * history entry, so Back undoes the whole search and not one letter. A
   * change that is not of the page starts again from the first one.
   */
  function update(
    changes: Partial<Filters>,
    { typing = false, replace = false }: UpdateOptions = {},
  ) {
    const next: Filters = {
      ...filters,
      ...changes,
      page: changes.page ?? 1,
    };

    // flushSync: the fields read their values from the address, so it must
    // change at once; as a transition, fast typing would lose letters.
    setParams(write(next), {
      replace: replace || (typing && isTypingEntry),
      state: typing ? { searchTyping: true } : null,
      preventScrollReset: true,
      flushSync: true,
    });
  }

  return { filters, update };
}
