import { describe, expect, it } from "vitest";

import { CUSTOMER_KIND } from "../domain/customer";
import { parseId } from "../domain/ids";
import { availableQuantity, stockAlert } from "../domain/inventoryRules";
import type { Order } from "../domain/order";
import { orderTotalCents } from "../domain/orderRules";
import { providerDeadline, shortPaymentId } from "../domain/paymentRules";
import type { PlatformData } from "../domain/platformData";
import {
  addSeconds,
  formatDateTime,
  isAtOrAfter,
  secondsBetween,
} from "../lib/dates";
import { isValidCnpj, isValidCpf } from "../lib/documents";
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

const orderNumbered = (number: number): Order =>
  one(data.orders, (o) => o.number === number);

/*
 * The expected values below are copied by hand from the tables of section
 * 11 of the briefing, never from what the generator produced.
 */

describe("the registers of section 11", () => {
  it("has the products, with stock and alerts", () => {
    const rows = data.products.map((product) => {
      const balance = one(data.balances, (b) => b.productId === product.id);
      return [
        product.sku,
        balance.physical,
        balance.reserved,
        availableQuantity(balance),
        stockAlert(balance, product.minimumStock),
        product.active,
      ];
    });

    expect(rows).toEqual([
      ["COZ-001", 42, 2, 40, "NORMAL", true],
      ["COZ-002", 8, 2, 6, "BELOW_MINIMUM", true],
      ["COZ-003", 180, 3, 177, "NORMAL", true],
      ["ESC-001", 95, 5, 90, "NORMAL", true],
      ["ESC-002", 4, 1, 3, "BELOW_MINIMUM", true],
      ["LIM-001", 56, 0, 56, "NORMAL", true],
      ["ELE-001", 17, 1, 16, "NORMAL", true],
      ["ELE-002", 0, 0, 0, "OUT_OF_STOCK", false],
    ]);
  });

  it("has the customers, with valid documents and their orders", () => {
    const rows = data.customers.map((customer) => [
      customer.name,
      customer.kind,
      data.orders.filter((o) => o.customer.id === customer.id).length,
      customer.active,
    ]);

    expect(rows).toEqual([
      ["Empório Serra Azul Ltda", "COMPANY", 2, true],
      ["Papelaria Ponto Final Ltda", "COMPANY", 2, true],
      ["Cantina Bela Vista Ltda", "COMPANY", 2, true],
      ["Ana Beatriz Souza", "PERSON", 2, true],
      ["Lucas Pereira Alves", "PERSON", 1, false],
    ]);
    for (const customer of data.customers) {
      const valid =
        CUSTOMER_KIND[customer.kind].document === "CPF"
          ? isValidCpf(customer.document)
          : isValidCnpj(customer.document);
      expect(valid, customer.name).toBe(true);
    }
  });
});

