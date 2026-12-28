import { StatusBadge } from "../../../components/ui/StatusBadge";
import {
  PAYMENT_STATUS,
  type PaymentStatus,
} from "../../../domain/paymentStatus";

/** The situation of a payment, with text besides the color. */
export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const { label, tone } = PAYMENT_STATUS[status];

  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}
