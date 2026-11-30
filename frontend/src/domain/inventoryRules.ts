import type { IsoDateTime, NonEmptyArray, UserActor } from "./common";
import type { OrderId, ProductId, StockMovementId } from "./ids";
import type {
  CancellationMark,
  ReservationStatus,
  ReservedItem,
  StockAdjustment,
  StockAlert,
  StockBalance,
  StockMovement,
  StockReservation,
} from "./inventory";
import { can } from "./permissions";
import { accepted, refused, type RuleResult } from "./rule";

/** RN06: what can still be promised to new orders. */
export function availableQuantity(balance: StockBalance): number {
  return balance.physical - balance.reserved;
}

/** Alert of T11: compares the available quantity with the product minimum. */
export function stockAlert(
  balance: StockBalance,
  minimumStock: number,
): StockAlert {
  const available = availableQuantity(balance);
  if (available === 0) {
    return "OUT_OF_STOCK";
  }
  return available < minimumStock ? "BELOW_MINIMUM" : "NORMAL";
}

/** Each movement gets an id from whoever saves it: a counter, a seed or the browser. */
export type NewMovementId = () => StockMovementId;

/** Balances that changed and the history lines that explain the change. */
export type StockChange = Readonly<{
  balances: readonly StockBalance[];
  movements: readonly StockMovement[];
}>;

export type ReservationChange = StockChange &
  Readonly<{ reservation: StockReservation }>;

/** Every product has a balance from the day it is created: missing is a code mistake. */
function balanceOf(
  balances: readonly StockBalance[],
  productId: ProductId,
): StockBalance {
  const balance = balances.find((b) => b.productId === productId);
  if (balance === undefined) {
    throw new Error(`No stock balance for product ${productId}`);
  }
  return balance;
}

/** How each order movement changes the balance (table of activity 6.1.3). */
const ORDER_EFFECTS = {
  RESERVATION: { physical: 0, reserved: 1 },
  RELEASE: { physical: 0, reserved: -1 },
  DEDUCTION: { physical: -1, reserved: -1 },
} as const;

/** Applies one kind of movement to every item of a reservation. */
function moveItems(
  reservation: Pick<StockReservation, "orderId" | "orderNumber" | "items">,
  kind: keyof typeof ORDER_EFFECTS,
  balances: readonly StockBalance[],
  at: IsoDateTime,
  newMovementId: NewMovementId,
): StockChange {
  const effect = ORDER_EFFECTS[kind];
  const changed: StockBalance[] = [];
  const movements: StockMovement[] = [];

  for (const item of reservation.items) {
    const before = balanceOf(balances, item.productId);
    const after: StockBalance = {
      ...before,
      physical: before.physical + effect.physical * item.quantity,
      reserved: before.reserved + effect.reserved * item.quantity,
      version: before.version + 1,
    };
    changed.push(after);
    movements.push({
      id: newMovementId(),
      productId: item.productId,
      kind,
      quantity: item.quantity,
      availableAfter: availableQuantity(after),
      at,
      orderId: reservation.orderId,
      orderNumber: reservation.orderNumber,
    });
  }

  return { balances: changed, movements };
}

/** What the stock receives with OrderCreated; an Order fits it as it is. */
export type OrderToReserve = Readonly<{
  id: OrderId;
  number: number;
  items: NonEmptyArray<ReservedItem>;
}>;

function stockItem({ productId, quantity }: ReservedItem): ReservedItem {
  return { productId, quantity };
}

export type ReserveInput = Readonly<{
  order: OrderToReserve;
  balances: readonly StockBalance[];
  marks: readonly CancellationMark[];
  /** The reservation this order already has, if any */
  reservation: StockReservation | null;
  at: IsoDateTime;
  newMovementId: NewMovementId;
}>;

/**
 * OrderCreated (section 4, step 2). All or nothing (RN07): every item is
 * checked before anything changes. A cancelled order is never reserved
 * (RN25), and a repeated event reserves nothing twice (RN24).
 */
export function reserveStock(
  input: ReserveInput,
): RuleResult<
  ReservationChange,
  "CANCELLED_BEFORE" | "ALREADY_DONE" | "INSUFFICIENT_STOCK"
