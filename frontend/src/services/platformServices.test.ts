import { afterEach, expect, it, vi } from "vitest";

import { browserServices } from "./platformServices";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("answers the screens after the wait of the demonstration", async () => {
  vi.useFakeTimers();
  // Node has no IndexedDB, so the data stay in memory.
  const { orders } = browserServices();

  const call = orders.list({});
  await vi.advanceTimersByTimeAsync(400);

  expect((await call).total).toBe(9);
});

// Products and customers have their service: the browser asks the API,
// at the address of the build, and never the demonstration.
it("asks the API for products and customers", async () => {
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
  const { products, customers } = browserServices("https://api.example.com");

  await products.list({});
  await customers.list({ search: "Maria" });

  expect(fetch.mock.calls.map(([input]) => String(input))).toEqual([
    "https://api.example.com/products",
    "https://api.example.com/customers?search=Maria",
  ]);
});

it("uses /api when the build names no address", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(
    async () => new Response(null, { status: 204 }),
  );
  vi.stubGlobal("fetch", fetch);

  await browserServices().products.activate(
    "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b" as never,
  );

  expect(String(fetch.mock.calls[0]?.[0])).toBe(
    "/api/products/0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b/active",
  );
});
