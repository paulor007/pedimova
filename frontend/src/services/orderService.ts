import type { IsoDateTime } from "../domain/common";
import type { CustomerId, OrderId } from "../domain/ids";
import type { Notification } from "../domain/notification";
import type { Order } from "../domain/order";
import type { OrderStatus } from "../domain/orderStatus";
import type { Payment, PaymentMethod } from "../domain/payment";
import type { Page } from "../lib/pagination";
import type { SortDirection } from "../lib/sort";
import type { CallOptions } from "./serviceCall";

/** Orders on each page of the list (T04). */
export const ORDERS_PER_PAGE = 20;

export const ORDER_SORT_COLUMNS = ["createdAt", "total"] as const;

export type OrderSortColumn = (typeof ORDER_SORT_COLUMNS)[number];

/**
 * What the order list asks for (RF13). Every field may be left out: an
 * empty query lists every order, newest first, from the first page.
 */
export type OrderQuery = Readonly<{
  /** Part of the order number, with or without "#" */
  search?: string;
  /** Orders in any of these situations; none means every situation */
  statuses?: readonly OrderStatus[];
  customerId?: CustomerId;
  /** Created at this moment or later */
  createdFrom?: IsoDateTime;
  /** Created before this moment, so that periods follow one another */
  createdBefore?: IsoDateTime;
  sortColumn?: OrderSortColumn;
  direction?: SortDirection;
  /** From 1; a page past the last one shows the last one */
  page?: number;
}>;

/** A line of the order list: what T04 shows of each order. */
export type OrderSummary = Readonly<{
  id: OrderId;
  number: number;
  createdAt: IsoDateTime;
  customer: Readonly<{ id: CustomerId; name: string }>;
  /** Units of every item: 12 for 10 pots and 2 bottles */
  itemCount: number;
  totalCents: number;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
}>;

/** Everything about one order (RF14). */
export type OrderDetail = Readonly<{
  order: Order;
  /** None until the stock reserves the items and the charge is requested */
  payment: Payment | null;
  /** E-mails to the customer, in the order they were sent (RF25) */
  notifications: readonly Notification[];
}>;

/**
 * Orders as the screens see them. Today the demonstration answers from the
 * data kept in the browser; the backend will answer through this same
 * contract, so the screens will not change.
 */
export type OrderService = Readonly<{
  list: (
    query: OrderQuery,
    options?: CallOptions,
  ) => Promise<Page<OrderSummary>>;
  /** The order with that number, or null when there is none */
  get: (number: number, options?: CallOptions) => Promise<OrderDetail | null>;
}>;
