import type { IsoDateTime } from "../domain/common";
import type { CustomerId, OrderId, ProductId } from "../domain/ids";
import type {
  CancellationReason,
  OrderItem,
  OrderTimelineEntry,
} from "../domain/order";
import type { OrderIndicators } from "../domain/orderIndicators";
import type { OrderStatus } from "../domain/orderStatus";
import type { PaymentMethod } from "../domain/payment";
import type { Page } from "../lib/pagination";
import { orderInputRules } from "./orderApi";
import type { CallOptions, CreatedPeriod, ListQuery } from "./serviceCall";

export const ORDER_SORT_COLUMNS = ["createdAt", "total"] as const;

export type OrderSortColumn = (typeof ORDER_SORT_COLUMNS)[number];

/**
 * What the order list asks for (RF13). Every field may be left out: an
 * empty query lists every order, newest first, from the first page.
 */
export type OrderQuery = ListQuery<OrderSortColumn> &
  CreatedPeriod &
  Readonly<{
    /** Part of the order number, with or without "#" */
    search?: string;
    /** Orders in any of these situations; none means every situation */
    statuses?: readonly OrderStatus[];
    customerId?: CustomerId;
    /** Only those of the lab, or only the others; both when it says nothing */
    lab?: boolean;
    /** Those of one session of the lab */
    labSession?: string;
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
  /** The session of the lab it was created in; null for the others (RN27) */
  labSession: string | null;
}>;

/** An order as T06 shows it: its line in the list, and what is inside. */
export type OrderRecord = OrderSummary &
  Readonly<{
    items: readonly OrderItem[];
    timeline: readonly OrderTimelineEntry[];
    /** Null while the order is not cancelled */
    cancellationReason: CancellationReason | null;
    /** Of the carrier; null until it is shipped, or when there is none */
    trackingCode: string | null;
    updatedAt: IsoDateTime;
    /** What a change of the order is made over (RN23) */
    version: number;
  }>;

/**
 * What the orders know of one of them (RF14). Its payment is with the payments,
 * and the e-mails to its customer, with the notifications.
 */
export type OrderDetail = Readonly<{ order: OrderRecord }>;

/** What the person fills in to create an order (RF12). */
export type OrderDraft = Readonly<{
  /**
   * A UUID made for this order, and kept while the person tries again: an
   * order that was created, but whose answer never came, is not created a
   * second time (RN12).
   */
  key: string;
  customerId: CustomerId;
  items: readonly Readonly<{ productId: ProductId; quantity: number }>[];
  /** In the session of the lab of this browser, with what it broke (RN27) */
  inLab: boolean;
}> &
  (
    | Readonly<{ paymentMethod: "PIX" }>
    // What the provider gave for the card (ADR 0025), and never its number.
    | Readonly<{ paymentMethod: "CARD"; cardToken: string }>
  );

/** The orders to count: those of a period, of a customer, or all of them. */
export type OrdersToCount = CreatedPeriod &
  Readonly<{ customerId?: CustomerId }>;

/** The limits of an order and of its cancellation, as the API checks them. */
export const ORDER_RULES = orderInputRules.OrderInput;
export const ORDER_ITEM_RULES = orderInputRules.OrderItemInput;
export const CANCELLATION_RULES = orderInputRules.CancellationInput;
export const SHIPMENT_RULES = orderInputRules.ShipmentInput;

/** The order to change, and the version it was read in (RN23). */
export type OrderToChange = Pick<OrderRecord, "number" | "version">;

export type OrderReadOptions = CallOptions &
  Readonly<{
    /**
     * What the screen already has of this order: the same object comes back
     * when nothing changed since, and only a change is sent again.
     */
    known?: OrderDetail;
  }>;

/**
 * Orders as the screens see them. A creation rejects with INVALID when the
 * customer (customerId) or a product (items.<id>) no longer can be used, with
 * ALREADY_RECORDED when its key made another order, and with UNAVAILABLE when
 * nobody knows, or when nothing was made; and with LAB_ENDED when it is for the
 * lab and this browser has no session any more. A cancellation rejects with OUTDATED
 * when the order went on since it was read, or cannot be cancelled any more.
 */
export type OrderService = Readonly<{
  list: (
    query: OrderQuery,
    options?: CallOptions,
  ) => Promise<Page<OrderSummary>>;
  /** The numbers of a group of orders: the same the list would show */
  indicators: (
    which: OrdersToCount,
    options?: CallOptions,
  ) => Promise<OrderIndicators>;
  /** How many orders each customer has; as many as fit in a page of them */
  countByCustomer: (
    customers: readonly CustomerId[],
    options?: CallOptions,
  ) => Promise<ReadonlyMap<CustomerId, number>>;
  /** The order with that number, or null when there is none */
  get: (
    number: number,
    options?: OrderReadOptions,
  ) => Promise<OrderDetail | null>;
  /** Creates the order, Pending until the stock answers, and answers it */
  create: (draft: OrderDraft, options?: CallOptions) => Promise<OrderDetail>;
  /** A paid order starts to be put together (RF15) */
  startPicking: (
    order: OrderToChange,
    options?: CallOptions,
  ) => Promise<OrderDetail>;
  /** It leaves, and its units with it, with a tracking code or without one */
  ship: (
    order: OrderToChange,
    trackingCode: string | null,
    options?: CallOptions,
  ) => Promise<OrderDetail>;
  /** The customer has it, and the order ends */
  confirmDelivery: (
    order: OrderToChange,
    options?: CallOptions,
  ) => Promise<OrderDetail>;
  /** Cancels an order that was not shipped (RF16) */
  cancel: (
    order: OrderToChange,
    reason: string,
    options?: CallOptions,
  ) => Promise<OrderDetail>;
}>;
