import { Info } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "../../lib/cn";

type DemoNoticeProps = {
  /** What can be done about it there, such as filling the form in */
  action?: ReactNode;
  className?: string;
};

/**
 * What whoever visits the public demonstration needs to know (ADR 0039):
 * anybody reads what anybody types. It is shown where a person comes in and
 * where the data of a person are typed, and nowhere else.
 */
export function DemoNotice({ action, className }: DemoNoticeProps) {
  return (
    <div
      className={cn(
        "flex gap-3 rounded-card border border-line bg-surface p-4 text-sm",
        className,
      )}
    >
      <Info
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0 text-fg-muted"
      />

      <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-medium text-fg">Ambiente de demonstração</p>

          <p className="mt-0.5 text-fg-muted">
            Utilize apenas dados fictícios. Os registros são compartilhados
            entre visitantes e restaurados diariamente às 3h.
          </p>
        </div>

        {action && <div className="shrink-0">{action}</div>}
      </div>
    </div>
  );
}
