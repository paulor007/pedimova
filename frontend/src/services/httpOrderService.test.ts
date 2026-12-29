import { describe, expect, it } from "vitest";

import type { CustomerId, ProductId } from "../domain/ids";
import { fakeApi, fakeLabKey, problem, type FakeAnswer } from "./fakeApi";
import { httpOrderService } from "./httpOrderService";
import type {
  OrderIndicatorsModel,
  OrderModel,
  OrderSummaryModel,
} from "./orderApi";
import type { OrderDraft } from "./orderService";

const CUSTOMER_ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0101" as CustomerId;
const PRODUCT_ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0001" as ProductId;
const OTHER_PRODUCT_ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0002" as ProductId;
const KEY = "5f0c7a1e-6c1f-4f6e-9f2a-3a5b7c9d1e2f";

const SUMMARY: OrderSummaryModel = {
  id: "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0901",
  number: 1042,
  createdAt: "2026-12-28T14:30:00.123456Z",
  customer: { id: CUSTOMER_ID, name: "Ana Souza" },
  itemCount: 3,
  totalCents: 26970,
  paymentMethod: "PIX",
  status: "AWAITING_PAYMENT",
  labSession: null,
};

const MODEL: OrderModel = {
  ...SUMMARY,
  updatedAt: "2026-12-28T14:30:01Z",
  cancellationReason: null,
  trackingCode: null,
  refund: null,
  items: [
    {
      productId: PRODUCT_ID,
      sku: "COZ-001",
      productName: "Garrafa térmica 1 L",
      quantity: 3,
      unitPriceCents: 8990,
    },
  ],
  history: [
    {
      status: "PENDING",
      at: "2026-12-28T14:30:00Z",
      accountName: "Bruno Dias",
      accountProfile: "ATTENDANT",
      area: null,
      note: null,
    },
    {
      status: "AWAITING_PAYMENT",
      at: "2026-12-28T14:30:01Z",
      accountName: null,
      accountProfile: null,
      area: "INVENTORY",
      note: null,
    },
  ],
};

const CANCELLED: OrderModel = {
  ...MODEL,
  status: "CANCELLED",
  cancellationReason: "USER_REQUEST",
  history: [
    ...MODEL.history,
    {
      status: "CANCELLED",
      at: "2026-12-28T14:35:00Z",
      accountName: "Bruno Dias",
      accountProfile: "ATTENDANT",
      area: null,
      note: "O cliente desistiu",
    },
  ],
};

const DRAFT: OrderDraft = {
  key: KEY,
  customerId: CUSTOMER_ID,
  items: [{ productId: PRODUCT_ID, quantity: 3 }],
  inLab: false,
  paymentMethod: "PIX",
};

const ETAG = { headers: { ETag: '"1"' } };

function setup(...answers: FakeAnswer[]) {
  const left = [...answers];
  const api = fakeApi(() => (left.length > 1 ? left.shift()! : left[0]));
  return { api, orders: httpOrderService(api.client, fakeLabKey("a-chave")) };
}

describe("the orders of the lab over HTTP", () => {
  it("are created in the session of this browser", async () => {
    const labSession = "lab-7f3kq2mzab4cdefg";
    const { api, orders } = setup({
      status: 201,
      body: { ...MODEL, labSession },
      ...ETAG,
    });

    const { order } = await orders.create({ ...DRAFT, inLab: true });

    expect(order.labSession).toBe(labSession);
    expect(api.requests[0].headers["x-lab-session"]).toBe("a-chave");
  });

  it("leave the others out of it, whatever the browser keeps", async () => {
    const { api, orders } = setup({ status: 201, body: MODEL, ...ETAG });

    await orders.create(DRAFT);

    expect(api.requests[0].headers["x-lab-session"]).toBeUndefined();
  });

  // It would be an order like the others, with nothing to say so.
  it("are not created once the session is over", async () => {
    const api = fakeApi(() => ({ status: 201, body: MODEL, ...ETAG }));

    await expect(
      httpOrderService(api.client, fakeLabKey()).create({
        ...DRAFT,
        inLab: true,
      }),
    ).rejects.toMatchObject({ kind: "LAB_ENDED" });
    expect(api.requests).toEqual([]);
  });

  it("are asked apart, or by their session", async () => {
    const { api, orders } = setup(problem(503));

    await orders.list({ lab: false }).catch(() => {});
    await orders.list({ labSession: "lab-7f3kq2mzab4cdefg" }).catch(() => {});

    expect(api.requests).toMatchObject([
      { query: { lab: "false" } },
      { query: { labSession: "lab-7f3kq2mzab4cdefg" } },
    ]);
  });
});

