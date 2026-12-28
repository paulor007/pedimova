import type {
  Actor,
  IsoDateTime,
  NonEmptyArray,
  SystemActor,
  UserActor,
} from "./common";
import type { Customer } from "./customer";
import type { OrderId, ProductId } from "./ids";
import {
  CANCELLATION_REASON,
  type CancellationReason,
  type Order,
  type OrderItem,
} from "./order";
import type { OrderStatus } from "./orderStatus";
import type { PaymentMethod } from "./payment";
import { can, type Permission } from "./permissions";
import type { Product } from "./product";
import { accepted, refused, type RuleResult } from "./rule";
import type { UserProfile } from "./userProfile";

const STOCK: SystemActor = { kind: "SYSTEM", area: "INVENTORY" };
const PAYMENTS: SystemActor = { kind: "SYSTEM", area: "PAYMENTS" };

/** RN04: quantity × unit price, added up; version 1 has no freight or discount. */
export function orderTotalCents(items: readonly OrderItem[]): number {
  return items.reduce(
    (total, item) => total + item.quantity * item.unitPriceCents,
    0,
  );
}

/** Section 4 as data: the situations each one may go to (RN16). */
export const ORDER_TRANSITIONS: Readonly<
  Record<OrderStatus, readonly OrderStatus[]>
> = {
  PENDING: ["AWAITING_PAYMENT", "CANCELLED"],
  AWAITING_PAYMENT: ["PAID", "CANCELLED"],
  PAID: ["PICKING", "CANCELLED"],
  PICKING: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

/** An order that was neither shipped nor cancelled. */
export type OpenOrder = Extract<
  Order,
  { status: "PENDING" | "AWAITING_PAYMENT" | "PAID" | "PICKING" }
>;

/** Until it ships, an order can still change or be cancelled (RN15). */
export function isOpen(order: Order): order is OpenOrder {
  return (
    order.status !== "SHIPPED" &&
    order.status !== "DELIVERED" &&
    order.status !== "CANCELLED"
  );
}

/** What every status change writes besides the status itself (RN16). */
function recordChange(
  order: Order,
  status: OrderStatus,
  actor: Actor,
  note: string | null,
  at: IsoDateTime,
): Pick<Order, "timeline" | "updatedAt" | "version"> {
  return {
    timeline: [
      ...order.timeline,
      { kind: "STATUS_CHANGED", at, actor, status, note },
    ],
    updatedAt: at,
    version: order.version + 1,
  };
}

/* Creation --------------------------------------------------------------- */

export type OrderLine = Readonly<{ productId: ProductId; quantity: number }>;

export type NewOrder = Readonly<{
  id: OrderId;
  number: number;
  customer: Customer;
  lines: readonly OrderLine[];
  paymentMethod: PaymentMethod;
  /** The catalog at the moment of the order, where the prices come from */
  products: readonly Product[];
  actor: UserActor;
  at: IsoDateTime;
}>;

export type CreateOrderRefusal =
  | "NOT_ALLOWED"
  | "CUSTOMER_INACTIVE"
  | "NO_ITEMS"
  | "INVALID_QUANTITY"
  | "REPEATED_PRODUCT"
  | "PRODUCT_UNAVAILABLE";

/** RN01 to RN03: a Pending order, with price, SKU and name copied. */
export function createOrder(
  input: NewOrder,
): RuleResult<Order, CreateOrderRefusal> {
  const { customer, actor, at } = input;

  if (!can(actor.profile, "orders:create")) {
    return refused("NOT_ALLOWED");
  }
  if (!customer.active) {
    return refused("CUSTOMER_INACTIVE");
  }

  const items: OrderItem[] = [];
  for (const line of input.lines) {
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      return refused("INVALID_QUANTITY");
    }
    if (items.some((item) => item.productId === line.productId)) {
      return refused("REPEATED_PRODUCT");
    }
    const product = input.products.find((p) => p.id === line.productId);
    if (product === undefined || !product.active) {
      return refused("PRODUCT_UNAVAILABLE");
    }
    items.push({
      productId: product.id,
      sku: product.sku,
      productName: product.name,
      quantity: line.quantity,
      unitPriceCents: product.priceCents,
    });
  }

  // Taking the first item apart proves to the compiler that the list is not empty.
  const [first, ...others] = items;
  if (first === undefined) {
    return refused("NO_ITEMS");
  }
  const nonEmpty: NonEmptyArray<OrderItem> = [first, ...others];

  return accepted({
    id: input.id,
    number: input.number,
    customer: { id: customer.id, name: customer.name, email: customer.email },
    items: nonEmpty,
    paymentMethod: input.paymentMethod,
    status: "PENDING",
    timeline: [
      { kind: "STATUS_CHANGED", at, actor, status: "PENDING", note: null },
    ],
    createdAt: at,
    updatedAt: at,
    version: 1,
  });
}

