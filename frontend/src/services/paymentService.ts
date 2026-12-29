import type { IsoDateTime } from "../domain/common";
import type { PaymentId } from "../domain/ids";
import type {
  DeclineReason,
  PaymentConfirmation,
  PaymentMethod,
  ProviderAttempt,
  Refund,
} from "../domain/payment";
import type { PaymentStatus } from "../domain/paymentStatus";
import type { Page } from "../lib/pagination";
import type { CallOptions, CreatedPeriod, ListQuery } from "./serviceCall";

export const PAYMENT_SORT_COLUMNS = [
  "createdAt",
  "amount",
  "expiresAt",
] as const;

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
    /** Only those of the lab, or only the others; both when it says nothing */
    lab?: boolean;
    /** Those of one session of the lab */
    labSession?: string;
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
  /** Until when a PIX can be paid; null for a card, or without a charge */
  expiresAt: IsoDateTime | null;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  /** The session of the lab of its order; null for the others (RN27) */
  labSession: string | null;
}>;

/** The charge at the provider: a PIX has a code and a deadline, a card digits. */
export type ChargeRecord = Readonly<{
  providerChargeId: string;
  pixCode: string | null;
  expiresAt: IsoDateTime | null;
  cardLastDigits: string | null;
}>;

/** A payment as T06 and T13 show it: its line in the list, and what is inside. */
export type PaymentRecord = PaymentSummary &
  Readonly<{
    /** Null while the provider made none */
    charge: ChargeRecord | null;
    /** When the provider is asked again; only while it made no charge */
    nextAttemptAt: IsoDateTime | null;
    declineReason: DeclineReason | null;
    attempts: readonly ProviderAttempt[];
    /** Each confirmation that came, the repeated ones too (RN13) */
    confirmations: readonly PaymentConfirmation[];
    refund: Refund | null;
  }>;

/** A card as the person types it: only the test ones are accepted. */
export type CardInput = Readonly<{
  number: string;
  /** Month and year, as in "09/30" */
  expiry: string;
  holder: string;
}>;

/**
 * Payments as the screens see them. Nobody changes a payment: it follows the
 * order and the provider.
 */
export type PaymentService = Readonly<{
  list: (
    query: PaymentQuery,
    options?: CallOptions,
  ) => Promise<Page<PaymentSummary>>;
  /**
   * The payment with that id, with its attempts, confirmations and refund
   * (T13), or null when there is none
   */
  get: (id: PaymentId, options?: CallOptions) => Promise<PaymentRecord | null>;
  /** The payment of an order, or null while the order asked for none */
  ofOrder: (
    orderNumber: number,
    options?: CallOptions,
  ) => Promise<PaymentRecord | null>;
  /**
   * Exchanges a card for what stands for it, at the provider: the number
   * never goes to Pedimova. Rejects with INVALID for a card that is not one
   * of the tests, with number, expiry or holder as the field.
   */
  cardToken: (card: CardInput, options?: CallOptions) => Promise<string>;
  /**
   * Plays the customer who pays a PIX, in the simulated provider. The
   * confirmation comes later, as from a real one. Rejects with OUTDATED when
   * the payment no longer waits for it, and with FORBIDDEN when it is of
   * another session of the lab.
   */
  simulatePayment: (id: PaymentId, options?: CallOptions) => Promise<void>;
  /** The same, with the bank saying no; only for the session of the lab */
  simulateRefusal: (id: PaymentId, options?: CallOptions) => Promise<void>;
  /**
   * The provider says once more what it had already said, as a real one does
   * at times (RN13); only for the session of the lab.
   */
  repeatConfirmation: (id: PaymentId, options?: CallOptions) => Promise<void>;
}>;
