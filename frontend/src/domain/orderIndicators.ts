import {
  ORDER_STATUSES,
  PAID_ORDER_STATUSES,
  type OrderStatus,
} from "./orderStatus";

/**
 * How a group of orders is going (RF26), such as those created today or those
 * of a customer. Every number comes from the same orders, each in the situation
 * it has now, so they always add up; what a cancelled one had paid counts as
 * nothing.
 */
export type OrderIndicators = Readonly<{
  createdOrders: number;
  paidOrders: number;
  paidCents: number;
  /** What a paid order is worth; null when none is paid */
  averageTicketCents: number | null;
  /** The seven situations, in the order an order goes through them */
  byStatus: readonly Readonly<{ status: OrderStatus; orders: number }>[];
}>;

/** The same numbers the order service works out, where it is not there. */
export function orderIndicators(
  orders: readonly Readonly<{ status: OrderStatus; totalCents: number }>[],
): OrderIndicators {
  const paid = orders.filter(({ status }) =>
    PAID_ORDER_STATUSES.includes(status),
  );
  const paidCents = paid.reduce((sum, order) => sum + order.totalCents, 0);
  return {
    createdOrders: orders.length,
    paidOrders: paid.length,
    paidCents,
    averageTicketCents:
      paid.length === 0 ? null : Math.round(paidCents / paid.length),
    byStatus: ORDER_STATUSES.map((status) => ({
      status,
      orders: orders.filter((order) => order.status === status).length,
    })),
  };
}