describe("the orders and payments of section 11", () => {
  it("has the orders, with totals and outcomes", () => {
    const rows = data.orders.map((order) => [
      order.number,
      formatDateTime(order.createdAt),
      order.customer.name,
      orderTotalCents(order.items),
      order.paymentMethod,
      order.status,
      order.status === "CANCELLED" ? order.cancellation.reason : null,
    ]);

    // Tables keep one row per line, so they read like the briefing.
    // prettier-ignore
    expect(rows).toEqual([
      [1036, "13/10/2026, 16:02", "Lucas Pereira Alves",        18900,  "PIX",  "CANCELLED",        "PAYMENT_EXPIRED"],
      [1037, "14/10/2026, 10:15", "Cantina Bela Vista Ltda",    43980,  "CARD", "CANCELLED",        "PAYMENT_DECLINED"],
      [1038, "15/10/2026, 09:12", "Empório Serra Azul Ltda",    42480,  "PIX",  "DELIVERED",        null],
      [1039, "16/10/2026, 10:40", "Cantina Bela Vista Ltda",    37470,  "CARD", "SHIPPED",          null],
      [1040, "17/10/2026, 15:05", "Papelaria Ponto Final Ltda", 65800,  "CARD", "CANCELLED",        "USER_REQUEST"],
      [1041, "18/10/2026, 08:47", "Ana Beatriz Souza",          22250,  "PIX",  "PICKING",          null],
      [1042, "19/10/2026, 11:20", "Empório Serra Azul Ltda",    146350, "CARD", "PAID",             null],
      [1043, "19/10/2026, 14:18", "Papelaria Ponto Final Ltda", 32880,  "PIX",  "AWAITING_PAYMENT", null],
      [1044, "19/10/2026, 14:26", "Ana Beatriz Souza",          21990,  "CARD", "AWAITING_PAYMENT", null],
    ]);
  });

  it("has the payments of T12", () => {
    const rows = data.payments.map((payment) => [
      shortPaymentId(payment.id),
      payment.orderNumber,
      payment.method,
      payment.amountCents,
      payment.status,
    ]);

    expect(rows).toEqual([
      ["pay_3c91e0", 1036, "PIX", 18900, "EXPIRED"],
      ["pay_47b2d5", 1037, "CARD", 43980, "DECLINED"],
      ["pay_5a0c7f", 1038, "PIX", 42480, "APPROVED"],
      ["pay_6e19b4", 1039, "CARD", 37470, "APPROVED"],
      ["pay_7d58a2", 1040, "CARD", 65800, "REFUNDED"],
      ["pay_8f3a21", 1041, "PIX", 22250, "APPROVED"],
      ["pay_92c6e8", 1042, "CARD", 146350, "APPROVED"],
      ["pay_a1d743", 1043, "PIX", 32880, "AWAITING_PAYMENT"],
      ["pay_b5e08c", 1044, "CARD", 21990, "AWAITING_PROVIDER"],
    ]);
  });

  it("keeps the timeline of #1040 shown in T06", () => {
    const order = orderNumbered(1040);
    const rows = order.timeline.map((entry) => [
      formatDateTime(entry.at),
      entry.kind === "STATUS_CHANGED" ? entry.status : entry.kind,
      entry.actor.kind === "USER" ? entry.actor.name : entry.actor.area,
      entry.kind === "STATUS_CHANGED" ? entry.note : entry.amountCents,
    ]);

    // prettier-ignore
    expect(rows).toEqual([
      ["17/10/2026, 15:05", "PENDING",          "Rafael Lima",   null],
      ["17/10/2026, 15:05", "AWAITING_PAYMENT", "INVENTORY",     "Estoque reservado"],
      ["17/10/2026, 15:05", "PAID",             "PAYMENTS",      "Cartão aprovado"],
      ["18/10/2026, 09:30", "CANCELLED",        "Carlos Mendes", "Cliente desistiu da compra"],
      ["18/10/2026, 09:30", "REFUND_COMPLETED", "PAYMENTS",      65800],
    ]);
    // The "Reserva liberada" line of T06 comes from the stock movements.
    const releases = data.movements.flatMap((m) =>
      m.kind === "RELEASE" ? [[m.orderNumber, formatDateTime(m.at)]] : [],
    );
    expect(releases).toEqual([
      [1036, "13/10/2026, 16:17"],
      [1037, "14/10/2026, 10:15"],
      [1040, "18/10/2026, 09:30"],
    ]);
  });

  it("keeps the attempts and confirmations shown in T13", () => {
    const pix = one(data.payments, (p) => p.orderNumber === 1041);
    expect(pix.attempts).toEqual([
      {
        at: "2026-10-18T08:47:03-03:00",
        outcome: "CREATED",
        responseTimeMs: 180,
      },
    ]);
    expect(pix.confirmations.map((c) => [c.receivedAt, c.outcome])).toEqual([
      ["2026-10-18T08:52:41-03:00", "PROCESSED"],
      ["2026-10-18T08:52:44-03:00", "DUPLICATE_IGNORED"],
    ]);

    const card = one(data.payments, (p) => p.orderNumber === 1044);
    expect(card.attempts.map((a) => [a.at.slice(11, 19), a.outcome])).toEqual([
      ["14:26:05", "TIMED_OUT"],
      ["14:26:08", "TIMED_OUT"],
      ["14:26:11", "TIMED_OUT"],
      ["14:26:35", "NOT_SENT"],
    ]);
    expect(card).toMatchObject({ nextAttemptAt: "2026-10-19T14:31:00-03:00" });
    expect(formatDateTime(providerDeadline(card))).toBe("19/10/2026, 14:36");
  });
});

