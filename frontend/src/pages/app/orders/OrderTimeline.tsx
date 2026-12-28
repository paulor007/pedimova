import { SYSTEM_AREA, type Actor } from "../../../domain/common";
import type { OrderTimelineEntry } from "../../../domain/order";
import { ORDER_STATUS } from "../../../domain/orderStatus";
import { USER_PROFILE } from "../../../domain/userProfile";
import { formatDateTime } from "../../../lib/dates";
import { formatCents } from "../../../lib/money";

function actorName(actor: Actor): string {
  return actor.kind === "USER"
    ? `${actor.name} (${USER_PROFILE[actor.profile].label})`
    : `${SYSTEM_AREA[actor.area].label} (automático)`;
}

function titleOf(entry: OrderTimelineEntry): string {
  if (entry.kind === "STATUS_CHANGED") {
    return ORDER_STATUS[entry.status].label;
  }
  return entry.late
    ? `Estorno de ${formatCents(entry.amountCents)}, pago depois do cancelamento`
    : `Estorno de ${formatCents(entry.amountCents)}`;
}

/** Each situation the order went through: when, by whom and why (RN16). */
export function OrderTimeline({
  entries,
}: {
  entries: readonly OrderTimelineEntry[];
}) {
  return (
    <ol aria-label="Linha do tempo" className="grid">
      {entries.map((entry, index) => (
        <li
          key={`${entry.at} ${index}`}
          className="relative border-l border-line pb-6 pl-6 last:border-transparent last:pb-0"
        >
          <span
            aria-hidden="true"
            className="absolute top-1.5 -left-[5px] size-2.5 rounded-full bg-(--domain) ring-4 ring-surface"
          />
          <p className="font-medium text-fg">{titleOf(entry)}</p>
          <p className="text-sm text-fg-muted wrap-anywhere">
            <time dateTime={entry.at}>{formatDateTime(entry.at)}</time> ·{" "}
            {actorName(entry.actor)}
          </p>
          {entry.kind === "STATUS_CHANGED" && entry.note && (
            <p className="mt-1 text-sm text-fg wrap-anywhere">{entry.note}</p>
          )}
        </li>
      ))}
    </ol>
  );
}
