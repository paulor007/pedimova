import { cn } from "../../../lib/cn";

type UpToDateProps = Readonly<{
  failing?: boolean;
  /** Nothing came yet: it says nothing, and only keeps its place */
  waiting?: boolean;
}>;

/** Says that what is on the screen keeps itself up to date, or that it cannot now. */
export function UpToDate({ failing = false, waiting = false }: UpToDateProps) {
  return (
    <p
      className={cn(
        "flex items-center gap-2 text-sm text-fg-muted",
        waiting && "invisible",
      )}
    >
      <span
        aria-hidden="true"
        className={
          failing
            ? "size-2 rounded-full bg-warning"
            : "size-2 rounded-full bg-success motion-safe:animate-pulse"
        }
      />
      {failing ? "Sem atualização agora; tentando de novo" : "Atualizado agora"}
    </p>
  );
}
