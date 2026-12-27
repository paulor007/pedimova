import { describe, expect, it } from "vitest";

import type { ProductId } from "../domain/ids";
import { fakeApi, problem, type FakeAnswer } from "./fakeApi";
import { httpProductService } from "./httpProductService";
import type { ProductModel } from "./masterdataApi";
import type { ProductDraft } from "./productService";

const ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b" as ProductId;

const MODEL: ProductModel = {
  id: ID,
  sku: "ESC-010",
  name: "Grampeador de mesa",
  description: "Para até 20 folhas",
  category: "OFFICE",
  priceCents: 2590,
  minimumStock: 3,
  active: true,
  inUse: false,
  createdAt: "2026-12-10T12:00:00Z",
  updatedAt: "2026-12-11T09:30:00Z",
  version: 4,
};

const DRAFT: ProductDraft = {
  sku: "ESC-010",
  name: "Grampeador de mesa",
  description: "Para até 20 folhas",
  category: "OFFICE",
  priceCents: 2590,
  minimumStock: 3,
};

function setup(answer: FakeAnswer | (() => FakeAnswer)) {
  const api = fakeApi(typeof answer === "function" ? answer : () => answer);
  return { api, products: httpProductService(api.client) };
}

describe("the product list over HTTP", () => {
  it("asks the API with its own names for the columns and directions", async () => {
    const { api, products } = setup({
      status: 200,
      body: { items: [], page: 1, pageCount: 1, first: 0, last: 0, total: 0 },
    });

    await products.list({
      search: "  grampo ",
      category: "OFFICE",
      active: true,
      sortColumn: "price",
      direction: "desc",
      page: 3,
    });
    await products.list({});

    expect(api.requests.map((r) => [r.method, r.path, r.query])).toEqual([
      [
        "GET",
        "/products",
        {
          search: "grampo",
          category: "OFFICE",
          active: "true",
          sortColumn: "PRICE",
          direction: "DESC",
          page: "3",
        },
      ],
      ["GET", "/products", {}],
    ]);
  });

  it("brings the page the API answered, without a stock it does not have", async () => {
    const { products } = setup({
      status: 200,
      body: {
        items: [
          {
            id: ID,
            sku: "ESC-010",
            name: "Grampeador de mesa",
            category: "OFFICE",
            priceCents: 2590,
            active: false,
          },
        ],
        page: 2,
        pageCount: 2,
        first: 21,
        last: 21,
        total: 21,
      },
    });

    expect(await products.list({ page: 2 })).toEqual({
      items: [
        {
          id: ID,
          sku: "ESC-010",
          name: "Grampeador de mesa",
          category: "OFFICE",
          priceCents: 2590,
          available: null,
          active: false,
        },
      ],
      page: 2,
      pageCount: 2,
      first: 21,
      last: 21,
      total: 21,
    });
  });

  it("says it could not load the products when the API fails", async () => {
    const { products } = setup(problem(500));

    await expect(products.list({})).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message: "Não foi possível carregar os produtos agora.",
    });
  });
});

describe("a product over HTTP", () => {
  it("brings every field, with the version", async () => {
    const { api, products } = setup({
      status: 200,
      body: MODEL,
      headers: { ETag: '"4"' },
    });

    expect(await products.get(ID)).toEqual(MODEL);
    expect(api.requests[0]).toMatchObject({
      method: "GET",
      path: `/products/${ID}`,
    });
  });

  it.each([404, 400])("answers null when the API says %i", async (status) => {
    const { products } = setup(problem(status));

    expect(await products.get(ID)).toBeNull();
  });

  it("says it could not load the product when no answer comes", async () => {
    const { products } = setup(new TypeError("Failed to fetch"));

    await expect(products.get(ID)).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message: "Não foi possível carregar o produto agora.",
    });
  });
});

