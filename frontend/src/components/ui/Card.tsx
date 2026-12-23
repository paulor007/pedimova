import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

type CardProps = ComponentProps<"div"> & {
  /**
   * The main card of a screen: a line in the color of the module around it
   * (--domain, set by the layout of the internal area) and a soft glow that
   * lifts it from the background.
   */
  highlighted?: boolean;
};

export function Card({
  highlighted = false,
  className,
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={cn(
        "rounded-card border border-line bg-surface p-4 sm:p-6",
        highlighted && "relative shadow-depth",
        className,
      )}
      {...props}
    >
      {highlighted && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -top-px h-0.5 bg-linear-to-r from-transparent via-(--domain) to-transparent opacity-50"
        />
      )}
      {children}
    </div>
  );
}
