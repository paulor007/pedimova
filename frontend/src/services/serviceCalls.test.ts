import { afterEach, describe, expect, it, vi } from "vitest";

import { generateDemoData } from "../demo/generator";
import { DEMO_SEED, REFERENCE_MOMENT } from "../demo/scenario";
import { createPlatformStore } from "../storage/platformStore";
import { memoryRecordStorage } from "../storage/recordStorage";
import type { DemoBackend, ServiceArea } from "./demoBackend";
import { demoServices, type PlatformServices } from "./platformServices";
import type { CallOptions } from "./serviceCall";

// The same seed gives the same ids (D4), so the calls can name real records.
const scenario = generateDemoData({
  seed: DEMO_SEED,
  anchor: REFERENCE_MOMENT,
});

type Call = (
  services: PlatformServices,
  options: CallOptions,
) => Promise<unknown>;

/*
 * Every call a screen can make, with its area and the message it shows when
 * it fails. Each new call joins this table, and with it the promises that
 * every call keeps.
 */
const CALLS: [string, ServiceArea, string, Call][] = [
  [
    "orders.list",
    "ORDERS",
    "Não foi possível carregar os pedidos agora.",
    (s, options) => s.orders.list({}, options),
  ],
  [
    "orders.get",
    "ORDERS",
    "Não foi possível carregar o pedido agora.",
    (s, options) => s.orders.get(1043, options),
  ],
  [
    "customers.list",
    "CUSTOMERS",
    "Não foi possível carregar os clientes agora.",
    (s, options) => s.customers.list({}, options),
  ],

  [
    "customers.get",
    "CUSTOMERS",
    "Não foi possível carregar o cliente agora.",
    (s, options) => s.customers.get(scenario.customers[0].id, options),
  ],
  [
    "products.list",
    "PRODUCTS",
    "Não foi possível carregar os produtos agora.",
    (s, options) => s.products.list({}, options),
  ],
  [
    "products.get",
    "PRODUCTS",
    "Não foi possível carregar o produto agora.",
    (s, options) => s.products.get(scenario.products[0].id, options),
  ],
  [
    "inventory.balances",
    "INVENTORY",
    "Não foi possível carregar o estoque agora.",
    (s, options) => s.inventory.balances({}, options),
  ],
  [
    "inventory.balance",
    "INVENTORY",
    "Não foi possível carregar o estoque agora.",
    (s, options) => s.inventory.balance(scenario.products[0].id, options),
  ],
  [
    "inventory.movements",
    "INVENTORY",
    "Não foi possível carregar as movimentações agora.",
    (s, options) => s.inventory.movements({}, options),
  ],
  [
    "payments.list",
    "PAYMENTS",
    "Não foi possível carregar os pagamentos agora.",
    (s, options) => s.payments.list({}, options),
  ],
  [
    "payments.get",
    "PAYMENTS",
    "Não foi possível carregar o pagamento agora.",
    (s, options) => s.payments.get(scenario.payments[0].id, options),
  ],
  [
    "payments.ofOrder",
    "PAYMENTS",
    "Não foi possível carregar o pagamento agora.",
    (s, options) => s.payments.ofOrder(1043, options),
  ],
  [
    "events.list",
    "EVENTS",
    "Não foi possível carregar os eventos agora.",
    (s, options) => s.events.list({}, options),
  ],
  [
    "events.deadMessages",
    "EVENTS",
    "Não foi possível consultar as mensagens com falha agora.",
    (s, options) => s.events.deadMessages(options),
  ],
];

function setup(backend: DemoBackend) {
  const storage = memoryRecordStorage();
  const store = createPlatformStore({
    storage,
    now: () => REFERENCE_MOMENT,
    seed: DEMO_SEED,
    report: () => undefined,
  });
  return { storage, services: demoServices(store, backend) };
}

/** Changes everything inside a value, as careless code could. */
function scramble(value: unknown): void {
  if (Array.isArray(value)) {
    value.forEach(scramble);
    value.length = 0;
  } else if (typeof value === "object" && value !== null) {
    const fields = value as Record<string, unknown>;
    for (const key of Object.keys(fields)) {
      scramble(fields[key]);
      fields[key] = "changed";
    }
  }
}

describe.each(CALLS)("%s", (_, area, failure, call) => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("says, in the words of the screen, that its area is down", async () => {
    const { services } = setup({ latencyMs: 0, isDown: (a) => a === area });

    await expect(call(services, {})).rejects.toMatchObject({
      name: "ServiceError",
      kind: "UNAVAILABLE",
      message: failure,
    });
  });

  it("reads and saves nothing when cancelled during the wait", async () => {
    vi.useFakeTimers();
    const { storage, services } = setup({
      latencyMs: 400,
      isDown: () => false,
    });
    const update = vi.spyOn(storage, "update");
    const controller = new AbortController();

    const outcome = expect(
      call(services, { signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    controller.abort();
    await vi.advanceTimersByTimeAsync(400);

    await outcome;
    expect(update).not.toHaveBeenCalled();
  });

  it("hands out a copy: changing it changes nothing kept", async () => {
    const { services } = setup({ latencyMs: 0, isDown: () => false });
    const answer = await call(services, {});
    const kept = structuredClone(answer);

    scramble(answer);

    expect(answer).not.toEqual(kept);
    expect(await call(services, {})).toEqual(kept);
  });
});
