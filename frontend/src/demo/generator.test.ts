import { describe, expect, it } from "vitest";

import { parseId } from "../domain/ids";
import { shortPaymentId } from "../domain/paymentRules";
import type { PlatformData } from "../domain/platformData";
import { addSeconds, secondsBetween } from "../lib/dates";
import { generateDemoData } from "./generator";
import { DEMO_SEED, REFERENCE_MOMENT, type ScenarioStep } from "./scenario";

// Anchored at the reference moment, every time is the one in the briefing.
const data = generateDemoData({ seed: DEMO_SEED, anchor: REFERENCE_MOMENT });

// How the platform writes every instant (D1).
const INSTANT = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00/g;

/** Exactly one record must match; anything else is a broken scenario. */
function one<Item>(list: readonly Item[], same: (item: Item) => boolean): Item {
  const found = list.filter(same);
  expect(found).toHaveLength(1);
  return found[0];
}

describe("generateDemoData (D4)", () => {
  /** Every id of the data, in a fixed order. */
  function idsOf(platform: PlatformData): string[] {
    return [
      ...platform.customers,
      ...platform.products,
      ...platform.orders,
      ...platform.payments,
      ...platform.movements,
      ...platform.notifications,
    ].map((record) => record.id);
  }

  /** Every instant written in the data, in a fixed order. */
  function instantsOf(platform: PlatformData): string[] {
    return JSON.stringify(platform).match(INSTANT) ?? [];
  }

  /** The reference generation, with the steps of the test. */
  const generateWith = (steps: readonly ScenarioStep[]) => () =>
    generateDemoData({ seed: DEMO_SEED, anchor: REFERENCE_MOMENT }, steps);

  it("gives each record its own id, in the format the platform accepts", () => {
    const ids = idsOf(data);

    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(parseId(id)).toBe(id);
    }
  });

  it("creates records with the fields of the model and nothing more", () => {
    // A spread of the scenario item would also bring initialStock along.
    for (const product of data.products) {
      expect(Object.keys(product).sort()).toEqual([
        "active",
        "category",
        "createdAt",
        "description",
        "id",
        "minimumStock",
        "name",
        "priceCents",
        "sku",
        "updatedAt",
        "version",
      ]);
    }
  });

  it("makes the same data from the same seed and anchor", () => {
    expect(
      generateDemoData({ seed: DEMO_SEED, anchor: REFERENCE_MOMENT }),
    ).toEqual(data);
  });

  it("moves every time with the anchor and keeps the ids", () => {
    const anchor = "2026-12-02T16:40:00-03:00";
    const later = generateDemoData({ seed: DEMO_SEED, anchor });
    const shift = secondsBetween(REFERENCE_MOMENT, anchor);

    expect(instantsOf(later)).toEqual(
      instantsOf(data).map((instant) => addSeconds(instant, shift)),
    );
    expect(idsOf(later)).toEqual(idsOf(data));
    // At 16:40, #1043 was created at 16:28 and still has 3 minutes to pay.
    const pix = one(later.payments, (p) => p.orderNumber === 1043);
    expect(one(later.orders, (o) => o.number === 1043).createdAt).toBe(
      "2026-12-02T16:28:00-03:00",
    );
    expect(pix).toMatchObject({
      charge: { expiresAt: "2026-12-02T16:43:00-03:00" },
    });
  });

  it("changes the ids with the seed, but not the facts", () => {
    const other = generateDemoData({
      seed: DEMO_SEED + 1,
      anchor: REFERENCE_MOMENT,
    });
    const facts = (platform: PlatformData) =>
      platform.payments.map((p) => [shortPaymentId(p.id), p.status]);

    expect(idsOf(other)).not.toEqual(idsOf(data));
    // The prefixes of the payments come from the scenario, not the seed.
    expect(facts(other)).toEqual(facts(data));
  });

  it("refuses a scenario that goes back in time", () => {
    const entry = (at: string): ScenarioStep => ({
      at,
      step: "ADJUSTMENT",
      sku: "LIM-001",
      adjustment: { type: "ENTRY", direction: "IN" },
      quantity: 1,
      reason: "Contagem",
      by: { kind: "USER", name: "Joana Ribeiro", profile: "STOCK_CLERK" },
    });
    const steps = [
      entry("2026-10-14T09:00:00-03:00"),
      entry("2026-10-13T09:00:00-03:00"),
    ];

    expect(generateWith(steps)).toThrow(
      "Step ADJUSTMENT at 2026-10-13T09:00:00-03:00 goes back in time",
    );
  });

  it("says which step the rules refused, and why", () => {
    const tooMany: ScenarioStep = {
      at: "2026-10-13T16:02:00-03:00",
      step: "ORDER",
      number: 1036,
      customer: "Lucas Pereira Alves",
      lines: [["ELE-002", 2]],
      method: "PIX",
      paymentPrefix: "3c91e0",
      by: { kind: "USER", name: "Rafael Lima", profile: "ATTENDANT" },
    };

    expect(generateWith([tooMany])).toThrow(
      "Step ORDER at 2026-10-13T16:02:00-03:00: Rule refused: INSUFFICIENT_STOCK",
    );
  });

  it("says which record a step names but does not exist", () => {
    const steps: ScenarioStep[] = [
      { at: "2026-10-13T16:02:00-03:00", step: "PIX_EXPIRY", number: 9999 },
    ];

    expect(generateWith(steps)).toThrow("Not found: order #9999");
  });
});
