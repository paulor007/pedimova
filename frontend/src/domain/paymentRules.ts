import { addMinutes, isAtOrAfter } from "../lib/dates";
import type { IsoDateTime } from "./common";
import type { OrderId, PaymentId } from "./ids";
import type { SystemCancellationReason } from "./orderRules";
import type {
  Payment,
  PaymentConfirmation,
  PaymentMethod,
  ProviderAttempt,
} from "./payment";
import { accepted, refused, type RuleResult } from "./rule";

/** RN10: a PIX charge is valid for 15 minutes. */
export const PIX_VALIDITY_MINUTES = 15;

/** RN20: with no charge after 10 minutes, the platform stops trying. */
export const PROVIDER_DEADLINE_MINUTES = 10;

/** The id people see in T12 and T13, such as "pay_3c91e0". */
export function shortPaymentId(id: PaymentId): string {
  return `pay_${id.slice(0, 6)}`;
}

/** RN20: the moment the platform stops trying to create the charge. */
export function providerDeadline(payment: Payment): IsoDateTime {
  return addMinutes(payment.createdAt, PROVIDER_DEADLINE_MINUTES);
}

type PaymentBase = Pick<
  Payment,
  | "id"
  | "orderId"
  | "orderNumber"
  | "amountCents"
  | "attempts"
  | "confirmations"
  | "createdAt"
  | "updatedAt"
>;

/**
 * The fields every situation keeps. Each change builds the next situation
 * from them, so nothing of the previous one (such as the time of the next
 * attempt) is left behind.
 */
function baseOf(payment: Payment, at: IsoDateTime): PaymentBase {
  return {
    id: payment.id,
    orderId: payment.orderId,
    orderNumber: payment.orderNumber,
    amountCents: payment.amountCents,
    attempts: payment.attempts,
    confirmations: payment.confirmations,
    createdAt: payment.createdAt,
    updatedAt: at,
  };
}

function withAttempt(
  payment: Payment,
  attempt: ProviderAttempt,
): readonly ProviderAttempt[] {
  return [...payment.attempts, attempt];
}

/* Requesting the charge -------------------------------------------------- */

/** What PaymentRequested brings: the order and the amount to charge. */
export type PaymentRequest = Readonly<{
  orderId: OrderId;
  orderNumber: number;
  amountCents: number;
  method: PaymentMethod;
}>;

export type RequestInput = Readonly<{
  id: PaymentId;
  request: PaymentRequest;
  /** The payment this order already has, if any */
  existing: Payment | null;
  at: IsoDateTime;
}>;

/**
 * RN19: the payment is recorded before the provider is called, and its id
 * goes to the provider as the idempotency key. One payment per order: a
 * repeated PaymentRequested creates nothing.
 */
export function requestPayment(
  input: RequestInput,
): RuleResult<Payment, "ALREADY_DONE"> {
  if (input.existing !== null) {
    return refused("ALREADY_DONE");
  }
  const { request, at } = input;
  return accepted({
    id: input.id,
    orderId: request.orderId,
    orderNumber: request.orderNumber,
    amountCents: request.amountCents,
    method: request.method,
    status: "AWAITING_PROVIDER",
    charge: null,
    nextAttemptAt: at,
    attempts: [],
    confirmations: [],
    createdAt: at,
    updatedAt: at,
  });
}

/* Answers of the provider ------------------------------------------------ */

/** RF18: the provider created the PIX charge; the 15 minutes start now (RN10). */
export function recordPixCharge(
  payment: Payment,
  charge: Readonly<{ providerChargeId: string; pixCode: string }>,
  responseTimeMs: number,
  at: IsoDateTime,
): RuleResult<Payment, "WRONG_STATUS"> {
  if (payment.method !== "PIX" || payment.status !== "AWAITING_PROVIDER") {
    return refused("WRONG_STATUS");
  }
  return accepted({
    ...baseOf(payment, at),
    attempts: withAttempt(payment, { at, outcome: "CREATED", responseTimeMs }),
    method: "PIX",
    status: "AWAITING_PAYMENT",
    charge: {
      providerChargeId: charge.providerChargeId,
      pixCode: charge.pixCode,
      expiresAt: addMinutes(at, PIX_VALIDITY_MINUTES),
    },
  });
}

/** What the provider answers for a card, at once. */
export type CardAnswer =
  | Readonly<{
      approved: true;
      providerChargeId: string;
      cardLastDigits: string;
    }>
  | Readonly<{ approved: false }>;

