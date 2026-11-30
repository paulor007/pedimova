import type {
  IsoDateTime,
  NonEmptyArray,
  StatusTone,
  UserActor,
} from "./common";
import type { OrderId, ProductId, StockMovementId } from "./ids";

/**
 * Stock of one product (RF08). The available quantity is not stored: it is
 * always physical − reserved (RN06), so the numbers can never disagree.
 */
export type StockBalance = Readonly<{
  productId: ProductId;
  /** Units in the warehouse; a reservation does not change it (RN08) */
  physical: number;
  /** Units held by active reservations */
  reserved: number;
  version: number;
}>;

/** Each reservation is released or deducted only once (RN25). */
export type ReservationStatus = "ACTIVE" | "RELEASED" | "DEDUCTED";

export type ReservedItem = Readonly<{
  productId: ProductId;
  quantity: number;
}>;

/**
 * What an order holds in stock. All or nothing (RN07): one reservation
 * covers every item of the order, or the order has none.
 */
export type StockReservation = Readonly<{
  orderId: OrderId;
  /** Copied from the order, for the movements it creates */
  orderNumber: number;
  items: NonEmptyArray<ReservedItem>;
  status: ReservationStatus;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}>;

/**
 * Left by a cancellation that reaches the stock before the order itself:
 * the order is never reserved afterwards (RN25).
 */
export type CancellationMark = Readonly<{
  orderId: OrderId;
  markedAt: IsoDateTime;
}>;

/** Kinds of manual adjustment (RF09) and the direction each one may take. */
export type StockAdjustment = Readonly<
  | { type: "ENTRY"; direction: "IN" }
  | { type: "LOSS"; direction: "OUT" }
  | { type: "COUNT_CORRECTION"; direction: "IN" | "OUT" }
>;

export const STOCK_ADJUSTMENT_TYPE: Record<
  StockAdjustment["type"],
  { label: string }
> = {
  ENTRY: { label: "Entrada" },
  LOSS: { label: "Saída por perda" },
  COUNT_CORRECTION: { label: "Correção de inventário" },
};

type MovementBase = {
  id: StockMovementId;
  productId: ProductId;
  /** Units moved, always more than zero; the kind gives the direction */
  quantity: number;
  /** Available quantity right after this movement, kept as history (T11) */
  availableAfter: number;
  at: IsoDateTime;
};

/** One line of the stock history (RF10). Lines are added, never changed. */
export type StockMovement = Readonly<
  | (MovementBase & {
      kind: "RESERVATION" | "RELEASE" | "DEDUCTION";
      orderId: OrderId;
      orderNumber: number;
    })
  | (MovementBase & {
      kind: "ADJUSTMENT";
      adjustment: StockAdjustment;
      /** Required for every adjustment (RN09) */
      reason: string;
      actor: UserActor;
    })
>;

export const STOCK_MOVEMENT_KIND: Record<
  StockMovement["kind"],
  { label: string }
> = {
  RESERVATION: { label: "Reserva" },
  RELEASE: { label: "Liberação" },
  DEDUCTION: { label: "Baixa" },
  ADJUSTMENT: { label: "Ajuste" },
};

/** Balance against the product minimum (T11). Calculated, never stored. */
export type StockAlert = "NORMAL" | "BELOW_MINIMUM" | "OUT_OF_STOCK";

export const STOCK_ALERT: Record<
  StockAlert,
  { label: string; tone: StatusTone }
> = {
  NORMAL: { label: "Normal", tone: "neutral" },
  BELOW_MINIMUM: { label: "Abaixo do mínimo", tone: "warning" },
  OUT_OF_STOCK: { label: "Sem estoque", tone: "danger" },
};
