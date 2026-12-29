import type { PaymentId } from "../domain/ids";
import type { Page } from "../lib/pagination";
import {
  call,
  isMissing,
  type CallMessages,
  type HttpClient,
} from "./httpClient";
import type {
  PaymentModel,
  PaymentPaths,
  PaymentSummaryModel,
} from "./paymentApi";
import type {
  PaymentQuery,
  PaymentRecord,
  PaymentService,
  PaymentSortColumn,
  PaymentSummary,
} from "./paymentService";
import type { CallOptions } from "./serviceCall";

type ListParameters = PaymentPaths["/payments"]["get"]["query"];

/** The columns of the screens, as the API names them (ADR 0009). */
const SORT_COLUMN: Record<
  PaymentSortColumn,
  NonNullable<ListParameters["sortColumn"]>
> = {
  createdAt: "CREATED_AT",
  amount: "AMOUNT",
  expiresAt: "EXPIRES_AT",
};

const LIST: CallMessages = {
  unavailable: "Não foi possível carregar os pagamentos agora.",
};
const DETAIL: CallMessages = {
  unavailable: "Não foi possível carregar o pagamento agora.",
};
const CARD: CallMessages = {
  unavailable:
    "O provedor de pagamento não respondeu, e nada foi criado. Tente de novo em instantes.",
  invalid: "O cartão não foi aceito. Confira os campos destacados.",
};
const SIMULATE: CallMessages = {
  unavailable:
    "O provedor simulado não respondeu agora. Tente de novo em instantes.",
  outdated: "Este pagamento não espera mais pelo PIX.",
  notFound: "Este pagamento não existe.",
};

function listParameters(query: PaymentQuery): ListParameters {
  return {
    status: query.statuses && [...query.statuses],
    method: query.methods && [...query.methods],
    createdFrom: query.createdFrom,
    createdBefore: query.createdBefore,
    sortColumn: query.sortColumn && SORT_COLUMN[query.sortColumn],
    direction: query.direction && (query.direction === "asc" ? "ASC" : "DESC"),
    page: query.page,
  };
}

function summaryOf(model: PaymentSummaryModel): PaymentSummary {
  return {
    id: model.id as PaymentId,
    shortId: model.shortId,
    orderNumber: model.orderNumber,
    method: model.method,
    amountCents: model.amountCents,
    status: model.status,
    expiresAt: model.expiresAt,
    createdAt: model.createdAt,
    updatedAt: model.updatedAt,
  };
}

function recordOf(model: PaymentModel): PaymentRecord {
  return {
    ...summaryOf({ ...model, expiresAt: model.charge?.expiresAt ?? null }),
    charge: model.charge,
    nextAttemptAt: model.nextAttemptAt,
    declineReason: model.declineReason,
    attempts: model.attempts,
    confirmations: model.confirmations,
    refund: model.refund,
  };
}

/** The payments of the payment service, over HTTP. */
export function httpPaymentService(client: HttpClient): PaymentService {
  async function read(path: string, { signal }: CallOptions = {}) {
    try {
      const { body } = await call<PaymentModel>(
        client,
        { method: "GET", path, signal },
        200,
        DETAIL,
      );
      return recordOf(body);
    } catch (error) {
      if (isMissing(error)) {
        return null;
      }
      throw error;
    }
  }

  return {
    list: async (query, { signal } = {}) => {
      const { body } = await call<
        PaymentPaths["/payments"]["get"]["responses"][200]
      >(
        client,
        {
          method: "GET",
          path: "/payments",
          query: listParameters(query),
          signal,
        },
        200,
        LIST,
      );
      return {
        ...body,
        items: body.items.map(summaryOf),
      } satisfies Page<PaymentSummary>;
    },
    get: (id, options) => read(`/payments/${id}`, options),
    ofOrder: (orderNumber, options) =>
      read(`/payments/orders/${orderNumber}`, options),
    // The gateway takes this one straight to the provider (ADR 0025), so it is
    // in no contract of Pedimova.
    cardToken: async (card, { signal } = {}) => {
      const { body } = await call<{ token: string }>(
        client,
        { method: "POST", path: "/card-tokens", body: card, signal },
        201,
        CARD,
      );
      return body.token;
    },
    simulatePayment: async (id, { signal } = {}) => {
      await call(
        client,
        {
          method: "POST",
          path: `/payments/${id}/simulated-payment`,
          signal,
        },
        202,
        SIMULATE,
      );
    },
  };
}
