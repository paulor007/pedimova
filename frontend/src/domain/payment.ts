import type { IsoDateTime } from "./common";
import type { OrderId, PaymentId } from "./ids";

/** Chosen when the order is created (RF12). */
export type PaymentMethod = "PIX" | "CARD";

export const PAYMENT_METHOD: Record<PaymentMethod, { label: string }> = {
  PIX: { label: "PIX" },
  CARD: { label: "Cartão" },
};

/** PIX charge created by the provider: the code to pay and its deadline (RF18). */
export type PixCharge = Readonly<{
  providerChargeId: string;
  /** "Copia e cola" text; the QR code on screen is drawn from it */
  pixCode: string;
  /** 15 minutes after the charge, by default (RN10) */
  expiresAt: IsoDateTime;
}>;

/** Card charge approved by the provider (RF19). The card number is never kept. */
export type CardCharge = Readonly<{
  providerChargeId: string;
  /** Last four digits of the test card, for people to recognize it */
  cardLastDigits: string;
}>;

/** One call to the provider to create the charge (T13). */
export type ProviderAttempt = Readonly<{
  at: IsoDateTime;
  /**
   * FAILED: it answered with an error. NOT_SENT: blocked while the provider
   * is failing again and again
   */
  outcome:
    "CREATED" | "APPROVED" | "DECLINED" | "TIMED_OUT" | "FAILED" | "NOT_SENT";
  /** Null when there was no answer */
  responseTimeMs: number | null;
}>;

/** Confirmation sent by the provider, kept even when repeated (RN13, T13). */
export type PaymentConfirmation = Readonly<{
  receivedAt: IsoDateTime;
  /** A repeated confirmation is recognized by this id */
  providerTransactionId: string;
  result: "APPROVED" | "DECLINED";
  /** What the platform did with it; LATE_REFUNDED is RN22 */
  outcome: "PROCESSED" | "DUPLICATE_IGNORED" | "LATE_REFUNDED";
}>;

/**
 * Why a payment was declined: the card or the customer refused it (RN11,
 * RF31), or the provider never created the charge in time (RN20). The order
 * is cancelled with a different reason in each case.
 */
export type DeclineReason = "REFUSED" | "PROVIDER_UNAVAILABLE";

export const DECLINE_REASON: Record<DeclineReason, { label: string }> = {
  REFUSED: { label: "Pagamento recusado" },
  PROVIDER_UNAVAILABLE: { label: "Cobrança não criada no prazo" },
};

/** Money returned in full to the customer (RF22), once at most (RN25). */
export type Refund = Readonly<{
  at: IsoDateTime;
  /** Paid after the order was cancelled or the charge expired (RN22) */
  late: boolean;
}>;

type PaymentBase = {
  id: PaymentId;
  /** At most one payment per order (RN19) */
  orderId: OrderId;
  orderNumber: number;
  amountCents: number;
  attempts: readonly ProviderAttempt[];
  confirmations: readonly PaymentConfirmation[];
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
};

/**
 * The payment is recorded before the provider is called (RN19). Until the
 * provider answers there is no charge: no PIX code and no deadline (RN20).
 */
type AwaitingProvider = {
  status: "AWAITING_PROVIDER";
  charge: null;
  nextAttemptAt: IsoDateTime | null;
};

type PixPayment = PaymentBase & { method: "PIX" } & (
    | AwaitingProvider
    | { status: "AWAITING_PAYMENT" | "APPROVED" | "EXPIRED"; charge: PixCharge }
    // Cancelled before or after the charge existed
    | { status: "CANCELLED"; charge: PixCharge | null }
    // Refused by the customer (RF31), or never created in time (RN20)
    | { status: "DECLINED"; charge: PixCharge; declineReason: "REFUSED" }
    | {
        status: "DECLINED";
        charge: null;
        declineReason: "PROVIDER_UNAVAILABLE";
      }
    | { status: "REFUNDED"; charge: PixCharge; refund: Refund }
  );

// A card is approved or declined at once: it never waits for payment or expires.
type CardPayment = PaymentBase & { method: "CARD" } & (
    | AwaitingProvider
    | { status: "APPROVED"; charge: CardCharge }
    | { status: "CANCELLED"; charge: null }
    | { status: "DECLINED"; charge: null; declineReason: DeclineReason }
    | { status: "REFUNDED"; charge: CardCharge; refund: Refund }
  );

/**
 * A payment (RF18-RF23). Method and status decide which data exists, so a
 * screen can never read a PIX code that does not exist yet.
 */
export type Payment = Readonly<PixPayment | CardPayment>;
