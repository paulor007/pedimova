import type { Customer } from "../domain/customer";
import type { CustomerId } from "../domain/ids";
import type { Page } from "../lib/pagination";
import type {
  CustomerDraft,
  CustomerQuery,
  CustomerService,
  CustomerSummary,
} from "./customerService";
import {
  call,
  deletionHeaders,
  ifMatch,
  isMissing,
  type CallMessages,
  type HttpClient,
} from "./httpClient";
import type {
  CustomerInput,
  CustomerModel,
  CustomerSummaryModel,
  MasterdataPaths,
} from "./masterdataApi";

type ListParameters = MasterdataPaths["/customers"]["get"]["query"];

const LIST: CallMessages = {
  unavailable: "Não foi possível carregar os clientes agora.",
};
const DETAIL: CallMessages = {
  unavailable: "Não foi possível carregar o cliente agora.",
};
const SAVE: CallMessages = {
  unavailable: "Não foi possível salvar o cliente agora.",
  outdated:
    "Este cliente mudou depois que você o abriu. Confira a versão atual antes de salvar.",
  notFound: "Este cliente não existe mais.",
};
const ACTIVATE: CallMessages = {
  unavailable: "Não foi possível ativar o cliente agora.",
  notFound: "Este cliente não existe mais.",
};
const DEACTIVATE: CallMessages = {
  unavailable: "Não foi possível desativar o cliente agora.",
  notFound: "Este cliente não existe mais.",
};

const DELETE: CallMessages = {
  unavailable: "Não foi possível excluir o cliente agora. Tente de novo.",
  outdated:
    "Este cliente mudou depois que você o abriu, e nada foi excluído. Confira a versão atual.",
  notFound: "Este cliente não existe mais.",
  inUse:
    "Este cliente já foi usado em pedidos e não pode ser excluído. Você pode desativá-lo.",
  unconfirmed: "O documento digitado não é o deste cliente. Nada foi excluído.",
};

function listParameters(query: CustomerQuery): ListParameters {
  // The orders, and their count, come with the order service (E4).
  if (query.sortColumn === "orderCount") {
    throw new Error("The API of customers sorts by name only");
  }
  return {
    search: query.search?.trim() || undefined,
    active: query.active,
    sortColumn: query.sortColumn && "NAME",
    direction: query.direction && (query.direction === "asc" ? "ASC" : "DESC"),
    page: query.page,
  };
}

function summaryOf(model: CustomerSummaryModel): CustomerSummary {
  return {
    id: model.id as CustomerId,
    kind: model.kind,
    name: model.name,
    document: model.document,
    email: model.email,
    phone: model.phone,
    active: model.active,
    orderCount: null,
  };
}

function customerOf(model: CustomerModel): Customer {
  return { ...model, id: model.id as CustomerId };
}

function inputOf(draft: CustomerDraft): CustomerInput {
  return {
    kind: draft.kind,
    name: draft.name,
    document: draft.document,
    email: draft.email,
    phone: draft.phone,
    address: {
      postalCode: draft.address.postalCode,
      street: draft.address.street,
      number: draft.address.number,
      complement: draft.address.complement,
      district: draft.address.district,
      city: draft.address.city,
      state: draft.address.state,
    },
  };
}

const encode = encodeURIComponent;

/** The customers of the masterdata service, over HTTP. */
export function httpCustomerService(client: HttpClient): CustomerService {
  return {
    list: async (query, { signal } = {}) => {
      const parameters = listParameters(query);
      const { body } = await call<
        MasterdataPaths["/customers"]["get"]["responses"][200]
      >(
        client,
        { method: "GET", path: "/customers", query: parameters, signal },
        200,
        LIST,
      );
      return {
        ...body,
        items: body.items.map(summaryOf),
      } satisfies Page<CustomerSummary>;
    },
    get: async (id, { signal } = {}) => {
      try {
        const { body } = await call<CustomerModel>(
          client,
          { method: "GET", path: `/customers/${encode(id)}`, signal },
          200,
          DETAIL,
        );
        // The history of orders comes with the order service (E4).
        return {
          customer: customerOf(body),
          orders: null,
          totalBoughtCents: null,
        };
      } catch (error) {
        // An id no customer has, or that is not an id at all, answers null.
        if (isMissing(error)) {
          return null;
        }
        throw error;
      }
    },
    create: async (draft, { signal } = {}) => {
      const { body } = await call<CustomerModel>(
        client,
        { method: "POST", path: "/customers", body: inputOf(draft), signal },
        201,
        SAVE,
      );
      return customerOf(body);
    },
    update: async ({ id, version }, draft, { signal } = {}) => {
      const { body } = await call<CustomerModel>(
        client,
        {
          method: "PUT",
          path: `/customers/${encode(id)}`,
          headers: ifMatch(version),
          body: inputOf(draft),
          signal,
        },
        200,
        SAVE,
      );
      return customerOf(body);
    },
    activate: async (id, { signal } = {}) => {
      await call<null>(
        client,
        { method: "PUT", path: `/customers/${encode(id)}/active`, signal },
        204,
        ACTIVATE,
      );
    },
    deactivate: async (id, { signal } = {}) => {
      await call<null>(
        client,
        { method: "DELETE", path: `/customers/${encode(id)}/active`, signal },
        204,
        DEACTIVATE,
      );
    },
    delete: async ({ id, version }, confirmation, { signal } = {}) => {
      await call<null>(
        client,
        {
          method: "DELETE",
          path: `/customers/${encode(id)}`,
          headers: deletionHeaders(version, confirmation),
          signal,
        },
        204,
        DELETE,
      );
    },
  };
}
