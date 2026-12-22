import { Skeleton } from "../../../components/ui/Skeleton";

/** Placeholder rows while a list loads, in the shape of its rows. */
export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <ul aria-hidden="true" className="divide-y divide-line">
      {Array.from({ length: rows }, (_, row) => (
        <li key={row} className="flex items-center justify-between gap-4 py-3">
          <div className="grid min-w-0 flex-1 gap-2">
            <Skeleton className="h-4 w-full max-w-72" />
            <Skeleton className="h-3 w-32 max-w-full" />
          </div>
          <Skeleton className="h-4 w-20 shrink-0" />
        </li>
      ))}
    </ul>
  );
}
