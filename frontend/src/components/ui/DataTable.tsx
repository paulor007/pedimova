import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { Link } from "react-router";

import { cn } from "../../lib/cn";
import type { SortDirection } from "../../lib/sort";

export type Column<T> = {
  /** Unique name of the column, also used to remember the sort */
  id: string;
  header: string;
  /** What the cell shows for one row */
  cell: (row: T) => ReactNode;
  /** "end" for numbers and money, which line up on the right */
  align?: "start" | "end";
  /** Value to sort by; without it, the column cannot be sorted */
  sortValue?: (row: T) => string | number;
};

export type SortState = {
  columnId: string;
  direction: SortDirection;
};

type DataTableProps<T> = {
  /** Name of the table for screen readers, such as "Pedidos" */
  caption: string;
  columns: readonly Column<T>[];
  rows: readonly T[];
  getRowKey: (row: T) => string;
  /** Address of the row's detail */
  getRowHref: (row: T) => string;
  /** The column whose cell is the link to the detail; the first, if not said */
  linkColumnId?: string;
  /** Kept in the history entry of the detail, such as the way back here */
  rowState?: unknown;
  /** Less space between the columns, for a table with many of them */
  dense?: boolean;
  /** Keeps the scroll when the address changes inside the same page */
  preventScrollReset?: boolean;
  sort: SortState;
  onSortChange: (sort: SortState) => void;
};

const ALIGN_CLASSES = {
  start: "text-left",
  end: "text-right tabular-nums",
} as const;

/** A click anywhere on the row opens it, through the link to its detail. */
function openRow(event: MouseEvent<HTMLTableRowElement>) {
  const clicked = event.target;

  // Links and buttons handle their own clicks, and selecting text must not
  // open the row.
  if (
    (clicked instanceof Element && clicked.closest("a, button")) ||
    window.getSelection()?.toString()
  ) {
    return;
  }

  event.currentTarget
    .querySelector<HTMLAnchorElement>("a[data-row-link]")
    ?.click();
}

/**
 * Table for lists on wide screens. It shows the rows it receives and reports
 * sort changes; whoever owns the data does the sorting.
 */
export function DataTable<T>({
  caption,
  columns,
  rows,
  getRowKey,
  getRowHref,
  linkColumnId = columns[0]?.id,
  rowState,
  dense = false,
  preventScrollReset,
  sort,
  onSortChange,
}: DataTableProps<T>) {
  const cellSpace = dense ? "px-3" : "px-4";

  function toggleSort(columnId: string) {
    const direction =
      sort.columnId === columnId && sort.direction === "asc" ? "desc" : "asc";

    onSortChange({ columnId, direction });
  }

  return (
    <div className="overflow-x-auto rounded-card border border-line">
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>

        <thead className="border-b border-line bg-surface-raised/50 text-xs text-fg-muted">
          <tr>
            {columns.map((column) => {
              const align = column.align ?? "start";
              const isSorted = sort.columnId === column.id;
              const SortIcon = !isSorted
                ? ArrowUpDown
                : sort.direction === "asc"
                  ? ArrowUp
                  : ArrowDown;

              return (
                <th
                  key={column.id}
                  scope="col"
                  aria-sort={
                    isSorted
                      ? sort.direction === "asc"
                        ? "ascending"
                        : "descending"
                      : undefined
                  }
                  className={cn(
                    "h-11 font-medium whitespace-nowrap",
                    cellSpace,
                    ALIGN_CLASSES[align],
                  )}
                >
                  {column.sortValue ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(column.id)}
                      className={cn(
                        "inline-flex h-11 items-center gap-1.5 rounded-control hover:text-fg",
                        // Numbers: the arrow goes left, so the text lines up with them.
                        align === "end" && "flex-row-reverse",
                        isSorted && "text-fg",
                      )}
                    >
                      {column.header}
                      <SortIcon aria-hidden="true" className="size-3.5" />
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>

        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <tr
              key={getRowKey(row)}
              onClick={openRow}
              className="cursor-pointer transition-colors hover:bg-surface-raised/50"
            >
              {columns.map((column) => (
                <td
                  key={column.id}
                  className={cn(
                    "py-3 whitespace-nowrap",
                    cellSpace,
                    ALIGN_CLASSES[column.align ?? "start"],
                  )}
                >
                  {column.id === linkColumnId ? (
                    <Link
                      data-row-link=""
                      to={getRowHref(row)}
                      state={rowState}
                      preventScrollReset={preventScrollReset}
                      className="rounded-control font-medium text-fg hover:text-accent"
                    >
                      {column.cell(row)}
                    </Link>
                  ) : (
                    column.cell(row)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
