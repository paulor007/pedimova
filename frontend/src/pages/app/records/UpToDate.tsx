/** Says that what is on the screen keeps itself up to date, or that it cannot now. */
export function UpToDate({ failing = false }: { failing?: boolean }) {
  return (
    <p className="flex items-center gap-2 text-sm text-fg-muted">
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
