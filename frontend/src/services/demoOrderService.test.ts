import { afterEach, describe, expect, it, vi } from "vitest";

import { DEMO_SEED, REFERENCE_MOMENT } from "../demo/scenario";
import type { UserActor } from "../domain/common";
import type { CustomerId, OrderId } from "../domain/ids";
import { createOrder } from "../domain/orderRules";
import { valueOrThrow } from "../domain/rule";
import { addMinutes } from "../lib/dates";
import { createPlatformStore } from "../storage/platformStore";
import {
  memoryRecordStorage,
  type RecordStorage,
} from "../storage/recordStorage";
import type { DemoBackend } from "./demoBackend";
import { demoOrderService } from "./demoOrderService";
import type { OrderQuery, OrderSummary } from "./orderService";

const WORKING: DemoBackend = { latencyMs: 0, isDown: () => false };

/** The data of the briefing (section 11), kept in memory, at 14:30. */
function scenarioStore(storage: RecordStorage = memoryRecordStorage()) {
  return createPlatformStore({
    storage,
    now: () => REFERENCE_MOMENT,
    seed: DEMO_SEED,
    report: () => undefined,
  });
}

function setup(
  backend: DemoBackend = WORKING,
  storage: RecordStorage = memoryRecordStorage(),
) {
  return demoOrderService(scenarioStore(storage), backend);
}

const rafael: UserActor = {
  kind: "USER",
  name: "Rafael Lima",
  profile: "ATTENDANT",
};

const numbers = (rows: readonly OrderSummary[]) => rows.map((r) => r.number);

afterEach(() => {
  vi.useRealTimers();
});

describe("the order list (RF13)", () => {
  it("lists every order, newest first, on one page", async () => {
    const page = await setup().list({});

    expect(numbers(page.items)).toEqual([
      1044, 1043, 1042, 1041, 1040, 1039, 1038, 1037, 1036,
    ]);
    expect(page).toMatchObject({ page: 1, pageCount: 1, total: 9 });
  });

  it("shows of each order what the list needs (T04)", async () => {
    const [row] = (await setup().list({ search: "1038" })).items;

    expect(row).toEqual({
      id: expect.any(String),
      number: 1038,
      createdAt: "2026-10-15T09:12:00-03:00",
      customer: { id: expect.any(String), name: "Empório Serra Azul Ltda" },
      // 10 pots and 2 bottles
      itemCount: 12,
      totalCents: 42480,
      paymentMethod: "PIX",
      status: "DELIVERED",
      labSession: null,
    });
  });

  // Each line: a filter, and the orders that the briefing says pass it.
  it.each<[string, OrderQuery, number[]]>([
    ["part of the number", { search: "104" }, [1044, 1043, 1042, 1041, 1040]],
    ["a number written with #", { search: " #1039 " }, [1039]],
    ["a search that is not a number", { search: "Ana" }, []],
    [
      "no situation chosen, as when every chip is off",
      { statuses: [] },
      [1044, 1043, 1042, 1041, 1040, 1039, 1038, 1037, 1036],
    ],
    ["one situation", { statuses: ["AWAITING_PAYMENT"] }, [1044, 1043]],
    [
      "several situations",
      { statuses: ["DELIVERED", "CANCELLED"] },
      [1040, 1038, 1037, 1036],
    ],
    [
      "today, from 0h",
      { createdFrom: "2026-10-19T00:00:00-03:00" },
      [1044, 1043, 1042],
    ],
    [
      "a period that keeps its first moment and leaves out its last",
      {
        createdFrom: "2026-10-15T09:12:00-03:00",
        createdBefore: "2026-10-16T10:40:00-03:00",
      },
      [1038],
    ],
    [
      // 12:12 in UTC is 09:12 in Brasília, when #1038 was created.
      "a moment written in another offset",
      { createdBefore: "2026-10-15T12:12:00Z" },
      [1037, 1036],
    ],
  ])("filters by %s", async (_, query, expected) => {
    expect(numbers((await setup().list(query)).items)).toEqual(expected);
  });

  it("filters by customer", async () => {
    const service = setup();
    const [ana] = (await service.list({ search: "1044" })).items;

    const page = await service.list({ customerId: ana.customer.id });

    expect(numbers(page.items)).toEqual([1044, 1041]);
  });

  it("sorts by date or total, both ways", async () => {
    const service = setup();
    const cheapestFirst = [
      1036, 1044, 1041, 1043, 1039, 1038, 1037, 1040, 1042,
    ];

    const byTotal = await service.list({
      sortColumn: "total",
      direction: "asc",
    });
    const oldest = await service.list({ direction: "asc" });
    const dearest = await service.list({ sortColumn: "total" });

    expect(numbers(byTotal.items)).toEqual(cheapestFirst);
    expect(numbers(dearest.items)).toEqual([...cheapestFirst].reverse());
    expect(numbers(oldest.items)).toEqual([
      1036, 1037, 1038, 1039, 1040, 1041, 1042, 1043, 1044,
    ]);
  });

  it("combines the filters: an order must pass every one", async () => {
    const service = setup();
    const [ana] = (await service.list({ search: "1044" })).items;

    const awaiting = await service.list({
      statuses: ["AWAITING_PAYMENT"],
      customerId: ana.customer.id,
    });
    const cancelled = await service.list({
      search: "104",
      statuses: ["CANCELLED"],
    });

    expect(numbers(awaiting.items)).toEqual([1044]);
    expect(numbers(cancelled.items)).toEqual([1040]);
  });

  it("splits the list in pages of 20, with the orders created meanwhile", async () => {
    const store = scenarioStore();
    const service = demoOrderService(store, WORKING);
    expect((await service.list({})).total).toBe(9);

    // Twelve new orders, a minute apart, as the attendant would create them.
    await store.update((data) => {
      const ana = data.customers.find((c) => c.name === "Ana Beatriz Souza");
      const detergent = data.products.find((p) => p.sku === "LIM-001");
      if (ana === undefined || detergent === undefined) {
        throw new Error("The scenario changed");
      }
      const created = Array.from({ length: 12 }, (_, i) =>
        valueOrThrow(
          createOrder({
            id: `0f0f0f0f-0f0f-4f0f-8f0f-${String(i).padStart(12, "0")}` as OrderId,
            number: 1045 + i,
            customer: ana,
            lines: [{ productId: detergent.id, quantity: 1 }],
            paymentMethod: "PIX",
            products: data.products,
            actor: rafael,
            at: addMinutes(REFERENCE_MOMENT, i + 1),
          }),
        ),
      );
      return {
        data: { ...data, orders: [...data.orders, ...created] },
        result: undefined,
      };
    });

    const first = await service.list({});
    const second = await service.list({ page: 2 });

    expect(first).toMatchObject({
      page: 1,
      pageCount: 2,
      first: 1,
      last: 20,
      total: 21,
    });
    expect(numbers(first.items).slice(0, 2)).toEqual([1056, 1055]);
    expect(numbers(second.items)).toEqual([1036]);
  });

  it("shows the last page for a page past it", async () => {
    const page = await setup().list({ page: 3 });

    expect(page).toMatchObject({ page: 1, first: 1, last: 9 });
  });
});

