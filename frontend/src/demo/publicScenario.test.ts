import { describe, expect, it } from "vitest";

import {
  ADJUSTMENTS,
  CUSTOMERS,
  DEACTIVATED,
  FREE_TODAY,
  ORDERS,
  PRODUCTS,
} from "../../../demo/scenario";
import { isValidCnpj, isValidCpf } from "../lib/documents";

// What demo/recreate.sh writes in the public demonstration every day (ADR
// 0039). The API would refuse a wrong record at 3 a.m.; this says it before.
describe("the month of the public demonstration", () => {
  it("has customers with valid documents, and mailboxes of nobody", () => {
    for (const { kind, document, email } of CUSTOMERS) {
      expect((kind === "PERSON" ? isValidCpf : isValidCnpj)(document)).toBe(
        true,
      );
      expect(email).toMatch(/@exemplo\.com\.br$/);
    }
    const documents = CUSTOMERS.map(({ document }) => document);
    expect(new Set(documents).size).toBe(documents.length);
  });

  it("only speaks of what it has", () => {
    const skus = PRODUCTS.map(({ sku }) => sku);
    expect(new Set(skus).size).toBe(skus.length);
    for (const { customer, lines } of ORDERS) {
      expect(
        CUSTOMERS.filter(({ name }) => name.startsWith(customer)),
      ).toHaveLength(1);
      for (const [sku] of lines) expect(skus).toContain(sku);
    }
    for (const sku of [
      ...ADJUSTMENTS.map((adjustment) => adjustment.sku),
      ...Object.keys(FREE_TODAY),
      DEACTIVATED.product.sku,
    ]) {
      expect(skus).toContain(sku);
    }
  });

  it("asks nothing of who no longer buys, nor of what left the catalog", () => {
    for (const { daysAgo, customer, lines } of ORDERS) {
      if (customer === DEACTIVATED.customer.name) {
        expect(daysAgo).toBeGreaterThan(DEACTIVATED.customer.daysAgo);
      }
      if (lines.some(([sku]) => sku === DEACTIVATED.product.sku)) {
        expect(daysAgo).toBeGreaterThan(DEACTIVATED.product.daysAgo);
      }
    }
  });

  it("goes forward, and gives each order the days it needs", () => {
    const days = ORDERS.map(({ daysAgo }) => daysAgo ?? 0);
    expect(days).toEqual(days.toSorted((one, other) => other - one));
    // One day to put it together, one to send it, two to arrive.
    const NEEDED = { DELIVERED: 5, SHIPPED: 2, PICKING: 1, GAVE_UP: 2 };
    for (const { daysAgo, outcome } of ORDERS) {
      const needed = NEEDED[outcome as keyof typeof NEEDED] ?? 0;
      expect(daysAgo ?? 0, outcome).toBeGreaterThanOrEqual(needed);
    }
  });

  it("shows every way an order can end, and work for each profile", () => {
    expect(new Set(ORDERS.map(({ outcome }) => outcome))).toEqual(
      new Set([
        "AWAITING_PAYMENT",
        "PAID",
        "PICKING",
        "SHIPPED",
        "DELIVERED",
        "DECLINED",
        "NO_STOCK",
        "GAVE_UP",
      ]),
    );
  });
});
