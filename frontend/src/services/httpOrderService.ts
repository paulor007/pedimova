import type { Actor, SystemArea } from "../domain/common";
import type { CustomerId, OrderId, ProductId } from "../domain/ids";
import { CANCELLATION_REASON, type OrderTimelineEntry } from "../domain/order";
import type { OrderStatus } from "../domain/orderStatus";
import type { PaymentMethod } from "../domain/payment";
import type { Page } from "../lib/pagination";
import {
  call,
  ifMatch,
  isMissing,
  LAB_ENDED,
  versionOf,
  type CallMessages,
  type HttpClient,
} from "./httpClient";
import { labHeaders, type LabKey } from "./labKey";
import type {
  CancellationInput,
  OrderChangeModel,
  OrderInput,
  OrderModel,
  OrderPaths,
  OrderSummaryModel,
  ShipmentInput,
} from "./orderApi";
import type {
  OrderDetail,
  OrderDraft,
  OrderQuery,
  OrderService,
  OrderSortColumn,
  OrderSummary,
  OrderToChange,
} from "./orderService";
import { ServiceError, type CallOptions } from "./serviceCall";

type ListParameters = OrderPaths["/orders"]["get"]["query"];

/** The columns of the screens, as the API names them (ADR 0009). */
const SORT_COLUMN: Record<
  OrderSortColumn,
  NonNullable<ListParameters["sortColumn"]>
> = {
  createdAt: "CREATED_AT",
  total: "TOTAL",
};

const LIST: CallMessages = {
  unavailable: "Não foi possível carregar os pedidos agora.",
};
const INDICATORS: CallMessages = {
  unavailable: "Não foi possível carregar os números dos pedidos agora.",
};
const DETAIL: CallMessages = {
  unavailable: "Não foi possível carregar o pedido agora.",
};
const CREATE: CallMessages = {
  unavailable:
    "Não foi possível confirmar o pedido agora. Tente de novo: ele não será criado duas vezes.",
  nothingRecorded:
    "O cadastro de clientes e produtos não respondeu, e nada foi criado. Tente de novo em instantes.",
  customerUnavailable:
    "Este cliente não pode mais receber pedidos. Escolha outro para continuar.",
  productsUnavailable:
    "Há produtos que não podem mais ser vendidos. Remova os itens marcados para continuar.",
  alreadyRecorded:
    "Uma tentativa anterior já criou este pedido, com outros dados. Confira os pedidos do cliente antes de criar outro.",
};
const CHANGE: CallMessages = {
  unavailable:
    "Não foi possível mudar o pedido agora. Confira a situação dele e tente de novo.",
  outdated: "A situação deste pedido mudou. Confira antes de continuar.",
  notFound: "Este pedido não existe.",
};
const CANCEL: CallMessages = {
  ...CHANGE,
  unavailable:
    "Não foi possível cancelar o pedido agora. Confira a situação dele e tente de novo.",
};

function listParameters(query: OrderQuery): ListParameters {
  return {
    search: query.search?.trim() || undefined,
    status: query.statuses && [...query.statuses],
    customerId: query.customerId,
    lab: query.lab,
    labSession: query.labSession,
    createdFrom: query.createdFrom,
    createdBefore: query.createdBefore,
    sortColumn: query.sortColumn && SORT_COLUMN[query.sortColumn],
    direction: query.direction && (query.direction === "asc" ? "ASC" : "DESC"),
    page: query.page,
  };
}

function summaryOf(model: OrderSummaryModel): OrderSummary {
  return {
    id: model.id as OrderId,
    number: model.number,
    createdAt: model.createdAt,
    customer: {
      id: model.customer.id as CustomerId,
      name: model.customer.name,
    },
    itemCount: model.itemCount,
    totalCents: model.totalCents,
    paymentMethod: model.paymentMethod,
    status: model.status,
    labSession: model.labSession,
  };
}

/** What a part of the platform did, in the words of the screens. */
const SYSTEM_NOTES: Partial<
  Record<SystemArea, Partial<Record<OrderStatus, string>>>
> = {
  INVENTORY: { AWAITING_PAYMENT: "Estoque reservado" },
};

const PAID_NOTE: Record<PaymentMethod, string> = {
  PIX: "PIX recebido",
  CARD: "Cartão aprovado",
};

// The API says which part of the platform changed the order; a person
// writes the reason, and the platform's is the one of the cancellation.
function entryOf(
  change: OrderChangeModel,
  { cancellationReason, paymentMethod }: OrderModel,
): OrderTimelineEntry {
  const actor: Actor = change.area
    ? { kind: "SYSTEM", area: change.area }
    : {
        kind: "USER",
        name: change.accountName ?? "",
        profile: change.accountProfile!,
      };
  const systemNote =
    change.status === "CANCELLED" && cancellationReason
      ? CANCELLATION_REASON[cancellationReason].label
      : change.status === "PAID"
        ? PAID_NOTE[paymentMethod]
        : change.area && SYSTEM_NOTES[change.area]?.[change.status];

  return {
    kind: "STATUS_CHANGED",
    at: change.at,
    actor,
    status: change.status,
    note: change.note ?? (change.area ? (systemNote ?? null) : null),
  };
}

