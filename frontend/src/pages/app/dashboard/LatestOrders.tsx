import { Link } from "react-router";

import { LabBadge } from "../../../components/app/LabBadge";
import { formatDateTime } from "../../../lib/dates";
import { formatCents } from "../../../lib/money";
import type { OrderSummary } from "../../../services/orderService";
import { OrderStatusBadge } from "../orders/OrderStatusBadge";
import { orderPath } from "../orders/orderPaths";

/** The last orders created, whatever the period; each one opens (T06). */
export function LatestOrders({ orders }: { orders: readonly OrderSummary[] }) {
  if (orders.length === 0) {
    return <p className="text-sm text-fg-muted">Nenhum pedido ainda.</p>;
  }

  return (
    <ul className="divide-y divide-line">
      {orders.map((order) => (
        <li
          key={order.id}
          className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3 hover:bg-surface-raised/50"
        >
          <span className="min-w-0 basis-48 grow">
            <Link
              to={orderPath(order.number)}
              className="font-medium text-fg after:absolute after:inset-0 after:rounded-control focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-accent"
            >
              Pedido {order.number}
            </Link>
            {order.labSession && (
              <>
                {" "}
                <LabBadge />
              </>
            )}
            <span className="block text-sm wrap-anywhere text-fg-muted">
              {order.customer.name}
            </span>
            <span className="block text-sm text-fg-muted tabular-nums">
              {formatDateTime(order.createdAt)}
            </span>
          </span>
          <span className="flex grow items-center justify-between gap-3 sm:grow-0">
            <span className="text-sm text-fg tabular-nums">
              {formatCents(order.totalCents)}
            </span>
            <OrderStatusBadge status={order.status} />
          </span>
        </li>
      ))}
    </ul>
  );
}
