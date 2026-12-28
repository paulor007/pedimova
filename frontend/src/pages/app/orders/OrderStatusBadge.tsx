import { StatusBadge } from "../../../components/ui/StatusBadge";
import { ORDER_STATUS, type OrderStatus } from "../../../domain/orderStatus";

/** The situation of an order, with text besides the color. */
export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { label, tone } = ORDER_STATUS[status];

  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}
