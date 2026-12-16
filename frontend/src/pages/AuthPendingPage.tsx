import { LoaderCircle } from "lucide-react";

/**
 * Shown for the moment between the identity provider and the next page,
 * while the return of a sign-in or a sign-out is read.
 */
export function AuthPendingPage() {
  return (
    <section className="page-container flex min-h-[50vh] items-center justify-center py-16">
      <p
        role="status"
        className="flex items-center gap-3 text-sm text-fg-muted"
      >
        <LoaderCircle
          aria-hidden="true"
          className="size-4 text-accent motion-safe:animate-spin"
        />
        Um momento…
      </p>
    </section>
  );
}