// Worked out by hand from the briefing (section 11).
describe("the numbers of the orders (RF26)", () => {
  it("are those of the orders the list would show", async () => {
    const service = setup();

    const week = await service.indicators({
      createdFrom: "2026-10-13T00:00:00-03:00",
    });

    expect(week).toMatchObject({
      createdOrders: 9,
      paidOrders: 4,
      paidCents: 248550,
      averageTicketCents: 62138,
    });
    for (const { status, orders } of week.byStatus) {
      const { total } = await service.list({ statuses: [status] });
      expect([status, orders]).toEqual([status, total]);
    }
  });

  it("count the orders of each customer", async () => {
    const service = setup();
    const [{ customer }] = (await service.list({})).items;
    const stranger = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f9999" as CustomerId;

    expect(await service.countByCustomer([stranger, customer.id])).toEqual(
      new Map([
        [stranger, 0],
        [customer.id, 2],
      ]),
    );
  });
});

describe("the detail of an order (RF14)", () => {
  it("brings the order with its history", async () => {
    const detail = await setup().get(1040);

    expect(detail?.order).toMatchObject({
      status: "CANCELLED",
      cancellationReason: "USER_REQUEST",
      itemCount: detail?.order.items.reduce((n, item) => n + item.quantity, 0),
    });
    expect(
      detail?.order.timeline.find(
        (entry) =>
          entry.kind === "STATUS_CHANGED" && entry.status === "CANCELLED",
      ),
    ).toMatchObject({ note: "Cliente desistiu da compra" });
    expect(detail?.order.timeline.at(-1)).toMatchObject({
      kind: "REFUND_COMPLETED",
      amountCents: 65800,
    });
  });

  it("answers null for a number no order has", async () => {
    expect(await setup().get(999)).toBeNull();
  });
});

describe("what a screen receives", () => {
  it("is a copy: changing it changes nothing kept", async () => {
    const service = setup();
    const page = await service.list({});
    const detail = await service.get(1043);

    // Object.assign writes past readonly, as careless code could.
    Object.assign(page.items[0], { status: "DELIVERED" });
    page.items.length = 0;
    Object.assign(detail?.order ?? {}, { status: "DELIVERED" });

    expect((await service.list({})).items[0].status).toBe("AWAITING_PAYMENT");
    expect((await service.get(1043))?.order.status).toBe("AWAITING_PAYMENT");
  });
});

describe("a call that cannot be answered", () => {
  it("says so in the words of the screen", async () => {
    const service = setup({ latencyMs: 0, isDown: (a) => a === "ORDERS" });

    await expect(service.list({})).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message: "Não foi possível carregar os pedidos agora.",
    });
    await expect(service.get(1043)).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message: "Não foi possível carregar o pedido agora.",
    });
  });

  it("says the same when the browser refuses the storage", async () => {
    const refused = new Error("IndexedDB could not be opened");
    const blocked: RecordStorage = { update: () => Promise.reject(refused) };

    await expect(setup(WORKING, blocked).list({})).rejects.toMatchObject({
      message: "Não foi possível carregar os pedidos agora.",
      cause: refused,
    });
  });

  it("reads and saves nothing when cancelled during the wait", async () => {
    vi.useFakeTimers();
    const storage = memoryRecordStorage();
    const update = vi.spyOn(storage, "update");
    const service = setup({ latencyMs: 400, isDown: () => false }, storage);
    const controller = new AbortController();

    const call = service.list({}, { signal: controller.signal });
    const outcome = expect(call).rejects.toMatchObject({ name: "AbortError" });
    controller.abort();
    await vi.advanceTimersByTimeAsync(400);

    await outcome;
    // Even the first visit, which creates and saves the scenario, waits.
    expect(update).not.toHaveBeenCalled();
  });
});