describe("the stock and the e-mails of section 11", () => {
  it("has the movements of today in T11, the most recent first", () => {
    const today = data.movements
      .filter((m) => isAtOrAfter(m.at, "2026-10-19T00:00:00-03:00"))
      .reverse()
      .map((m) => [
        formatDateTime(m.at),
        one(data.products, (p) => p.id === m.productId).sku,
        m.kind,
        m.quantity,
        m.availableAfter,
      ]);

    // In the same minute, the one recorded last comes first. (The briefing
    // lists #1043 in the order of its items; T11 will follow this rule.)
    expect(today).toEqual([
      ["19/10/2026, 14:26", "ELE-001", "RESERVATION", 1, 16],
      ["19/10/2026, 14:18", "COZ-002", "RESERVATION", 1, 6],
      ["19/10/2026, 14:18", "COZ-001", "RESERVATION", 2, 40],
      ["19/10/2026, 11:20", "ESC-001", "RESERVATION", 5, 90],
      ["19/10/2026, 11:20", "ESC-002", "RESERVATION", 1, 3],
      ["19/10/2026, 09:10", "LIM-001", "ADJUSTMENT", 24, 56],
    ]);
  });

  it("sends the e-mails of RF24 and gives one up, as in the DLQ (RN18)", () => {
    const rows = data.notifications.map((n) => [
      one(data.orders, (o) => o.id === n.orderId).number,
      n.kind,
      n.status,
    ]);

    // One e-mail per change the customer must know about, in the order sent.
    expect(rows).toEqual([
      [1036, "ORDER_CANCELLED", "SENT"],
      [1037, "ORDER_CANCELLED", "SENT"],
      [1038, "ORDER_PAID", "SENT"],
      [1038, "ORDER_SHIPPED", "SENT"],
      [1039, "ORDER_PAID", "SENT"],
      [1038, "ORDER_DELIVERED", "SENT"],
      [1040, "ORDER_PAID", "SENT"],
      [1041, "ORDER_PAID", "SENT"],
      [1040, "ORDER_CANCELLED", "SENT"],
      [1039, "ORDER_SHIPPED", "FAILED"],
      [1042, "ORDER_PAID", "SENT"],
    ]);

    const failed = one(data.notifications, (n) => n.status === "FAILED");
    expect(failed).toMatchObject({
      attempts: 5,
      updatedAt: "2026-10-18T16:12:00-03:00",
    });
  });

  it("adds up to the numbers of the Painel (7 days)", () => {
    const count = (status: Order["status"]) =>
      data.orders.filter((o) => o.status === status).length;
    const paid = data.payments.filter((p) => p.status === "APPROVED");
    const revenue = paid.reduce((sum, p) => sum + p.amountCents, 0);

    expect(data.orders).toHaveLength(9);
    expect({
      AWAITING_PAYMENT: count("AWAITING_PAYMENT"),
      PAID: count("PAID"),
      PICKING: count("PICKING"),
      SHIPPED: count("SHIPPED"),
      DELIVERED: count("DELIVERED"),
      CANCELLED: count("CANCELLED"),
    }).toEqual({
      AWAITING_PAYMENT: 2,
      PAID: 1,
      PICKING: 1,
      SHIPPED: 1,
      DELIVERED: 1,
      CANCELLED: 3,
    });
    expect(revenue).toBe(248550);
    expect(Math.round(revenue / paid.length)).toBe(62138);
  });
});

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
        "inUse",
        "minimumStock",
        "name",
        "priceCents",
        "sku",
        "updatedAt",
        "version",
      ]);
    }
  });

  it("shares nothing with the scenario, so changing the data changes no restore", () => {
    const changed = generateDemoData({
      seed: DEMO_SEED,
      anchor: REFERENCE_MOMENT,
    });

    // Every object inside, emptied as careless code could.
    const empty = (value: unknown): void => {
      if (typeof value === "object" && value !== null) {
        for (const [key, inner] of Object.entries(value)) {
          empty(inner);
          delete (value as Record<string, unknown>)[key];
        }
      }
    };
    empty(changed);

    expect(
      generateDemoData({ seed: DEMO_SEED, anchor: REFERENCE_MOMENT }),
    ).toEqual(data);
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