/** RF19 and RN11: the card is approved or declined; version 1 has no retry. */
export function recordCardAnswer(
  payment: Payment,
  answer: CardAnswer,
  responseTimeMs: number,
  at: IsoDateTime,
): RuleResult<Payment, "WRONG_STATUS"> {
  if (payment.method !== "CARD" || payment.status !== "AWAITING_PROVIDER") {
    return refused("WRONG_STATUS");
  }
  const base = baseOf(payment, at);
  if (!answer.approved) {
    return accepted({
      ...base,
      attempts: withAttempt(payment, {
        at,
        outcome: "DECLINED",
        responseTimeMs,
      }),
      method: "CARD",
      status: "DECLINED",
      charge: null,
      declineReason: "REFUSED",
    });
  }
  return accepted({
    ...base,
    attempts: withAttempt(payment, { at, outcome: "APPROVED", responseTimeMs }),
    method: "CARD",
    status: "APPROVED",
    charge: {
      providerChargeId: answer.providerChargeId,
      cardLastDigits: answer.cardLastDigits,
    },
  });
}

/**
 * RN20: the provider did not answer in time (TIMED_OUT), or was not called
 * because it keeps failing (NOT_SENT). The payment keeps waiting; whoever
 * schedules the attempts says when the next one is.
 */
export function recordProviderFailure(
  payment: Payment,
  outcome: "TIMED_OUT" | "NOT_SENT",
  nextAttemptAt: IsoDateTime | null,
  at: IsoDateTime,
): RuleResult<Payment, "WRONG_STATUS"> {
  if (payment.status !== "AWAITING_PROVIDER") {
    return refused("WRONG_STATUS");
  }
  return accepted({
    ...payment,
    attempts: withAttempt(payment, { at, outcome, responseTimeMs: null }),
    nextAttemptAt,
    updatedAt: at,
  });
}

/** RN20: no charge by the deadline: declined, and the order is cancelled. */
export function giveUpOnProvider(
  payment: Payment,
  now: IsoDateTime,
): RuleResult<Payment, "WRONG_STATUS" | "NOT_YET"> {
  if (payment.status !== "AWAITING_PROVIDER") {
    return refused("WRONG_STATUS");
  }
  if (!isAtOrAfter(now, providerDeadline(payment))) {
    return refused("NOT_YET");
  }
  return accepted({
    ...baseOf(payment, now),
    method: payment.method,
    status: "DECLINED",
    charge: null,
    declineReason: "PROVIDER_UNAVAILABLE",
  });
}

/* Confirmations, expiry and cancellation --------------------------------- */

/** What the provider sends to the webhook (RF20) or the simulator (RF31). */
export type ConfirmationInput = Readonly<{
  providerTransactionId: string;
  result: "APPROVED" | "DECLINED";
}>;

function confirmation(
  input: ConfirmationInput,
  outcome: PaymentConfirmation["outcome"],
  at: IsoDateTime,
): PaymentConfirmation {
  return {
    receivedAt: at,
    providerTransactionId: input.providerTransactionId,
    result: input.result,
    outcome,
  };
}

/**
 * RF20 and RN13: a confirmation already received is recorded and ignored.
 * RN22: a payment that arrives after the charge expired or was cancelled
 * never reopens the order: it is refunded at once.
 */
export function receiveConfirmation(
  payment: Payment,
  input: ConfirmationInput,
  at: IsoDateTime,
): RuleResult<Payment, "WRONG_STATUS"> {
  const repeated = payment.confirmations.some(
    (c) => c.providerTransactionId === input.providerTransactionId,
  );
  if (repeated) {
    return accepted({
      ...payment,
      confirmations: [
        ...payment.confirmations,
        confirmation(input, "DUPLICATE_IGNORED", at),
      ],
      updatedAt: at,
    });
  }
  // Only a PIX waits for a confirmation. A card is answered at once, so none
  // of its statuses matches below and the confirmation is refused.
  const base = baseOf(payment, at);
  if (payment.status === "AWAITING_PAYMENT") {
    const confirmations = [
      ...payment.confirmations,
      confirmation(input, "PROCESSED", at),
    ];
    return input.result === "APPROVED"
      ? accepted({
          ...base,
          confirmations,
          method: "PIX",
          status: "APPROVED",
          charge: payment.charge,
        })
      : accepted({
          ...base,
          confirmations,
          method: "PIX",
          status: "DECLINED",
          charge: payment.charge,
          declineReason: "REFUSED",
        });
  }

  if (
    (payment.status === "EXPIRED" || payment.status === "CANCELLED") &&
    payment.charge !== null &&
    input.result === "APPROVED"
  ) {
    return accepted({
      ...base,
      confirmations: [
        ...payment.confirmations,
        confirmation(input, "LATE_REFUNDED", at),
      ],
      method: "PIX",
      status: "REFUNDED",
      charge: payment.charge,
      refund: { at, late: true },
    });
  }
  return refused("WRONG_STATUS");
}

