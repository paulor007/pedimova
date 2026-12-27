import { describe, expect, it } from "vitest";

import type { CustomerId } from "../domain/ids";
import type { CustomerDraft } from "./customerService";
import { fakeApi, problem, type FakeAnswer } from "./fakeApi";
import { httpCustomerService } from "./httpCustomerService";
import type { CustomerModel } from "./masterdataApi";

const ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c" as CustomerId;

const ADDRESS = {
  postalCode: "30130010",
  street: "Avenida Afonso Pena",
  number: "1500",
  complement: null,
  district: "Centro",
  city: "Belo Horizonte",
  state: "MG",
} as const;

const MODEL: CustomerModel = {
  id: ID,
  kind: "PERSON",
  name: "Maria da Silva",
  document: "52998224725",
  email: "maria@example.com",
  phone: "31998765432",
  address: ADDRESS,
  active: true,
  inUse: false,
  createdAt: "2026-12-10T12:00:00Z",
  updatedAt: "2026-12-10T12:00:00Z",
  version: 2,
};

const DRAFT: CustomerDraft = {
  kind: "PERSON",
  name: "Maria da Silva",
  document: "52998224725",
  email: "maria@example.com",
  phone: "31998765432",
  address: ADDRESS,
};

function setup(answer: FakeAnswer) {
  const api = fakeApi(() => answer);
  return { api, customers: httpCustomerService(api.client) };
}

describe("the customer list over HTTP", () => {
  it("asks the API for the search, the situation, the order and the page", async () => {
    const { api, customers } = setup({
      status: 200,
      body: { items: [], page: 1, pageCount: 1, first: 0, last: 0, total: 0 },
    });

    await customers.list({
      search: "529.982",
      active: false,
      sortColumn: "name",
      direction: "desc",
      page: 2,
    });

    expect(api.requests[0]).toMatchObject({
      method: "GET",
      path: "/customers",
      query: {
        search: "529.982",
        active: "false",
        sortColumn: "NAME",
        direction: "DESC",
        page: "2",
      },
    });
  });

  it("brings the customers without an order count it does not have", async () => {
    const { customers } = setup({
      status: 200,
      body: {
        items: [
          {
            id: ID,
            kind: "PERSON",
            name: "Maria da Silva",
            document: "52998224725",
            email: "maria@example.com",
            phone: "31998765432",
            active: true,
          },
        ],
        page: 1,
        pageCount: 1,
        first: 1,
        last: 1,
        total: 1,
      },
    });

    const page = await customers.list({});

    expect(page.items).toEqual([
      {
        id: ID,
        kind: "PERSON",
        name: "Maria da Silva",
        document: "52998224725",
        email: "maria@example.com",
        phone: "31998765432",
        active: true,
        orderCount: null,
      },
    ]);
    expect(page.total).toBe(1);
  });

  // The orders come with the order service (E4): asking the API to sort
  // by them is a mistake of the code, not a request to send.
  it("refuses to sort by orders, which the API does not know", async () => {
    const { api, customers } = setup({ status: 200, body: {} });

    await expect(customers.list({ sortColumn: "orderCount" })).rejects.toThrow(
      "sorts by name only",
    );
    expect(api.requests).toEqual([]);
  });

  it("says it could not load the customers when the API fails", async () => {
    const { customers } = setup(new TypeError("Failed to fetch"));

    await expect(customers.list({})).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message: "Não foi possível carregar os clientes agora.",
    });
  });
});

describe("a customer over HTTP", () => {
  it("brings the customer, without a history of orders it does not have", async () => {
    const { customers } = setup({ status: 200, body: MODEL });

    expect(await customers.get(ID)).toEqual({
      customer: MODEL,
      orders: null,
      totalBoughtCents: null,
    });
  });

  it.each([404, 400])("answers null when the API says %i", async (status) => {
    const { customers } = setup(problem(status));

    expect(await customers.get(ID)).toBeNull();
  });

  it("says it could not load the customer when the API fails", async () => {
    const { customers } = setup(problem(503));

    await expect(customers.get(ID)).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message: "Não foi possível carregar o cliente agora.",
    });
  });
});

