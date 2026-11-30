import type { IsoDateTime, StatusTone } from "./common";
import type { NotificationId, OrderId } from "./ids";

/** E-mails the customer receives (RF24). */
export type NotificationKind =
  "ORDER_PAID" | "ORDER_SHIPPED" | "ORDER_DELIVERED" | "ORDER_CANCELLED";

export const NOTIFICATION_KIND: Record<NotificationKind, { label: string }> = {
  ORDER_PAID: { label: "Pedido confirmado" },
  ORDER_SHIPPED: { label: "Pedido enviado" },
  ORDER_DELIVERED: { label: "Pedido entregue" },
  ORDER_CANCELLED: { label: "Pedido cancelado" },
};

/** FAILED: every attempt failed; the order goes on normally (RN18). */
export type NotificationStatus = "SENT" | "RETRYING" | "FAILED";

export const NOTIFICATION_STATUS: Record<
  NotificationStatus,
  { label: string; tone: StatusTone }
> = {
  SENT: { label: "Enviado", tone: "success" },
  RETRYING: { label: "Em nova tentativa", tone: "warning" },
  FAILED: { label: "Não enviado", tone: "danger" },
};

/** Each e-mail sent or attempted, shown in the order detail (RF25). */
export type Notification = Readonly<{
  id: NotificationId;
  orderId: OrderId;
  kind: NotificationKind;
  /** Address at the moment of sending */
  recipient: string;
  status: NotificationStatus;
  attempts: number;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}>;
