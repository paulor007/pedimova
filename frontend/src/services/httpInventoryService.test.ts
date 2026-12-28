import { describe, expect, it } from "vitest";

import type { ProductId } from "../domain/ids";
import { fakeApi, problem, type FakeAnswer } from "./fakeApi";
import { httpInventoryService } from "./httpInventoryService";
import type { BalanceModel, MovementModel } from "./inventoryApi";
import type { AdjustmentDraft } from "./inventoryService";

const ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b" as ProductId;
const OTHER_ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c" as ProductId;
const KEY = "5b0f0f9e-3b0e-4d53-9a53-2f4f8c1d7e60";

const BALANCE: BalanceModel = {
  productId: ID,
  sku: "COZ-001",
  name: "Garrafa térmica 1 L",
  active: true,
  physical: 42,
  reserved: 2,
  available: 40,
  minimum: 10,
  alert: "NORMAL",
};

const MOVEMENT: MovementModel = {
  id: "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f9999",
  at: "2026-12-27T14:30:00.123456Z",
  product: { id: ID, sku: "COZ-001", name: "Garrafa térmica 1 L" },
  kind: "ADJUSTMENT",
  type: "LOSS",
  direction: "OUT",
  quantity: 3,
  availableAfter: 37,
  reason: "Quebra no transporte",
  accountName: "Joana Ribeiro",
  orderId: null,
  orderNumber: null,
};

const DRAFT: AdjustmentDraft = {
  key: KEY,
  productId: ID,
  adjustment: { type: "LOSS", direction: "OUT" },
  quantity: 3,
  reason: "Quebra no transporte",
};

const page = (items: unknown[]) => ({
  items,
  page: 1,
  pageCount: 1,
  first: items.length === 0 ? 0 : 1,
  last: items.length,
  total: items.length,
});

function setup(answer: FakeAnswer) {
  const api = fakeApi(() => answer);
  return { api, inventory: httpInventoryService(api.client) };
}

describe("the balances over HTTP", () => {
  it("asks the API with its own names", async () => {
    const { api, inventory } = setup({ status: 200, body: page([BALANCE]) });

    const answer = await inventory.balances({
      search: " garrafa ",
      belowMinimum: true,
      sortColumn: "available",
      direction: "desc",
      page: 2,
    });
    await inventory.balances({ productIds: [ID, OTHER_ID] });
    await inventory.balances({});

    expect(answer).toEqual(page([BALANCE]));
    expect(api.requests.map((r) => [r.method, r.path, r.query])).toEqual([
      [
        "GET",
        "/stock/balances",
        {
          search: "garrafa",
          belowMinimum: "true",
          sortColumn: "AVAILABLE",
          direction: "DESC",
          page: "2",
        },
      ],
      ["GET", "/stock/balances", { productId: [ID, OTHER_ID] }],
      ["GET", "/stock/balances", {}],
    ]);
  });

  it("answers null for a product the stock does not know", async () => {
    const known = setup({ status: 200, body: BALANCE });
    const unknown = setup(problem(404));

    expect(await known.inventory.balance(ID)).toEqual(BALANCE);
    expect(known.api.requests[0].path).toBe(`/stock/balances/${ID}`);
    expect(await unknown.inventory.balance(ID)).toBeNull();
    await expect(
      setup(problem(503)).inventory.balance(ID),
    ).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message: "Não foi possível carregar o estoque agora.",
    });
  });
});

describe("the movements over HTTP", () => {
  it("are asked and read in the terms of the screens", async () => {
    const { api, inventory } = setup({ status: 200, body: page([MOVEMENT]) });

    const { items } = await inventory.movements({
      productId: ID,
      direction: "asc",
      page: 3,
    });

    expect(api.requests[0]).toMatchObject({
      path: "/stock/movements",
      query: { productId: ID, direction: "ASC", page: "3" },
    });
    expect(items).toEqual([
      {
        id: MOVEMENT.id,
        at: MOVEMENT.at,
        product: MOVEMENT.product,
        kind: "ADJUSTMENT",
        adjustment: { type: "LOSS", direction: "OUT" },
        quantity: 3,
        availableAfter: 37,
        reason: "Quebra no transporte",
        origin: { kind: "USER", name: "Joana Ribeiro" },
      },
    ]);
  });
});

describe("a movement of an order over HTTP", () => {
  it("comes from the order, and is no adjustment", async () => {
    const { inventory } = setup({
      status: 200,
      body: page([
        {
          ...MOVEMENT,
          kind: "RESERVATION",
          type: null,
          direction: null,
          reason: null,
          accountName: null,
          orderId: KEY,
          orderNumber: 1042,
        } satisfies MovementModel,
      ]),
    });

    const { items } = await inventory.movements({});

    expect(items[0]).toMatchObject({
      kind: "RESERVATION",
      adjustment: null,
      reason: null,
      origin: { kind: "ORDER", number: 1042 },
    });
  });
});

describe("an adjustment over HTTP", () => {
  it("goes with its key, and without who makes it", async () => {
    const { api, inventory } = setup({ status: 201, body: MOVEMENT });

    const movement = await inventory.adjust(DRAFT);

    expect(movement.availableAfter).toBe(37);
    expect(api.requests).toHaveLength(1);
    expect(api.requests[0]).toMatchObject({
      method: "POST",
      path: "/stock/adjustments",
      body: {
        productId: ID,
        type: "LOSS",
        direction: "OUT",
        quantity: 3,
        reason: "Quebra no transporte",
      },
    });
    expect(api.requests[0].headers["idempotency-key"]).toBe(KEY);
  });

  it.each([
    [
      problem(409, undefined, "urn:pedimova:problem:insufficient-stock"),
      "OUTDATED",
      "Não há tantas unidades disponíveis. O saldo pode ter mudado: confira antes de continuar.",
    ],
    [
      problem(503, undefined, "urn:pedimova:problem:use-not-registered"),
      "UNAVAILABLE",
      "O cadastro de produtos não respondeu, e nada foi registrado. Tente de novo em instantes.",
    ],
    [
      problem(422, undefined, "urn:pedimova:problem:idempotency-key-reused"),
      "ALREADY_RECORDED",
      "Uma tentativa anterior deste ajuste já foi registrada, com outros valores. Confira as movimentações antes de ajustar de novo.",
    ],
    [
      problem(422),
      "UNCONFIRMED",
      "O estoque deste produto passaria do limite de unidades. Nada foi registrado.",
    ],
    [
      problem(404),
      "NOT_FOUND",
      "O estoque não encontrou este produto. Se ele acabou de ser cadastrado, tente de novo em instantes.",
    ],
    // Nobody knows if it was recorded: the key makes trying again safe.
    [
      new TypeError("Failed to fetch"),
      "UNAVAILABLE",
      "Não foi possível confirmar o ajuste agora. Tente de novo: ele não será registrado duas vezes.",
    ],
  ] as const)("says what happened with %j", async (answer, kind, message) => {
    await expect(setup(answer).inventory.adjust(DRAFT)).rejects.toMatchObject({
      kind,
      message,
    });
  });
});