describe("the orders over HTTP", () => {
  it("are asked and read in the terms of the screens", async () => {
    const body = {
      items: [SUMMARY],
      page: 2,
      pageCount: 2,
      first: 21,
      last: 21,
      total: 21,
    };
    const { api, orders } = setup({ status: 200, body });

    const page = await orders.list({
      search: " #1042 ",
      statuses: ["PENDING", "AWAITING_PAYMENT"],
      customerId: CUSTOMER_ID,
      createdFrom: "2026-12-28T00:00:00-03:00",
      sortColumn: "total",
      direction: "asc",
      page: 2,
    });

    expect(page).toEqual(body);
    expect(api.requests[0]).toMatchObject({
      method: "GET",
      path: "/orders",
      query: {
        search: "#1042",
        status: ["PENDING", "AWAITING_PAYMENT"],
        customerId: CUSTOMER_ID,
        createdFrom: "2026-12-28T00:00:00-03:00",
        sortColumn: "TOTAL",
        direction: "ASC",
        page: "2",
      },
    });
  });

  it("say so when they cannot be loaded", async () => {
    await expect(setup(problem(503)).orders.list({})).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message: "Não foi possível carregar os pedidos agora.",
    });
  });
});

describe("the numbers of the orders over HTTP", () => {
  it("are asked for a period or a customer", async () => {
    const body: OrderIndicatorsModel = {
      createdOrders: 1,
      paidOrders: 0,
      paidCents: 0,
      averageTicketCents: null,
      byStatus: [{ status: "PENDING", orders: 1 }],
    };
    const { api, orders } = setup({ status: 200, body });

    expect(
      await orders.indicators({ createdFrom: "2026-12-28T00:00:00-03:00" }),
    ).toEqual(body);
    await orders.indicators({ customerId: CUSTOMER_ID });

    expect(api.requests).toMatchObject([
      {
        method: "GET",
        path: "/orders/indicators",
        query: { createdFrom: "2026-12-28T00:00:00-03:00" },
      },
      { path: "/orders/indicators", query: { customerId: CUSTOMER_ID } },
    ]);
  });

  it("count the orders of several customers in one call", async () => {
    const other = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0102" as CustomerId;
    const { api, orders } = setup({
      status: 200,
      body: [
        { customerId: CUSTOMER_ID, orders: 2 },
        { customerId: other, orders: 0 },
      ],
    });

    expect(await orders.countByCustomer([CUSTOMER_ID, other])).toEqual(
      new Map([
        [CUSTOMER_ID, 2],
        [other, 0],
      ]),
    );
    expect(api.requests).toMatchObject([
      {
        method: "GET",
        path: "/orders/customers",
        query: { customerId: [CUSTOMER_ID, other] },
      },
    ]);
  });

  it("say so when they cannot be loaded", async () => {
    const failure = {
      kind: "UNAVAILABLE",
      message: "Não foi possível carregar os números dos pedidos agora.",
    };
    const { orders } = setup(problem(503));

    await expect(orders.indicators({})).rejects.toMatchObject(failure);
    await expect(orders.countByCustomer([CUSTOMER_ID])).rejects.toMatchObject(
      failure,
    );
  });
});

