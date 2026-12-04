import type { Order } from "../domain/order";
import { orderTotalCents } from "../domain/orderRules";
import type { PlatformData } from "../domain/platformData";
import { isAtOrAfter } from "../lib/dates";
import { paginate, type Page } from "../lib/pagination";
import { sortRows } from "../lib/sort";
import type { PlatformStore } from "../storage/platformStore";
import { serve, type DemoBackend } from "./demoBackend";
import {
  ORDERS_PER_PAGE,
  type OrderDetail,
  type OrderQuery,
  type OrderService,
  type OrderSummary,
} from "./orderService";

const LIST_FAILURE = "Não foi possível carregar os pedidos agora.";
const DETAIL_FAILURE = "Não foi possível carregar o pedido agora.";

/** True when the order passes every filter of the query. */
function matches(order: Order, query: OrderQuery): boolean {
  const search = (query.search ?? "").trim().replace(/^#/, "");
  if (search !== "" && !String(order.number).includes(search)) {
    return false;
  }
  const statuses = query.statuses ?? [];
  if (statuses.length > 0 && !statuses.includes(order.status)) {
    return false;
  }
  if (
    query.customerId !== undefined &&
    order.customer.id !== query.customerId
  ) {
    return false;
  }
  if (
    query.createdFrom !== undefined &&
    !isAtOrAfter(order.createdAt, query.createdFrom)
  ) {
    return false;
  }
  if (
    query.createdBefore !== undefined &&
    isAtOrAfter(order.createdAt, query.createdBefore)
  ) {
    return false;
  }
  return true;
}

function summaryOf(order: Order): OrderSummary {
  return {
    id: order.id,
    number: order.number,
    createdAt: order.createdAt,
    customer: { id: order.customer.id, name: order.customer.name },
    itemCount: order.items.reduce((units, item) => units + item.quantity, 0),
    // D2: the total is worked out from the items, never stored.
    totalCents: orderTotalCents(order.items),
    paymentMethod: order.paymentMethod,
    status: order.status,
  };
}

/** The list as the server would answer it: filtered, in order, one page. */
function listOrders(data: PlatformData, query: OrderQuery): Page<OrderSummary> {
  const rows = data.orders
    .filter((order) => matches(order, query))
    .map(summaryOf);
  const byTotal = query.sortColumn === "total";
  const sorted = sortRows(
    rows,
    // D1: every instant carries its offset, so Date.parse reads it the same
    // way on any computer.
    (row) => (byTotal ? row.totalCents : Date.parse(row.createdAt)),
    query.direction ?? "desc",
  );
  return paginate(sorted, query.page ?? 1, ORDERS_PER_PAGE);
}

function orderDetail(data: PlatformData, number: number): OrderDetail | null {
  const order = data.orders.find((o) => o.number === number);
  if (order === undefined) {
    return null;
  }
  return {
    order,
    payment: data.payments.find((p) => p.orderId === order.id) ?? null,
    notifications: data.notifications.filter((n) => n.orderId === order.id),
  };
}

/**
 * The orders of the demonstration, answered from the platform store. Each
 * call reads the stored data again, so the answer is always a fresh copy:
 * a screen that changes it changes nothing kept.
 */
export function demoOrderService(
  store: PlatformStore,
  backend: DemoBackend,
): OrderService {
  return {
    list: (query, { signal } = {}) =>
      serve(
        backend,
        { area: "ORDERS", failure: LIST_FAILURE, signal },
        async () => listOrders(await store.read(), query),
      ),
    get: (number, { signal } = {}) =>
      serve(
        backend,
        { area: "ORDERS", failure: DETAIL_FAILURE, signal },
        async () => orderDetail(await store.read(), number),
      ),
  };
}