describe("saving a product over HTTP", () => {
  it("creates it with the fields of the form, and answers it as saved", async () => {
    const { api, products } = setup({
      status: 201,
      body: { ...MODEL, version: 0 },
    });

    expect(await products.create(DRAFT)).toEqual({ ...MODEL, version: 0 });
    expect(api.requests[0]).toMatchObject({
      method: "POST",
      path: "/products",
      headers: { "content-type": "application/json" },
      body: DRAFT,
    });
  });

  it("changes it over the version it was read in", async () => {
    const { api, products } = setup({
      status: 200,
      body: { ...MODEL, version: 5 },
    });

    const saved = await products.update({ id: ID, version: 4 }, DRAFT);

    expect(saved.version).toBe(5);
    expect(api.requests[0]).toMatchObject({
      method: "PUT",
      path: `/products/${ID}`,
      headers: { "if-match": '"4"' },
      body: DRAFT,
    });
  });

  it("points at the SKU another product already has", async () => {
    const { products } = setup(
      problem(409, [{ pointer: "#/sku", code: "Unique" }]),
    );

    await expect(products.create(DRAFT)).rejects.toMatchObject({
      kind: "INVALID",
      fields: [{ field: "sku", rule: "Unique" }],
    });
  });

  it("points at each field out of its rules", async () => {
    const { products } = setup(
      problem(400, [
        { pointer: "#/name", code: "NotBlank" },
        { pointer: "#/priceCents", code: "Type" },
      ]),
    );

    await expect(products.create(DRAFT)).rejects.toMatchObject({
      kind: "INVALID",
      fields: [
        { field: "name", rule: "NotBlank" },
        { field: "priceCents", rule: "Type" },
      ],
    });
  });

  it.each([412, 428, 409])(
    "says the product changed since it was read, on %i",
    async (status) => {
      const { products } = setup(problem(status));

      await expect(
        products.update({ id: ID, version: 4 }, DRAFT),
      ).rejects.toMatchObject({
        kind: "OUTDATED",
        message:
          "Este produto mudou depois que você o abriu. Confira a versão atual antes de salvar.",
      });
    },
  );

  it("says the product no longer exists", async () => {
    const { products } = setup(problem(404));

    await expect(
      products.update({ id: ID, version: 4 }, DRAFT),
    ).rejects.toMatchObject({
      kind: "NOT_FOUND",
      message: "Este produto não existe mais.",
    });
  });

  it("says it could not save when the API is down", async () => {
    const { products } = setup({ status: 502 });

    await expect(products.create(DRAFT)).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message: "Não foi possível salvar o produto agora.",
    });
  });
});

describe("the situation of a product over HTTP", () => {
  it("activates and deactivates it in the resource of its situation", async () => {
    const { api, products } = setup({ status: 204 });

    await products.activate(ID);
    await products.deactivate(ID);

    expect(
      api.requests.map((r) => [r.method, r.path, r.headers["if-match"]]),
    ).toEqual([
      ["PUT", `/products/${ID}/active`, undefined],
      ["DELETE", `/products/${ID}/active`, undefined],
    ]);
  });

  it.each([
    ["activate", "Não foi possível ativar o produto agora."],
    ["deactivate", "Não foi possível desativar o produto agora."],
  ] as const)("says what failed in %s", async (operation, message) => {
    const { products } = setup(problem(500));

    await expect(products[operation](ID)).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message,
    });
  });
});

describe("deleting a product over HTTP", () => {
  it("names the version read and what was typed, never in the address", async () => {
    const { api, products } = setup({ status: 204 });

    await products.delete({ id: ID, version: 4 }, "ESC-010");

    expect(api.requests).toEqual([
      {
        method: "DELETE",
        path: `/products/${ID}`,
        query: {},
        headers: {
          accept: "application/json, application/problem+json",
          "if-match": '"4"',
          "deletion-confirmation": "ESC-010",
        },
        body: undefined,
      },
    ]);
  });

  it.each([
    [
      problem(409, undefined, "urn:pedimova:problem:record-in-use"),
      "IN_USE",
      "Este produto já foi usado em pedidos ou no estoque e não pode ser excluído. Você pode desativá-lo.",
    ],
    [
      problem(412),
      "OUTDATED",
      "Este produto mudou depois que você o abriu, e nada foi excluído. Confira a versão atual.",
    ],
    [
      problem(422),
      "UNCONFIRMED",
      "O SKU digitado não é o deste produto. Nada foi excluído.",
    ],
    [problem(404), "NOT_FOUND", "Este produto não existe mais."],
    [problem(403), "FORBIDDEN", "Seu perfil não permite esta ação."],
    [
      problem(500),
      "UNAVAILABLE",
      "Não foi possível excluir o produto agora. Tente de novo.",
    ],
    [
      new TypeError("Failed to fetch"),
      "UNAVAILABLE",
      "Não foi possível excluir o produto agora. Tente de novo.",
    ],
  ])("%o is said as %s", async (answer, kind, message) => {
    const { products } = setup(answer);

    await expect(
      products.delete({ id: ID, version: 4 }, "ESC-010"),
    ).rejects.toMatchObject({ kind, message });
  });
});