describe("an order over HTTP", () => {
  it("brings who did each change, and what the platform did in words", async () => {
    const { orders } = setup({ status: 200, body: MODEL, ...ETAG });

    const detail = await orders.get(1042);

    expect(detail).toMatchObject({
      order: { number: 1042, version: 1, cancellationReason: null },
    });
    expect(
      detail?.order.timeline.map((entry) => [
        entry.kind === "STATUS_CHANGED" && entry.status,
        entry.actor,
        entry.kind === "STATUS_CHANGED" && entry.note,
      ]),
    ).toEqual([
      [
        "PENDING",
        { kind: "USER", name: "Bruno Dias", profile: "ATTENDANT" },
        null,
      ],
      [
        "AWAITING_PAYMENT",
        { kind: "SYSTEM", area: "INVENTORY" },
        "Estoque reservado",
      ],
    ]);
  });

  it("says why the platform cancelled it", async () => {
    const { orders } = setup({
      status: 200,
      body: {
        ...MODEL,
        status: "CANCELLED",
        cancellationReason: "INSUFFICIENT_STOCK",
        history: [
          MODEL.history[0],
          { ...MODEL.history[1], status: "CANCELLED" },
        ],
      } satisfies OrderModel,
      ...ETAG,
    });

    expect((await orders.get(1042))?.order.timeline.at(-1)).toMatchObject({
      actor: { kind: "SYSTEM", area: "INVENTORY" },
      note: "Estoque insuficiente",
    });
  });

  // RN22 and RN25: the money goes back once, after the order has ended.
  it.each([
    ["PIX", "PIX recebido", false],
    ["CARD", "Cartão aprovado", true],
  ] as const)(
    "says that the %s was paid, and given back",
    async (paymentMethod, note, late) => {
      const { orders } = setup({
        status: 200,
        body: {
          ...CANCELLED,
          paymentMethod,
          history: [
            ...MODEL.history,
            { ...MODEL.history[1], status: "PAID", area: "PAYMENTS" },
            CANCELLED.history[2],
          ],
          refund: { at: "2026-12-28T14:35:02Z", amountCents: 26970, late },
        } satisfies OrderModel,
        ...ETAG,
      });

      expect((await orders.get(1042))?.order.timeline.slice(2)).toEqual([
        {
          kind: "STATUS_CHANGED",
          at: "2026-12-28T14:30:01Z",
          actor: { kind: "SYSTEM", area: "PAYMENTS" },
          status: "PAID",
          note,
        },
        expect.objectContaining({ status: "CANCELLED" }),
        {
          kind: "REFUND_COMPLETED",
          at: "2026-12-28T14:35:02Z",
          actor: { kind: "SYSTEM", area: "PAYMENTS" },
          amountCents: 26970,
          late,
        },
      ]);
    },
  );

  it("is sent again only when it changed", async () => {
    const { api, orders } = setup(
      { status: 200, body: MODEL, ...ETAG },
      { status: 304, headers: { ETag: '"1"' } },
      { status: 200, body: CANCELLED, headers: { ETag: 'W/"2"' } },
    );
    const known = (await orders.get(1042))!;

    expect(await orders.get(1042, { known })).toBe(known);
    expect((await orders.get(1042, { known }))?.order).toMatchObject({
      status: "CANCELLED",
      version: 2,
    });
    expect(api.requests.map((r) => r.headers["if-none-match"])).toEqual([
      undefined,
      '"1"',
      '"1"',
    ]);
  });

  it.each([404, 400])("is null when the API says %i", async (status) => {
    expect(await setup(problem(status)).orders.get(9)).toBeNull();
  });
});

