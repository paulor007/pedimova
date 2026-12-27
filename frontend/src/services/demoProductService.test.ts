import { describe, expect, it } from "vitest";

import { DEMO_SEED, REFERENCE_MOMENT } from "../demo/scenario";
import type { ProductId } from "../domain/ids";
import { createPlatformStore } from "../storage/platformStore";
import { memoryRecordStorage } from "../storage/recordStorage";
import { demoServices } from "./platformServices";
import type { ProductQuery, ProductSummary } from "./productService";

/** The products of the briefing (section 11), at 14:30. */
function setup() {
  const store = createPlatformStore({
    storage: memoryRecordStorage(),
    now: () => REFERENCE_MOMENT,
    seed: DEMO_SEED,
    report: () => undefined,
  });
  return demoServices(store, { latencyMs: 0, isDown: () => false }).products;
}

const skus = (rows: readonly ProductSummary[]) => rows.map((r) => r.sku);

describe("the product list (RF07)", () => {
  it("lists every product by SKU", async () => {
    const page = await setup().list({});

    expect(skus(page.items)).toEqual([
      "COZ-001",
      "COZ-002",
      "COZ-003",
      "ELE-001",
      "ELE-002",
      "ESC-001",
      "ESC-002",
      "LIM-001",
    ]);
  });

  it("shows of each product what the list needs (T09)", async () => {
    const [row] = (await setup().list({ search: "facas" })).items;

    expect(row).toEqual({
      id: expect.any(String),
      sku: "COZ-002",
      name: "Jogo de facas inox, 6 peças",
      category: "KITCHEN",
      priceCents: 14900,
      // 8 in the warehouse, 2 reserved for #1043
      available: 6,
      active: true,
    });
  });

  // Each line: a filter, and the products the briefing says pass it.
  it.each<[string, ProductQuery, string[]]>([
    ["part of the name", { search: "pote" }, ["COZ-003"]],
    ["part of the SKU", { search: "esc-00" }, ["ESC-001", "ESC-002"]],
    ["a name typed without accents", { search: "termica" }, ["COZ-001"]],
    ["a category", { category: "CLEANING" }, ["LIM-001"]],
    ["the inactive ones", { active: false }, ["ELE-002"]],
    [
      "a category and the active ones",
      { category: "APPLIANCES", active: true },
      ["ELE-001"],
    ],
  ])("filters by %s", async (_, query, expected) => {
    expect(skus((await setup().list(query)).items)).toEqual(expected);
  });

  it("sorts by price, dearest first", async () => {
    const page = await setup().list({ sortColumn: "price", direction: "desc" });

    expect(skus(page.items)).toEqual([
      "ESC-002",
      "ELE-001",
      "ELE-002",
      "COZ-002",
      "COZ-001",
      "LIM-001",
      "ESC-001",
      "COZ-003",
    ]);
  });
});

describe("the product list in order of name", () => {
  it("puts the names in alphabetical order", async () => {
    const page = await setup().list({ sortColumn: "name" });

    // Cadeira, Caderno, Cafeteira, Detergente, Garrafa, Jogo, Liquidificador, Pote
    expect(skus(page.items)).toEqual([
      "ESC-002",
      "ESC-001",
      "ELE-001",
      "LIM-001",
      "COZ-001",
      "COZ-002",
      "ELE-002",
      "COZ-003",
    ]);
  });
});

describe("a product, as T10 edits it", () => {
  it("brings every field of the product", async () => {
    const service = setup();
    const [chair] = (await service.list({ search: "ESC-002" })).items;

    expect(await service.get(chair.id)).toMatchObject({
      sku: "ESC-002",
      priceCents: 129900,
      minimumStock: 5,
      active: true,
    });
  });

  it("answers null for an id no product has", async () => {
    const unknown = "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f" as ProductId;

    expect(await setup().get(unknown)).toBeNull();
  });
});

// ADR 0002: the demonstration only reads; saving a product needs the API.
describe("a write in the demonstration", () => {
  it("is refused, and changes no product", async () => {
    const products = setup();
    const [first] = (await products.list({})).items;
    const before = await products.get(first.id);
    const draft = { ...before!, name: "Outro nome" };

    const writes = [
      products.create(draft),
      products.update(before!, draft),
      products.activate(first.id),
      products.deactivate(first.id),
      products.delete(before!, before!.sku),
    ];

    for (const write of writes) {
      await expect(write).rejects.toMatchObject({
        name: "ServiceError",
        kind: "UNAVAILABLE",
        message: "A demonstração só mostra os dados: gravar exige a API.",
      });
    }
    expect(await products.get(first.id)).toEqual(before);
  });
});
