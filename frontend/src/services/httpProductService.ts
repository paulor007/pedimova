import type { ProductId } from "../domain/ids";
import type { Product } from "../domain/product";
import type { Page } from "../lib/pagination";
import {
  call,
  deletionHeaders,
  ifMatch,
  isMissing,
  type CallMessages,
  type HttpClient,
} from "./httpClient";
import type {
  MasterdataPaths,
  ProductInput,
  ProductModel,
  ProductSummaryModel,
} from "./masterdataApi";
import type {
  ProductDraft,
  ProductQuery,
  ProductService,
  ProductSortColumn,
  ProductSummary,
} from "./productService";

type ListParameters = MasterdataPaths["/products"]["get"]["query"];

/** The columns of the screens, as the API names them (ADR 0009). */
const SORT_COLUMN: Record<
  ProductSortColumn,
  NonNullable<ListParameters["sortColumn"]>
> = {
  sku: "SKU",
  name: "NAME",
  price: "PRICE",
};

const LIST: CallMessages = {
  unavailable: "Não foi possível carregar os produtos agora.",
};
const DETAIL: CallMessages = {
  unavailable: "Não foi possível carregar o produto agora.",
};
const SAVE: CallMessages = {
  unavailable: "Não foi possível salvar o produto agora.",
  outdated:
    "Este produto mudou depois que você o abriu. Confira a versão atual antes de salvar.",
  notFound: "Este produto não existe mais.",
};
const ACTIVATE: CallMessages = {
  unavailable: "Não foi possível ativar o produto agora.",
  notFound: "Este produto não existe mais.",
};
const DEACTIVATE: CallMessages = {
  unavailable: "Não foi possível desativar o produto agora.",
  notFound: "Este produto não existe mais.",
};

const DELETE: CallMessages = {
  unavailable: "Não foi possível excluir o produto agora. Tente de novo.",
  outdated:
    "Este produto mudou depois que você o abriu, e nada foi excluído. Confira a versão atual.",
  notFound: "Este produto não existe mais.",
  inUse:
    "Este produto já foi usado em pedidos ou no estoque e não pode ser excluído. Você pode desativá-lo.",
  unconfirmed: "O SKU digitado não é o deste produto. Nada foi excluído.",
};

function listParameters(query: ProductQuery): ListParameters {
  return {
    search: query.search?.trim() || undefined,
    category: query.category,
    active: query.active,
    sortColumn: query.sortColumn && SORT_COLUMN[query.sortColumn],
    direction: query.direction && (query.direction === "asc" ? "ASC" : "DESC"),
    page: query.page,
  };
}

function summaryOf(model: ProductSummaryModel): ProductSummary {
  return {
    id: model.id as ProductId,
    sku: model.sku,
    name: model.name,
    category: model.category,
    priceCents: model.priceCents,
    // The stock is not part of this API; it comes with E3.
    available: null,
    active: model.active,
  };
}

function productOf(model: ProductModel): Product {
  return { ...model, id: model.id as ProductId };
}

function inputOf(draft: ProductDraft): ProductInput {
  return {
    sku: draft.sku,
    name: draft.name,
    description: draft.description,
    category: draft.category,
    priceCents: draft.priceCents,
    minimumStock: draft.minimumStock,
  };
}

const encode = encodeURIComponent;

/** The products of the masterdata service, over HTTP. */
export function httpProductService(client: HttpClient): ProductService {
  return {
    list: async (query, { signal } = {}) => {
      const { body } = await call<
        MasterdataPaths["/products"]["get"]["responses"][200]
      >(
        client,
        {
          method: "GET",
          path: "/products",
          query: listParameters(query),
          signal,
        },
        200,
        LIST,
      );
      return {
        ...body,
        items: body.items.map(summaryOf),
      } satisfies Page<ProductSummary>;
    },
    get: async (id, { signal } = {}) => {
      try {
        const { body } = await call<ProductModel>(
          client,
          { method: "GET", path: `/products/${encode(id)}`, signal },
          200,
          DETAIL,
        );
        return productOf(body);
      } catch (error) {
        // An id no product has, or that is not an id at all, answers null.
        if (isMissing(error)) {
          return null;
        }
        throw error;
      }
    },
    create: async (draft, { signal } = {}) => {
      const { body } = await call<ProductModel>(
        client,
        { method: "POST", path: "/products", body: inputOf(draft), signal },
        201,
        SAVE,
      );
      return productOf(body);
    },
    update: async ({ id, version }, draft, { signal } = {}) => {
      const { body } = await call<ProductModel>(
        client,
        {
          method: "PUT",
          path: `/products/${encode(id)}`,
          headers: ifMatch(version),
          body: inputOf(draft),
          signal,
        },
        200,
        SAVE,
      );
      return productOf(body);
    },
    activate: async (id, { signal } = {}) => {
      await call<null>(
        client,
        { method: "PUT", path: `/products/${encode(id)}/active`, signal },
        204,
        ACTIVATE,
      );
    },
    deactivate: async (id, { signal } = {}) => {
      await call<null>(
        client,
        { method: "DELETE", path: `/products/${encode(id)}/active`, signal },
        204,
        DEACTIVATE,
      );
    },
    delete: async ({ id, version }, confirmation, { signal } = {}) => {
      await call<null>(
        client,
        {
          method: "DELETE",
          path: `/products/${encode(id)}`,
          headers: deletionHeaders(version, confirmation),
          signal,
        },
        204,
        DELETE,
      );
    },
  };
}