/**
 * The payment the provider had already received when asked to cancel a
 * charge (RN21). Recording it lets the confirmation that arrives later be
 * recognized as a duplicate (RN13).
 */
export type ProviderPayment = Readonly<{ providerTransactionId: string }>;

function paidConfirmation(
  payment: ProviderPayment,
  outcome: PaymentConfirmation["outcome"],
  at: IsoDateTime,
): PaymentConfirmation {
  return confirmation(
    {
      providerTransactionId: payment.providerTransactionId,
      result: "APPROVED",
    },
    outcome,
    at,
  );
}

/**
 * RF21 and RN10: a PIX not paid in time expires. RN21: the charge is first
 * cancelled at the provider; if the provider says it was already paid, that
 * answer wins and the payment is approved.
 */
export function expirePix(
  payment: Payment,
  alreadyPaid: ProviderPayment | null,
  now: IsoDateTime,
): RuleResult<Payment, "WRONG_STATUS" | "NOT_YET"> {
  if (payment.method !== "PIX" || payment.status !== "AWAITING_PAYMENT") {
    return refused("WRONG_STATUS");
  }
  if (!isAtOrAfter(now, payment.charge.expiresAt)) {
    return refused("NOT_YET");
  }
  const base = baseOf(payment, now);
  if (alreadyPaid === null) {
    return accepted({
      ...base,
      method: "PIX",
      status: "EXPIRED",
      charge: payment.charge,
    });
  }
  return accepted({
    ...base,
    confirmations: [
      ...payment.confirmations,
      paidConfirmation(alreadyPaid, "PROCESSED", now),
    ],
    method: "PIX",
    status: "APPROVED",
    charge: payment.charge,
  });
}

/**
 * OrderCancelled reaching the payments (RF22, RN15, RN21, RN25): stops the
 * attempts, cancels the charge or refunds what was paid, once.
 */
export function cancelPayment(
  payment: Payment,
  alreadyPaid: ProviderPayment | null,
  at: IsoDateTime,
): RuleResult<Payment, "ALREADY_DONE"> {
  const base = baseOf(payment, at);

  switch (payment.status) {
    case "AWAITING_PROVIDER":
      // No charge exists yet: there is nothing to cancel at the provider.
      return accepted({
        ...base,
        method: payment.method,
        status: "CANCELLED",
        charge: null,
      });
    case "AWAITING_PAYMENT":
      if (alreadyPaid === null) {
        return accepted({
          ...base,
          method: "PIX",
          status: "CANCELLED",
          charge: payment.charge,
        });
      }
      // Paid while the order was being cancelled (RN21): for the order, the
      // money arrived after the cancellation (RN22).
      return accepted({
        ...base,
        confirmations: [
          ...payment.confirmations,
          paidConfirmation(alreadyPaid, "LATE_REFUNDED", at),
        ],
        method: "PIX",
        status: "REFUNDED",
        charge: payment.charge,
        refund: { at, late: true },
      });
    case "APPROVED":
      return accepted(
        payment.method === "PIX"
          ? {
              ...base,
              method: "PIX",
              status: "REFUNDED",
              charge: payment.charge,
              refund: { at, late: false },
            }
          : {
              ...base,
              method: "CARD",
              status: "REFUNDED",
              charge: payment.charge,
              refund: { at, late: false },
            },
      );
    default:
      // Expired, declined, cancelled or refunded: nothing left to undo.
      return refused("ALREADY_DONE");
  }
}

/* What the order learns -------------------------------------------------- */

/**
 * The reason an order is cancelled for when its payment failed (RN10, RN11,
 * RN20), or null when the payment did not fail.
 */
export function cancellationReasonFor(
  payment: Payment,
): Exclude<SystemCancellationReason, "INSUFFICIENT_STOCK"> | null {
  switch (payment.status) {
    case "EXPIRED":
      return "PAYMENT_EXPIRED";
    case "DECLINED":
      return payment.declineReason === "REFUSED"
        ? "PAYMENT_DECLINED"
        : "PROVIDER_UNAVAILABLE";
    default:
      return null;
  }
}
