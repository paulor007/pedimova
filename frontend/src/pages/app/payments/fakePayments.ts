import { vi } from "vitest";

import type { PaymentId } from "../../../domain/ids";
import { paginate } from "../../../lib/pagination";
import type {
  PaymentRecord,
  PaymentService,
} from "../../../services/paymentService";
import { ServiceError } from "../../../services/serviceCall";

/*
 * For the tests of the screens that show payments: payments kept in memory
 * behind the contract. Nothing moves by itself, and the test plays the
 * provider with change().
 */

/** The PIX of an order, waiting to be paid until 11:45 in Brasília. */
export function pixOf(
  orderNumber: number,
  changes: Partial<PaymentRecord> = {},
): PaymentRecord {
  const prefix = `3c91${String(orderNumber).padStart(4, "0")}`;
  const createdAt = changes.createdAt ?? "2026-12-28T14:30:02Z";
  return {
    id: `${prefix}-c3d4-4e5f-8a9b-0c1d2e3f0901` as PaymentId,
    shortId: `pay_${prefix.slice(0, 6)}`,
    orderNumber,
    method: "PIX",
    amountCents: 26970,
    status: "AWAITING_PAYMENT",
    expiresAt: "2026-12-28T14:45:02Z",
    createdAt,
    updatedAt: createdAt,
    labSession: null,
    charge: {
      providerChargeId: `ch_${orderNumber}`,
      pixCode: `00020126PEDIMOVA${orderNumber}`,
      expiresAt: "2026-12-28T14:45:02Z",
      cardLastDigits: null,
    },
    nextAttemptAt: null,
    declineReason: null,
    attempts: [{ at: createdAt, outcome: "CREATED", responseTimeMs: 84 }],
    confirmations: [],
    refund: null,
    ...changes,
  };
}

export function paymentsApi(initial: readonly PaymentRecord[] = []) {
  const saved = new Map(
    initial.map((payment) => [payment.orderNumber, payment]),
  );

  const service = {
    list: vi.fn<PaymentService["list"]>(async (query) => {
      const rows = [...saved.values()]
        .filter(
          (payment) =>
            (!query.statuses || query.statuses.includes(payment.status)) &&
            (!query.methods || query.methods.includes(payment.method)) &&
            (query.lab === undefined ||
              query.lab === (payment.labSession !== null)) &&
            (query.labSession ?? payment.labSession) === payment.labSession,
        )
        .toSorted((a, b) => b.orderNumber - a.orderNumber);
      return paginate(rows, query.page ?? 1, 20);
    }),
    get: vi.fn<PaymentService["get"]>(
      async (id) => [...saved.values()].find((p) => p.id === id) ?? null,
    ),
    ofOrder: vi.fn<PaymentService["ofOrder"]>(
      async (orderNumber) => saved.get(orderNumber) ?? null,
    ),
    cardToken: vi.fn<PaymentService["cardToken"]>(async () => "card_1"),
    simulatePayment: vi.fn<PaymentService["simulatePayment"]>(async (id) => {
      const payment = [...saved.values()].find((p) => p.id === id);
      if (payment?.status !== "AWAITING_PAYMENT") {
        throw new ServiceError(
          "OUTDATED",
          "Este pagamento não espera mais pelo PIX.",
        );
      }
    }),
    simulateRefusal: vi.fn<PaymentService["simulateRefusal"]>(async () => {}),
    repeatConfirmation: vi.fn<PaymentService["repeatConfirmation"]>(
      async () => {},
    ),
  } satisfies PaymentService;

  return {
    service,
    /** What the provider, or the platform, makes of the payment */
    change(orderNumber: number, changes: Partial<PaymentRecord>) {
      const payment = saved.get(orderNumber) ?? pixOf(orderNumber);
      saved.set(orderNumber, { ...payment, ...changes });
    },
  };
}
