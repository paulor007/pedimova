import type { ReactNode } from "react";
import { Link } from "react-router";

type CardListProps<T> = {
  /** Name of the list for screen readers, such as "Pedidos" */
  label: string;
  rows: readonly T[];
  getRowKey: (row: T) => string;
  /** Address of the row's detail; the whole card is the link */
  getRowHref: (row: T) => string;
  /** Kept in the history entry of the detail, such as the way back here */
  rowState?: unknown;
  /** Keeps the scroll when the address changes inside the same page */
  preventScrollReset?: boolean;
  /** The 3 or 4 main fields of one row */
  renderCard: (row: T) => ReactNode;
  /** What else can be done with the row, below its card and out of its link */
  renderActions?: (row: T) => ReactNode;
};

/** Lists on narrow screens: one card per row, each opening its detail. */
export function CardList<T>({
  label,
  rows,
  getRowKey,
  getRowHref,
  rowState,
  preventScrollReset,
  renderCard,
  renderActions,
}: CardListProps<T>) {
  const actionsOf = (row: T) => {
    const actions = renderActions?.(row);
    return (
      actions && <div className="flex flex-wrap gap-2 px-4 pb-4">{actions}</div>
    );
  };

  return (
    <ul aria-label={label} className="grid gap-3 sm:grid-cols-2">
      {rows.map((row) => (
        <li
          key={getRowKey(row)}
          className="flex flex-col rounded-card border border-line bg-surface"
        >
          <Link
            to={getRowHref(row)}
            state={rowState}
            preventScrollReset={preventScrollReset}
            className="block flex-1 rounded-card p-4 transition-colors hover:bg-surface-raised/50"
          >
            {renderCard(row)}
          </Link>
          {actionsOf(row)}
        </li>
      ))}
    </ul>
  );
}
