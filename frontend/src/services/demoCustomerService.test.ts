import { describe, expect, it } from "vitest";

import { DEMO_SEED, REFERENCE_MOMENT } from "../demo/scenario";
import type { CustomerId } from "../domain/ids";
import { createPlatformStore } from "../storage/platformStore";
import { memoryRecordStorage } from "../storage/recordStorage";
import type { CustomerQuery, CustomerSummary } from "./customerService";
import { demoServices } from "./platformServices";

/** The customers of the briefing (section 11), at 14:30. */
function setup() {
  const store = createPlatformStore({
    storage: memoryRecordStorage(),
    now: () => REFERENCE_MOMENT,
    seed: DEMO_SEED,
    report: () => undefined,
  });
  return demoServices(store, { latencyMs: 0, isDown: () => false });
}

const names = (rows: readonly CustomerSummary[]) => rows.map((r) => r.name);

/** The id of the one customer whose name has this part, through the contract. */
async function idOf(part: string): Promise<CustomerId> {
  const [customer] = (await setup().customers.list({ search: part })).items;
  return customer.id;
}

describe("the customer list (RF04)", () => {
  it("lists every customer by name", async () => {
    const page = await setup().customers.list({});

    expect(names(page.items)).toEqual([
      "Ana Beatriz Souza",
      "Cantina Bela Vista Ltda",
      "Empório Serra Azul Ltda",
      "Lucas Pereira Alves",
      "Papelaria Ponto Final Ltda",
    ]);
  });

  it("shows of each customer what the list needs (T07)", async () => {
    const [row] = (await setup().customers.list({ search: "Serra" })).items;

    expect(row).toEqual({
      id: expect.any(String),
      kind: "COMPANY",
      name: "Empório Serra Azul Ltda",
      document: "11222333000181",
      email: "compras.serraazul@exemplo.com.br",
      phone: "3135550101",
      active: true,
      orderCount: 2,
    });
  });

  // Each line: a filter, and the customers the briefing says pass it.
  it.each<[string, CustomerQuery, string[]]>([
    ["part of the name", { search: "bela" }, ["Cantina Bela Vista Ltda"]],
    [
      "a name typed without accents",
      { search: "emporio" },
      ["Empório Serra Azul Ltda"],
    ],
    [
      "a document with its punctuation",
      { search: "45.678.123/0001" },
      ["Papelaria Ponto Final Ltda"],
    ],
    ["a search that matches nothing", { search: "Mercado" }, []],
    ["the inactive ones", { active: false }, ["Lucas Pereira Alves"]],
    [
      "the active ones that match the search",
      { search: "a", active: true },
      [
        "Ana Beatriz Souza",
        "Cantina Bela Vista Ltda",
        "Empório Serra Azul Ltda",
        "Papelaria Ponto Final Ltda",
      ],
    ],
  ])("filters by %s", async (_, query, expected) => {
    expect(names((await setup().customers.list(query)).items)).toEqual(
      expected,
    );
  });

  it("sorts by number of orders, with ties in order of name", async () => {
    const page = await setup().customers.list({
      sortColumn: "orderCount",
      direction: "asc",
    });

    expect(page.items.map((r) => [r.name, r.orderCount])).toEqual([
      ["Lucas Pereira Alves", 1],
      ["Ana Beatriz Souza", 2],
      ["Cantina Bela Vista Ltda", 2],
      ["Empório Serra Azul Ltda", 2],
      ["Papelaria Ponto Final Ltda", 2],
    ]);
  });
});

describe("the detail of a customer", () => {
  it("brings the customer, and the orders are asked of the orders (RF05)", async () => {
    const id = await idOf("Papelaria");
    const detail = await setup().customers.get(id);
    const orders = await setup().orders.list({ customerId: id });

    expect(detail?.customer.name).toBe("Papelaria Ponto Final Ltda");
    expect(orders.items.map((o) => [o.number, o.status])).toEqual([
      [1043, "AWAITING_PAYMENT"],
      [1040, "CANCELLED"],
    ]);
  });

  it("answers null for an id no customer has", async () => {
    const unknown = "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f" as CustomerId;

    expect(await setup().customers.get(unknown)).toBeNull();
  });
});

// ADR 0002: the demonstration only reads; saving a customer needs the API.
describe("a write in the demonstration", () => {
  it("is refused, and changes no customer", async () => {
    const { customers } = setup();
    const id = await idOf("Serra");
    const before = await customers.get(id);
    const draft = { ...before!.customer, name: "Outro nome" };

    const writes = [
      customers.create(draft),
      customers.update(before!.customer, draft),
      customers.activate(id),
      customers.deactivate(id),
      customers.delete(before!.customer, before!.customer.document),
    ];

    for (const write of writes) {
      await expect(write).rejects.toMatchObject({
        name: "ServiceError",
        kind: "UNAVAILABLE",
        message: "A demonstração só mostra os dados: gravar exige a API.",
      });
    }
    expect(await customers.get(id)).toEqual(before);
  });
});
