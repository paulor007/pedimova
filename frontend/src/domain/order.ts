import type { Actor, IsoDateTime, NonEmptyArray } from "./common";
import type { CustomerId, OrderId, ProductId } from "./ids";
import type { OrderStatus } from "./orderStatus";
import type { PaymentMethod } from "./payment";

/** A line of the order. Price, SKU and name are copied at creation (RN03). */
export type OrderItem = Readonly<{
  productId: ProductId;
  sku: string;
  productName: string;
  /** Whole number greater than zero (RN01) */
  quantity: number;
  /** Price at the moment of the order; later changes do not touch it (RN03) */
  unitPriceCents: number;
}>;

/** Customer data copied into the order: each area keeps its own data (RNF02). */
export type OrderCustomer = Readonly<{
  id: CustomerId;
  name: string;
  email: string;
}>;

export type CancellationReason =
  | "INSUFFICIENT_STOCK"
  | "PAYMENT_DECLINED"
  | "PAYMENT_EXPIRED"
  | "PROVIDER_UNAVAILABLE"
  | "USER_REQUEST";

export const CANCELLATION_REASON: Record<
  CancellationReason,
  { label: string }
> = {
  INSUFFICIENT_STOCK: { label: "Estoque insuficiente" },
  PAYMENT_DECLINED: { label: "Pagamento recusado" },
  PAYMENT_EXPIRED: { label: "Pagamento expirado" },
  PROVIDER_UNAVAILABLE: { label: "Provedor de pagamento indisponível" },
  USER_REQUEST: { label: "Cancelado por usuário" },
};

/** Why the order was cancelled; a person always writes the reason (RF16). */
export type Cancellation = Readonly<
  | { reason: "USER_REQUEST"; note: string }
  | { reason: Exclude<CancellationReason, "USER_REQUEST">; note: null }
>;

/** One line of the order history (RN16). Lines are added, never changed. */
export type OrderTimelineEntry = Readonly<
  | {
      kind: "STATUS_CHANGED";
      at: IsoDateTime;
      actor: Actor;
      status: OrderStatus;
      note: string | null;
    }
  | {
      kind: "REFUND_COMPLETED";
      at: IsoDateTime;
      actor: Actor;
      amountCents: number;
      /** Payment received after the cancellation (RN22) */
      late: boolean;
    }
>;

type OrderBase = {
  id: OrderId;
  /** Sequential number that people use, such as 1042 (RN05) */
  number: number;
  customer: OrderCustomer;
  items: NonEmptyArray<OrderItem>;
  paymentMethod: PaymentMethod;
  timeline: readonly OrderTimelineEntry[];
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  /** Two actions on the same order: the first one wins (RN23) */
  version: number;
};

/**
 * An order (RF12-RF16). The status decides which extra data exists: only a
 * cancelled order has a cancellation, only a shipped one has tracking.
 */
export type Order = Readonly<
  | (OrderBase & {
      status: "PENDING" | "AWAITING_PAYMENT" | "PAID" | "PICKING";
    })
  | (OrderBase & {
      status: "SHIPPED" | "DELIVERED";
      /** Optional when marking as shipped (RF15) */
      trackingCode: string | null;
    })
  | (OrderBase & { status: "CANCELLED"; cancellation: Cancellation })
>;
