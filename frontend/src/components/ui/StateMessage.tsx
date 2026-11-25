import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "../../lib/cn";

type StateMessageTone = "neutral" | "danger";

const ICON_TONES: Record<StateMessageTone, string> = {
  neutral: "border-line bg-surface-raised text-fg-muted",
  danger: "border-danger/40 bg-danger/10 text-danger",
};

type StateMessageProps = Omit<ComponentProps<"div">, "title"> & {
  icon: LucideIcon;
  title: string;
  tone?: StateMessageTone;
  /** What to do next; leave it out when the person cannot do it */
  action?: ReactNode;
};

/**
 * Message in the place of a list that has nothing to show: empty, empty
 * because of the filters, or failed to load.
 */
export function StateMessage({
  icon: Icon,
  title,
  tone = "neutral",
  action,
  children,
  className,
  ...props
}: StateMessageProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center px-6 py-10 text-center",
        className,
      )}
      {...props}
    >
      <span
        className={cn(
          "flex size-10 items-center justify-center rounded-card border",
          ICON_TONES[tone],
        )}
      >
        <Icon aria-hidden="true" className="size-5" />
      </span>

      <p className="mt-4 font-semibold text-fg">{title}</p>

      {children && (
        <div className="mt-1 max-w-sm text-sm text-fg-muted">{children}</div>
      )}

      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
