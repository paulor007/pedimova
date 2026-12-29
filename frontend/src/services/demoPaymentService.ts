import type { PaymentId } from "../domain/ids";
import type { Payment, PixCharge } from "../domain/payment";
import { shortPaymentId } from "../domain/paymentRules";
import type { PlatformData } from "../domain/platformData";
import type { Page } from "../lib/pagination";
import type { PlatformStore } from "../storage/platformStore";
import { refuseWrite, serve, type DemoBackend } from "./demoBackend";
import { inPeriod, oneOf, pageOf, type SortValues } from "./demoListing";
import type {
  PaymentQuery,
  PaymentRecord,
  PaymentService,
  PaymentSortColumn,
  PaymentSummary,
} from "./paymentService";
import type { CallOptions } from "./serviceCall";

const LIST_FAILURE = "Não foi possível carregar os pagamentos agora.";
const DETAIL_FAILURE = "Não foi possível carregar o pagamento agora.";

function matches(payment: Payment, query: PaymentQuery): boolean {
  return (
    oneOf(payment.status, query.statuses) &&
    oneOf(payment.method, query.methods) &&
    // None is of the lab.
    query.lab !== true &&
    query.labSession === undefined &&
    inPeriod(payment.createdAt, query)
  );
}

const SORT_VALUES: SortValues<PaymentSummary, PaymentSortColumn> = {
  // D1: every instant carries its offset, so Date.parse reads it the same
  // way on any computer.
  createdAt: (row) => Date.parse(row.createdAt),
  amount: (row) => row.amountCents,
  // What never expires comes last.
  expiresAt: (row) =>
    row.expiresAt === null ? Infinity : Date.parse(row.expiresAt),
};

function pixOf(payment: Payment): PixCharge | null {
  return payment.method === "PIX" ? payment.charge : null;
}

/** A line of the payment list. */
function paymentSummary(payment: Payment): PaymentSummary {
  return {
    id: payment.id,
    shortId: shortPaymentId(payment.id),
    orderNumber: payment.orderNumber,
    method: payment.method,
    amountCents: payment.amountCents,
    status: payment.status,
    expiresAt: pixOf(payment)?.expiresAt ?? null,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
    labSession: null,
  };
}

function paymentRecord(payment: Payment): PaymentRecord {
  return {
    ...paymentSummary(payment),
    charge: payment.charge && {
      pixCode: null,
      expiresAt: null,
      cardLastDigits: null,
      ...payment.charge,
    },
    nextAttemptAt:
      payment.status === "AWAITING_PROVIDER" ? payment.nextAttemptAt : null,
    declineReason: payment.status === "DECLINED" ? payment.declineReason : null,
    attempts: payment.attempts,
    confirmations: payment.confirmations,
    refund: payment.status === "REFUNDED" ? payment.refund : null,
  };
}

function listPayments(
  data: PlatformData,
  query: PaymentQuery,
): Page<PaymentSummary> {
  const rows = data.payments
    .filter((payment) => matches(payment, query))
    .map(paymentSummary);
  return pageOf(rows, query, SORT_VALUES, {
    sortColumn: "createdAt",
    direction: "desc",
  });
}

/** The payments of the demonstration, answered from the platform store. */
export function demoPaymentService(
  store: PlatformStore,
  backend: DemoBackend,
): PaymentService {
  /** The one payment that answers the question, or null. */
  const find = (
    wanted: (payment: Payment) => boolean,
    { signal }: CallOptions = {},
  ) =>
    serve(
      backend,
      { area: "PAYMENTS", failure: DETAIL_FAILURE, signal },
      async () => {
        const found = (await store.read()).payments.find(wanted);
        return found ? paymentRecord(found) : null;
      },
    );

  return {
    list: (query, { signal } = {}) =>
      serve(
        backend,
        { area: "PAYMENTS", failure: LIST_FAILURE, signal },
        async () => listPayments(await store.read(), query),
      ),
    get: (id: PaymentId, options) => find((p) => p.id === id, options),
    ofOrder: (orderNumber, options) =>
      find((p) => p.orderNumber === orderNumber, options),
    cardToken: (_card, { signal } = {}) =>
      refuseWrite(backend, { area: "PAYMENTS", signal }),
    simulatePayment: (_id, { signal } = {}) =>
      refuseWrite(backend, { area: "PAYMENTS", signal }),
    simulateRefusal: (_id, { signal } = {}) =>
      refuseWrite(backend, { area: "PAYMENTS", signal }),
    repeatConfirmation: (_id, { signal } = {}) =>
      refuseWrite(backend, { area: "PAYMENTS", signal }),
  };
}
