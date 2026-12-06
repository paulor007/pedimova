import type { IsoDateTime } from "../domain/common";
import type { PaymentId } from "../domain/ids";
import type { Payment, PaymentMethod } from "../domain/payment";
import type { PaymentStatus } from "../domain/paymentStatus";
import type { Page } from "../lib/pagination";
import type { CallOptions, CreatedPeriod, ListQuery } from "./serviceCall";

export const PAYMENT_SORT_COLUMNS = ["createdAt", "amount"] as const;

export type PaymentSortColumn = (typeof PAYMENT_SORT_COLUMNS)[number];

/**
 * What the payment list asks for (RF23). An empty query lists all, newest
 * first.
 */
export type PaymentQuery = ListQuery<PaymentSortColumn> &
  CreatedPeriod &
  Readonly<{
    /** Payments in any of these situations; none means every situation */
    statuses?: readonly PaymentStatus[];
    /** Payments made in any of these ways; none means both */
    methods?: readonly PaymentMethod[];
  }>;

/** A line of the payment list: what T12 shows of each payment. */
export type PaymentSummary = Readonly<{
  id: PaymentId;
  /** Such as "pay_3c91e0" */
  shortId: string;
  orderNumber: number;
  method: PaymentMethod;
  amountCents: number;
  status: PaymentStatus;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}>;

/** Payments as the screens see them; the backend will keep this contract. */
export type PaymentService = Readonly<{
  list: (
    query: PaymentQuery,
    options?: CallOptions,
  ) => Promise<Page<PaymentSummary>>;
  /**
   * The payment with that id, with its attempts, confirmations and refund
   * (T13), or null when there is none
   */
  get: (id: PaymentId, options?: CallOptions) => Promise<Payment | null>;
}>;
