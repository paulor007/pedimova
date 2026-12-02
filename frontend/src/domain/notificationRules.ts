import type { IsoDateTime } from "./common";
import type { NotificationId } from "./ids";
import type { Notification, NotificationKind } from "./notification";
import type { Order } from "./order";
import type { OrderStatus } from "./orderStatus";
import { accepted, refused, type RuleResult } from "./rule";

/** RN18: after the fifth failure the e-mail is given up (it goes to the DLQ). */
export const MAX_SEND_ATTEMPTS = 5;

/** The e-mail each order status sends to the customer (RF24). */
export const NOTIFICATION_FOR_STATUS: Record<
  OrderStatus,
  NotificationKind | null
> = {
  PENDING: null,
  AWAITING_PAYMENT: null,
  PAID: "ORDER_PAID",
  PICKING: null,
  SHIPPED: "ORDER_SHIPPED",
  DELIVERED: "ORDER_DELIVERED",
  CANCELLED: "ORDER_CANCELLED",
};

/** What the notifications need to know about an order. */
export type NotifiedOrder = Pick<Order, "id" | "status" | "customer">;

/**
 * RF24: the first attempt to send the e-mail of the status the order has
 * just reached. A failure leaves it for a new attempt; the order goes on
 * normally either way (RN18).
 */
export function firstSend(
  id: NotificationId,
  order: NotifiedOrder,
  delivered: boolean,
  at: IsoDateTime,
): RuleResult<Notification, "NOTHING_TO_SEND"> {
  const kind = NOTIFICATION_FOR_STATUS[order.status];
  if (kind === null) {
    return refused("NOTHING_TO_SEND");
  }
  return accepted({
    id,
    orderId: order.id,
    kind,
    // The address of today: a later change of the customer does not rewrite it.
    recipient: order.customer.email,
    status: delivered ? "SENT" : "RETRYING",
    attempts: 1,
    createdAt: at,
    updatedAt: at,
  });
}

/** RN18: one more attempt; the last failure gives the e-mail up. */
export function retrySend(
  notification: Notification,
  delivered: boolean,
  at: IsoDateTime,
): RuleResult<Notification, "ALREADY_DONE"> {
  if (notification.status !== "RETRYING") {
    return refused("ALREADY_DONE");
  }
  const attempts = notification.attempts + 1;
  return accepted({
    ...notification,
    status: delivered
      ? "SENT"
      : attempts >= MAX_SEND_ATTEMPTS
        ? "FAILED"
        : "RETRYING",
    attempts,
    updatedAt: at,
  });
}
