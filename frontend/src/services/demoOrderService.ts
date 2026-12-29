import type { Order } from "../domain/order";
import {
  orderIndicators,
  type OrderIndicators,
} from "../domain/orderIndicators";
import { orderTotalCents } from "../domain/orderRules";
import type { PlatformData } from "../domain/platformData";
import type { Page } from "../lib/pagination";
import type { PlatformStore } from "../storage/platformStore";
import { refuseWrite, serve, type DemoBackend } from "./demoBackend";
import {
  inPeriod,
  oneOf,
  pageOf,
  sameAs,
  textMatches,
  type SortValues,
} from "./demoListing";
import type {
  OrderDetail,
  OrderQuery,
  OrderRecord,
  OrderService,
  OrderSortColumn,
  OrdersToCount,
  OrderSummary,
} from "./orderService";

const LIST_FAILURE = "Não foi possível carregar os pedidos agora.";
const INDICATORS_FAILURE =
  "Não foi possível carregar os números dos pedidos agora.";
const DETAIL_FAILURE = "Não foi possível carregar o pedido agora.";

/** True when the order passes every filter of the query. */
function matches(order: Order, query: OrderQuery): boolean {
  return (
    textMatches(query.search?.trim().replace(/^#/, ""), String(order.number)) &&
    oneOf(order.status, query.statuses) &&
    sameAs(order.customer.id, query.customerId) &&
    // None is of the lab.
    query.lab !== true &&
    query.labSession === undefined &&
    inPeriod(order.createdAt, query)
  );
}

/** A line of the order list. */
function orderSummary(order: Order): OrderSummary {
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
    labSession: null,
  };
}

const SORT_VALUES: SortValues<OrderSummary, OrderSortColumn> = {
  // D1: every instant carries its offset, so Date.parse reads it the same
  // way on any computer.
  createdAt: (row) => Date.parse(row.createdAt),
  total: (row) => row.totalCents,
};

/** The list as the server would answer it: filtered, in order, one page. */
function listOrders(data: PlatformData, query: OrderQuery): Page<OrderSummary> {
  const rows = data.orders
    .filter((order) => matches(order, query))
    .map(orderSummary);
  return pageOf(rows, query, SORT_VALUES, {
    sortColumn: "createdAt",
    direction: "desc",
  });
}

/** The numbers as the server would work them out, over the same filters. */
function indicatorsOf(
  data: PlatformData,
  which: OrdersToCount,
): OrderIndicators {
  return orderIndicators(
    data.orders.filter((order) => matches(order, which)).map(orderSummary),
  );
}

function orderRecord(order: Order): OrderRecord {
  return {
    ...orderSummary(order),
    items: order.items,
    timeline: order.timeline,
    cancellationReason:
      order.status === "CANCELLED" ? order.cancellation.reason : null,
    trackingCode: "trackingCode" in order ? order.trackingCode : null,
    updatedAt: order.updatedAt,
    version: order.version,
  };
}

function orderDetail(data: PlatformData, number: number): OrderDetail | null {
  const order = data.orders.find((o) => o.number === number);
  if (order === undefined) {
    return null;
  }
  return { order: orderRecord(order) };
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
    indicators: (which, { signal } = {}) =>
      serve(
        backend,
        { area: "ORDERS", failure: INDICATORS_FAILURE, signal },
        async () => indicatorsOf(await store.read(), which),
      ),
    countByCustomer: (customers, { signal } = {}) =>
      serve(
        backend,
        { area: "ORDERS", failure: INDICATORS_FAILURE, signal },
        async () => {
          const { orders } = await store.read();
          return new Map(
            customers.map((id) => [
              id,
              orders.filter((order) => order.customer.id === id).length,
            ]),
          );
        },
      ),
    get: (number, { signal } = {}) =>
      serve(
        backend,
        { area: "ORDERS", failure: DETAIL_FAILURE, signal },
        async () => orderDetail(await store.read(), number),
      ),
    create: (_draft, { signal } = {}) =>
      refuseWrite(backend, { area: "ORDERS", signal }),
    startPicking: (_order, { signal } = {}) =>
      refuseWrite(backend, { area: "ORDERS", signal }),
    ship: (_order, _trackingCode, { signal } = {}) =>
      refuseWrite(backend, { area: "ORDERS", signal }),
    confirmDelivery: (_order, { signal } = {}) =>
      refuseWrite(backend, { area: "ORDERS", signal }),
    cancel: (_order, _reason, { signal } = {}) =>
      refuseWrite(backend, { area: "ORDERS", signal }),
  };
}