describe("the creation of an order over HTTP", () => {
  it("goes with its key, and brings the order", async () => {
    const { api, orders } = setup({ status: 201, body: MODEL, ...ETAG });

    const detail = await orders.create(DRAFT);

    expect(detail.order.number).toBe(1042);
    expect(api.requests).toEqual([
      expect.objectContaining({
        method: "POST",
        path: "/orders",
        headers: expect.objectContaining({ "idempotency-key": KEY }),
        body: {
          customerId: CUSTOMER_ID,
          items: [{ productId: PRODUCT_ID, quantity: 3 }],
          paymentMethod: "PIX",
        },
      }),
    ]);
  });

  it("takes what stands for the card, when it is paid with one", async () => {
    const { api, orders } = setup({ status: 201, body: MODEL, ...ETAG });

    await orders.create({
      ...DRAFT,
      paymentMethod: "CARD",
      cardToken: "card_1",
    });

    expect(api.requests[0]?.body).toMatchObject({
      paymentMethod: "CARD",
      cardToken: "card_1",
    });
  });

  it("names the customer, or the products, an order cannot have", async () => {
    const customer = problem(
      422,
      undefined,
      "urn:pedimova:problem:customer-unavailable",
    );
    const products = problem(
      422,
      undefined,
      "urn:pedimova:problem:products-unavailable",
    );

    await expect(setup(customer).orders.create(DRAFT)).rejects.toMatchObject({
      kind: "INVALID",
      fields: [{ field: "customerId", rule: "Unavailable" }],
      message: expect.stringContaining("Este cliente não pode mais"),
    });
    await expect(
      setup({
        ...products,
        body: { ...products.body, productIds: [PRODUCT_ID, OTHER_PRODUCT_ID] },
      }).orders.create(DRAFT),
    ).rejects.toMatchObject({
      kind: "INVALID",
      fields: [
        { field: `items.${PRODUCT_ID}`, rule: "Unavailable" },
        { field: `items.${OTHER_PRODUCT_ID}`, rule: "Unavailable" },
      ],
      message: expect.stringContaining("Remova os itens marcados"),
    });
  });

  // RN12: whoever tries again needs to know if there may be an order already.
  it.each([
    ["no answer", new TypeError("Failed to fetch"), "duas vezes"],
    ["a server error", problem(504), "duas vezes"],
    [
      "the masterdata service stopped",
      problem(503, undefined, "urn:pedimova:problem:masterdata-unavailable"),
      "nada foi criado",
    ],
  ])("says what is known after %s", async (_case, answer, words) => {
    await expect(setup(answer).orders.create(DRAFT)).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message: expect.stringContaining(words),
    });
  });

  it("says when its key already made another order", async () => {
    const used = problem(
      422,
      undefined,
      "urn:pedimova:problem:idempotency-key-reused",
    );

    await expect(setup(used).orders.create(DRAFT)).rejects.toMatchObject({
      kind: "ALREADY_RECORDED",
    });
  });
});

describe("the cancellation of an order over HTTP", () => {
  it("goes over the version that was read, with its reason", async () => {
    const { api, orders } = setup({
      status: 200,
      body: CANCELLED,
      headers: { ETag: '"2"' },
    });

    const detail = await orders.cancel(
      { number: 1042, version: 1 },
      "O cliente desistiu",
    );

    expect(detail.order).toMatchObject({ status: "CANCELLED", version: 2 });
    expect(detail.order.timeline.at(-1)).toMatchObject({
      actor: { kind: "USER", name: "Bruno Dias" },
      note: "O cliente desistiu",
    });
    expect(api.requests[0]).toMatchObject({
      method: "POST",
      path: "/orders/1042/cancellation",
      headers: { "if-match": '"1"' },
      body: { reason: "O cliente desistiu" },
    });
  });

  // RF15: each step is over the version the person was looking at.
  it("go to the customer one step at a time", async () => {
    const steps = ["PICKING", "SHIPPED", "DELIVERED"] as const;
    const { api, orders } = setup(
      ...steps.map((status, index) => ({
        status: 200,
        body: {
          ...MODEL,
          status,
          trackingCode: index > 0 ? "AA123456789BR" : null,
        } satisfies OrderModel,
        headers: { ETag: `"${index + 4}"` },
      })),
    );

    const picked = await orders.startPicking({ number: 1042, version: 3 });
    const sent = await orders.ship(picked.order, "AA123456789BR");
    const { order } = await orders.confirmDelivery(sent.order);

    expect(order).toMatchObject({
      status: "DELIVERED",
      trackingCode: "AA123456789BR",
      version: 6,
    });
    expect(
      api.requests.map(({ method, path, headers, body }) => [
        `${method} ${path}`,
        headers["if-match"],
        body,
      ]),
    ).toEqual([
      ["POST /orders/1042/picking", '"3"', undefined],
      ["POST /orders/1042/shipment", '"4"', { trackingCode: "AA123456789BR" }],
      ["POST /orders/1042/delivery", '"5"', undefined],
    ]);
  });

  // RN23: someone changed it first, or it can no longer be cancelled (RN15).
  it.each([
    ["changed", problem(412)],
    [
      "went too far",
      problem(409, undefined, "urn:pedimova:problem:transition-not-allowed"),
    ],
  ])("says that the order %s", async (_case, answer) => {
    await expect(
      setup(answer).orders.cancel({ number: 1042, version: 1 }, "Desistência"),
    ).rejects.toMatchObject({
      kind: "OUTDATED",
      message: "A situação deste pedido mudou. Confira antes de continuar.",
    });
  });
});
