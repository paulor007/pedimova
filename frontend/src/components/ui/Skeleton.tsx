import type { ComponentProps } from "react";

import { cn } from "../../lib/cn";

/**
 * Grey block in the shape of content that is still loading. The size comes
 * from className; screen readers skip it, so the list announces the loading.
 */
export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "rounded-control bg-surface-raised motion-safe:animate-pulse",
        className,
      )}
      {...props}
    />
  );
}
