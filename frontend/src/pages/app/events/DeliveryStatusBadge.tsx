import { StatusBadge } from "../../../components/ui/StatusBadge";
import { DELIVERY_STATUS, type DeliveryStatus } from "../../../domain/event";

/** How an event stands in a service, with text besides the color. */
export function DeliveryStatusBadge({ status }: { status: DeliveryStatus }) {
  const { label, tone } = DELIVERY_STATUS[status];

  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}
