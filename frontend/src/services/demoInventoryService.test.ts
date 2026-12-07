import { describe, expect, it } from "vitest";

import { DEMO_SEED, REFERENCE_MOMENT } from "../demo/scenario";
import { createPlatformStore } from "../storage/platformStore";
import { memoryRecordStorage } from "../storage/recordStorage";
import type { BalanceQuery, MovementRow, StockRow } from "./inventoryService";
import { demoServices } from "./platformServices";

/** The stock of the briefing (section 11), at 14:30. */
function setup() {
  const store = createPlatformStore({
    storage: memoryRecordStorage(),
    now: () => REFERENCE_MOMENT,
    seed: DEMO_SEED,
    report: () => undefined,
  });
  return demoServices(store, { latencyMs: 0, isDown: () => false });
}

const skus = (rows: readonly StockRow[]) => rows.map((r) => r.sku);

/** A movement as the briefing writes it: SKU, kind, quantity, available after. */
const moved = (rows: readonly MovementRow[]) =>
  rows.map((r) => [r.product.sku, r.kind, r.quantity, r.availableAfter]);

describe("the stock balances (RF08)", () => {
  it("shows each product with its numbers and alert, by SKU", async () => {
    const page = await setup().inventory.balances({});

    expect(
      page.items.map((r) => [
        r.sku,
        r.physical,
        r.reserved,
        r.available,
        r.minimum,
        r.alert,
      ]),
    ).toEqual([
      ["COZ-001", 42, 2, 40, 10, "NORMAL"],
      ["COZ-002", 8, 2, 6, 8, "BELOW_MINIMUM"],
      ["COZ-003", 180, 3, 177, 40, "NORMAL"],
      ["ELE-001", 17, 1, 16, 6, "NORMAL"],
      ["ELE-002", 0, 0, 0, 4, "OUT_OF_STOCK"],
      ["ESC-001", 95, 5, 90, 30, "NORMAL"],
      ["ESC-002", 4, 1, 3, 5, "BELOW_MINIMUM"],
      ["LIM-001", 56, 0, 56, 20, "NORMAL"],
    ]);
  });

  it.each<[string, BalanceQuery, string[]]>([
    [
      "below the minimum, out of stock included",
      { belowMinimum: true },
      ["COZ-002", "ELE-002", "ESC-002"],
    ],
    ["part of the name", { search: "cadeira" }, ["ESC-002"]],
    ["part of the SKU", { search: "lim-" }, ["LIM-001"]],
  ])("filters by %s", async (_, query, expected) => {
    expect(skus((await setup().inventory.balances(query)).items)).toEqual(
      expected,
    );
  });

  it("sorts by what is available, least first", async () => {
    const page = await setup().inventory.balances({
      sortColumn: "available",
      direction: "asc",
    });

    expect(skus(page.items)).toEqual([
      "ELE-002",
      "ESC-002",
      "COZ-002",
      "ELE-001",
      "COZ-001",
      "LIM-001",
      "ESC-001",
      "COZ-003",
    ]);
  });
});

describe("the stock movements (RF10)", () => {
  it("lists the newest first, the one recorded last first in the same second", async () => {
    const page = await setup().inventory.movements({});

    expect(page).toMatchObject({ page: 1, pageCount: 2, total: 23 });
    // The movements of today in section 11 of the briefing.
    expect(moved(page.items.slice(0, 6))).toEqual([
      ["ELE-001", "RESERVATION", 1, 16],
      ["COZ-002", "RESERVATION", 1, 6],
      ["COZ-001", "RESERVATION", 2, 40],
      ["ESC-001", "RESERVATION", 5, 90],
      ["ESC-002", "RESERVATION", 1, 3],
      ["LIM-001", "ADJUSTMENT", 24, 56],
    ]);
  });

  it("keeps the oldest for the last page, and turns around when asked", async () => {
    const { inventory } = setup();

    const last = await inventory.movements({ page: 2 });
    const oldest = await inventory.movements({ direction: "asc" });

    expect(moved(last.items)).toEqual([
      ["ELE-002", "ADJUSTMENT", 1, 0],
      ["ELE-002", "RELEASE", 1, 1],
      ["ELE-002", "RESERVATION", 1, 0],
    ]);
    expect(moved(oldest.items.slice(0, 1))).toEqual([
      ["ELE-002", "RESERVATION", 1, 0],
    ]);
  });

  it("says where each movement came from, for one product", async () => {
    const { products, inventory } = setup();
    const [detergent] = (await products.list({ search: "LIM-001" })).items;

    const page = await inventory.movements({ productId: detergent.id });

    expect(page.items.map((r) => [r.kind, r.adjustment, r.origin])).toEqual([
      [
        "ADJUSTMENT",
        { type: "ENTRY", direction: "IN" },
        { kind: "USER", name: "Joana Ribeiro" },
      ],
      ["DEDUCTION", null, { kind: "ORDER", number: 1039 }],
      ["RESERVATION", null, { kind: "ORDER", number: 1039 }],
    ]);
  });
});
