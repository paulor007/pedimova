import { afterEach, expect, it, vi } from "vitest";

import { browserPlatformStore } from "../storage/platformStore";
import { fakeLabKey } from "./fakeApi";
import {
  browserServices,
  demoServices,
  type SessionAccess,
} from "./platformServices";

const NO_SESSION: SessionAccess = {
  accessToken: async () => null,
  onUnauthorized: () => {},
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("answers from the demonstration after its wait", async () => {
  vi.useFakeTimers();
  // Node has no IndexedDB, so the data stay in memory.
  const { payments } = demoServices(browserPlatformStore());

  const call = payments.list({});
  await vi.advanceTimersByTimeAsync(400);

  expect((await call).total).toBe(9);
});

// The browser asks the API, at the address of the build, and never the
// demonstration.
it("asks the API for every area", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(
    async () =>
      new Response(
        JSON.stringify({
          items: [],
          page: 1,
          pageCount: 1,
          first: 0,
          last: 0,
          total: 0,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
  );
  vi.stubGlobal("fetch", fetch);
  const {
    products,
    customers,
    inventory,
    orders,
    payments,
    notifications,
    events,
    monitoring,
    lab,
  } = browserServices(
    { accessToken: async () => "token-da-sessao", onUnauthorized: () => {} },
    "https://api.example.com",
    // Node has no localStorage.
    fakeLabKey(),
  );

  await products.list({});
  await customers.list({ search: "Maria" });
  await inventory.balances({ belowMinimum: true });
  await orders.list({ statuses: ["PAID", "PICKING"] });
  await payments.list({ methods: ["PIX"] });
  await events.list({ orderNumber: 1042, status: "DEAD" });
  await monitoring.now();
  await lab.now();
  fetch.mockResolvedValue(Response.json([]));
  await notifications.ofOrder(1042);

  expect(fetch.mock.calls.map(([input]) => String(input))).toEqual([
    "https://api.example.com/products",
    "https://api.example.com/customers?search=Maria",
    "https://api.example.com/stock/balances?belowMinimum=true",
    "https://api.example.com/orders?status=PAID&status=PICKING",
    "https://api.example.com/payments?method=PIX",
    "https://api.example.com/ops/events?orderNumber=1042&status=DEAD",
    "https://api.example.com/ops/monitoring",
    "https://api.example.com/ops/lab",
    "https://api.example.com/notifications/orders/1042",
  ]);
  expect(
    fetch.mock.calls.map(([, init]) =>
      new Headers(init?.headers).get("Authorization"),
    ),
  ).toEqual(Array(9).fill("Bearer token-da-sessao"));
});

it("uses /api when the build names no address", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(
    async () => new Response(null, { status: 204 }),
  );
  vi.stubGlobal("fetch", fetch);

  await browserServices(NO_SESSION, undefined, fakeLabKey()).products.activate(
    "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b" as never,
  );

  expect(String(fetch.mock.calls[0]?.[0])).toBe(
    "/api/products/0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b/active",
  );
});
