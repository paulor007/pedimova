import type { PaymentId } from "../domain/ids";
import type { Payment } from "../domain/payment";
import { shortPaymentId } from "../domain/paymentRules";
import type { PlatformData } from "../domain/platformData";
import type { Page } from "../lib/pagination";
import type { PlatformStore } from "../storage/platformStore";
import { serve, type DemoBackend } from "./demoBackend";
import { inPeriod, oneOf, pageOf, type SortValues } from "./demoListing";
import type {
  PaymentQuery,
  PaymentService,
  PaymentSortColumn,
  PaymentSummary,
} from "./paymentService";

const LIST_FAILURE = "Não foi possível carregar os pagamentos agora.";
const DETAIL_FAILURE = "Não foi possível carregar o pagamento agora.";

function matches(payment: Payment, query: PaymentQuery): boolean {
  return (
    oneOf(payment.status, query.statuses) &&
    oneOf(payment.method, query.methods) &&
    inPeriod(payment.createdAt, query)
  );
}

const SORT_VALUES: SortValues<PaymentSummary, PaymentSortColumn> = {
  // D1: every instant carries its offset, so Date.parse reads it the same
  // way on any computer.
  createdAt: (row) => Date.parse(row.createdAt),
  amount: (row) => row.amountCents,
};

function listPayments(
  data: PlatformData,
  query: PaymentQuery,
): Page<PaymentSummary> {
  const rows = data.payments
    .filter((payment) => matches(payment, query))
    .map((payment) => ({
      id: payment.id,
      shortId: shortPaymentId(payment.id),
      orderNumber: payment.orderNumber,
      method: payment.method,
      amountCents: payment.amountCents,
      status: payment.status,
      createdAt: payment.createdAt,
      updatedAt: payment.updatedAt,
    }));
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
  return {
    list: (query, { signal } = {}) =>
      serve(
        backend,
        { area: "PAYMENTS", failure: LIST_FAILURE, signal },
        async () => listPayments(await store.read(), query),
      ),
    get: (id: PaymentId, { signal } = {}) =>
      serve(
        backend,
        { area: "PAYMENTS", failure: DETAIL_FAILURE, signal },
        async () =>
          (await store.read()).payments.find((p) => p.id === id) ?? null,
      ),
  };
}
