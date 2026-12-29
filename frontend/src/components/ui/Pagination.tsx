import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "./Button";

type PaginationProps = {
  page: number;
  pageCount: number;
  /** What is on screen, such as "Mostrando 6–9 de 9 pedidos" */
  summary: string;
  onPageChange: (page: number) => void;
};

/**
 * Previous and next pages. Like the table, it only reports the page asked
 * for; whoever owns the list decides what to show.
 */
export function Pagination({
  page,
  pageCount,
  summary,
  onPageChange,
}: PaginationProps) {
  const isFirst = page <= 1;
  const isLast = page >= pageCount;

  return (
    <nav
      aria-label="Paginação"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      {/* Read aloud whenever the page or the filters change what is shown */}
      <p aria-live="polite" className="text-sm text-fg-muted">
        {summary}
      </p>

      {pageCount > 1 && (
        <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-between">
          {/* aria-disabled instead of disabled: the button keeps the focus */}
          <Button
            variant="secondary"
            aria-disabled={isFirst || undefined}
            onClick={() => !isFirst && onPageChange(page - 1)}
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50 max-[24rem]:px-3"
          >
            <ChevronLeft
              aria-hidden="true"
              className="size-4 max-[24rem]:hidden"
            />
            Anterior
          </Button>

          <span className="text-sm whitespace-nowrap text-fg-muted tabular-nums">
            {page} de {pageCount}
          </span>

          <Button
            variant="secondary"
            aria-disabled={isLast || undefined}
            onClick={() => !isLast && onPageChange(page + 1)}
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50 max-[24rem]:px-3"
          >
            Próxima
            <ChevronRight
              aria-hidden="true"
              className="size-4 max-[24rem]:hidden"
            />
          </Button>
        </div>
      )}
    </nav>
  );
}