/** The changes in order; the money goes back after the last one of them. */
function timelineOf(model: OrderModel): OrderTimelineEntry[] {
  const entries = model.history.map((change) => entryOf(change, model));
  return model.refund === null
    ? entries
    : [
        ...entries,
        {
          kind: "REFUND_COMPLETED",
          actor: { kind: "SYSTEM", area: "PAYMENTS" },
          ...model.refund,
        },
      ];
}

function detailOf(model: OrderModel, etag: string | null): OrderDetail {
  return {
    order: {
      ...summaryOf(model),
      items: model.items.map((item) => ({
        ...item,
        productId: item.productId as ProductId,
      })),
      timeline: timelineOf(model),
      cancellationReason: model.cancellationReason,
      trackingCode: model.trackingCode,
      updatedAt: model.updatedAt,
      version: versionOf(etag),
    },
  };
}

function inputOf(draft: OrderDraft): OrderInput {
  return {
    customerId: draft.customerId,
    items: draft.items.map(({ productId, quantity }) => ({
      productId,
      quantity,
    })),
    paymentMethod: draft.paymentMethod,
    ...(draft.paymentMethod === "CARD" && { cardToken: draft.cardToken }),
  };
}

type ChangeDetails = Readonly<{
  body?: CancellationInput | ShipmentInput;
  messages?: CallMessages;
}>;

/** The orders of the order service, over HTTP. */
export function httpOrderService(
  client: HttpClient,
  labKey: LabKey,
): OrderService {
  /** A change made over the version the person was looking at (RN23). */
  async function change(
    step: "picking" | "shipment" | "delivery" | "cancellation",
    { number, version }: OrderToChange,
    { signal }: CallOptions,
    { body: input, messages = CHANGE }: ChangeDetails = {},
  ): Promise<OrderDetail> {
    const { body, etag } = await call<OrderModel>(
      client,
      {
        method: "POST",
        path: `/orders/${number}/${step}`,
        headers: ifMatch(version),
        body: input,
        signal,
      },
      200,
      messages,
    );
    return detailOf(body, etag);
  }

  return {
    list: async (query, { signal } = {}) => {
      const { body } = await call<
        OrderPaths["/orders"]["get"]["responses"][200]
      >(
        client,
        {
          method: "GET",
          path: "/orders",
          query: listParameters(query),
          signal,
        },
        200,
        LIST,
      );
      return {
        ...body,
        items: body.items.map(summaryOf),
      } satisfies Page<OrderSummary>;
    },
    indicators: async (which, { signal } = {}) => {
      const { body } = await call<
        OrderPaths["/orders/indicators"]["get"]["responses"][200]
      >(
        client,
        {
          method: "GET",
          path: "/orders/indicators",
          query: {
            customerId: which.customerId,
            createdFrom: which.createdFrom,
            createdBefore: which.createdBefore,
          } satisfies OrderPaths["/orders/indicators"]["get"]["query"],
          signal,
        },
        200,
        INDICATORS,
      );
      return body;
    },
    countByCustomer: async (customers, { signal } = {}) => {
      const { body } = await call<
        OrderPaths["/orders/customers"]["get"]["responses"][200]
      >(
        client,
        {
          method: "GET",
          path: "/orders/customers",
          query: {
            customerId: [...customers],
          } satisfies OrderPaths["/orders/customers"]["get"]["query"],
          signal,
        },
        200,
        INDICATORS,
      );
      return new Map(
        body.map(({ customerId, orders }) => [
          customerId as CustomerId,
          orders,
        ]),
      );
    },
    get: async (number, { signal, known } = {}) => {
      try {
        const { status, body, etag } = await call<OrderModel>(
          client,
          {
            method: "GET",
            path: `/orders/${number}`,
            headers: known && {
              "If-None-Match": `"${known.order.version}"`,
            },
            signal,
          },
          known ? [200, 304] : 200,
          DETAIL,
        );
        return known && status === 304 ? known : detailOf(body, etag);
      } catch (error) {
        if (isMissing(error)) {
          return null;
        }
        throw error;
      }
    },
    create: async (draft, { signal } = {}) => {
      const lab = draft.inLab ? labKey.read() : null;
      if (draft.inLab && lab === null) {
        // Without its session it would be an order like the others.
        throw new ServiceError("LAB_ENDED", LAB_ENDED);
      }
      const { body, etag } = await call<OrderModel>(
        client,
        {
          method: "POST",
          path: "/orders",
          headers: { "Idempotency-Key": draft.key, ...labHeaders(lab) },
          body: inputOf(draft),
          signal,
        },
        201,
        CREATE,
      );
      return detailOf(body, etag);
    },
    startPicking: (order, options = {}) => change("picking", order, options),
    ship: (order, trackingCode, options = {}) =>
      change("shipment", order, options, { body: { trackingCode } }),
    confirmDelivery: (order, options = {}) =>
      change("delivery", order, options),
    cancel: (order, reason, options = {}) =>
      change("cancellation", order, options, {
        body: { reason },
        messages: CANCEL,
      }),
  };
}