describe("saving a customer over HTTP", () => {
  it("creates it with the fields of the form, the address too", async () => {
    const { api, customers } = setup({ status: 201, body: MODEL });

    expect(await customers.create(DRAFT)).toEqual(MODEL);
    expect(api.requests[0]).toMatchObject({
      method: "POST",
      path: "/customers",
      body: DRAFT,
    });
  });

  it("changes it over the version it was read in", async () => {
    const { api, customers } = setup({
      status: 200,
      body: { ...MODEL, version: 3 },
    });

    await customers.update({ id: ID, version: 2 }, DRAFT);

    expect(api.requests[0]).toMatchObject({
      method: "PUT",
      path: `/customers/${ID}`,
      headers: { "if-match": '"2"' },
    });
  });

  it("points at a document another customer has, and at fields of the address", async () => {
    const { customers } = setup(
      problem(400, [
        { pointer: "#/address/postalCode", code: "Pattern" },
        { pointer: "#/address/state", code: "Enum" },
        { pointer: "#/document", code: "ValidDocument" },
      ]),
    );

    await expect(customers.create(DRAFT)).rejects.toMatchObject({
      kind: "INVALID",
      fields: [
        { field: "address.postalCode", rule: "Pattern" },
        { field: "address.state", rule: "Enum" },
        { field: "document", rule: "ValidDocument" },
      ],
    });
  });

  it("points at a document already taken", async () => {
    const { customers } = setup(
      problem(409, [{ pointer: "#/document", code: "Unique" }]),
    );

    await expect(customers.create(DRAFT)).rejects.toMatchObject({
      kind: "INVALID",
      fields: [{ field: "document", rule: "Unique" }],
    });
  });

  it("says the customer changed since it was read", async () => {
    const { customers } = setup(problem(412));

    await expect(
      customers.update({ id: ID, version: 2 }, DRAFT),
    ).rejects.toMatchObject({
      kind: "OUTDATED",
      message:
        "Este cliente mudou depois que você o abriu. Confira a versão atual antes de salvar.",
    });
  });

  it("activates and deactivates it in the resource of its situation", async () => {
    const { api, customers } = setup({ status: 204 });

    await customers.activate(ID);
    await customers.deactivate(ID);

    expect(api.requests.map((r) => [r.method, r.path])).toEqual([
      ["PUT", `/customers/${ID}/active`],
      ["DELETE", `/customers/${ID}/active`],
    ]);
  });

  it("says the customer of a change no longer exists", async () => {
    const { customers } = setup(problem(404));

    await expect(customers.deactivate(ID)).rejects.toMatchObject({
      kind: "NOT_FOUND",
      message: "Este cliente não existe mais.",
    });
  });
});

describe("deleting a customer over HTTP", () => {
  it("names the version read and what was typed, never in the address", async () => {
    const { api, customers } = setup({ status: 204 });

    await customers.delete({ id: ID, version: 4 }, "52998224725");

    expect(api.requests).toEqual([
      {
        method: "DELETE",
        path: `/customers/${ID}`,
        query: {},
        headers: {
          accept: "application/json, application/problem+json",
          "if-match": '"4"',
          "deletion-confirmation": "52998224725",
        },
        body: undefined,
      },
    ]);
  });

  it.each([
    [
      problem(409, undefined, "urn:pedimova:problem:record-in-use"),
      "IN_USE",
      "Este cliente já foi usado em pedidos e não pode ser excluído. Você pode desativá-lo.",
    ],
    [
      problem(412),
      "OUTDATED",
      "Este cliente mudou depois que você o abriu, e nada foi excluído. Confira a versão atual.",
    ],
    [
      problem(422),
      "UNCONFIRMED",
      "O documento digitado não é o deste cliente. Nada foi excluído.",
    ],
    [problem(404), "NOT_FOUND", "Este cliente não existe mais."],
    [problem(403), "FORBIDDEN", "Seu perfil não permite esta ação."],
    [
      problem(500),
      "UNAVAILABLE",
      "Não foi possível excluir o cliente agora. Tente de novo.",
    ],
    [
      new TypeError("Failed to fetch"),
      "UNAVAILABLE",
      "Não foi possível excluir o cliente agora. Tente de novo.",
    ],
  ])("%o is said as %s", async (answer, kind, message) => {
    const { customers } = setup(answer);

    await expect(
      customers.delete({ id: ID, version: 4 }, "52998224725"),
    ).rejects.toMatchObject({ kind, message });
  });
});