/* Automatic steps -------------------------------------------------------- */
// A late or repeated event finds the order in another situation and is
// refused with WRONG_STATUS: the caller records it and changes nothing (RN24).

/** StockReserved (section 4, step 3): the order waits for payment. */
export function markStockReserved(
  order: Order,
  at: IsoDateTime,
): RuleResult<Order, "WRONG_STATUS"> {
  if (order.status !== "PENDING") {
    return refused("WRONG_STATUS");
  }
  const note = "Estoque reservado";
  return accepted({
    ...order,
    status: "AWAITING_PAYMENT",
    ...recordChange(order, "AWAITING_PAYMENT", STOCK, note, at),
  });
}

/** PaymentApproved (step 6): ready to pick. */
export function markPaid(
  order: Order,
  at: IsoDateTime,
): RuleResult<Order, "WRONG_STATUS"> {
  if (order.status !== "AWAITING_PAYMENT") {
    return refused("WRONG_STATUS");
  }
  const note =
    order.paymentMethod === "PIX" ? "PIX recebido" : "Cartão aprovado";
  return accepted({
    ...order,
    status: "PAID",
    ...recordChange(order, "PAID", PAYMENTS, note, at),
  });
}

export type SystemCancellationReason = Exclude<
  CancellationReason,
  "USER_REQUEST"
>;

/** Where each automatic cancellation comes from (section 4, failures). */
const SYSTEM_CANCELLATIONS: Record<
  SystemCancellationReason,
  Readonly<{ from: OrderStatus; actor: SystemActor }>
> = {
  INSUFFICIENT_STOCK: { from: "PENDING", actor: STOCK },
  PAYMENT_DECLINED: { from: "AWAITING_PAYMENT", actor: PAYMENTS },
  PAYMENT_EXPIRED: { from: "AWAITING_PAYMENT", actor: PAYMENTS },
  PROVIDER_UNAVAILABLE: { from: "AWAITING_PAYMENT", actor: PAYMENTS },
};

/** StockRejected, PaymentDeclined, PaymentExpired or the provider deadline. */
export function cancelBySystem(
  order: Order,
  reason: SystemCancellationReason,
  at: IsoDateTime,
): RuleResult<Order, "WRONG_STATUS"> {
  const { from, actor } = SYSTEM_CANCELLATIONS[reason];
  // isOpen adds nothing at run time; it lets the compiler see the open order.
  if (order.status !== from || !isOpen(order)) {
    return refused("WRONG_STATUS");
  }
  const note = CANCELLATION_REASON[reason].label;
  return accepted({
    ...order,
    status: "CANCELLED",
    cancellation: { reason, note: null },
    ...recordChange(order, "CANCELLED", actor, note, at),
  });
}

/** RefundCompleted: written once in the history of a cancelled order (RN25). */
export function recordRefund(
  order: Order,
  amountCents: number,
  late: boolean,
  at: IsoDateTime,
): RuleResult<Order, "WRONG_STATUS" | "ALREADY_DONE"> {
  if (order.status !== "CANCELLED") {
    return refused("WRONG_STATUS");
  }
  if (order.timeline.some((entry) => entry.kind === "REFUND_COMPLETED")) {
    return refused("ALREADY_DONE");
  }
  return accepted({
    ...order,
    timeline: [
      ...order.timeline,
      { kind: "REFUND_COMPLETED", at, actor: PAYMENTS, amountCents, late },
    ],
    updatedAt: at,
    version: order.version + 1,
  });
}

/* Actions of people ------------------------------------------------------ */

export type OrderAction = "START_PICKING" | "SHIP" | "DELIVER" | "CANCEL";

