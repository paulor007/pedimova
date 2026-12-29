import { Link } from "react-router";

import { Skeleton } from "../../../components/ui/Skeleton";
import type { StatusTone } from "../../../components/ui/StatusBadge";
import type { OrderIndicators } from "../../../domain/orderIndicators";
import { ORDER_STATUS } from "../../../domain/orderStatus";
import { cn } from "../../../lib/cn";
import { formatCount } from "../../../lib/count";
import { formatCents } from "../../../lib/money";
import { ordersInStatusPath } from "../orders/orderPaths";

function countOf(
  { byStatus }: OrderIndicators,
  wanted: keyof typeof ORDER_STATUS,
) {
  return byStatus.find(({ status }) => status === wanted)?.orders ?? 0;
}

const FIGURES = "grid gap-3 min-[26rem]:grid-cols-2 lg:grid-cols-4";

/** The four numbers of the period (RF26). */
export function KeyFigures({
  indicators,
  period,
}: {
  indicators: OrderIndicators;
  /** Such as "últimos 7 dias" */
  period: string;
}) {
  const { createdOrders, paidOrders, paidCents, averageTicketCents } =
    indicators;
  const figures = [
    { name: "Pedidos criados", value: createdOrders, hint: period },
    {
      name: "Aguardando pagamento",
      value: countOf(indicators, "AWAITING_PAYMENT"),
      hint: "PIX e cartão",
    },
    {
      name: "Faturamento pago",
      value: formatCents(paidCents),
      hint: formatCount(paidOrders, "pedido pago", "pedidos pagos"),
    },
    {
      name: "Ticket médio",
      value:
        averageTicketCents === null ? "—" : formatCents(averageTicketCents),
      hint:
        averageTicketCents === null
          ? "nenhum pedido pago"
          : "faturamento ÷ pedidos pagos",
    },
  ];

  return (
    <dl className={FIGURES}>
      {figures.map(({ name, value, hint }) => (
        <div
          key={name}
          className="min-w-0 rounded-card border border-line bg-surface p-4"
        >
          <dt className="text-sm text-fg-muted">{name}</dt>
          <dd className="mt-1 text-2xl font-semibold wrap-anywhere text-fg tabular-nums">
            {value}
          </dd>
          <dd className="mt-0.5 text-sm text-accent">{hint}</dd>
        </div>
      ))}
    </dl>
  );
}

export function KeyFiguresPlaceholder() {
  return (
    <div className={FIGURES}>
      {[1, 2, 3, 4].map((figure) => (
        <Skeleton key={figure} className="h-28" />
      ))}
    </div>
  );
}

const BAR_TONE: Record<StatusTone, string> = {
  neutral: "bg-line-strong",
  warning: "bg-warning",
  success: "bg-success",
  info: "bg-info",
  danger: "bg-danger",
};

/**
 * How many orders are in each situation. Each line opens the list of those
 * orders, which are as many as it says.
 */
export function OrdersByStatus({
  indicators,
  from,
}: {
  indicators: OrderIndicators;
  /** The first day of the period */
  from: string;
}) {
  const largest = Math.max(1, ...indicators.byStatus.map((s) => s.orders));

  return (
    <ul className="-mx-2">
      {indicators.byStatus.map(({ status, orders }) => {
        const { label, tone } = ORDER_STATUS[status];

        return (
          <li key={status}>
            <Link
              to={ordersInStatusPath(status, from)}
              className="flex min-h-11 items-center gap-3 rounded-control px-2 text-sm hover:bg-surface-raised lg:min-h-9"
            >
              <span className="w-28 shrink-0 text-fg-muted sm:w-44">
                {label}
              </span>
              <span
                aria-hidden="true"
                className="relative h-2.5 min-w-0 flex-1 rounded-full bg-canvas"
              >
                <span
                  className={cn(
                    "absolute inset-y-0 left-0 rounded-full",
                    BAR_TONE[tone],
                  )}
                  style={{ width: `${(orders / largest) * 100}%` }}
                />
              </span>
              <span className="min-w-8 shrink-0 text-right font-medium text-fg tabular-nums">
                {orders}
                <span className="sr-only">
                  {orders === 1 ? " pedido" : " pedidos"}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
