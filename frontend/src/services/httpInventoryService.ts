import type { ProductId, StockMovementId } from "../domain/ids";
import type { StockAdjustment } from "../domain/inventory";
import type { Page } from "../lib/pagination";
import {
  call,
  isMissing,
  type CallMessages,
  type HttpClient,
} from "./httpClient";
import type {
  AdjustmentInput,
  BalanceModel,
  InventoryPaths,
  MovementModel,
} from "./inventoryApi";
import type {
  AdjustmentDraft,
  BalanceQuery,
  BalanceSortColumn,
  InventoryService,
  MovementRow,
  StockRow,
} from "./inventoryService";
import type { SortDirection } from "../lib/sort";

type BalanceParameters = InventoryPaths["/stock/balances"]["get"]["query"];
type MovementParameters = InventoryPaths["/stock/movements"]["get"]["query"];

/** The columns of the screens, as the API names them (ADR 0009). */
const SORT_COLUMN: Record<
  BalanceSortColumn,
  NonNullable<BalanceParameters["sortColumn"]>
> = {
  sku: "SKU",
  available: "AVAILABLE",
};

const BALANCES: CallMessages = {
  unavailable: "Não foi possível carregar o estoque agora.",
};
const MOVEMENTS: CallMessages = {
  unavailable: "Não foi possível carregar as movimentações agora.",
};
const ADJUST: CallMessages = {
  unavailable:
    "Não foi possível confirmar o ajuste agora. Tente de novo: ele não será registrado duas vezes.",
  useNotRegistered:
    "O cadastro de produtos não respondeu, e nada foi registrado. Tente de novo em instantes.",
  outdated:
    "Não há tantas unidades disponíveis. O saldo pode ter mudado: confira antes de continuar.",
  notFound:
    "O estoque não encontrou este produto. Se ele acabou de ser cadastrado, tente de novo em instantes.",
  unconfirmed:
    "O estoque deste produto passaria do limite de unidades. Nada foi registrado.",
  alreadyRecorded:
    "Uma tentativa anterior deste ajuste já foi registrada, com outros valores. Confira as movimentações antes de ajustar de novo.",
};

const directionOf = (direction: SortDirection | undefined) =>
  direction && (direction === "asc" ? "ASC" : "DESC");

function balanceParameters(query: BalanceQuery): BalanceParameters {
  return {
    search: query.search?.trim() || undefined,
    belowMinimum: query.belowMinimum,
    productId: query.productIds && [...query.productIds],
    sortColumn: query.sortColumn && SORT_COLUMN[query.sortColumn],
    direction: directionOf(query.direction),
    page: query.page,
  };
}

function balanceOf(model: BalanceModel): StockRow {
  return { ...model, productId: model.productId as ProductId };
}

// The API only makes the pairs the domain knows: an entry comes in and a
// loss goes out. A movement is an adjustment, which a person made, or comes
// from an order.
function movementOf(model: MovementModel): MovementRow {
  return {
    id: model.id as StockMovementId,
    at: model.at,
    product: { ...model.product, id: model.product.id as ProductId },
    kind: model.kind,
    adjustment:
      model.type &&
      ({ type: model.type, direction: model.direction } as StockAdjustment),
    quantity: model.quantity,
    availableAfter: model.availableAfter,
    reason: model.reason,
    origin:
      model.orderNumber === null
        ? { kind: "USER", name: model.accountName ?? "" }
        : { kind: "ORDER", number: model.orderNumber },
  };
}

function inputOf(draft: AdjustmentDraft): AdjustmentInput {
  return {
    productId: draft.productId,
    type: draft.adjustment.type,
    direction: draft.adjustment.direction,
    quantity: draft.quantity,
    reason: draft.reason,
  };
}

/** The stock of the inventory service, over HTTP. */
export function httpInventoryService(client: HttpClient): InventoryService {
  return {
    balances: async (query, { signal } = {}) => {
      const { body } = await call<
        InventoryPaths["/stock/balances"]["get"]["responses"][200]
      >(
        client,
        {
          method: "GET",
          path: "/stock/balances",
          query: balanceParameters(query),
          signal,
        },
        200,
        BALANCES,
      );
      return {
        ...body,
        items: body.items.map(balanceOf),
      } satisfies Page<StockRow>;
    },
    balance: async (id, { signal } = {}) => {
      try {
        const { body } = await call<BalanceModel>(
          client,
          {
            method: "GET",
            path: `/stock/balances/${encodeURIComponent(id)}`,
            signal,
          },
          200,
          BALANCES,
        );
        return balanceOf(body);
      } catch (error) {
        if (isMissing(error)) {
          return null;
        }
        throw error;
      }
    },
    movements: async (query, { signal } = {}) => {
      const { body } = await call<
        InventoryPaths["/stock/movements"]["get"]["responses"][200]
      >(
        client,
        {
          method: "GET",
          path: "/stock/movements",
          query: {
            productId: query.productId,
            direction: directionOf(query.direction),
            page: query.page,
          } satisfies MovementParameters,
          signal,
        },
        200,
        MOVEMENTS,
      );
      return {
        ...body,
        items: body.items.map(movementOf),
      } satisfies Page<MovementRow>;
    },
    adjust: async (draft, { signal } = {}) => {
      const { body } = await call<MovementModel>(
        client,
        {
          method: "POST",
          path: "/stock/adjustments",
          headers: { "Idempotency-Key": draft.key },
          body: inputOf(draft),
          signal,
        },
        201,
        ADJUST,
      );
      return movementOf(body);
    },
  };
}