> {
  const { order, balances, at } = input;

  // createOrder never repeats a product (RN01); checking each line against
  // the same balance would then promise more units than there are.
  const products = new Set(order.items.map((item) => item.productId));
  if (products.size !== order.items.length) {
    throw new Error(`Order ${order.number} repeats a product`);
  }

  if (input.marks.some((mark) => mark.orderId === order.id)) {
    return refused("CANCELLED_BEFORE");
  }
  if (input.reservation !== null) {
    return refused("ALREADY_DONE");
  }
  const short = order.items.some(
    (item) =>
      availableQuantity(balanceOf(balances, item.productId)) < item.quantity,
  );
  if (short) {
    return refused("INSUFFICIENT_STOCK");
  }

  // An Order fits OrderToReserve with all its fields (structural typing);
  // only what the stock needs is kept, so prices never enter its records.
  const [first, ...others] = order.items;

  const reservation: StockReservation = {
    orderId: order.id,
    orderNumber: order.number,
    items: [stockItem(first), ...others.map(stockItem)],
    status: "ACTIVE",
    createdAt: at,
    updatedAt: at,
  };
  const change = moveItems(
    reservation,
    "RESERVATION",
    balances,
    at,
    input.newMovementId,
  );
  return accepted({ ...change, reservation });
}

/** Ends an active reservation, once (RN25): released or deducted. */
function settle(
  reservation: StockReservation,
  status: Exclude<ReservationStatus, "ACTIVE">,
  balances: readonly StockBalance[],
  at: IsoDateTime,
  newMovementId: NewMovementId,
): RuleResult<ReservationChange, "ALREADY_DONE"> {
  if (reservation.status !== "ACTIVE") {
    return refused("ALREADY_DONE");
  }
  const kind = status === "RELEASED" ? "RELEASE" : "DEDUCTION";
  const change = moveItems(reservation, kind, balances, at, newMovementId);
  return accepted({
    ...change,
    reservation: { ...reservation, status, updatedAt: at },
  });
}

/** OrderShipped (RN08): the reserved units leave the warehouse. */
export function deductReservation(
  reservation: StockReservation,
  balances: readonly StockBalance[],
  at: IsoDateTime,
  newMovementId: NewMovementId,
): RuleResult<ReservationChange, "ALREADY_DONE"> {
  return settle(reservation, "DEDUCTED", balances, at, newMovementId);
}

export type CancelledInStock =
  | (Readonly<{ kind: "RELEASED" }> & ReservationChange)
  | Readonly<{ kind: "MARKED"; mark: CancellationMark }>;

export type CancellationInput = Readonly<{
  orderId: OrderId;
  /** The reservation this order has, if any */
  reservation: StockReservation | null;
  marks: readonly CancellationMark[];
  balances: readonly StockBalance[];
  at: IsoDateTime;
  newMovementId: NewMovementId;
}>;

/**
 * OrderCancelled reaching the stock (RN25). An active reservation is
 * released; with no reservation yet, the order is marked, so an OrderCreated
 * that arrives later reserves nothing. A repeated event changes nothing (RN24).
 */
export function releaseForCancellation(
  input: CancellationInput,
): RuleResult<CancelledInStock, "ALREADY_DONE"> {
  const { orderId, reservation, at } = input;

  if (reservation === null) {
    if (input.marks.some((mark) => mark.orderId === orderId)) {
      return refused("ALREADY_DONE");
    }
    return accepted({ kind: "MARKED", mark: { orderId, markedAt: at } });
  }
  const released = settle(
    reservation,
    "RELEASED",
    input.balances,
    at,
    input.newMovementId,
  );
  return released.ok
    ? accepted({ kind: "RELEASED", ...released.value })
    : released;
}

export type AdjustInput = Readonly<{
  balance: StockBalance;
  adjustment: StockAdjustment;
  quantity: number;
  reason: string;
  actor: UserActor;
  at: IsoDateTime;
  newMovementId: NewMovementId;
}>;

export type AdjustRefusal =
  "NOT_ALLOWED" | "INVALID_QUANTITY" | "REASON_REQUIRED" | "NEGATIVE_AVAILABLE";

/** RF09 and RN09: a manual adjustment, with a reason, never below zero available. */
export function adjustStock(
  input: AdjustInput,
): RuleResult<
  Readonly<{ balance: StockBalance; movement: StockMovement }>,
  AdjustRefusal
> {
  const { balance, adjustment, quantity, at } = input;

  if (!can(input.actor.profile, "inventory:adjust")) {
    return refused("NOT_ALLOWED");
  }
  if (!Number.isInteger(quantity) || quantity < 1) {
    return refused("INVALID_QUANTITY");
  }
  const reason = input.reason.trim();
  if (reason === "") {
    return refused("REASON_REQUIRED");
  }
  const change = adjustment.direction === "IN" ? quantity : -quantity;
  // Units already promised to orders cannot be taken out (RN06, RN09).
  if (availableQuantity(balance) + change < 0) {
    return refused("NEGATIVE_AVAILABLE");
  }

  const after: StockBalance = {
    ...balance,
    physical: balance.physical + change,
    version: balance.version + 1,
  };
  return accepted({
    balance: after,
    movement: {
      id: input.newMovementId(),
      productId: balance.productId,
      kind: "ADJUSTMENT",
      quantity,
      availableAfter: availableQuantity(after),
      at,
      adjustment,
      reason,
      actor: input.actor,
    },
  });
}