export type ActionRefusal = "WRONG_STATUS" | "NOT_ALLOWED";

/**
 * The permission each action needs in each situation (RF15, RF16, RF02);
 * a missing situation means the action is not possible there.
 */
const ACTION_PERMISSIONS: Record<
  OrderAction,
  Partial<Record<OrderStatus, Permission>>
> = {
  START_PICKING: { PAID: "orders:fulfill" },
  SHIP: { PICKING: "orders:fulfill" },
  DELIVER: { SHIPPED: "orders:fulfill" },
  CANCEL: {
    PENDING: "orders:cancel-unpaid",
    AWAITING_PAYMENT: "orders:cancel-unpaid",
    PAID: "orders:cancel-paid",
    PICKING: "orders:cancel-paid",
  },
};

const ORDER_ACTIONS = Object.keys(ACTION_PERMISSIONS) as OrderAction[];

/** Why the profile cannot take the action now, or null when it can. */
export function checkAction(
  order: Pick<Order, "status">,
  action: OrderAction,
  profile: UserProfile,
): ActionRefusal | null {
  const permission = ACTION_PERMISSIONS[action][order.status];
  if (permission === undefined) {
    return "WRONG_STATUS";
  }
  return can(profile, permission) ? null : "NOT_ALLOWED";
}

/** Actions the profile may take on the order now: the buttons of T06. */
export function allowedActions(
  order: Pick<Order, "status">,
  profile: UserProfile,
): OrderAction[] {
  return ORDER_ACTIONS.filter(
    (action) => checkAction(order, action, profile) === null,
  );
}

/** RF15: the stock clerk starts picking a paid order. */
export function startPicking(
  order: Order,
  actor: UserActor,
  at: IsoDateTime,
): RuleResult<Order, ActionRefusal> {
  const problem = checkAction(order, "START_PICKING", actor.profile);
  if (problem !== null) {
    return refused(problem);
  }
  if (order.status !== "PAID") {
    return refused("WRONG_STATUS");
  }
  return accepted({
    ...order,
    status: "PICKING",
    ...recordChange(order, "PICKING", actor, null, at),
  });
}

/** RF15: marks as shipped, with an optional tracking code; the stock is deducted (RN08). */
export function markShipped(
  order: Order,
  actor: UserActor,
  trackingCode: string | null,
  at: IsoDateTime,
): RuleResult<Order, ActionRefusal> {
  const problem = checkAction(order, "SHIP", actor.profile);
  if (problem !== null) {
    return refused(problem);
  }
  if (order.status !== "PICKING") {
    return refused("WRONG_STATUS");
  }
  // A blank field means "no tracking code".
  const code = trackingCode?.trim() || null;
  return accepted({
    ...order,
    status: "SHIPPED",
    trackingCode: code,
    ...recordChange(order, "SHIPPED", actor, null, at),
  });
}

/** RF15: the end of the flow. */
export function confirmDelivery(
  order: Order,
  actor: UserActor,
  at: IsoDateTime,
): RuleResult<Order, ActionRefusal> {
  const problem = checkAction(order, "DELIVER", actor.profile);
  if (problem !== null) {
    return refused(problem);
  }
  if (order.status !== "SHIPPED") {
    return refused("WRONG_STATUS");
  }
  return accepted({
    ...order,
    status: "DELIVERED",
    ...recordChange(order, "DELIVERED", actor, null, at),
  });
}

/**
 * RF16 and RN15: a person cancels before shipping, always with a reason.
 * Unpaid and paid orders need different permissions; stock and payment
 * then undo their part (release, refund).
 */
export function cancelByUser(
  order: Order,
  actor: UserActor,
  note: string,
  at: IsoDateTime,
): RuleResult<Order, ActionRefusal | "NOTE_REQUIRED"> {
  const problem = checkAction(order, "CANCEL", actor.profile);
  if (problem !== null) {
    return refused(problem);
  }
  if (!isOpen(order)) {
    return refused("WRONG_STATUS");
  }
  const reason = note.trim();
  if (reason === "") {
    return refused("NOTE_REQUIRED");
  }
  return accepted({
    ...order,
    status: "CANCELLED",
    cancellation: { reason: "USER_REQUEST", note: reason },
    ...recordChange(order, "CANCELLED", actor, reason, at),
  });
}
