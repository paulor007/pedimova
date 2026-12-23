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
}: CardListProps<T>) {
  return (
    <ul aria-label={label} className="grid gap-3 sm:grid-cols-2">
      {rows.map((row) => (
        <li key={getRowKey(row)}>
          <Link
            to={getRowHref(row)}
            state={rowState}
            preventScrollReset={preventScrollReset}
            className="block rounded-card border border-line bg-surface p-4 transition-colors hover:bg-surface-raised/50"
          >
            {renderCard(row)}
          </Link>
        </li>
      ))}
    </ul>
  );
}
