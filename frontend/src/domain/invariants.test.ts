import { describe, expect, it } from "vitest";

import { generateDemoData } from "../demo/generator";
import { DEMO_SEED, REFERENCE_MOMENT } from "../demo/scenario";
import type { Id } from "./ids";
import { checkInvariants } from "./invariants";
import type { PlatformData } from "./platformData";

// The scenario of the briefing is the coherent data every test breaks once.
const data = generateDemoData({ seed: DEMO_SEED, anchor: REFERENCE_MOMENT });

function one<Item>(list: readonly Item[], same: (item: Item) => boolean): Item {
  const found = list.find(same);
  if (found === undefined) {
    throw new Error("The scenario changed: a record the test uses is missing");
  }
  return found;
}

const order = (number: number) => one(data.orders, (o) => o.number === number);
const product = (sku: string) => one(data.products, (p) => p.sku === sku);
function id<Entity extends string>(uuid: string): Id<Entity> {
  return uuid as Id<Entity>;
}
const NEW_ID = "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f";

/** The data with one list replaced; every other list stays as it was. */
function changed(lists: Partial<PlatformData>): PlatformData {
  return { ...data, ...lists };
}

describe("checkInvariants", () => {
  it("finds nothing wrong in the scenario of the briefing", () => {
    expect(checkInvariants(data)).toEqual([]);
  });

  describe("keys", () => {
    it("finds an id used twice", () => {
      const copy = data.customers[0];

      expect(
        checkInvariants(changed({ customers: [...data.customers, copy] })),
      ).toEqual([`customers: id ${copy.id} repeats`]);
    });

    it("finds a SKU used twice", () => {
      const products = data.products.map((p) =>
        p.sku === "ELE-002" ? { ...p, sku: "ELE-001" } : p,
      );

      expect(checkInvariants(changed({ products }))).toEqual([
        "products: ELE-001 repeats",
      ]);
    });
  });

  describe("stock", () => {
    const balanceOf = (sku: string) =>
      one(data.balances, (b) => b.productId === product(sku).id);

    it("finds reserved units no reservation holds", () => {
      const balances = data.balances.map((b) =>
        b === balanceOf("COZ-001") ? { ...b, reserved: b.reserved + 1 } : b,
      );

      // The last movement still says 40 were available: two facts disagree.
      expect(checkInvariants(changed({ balances }))).toEqual([
        "COZ-001: reserved 3, reservations hold 2",
        "COZ-001: last movement left 40, available is 39",
      ]);
    });

    it("finds more units reserved than the warehouse has", () => {
      const balances = data.balances.map((b) =>
        b === balanceOf("ESC-002") ? { ...b, physical: 0 } : b,
      );

      expect(checkInvariants(changed({ balances }))).toEqual([
        "ESC-002: physical 0, reserved 1",
        "ESC-002: last movement left 3, available is -1",
      ]);
    });

    it("finds a product without its stock balance", () => {
      const balances = data.balances.filter((b) => b !== balanceOf("LIM-001"));

      expect(checkInvariants(changed({ balances }))).toEqual([
        "LIM-001: 0 stock balances",
      ]);
    });
  });

  describe("orders", () => {
    it("finds a status the timeline does not lead to", () => {
      const orders = data.orders.map((o) =>
        o.number === 1042 ? { ...o, status: "PICKING" as const } : o,
      );

      expect(checkInvariants(changed({ orders }))).toEqual([
        "#1042: the timeline does not lead to PICKING",
      ]);
    });

    it("finds an order of a customer that does not exist", () => {
      const orders = data.orders.map((o) =>
        o.number === 1036
          ? { ...o, customer: { ...o.customer, id: id<"Customer">(NEW_ID) } }
          : o,
      );

      expect(checkInvariants(changed({ orders }))).toEqual([
        "#1036: unknown customer",
      ]);
    });
  });

  describe("reservations, payments and e-mails", () => {
    it("finds a reservation that does not hold the items of the order", () => {
      const reservations = data.reservations.map((r) => {
        if (r.orderId !== order(1043).id) {
          return r;
        }
        const [first, ...others] = r.items;
        return { ...r, items: [{ ...first, quantity: 3 }, ...others] as const };
      });

      expect(checkInvariants(changed({ reservations }))).toEqual([
        "COZ-001: reserved 2, reservations hold 3",
        "#1043: the reservation holds other items",
      ]);
    });

    it("finds a reservation made after the cancellation mark", () => {
      const mark = { orderId: order(1043).id, markedAt: REFERENCE_MOMENT };

      expect(checkInvariants(changed({ marks: [mark] }))).toEqual([
        "#1043: reserved after its cancellation mark",
      ]);
    });

    it("finds a second payment for the same order (RN19)", () => {
      const first = one(data.payments, (p) => p.orderNumber === 1043);
      const second = { ...first, id: id<"Payment">(NEW_ID) };

      expect(
        checkInvariants(changed({ payments: [...data.payments, second] })),
      ).toEqual(["#1043: more than one payment (RN19)"]);
    });

    it("finds a payment that does not match its order", () => {
      const payments = data.payments.map((p) =>
        p.orderNumber === 1043 ? { ...p, amountCents: p.amountCents + 1 } : p,
      );

      expect(checkInvariants(changed({ payments }))).toEqual([
        "#1043: the payment does not match the order",
      ]);
    });

    it("finds the same e-mail sent twice", () => {
      const first = one(
        data.notifications,
        (n) => n.orderId === order(1038).id && n.kind === "ORDER_PAID",
      );
      const again = { ...first, id: id<"Notification">(NEW_ID) };

      expect(
        checkInvariants(
          changed({ notifications: [...data.notifications, again] }),
        ),
      ).toEqual(["#1038 ORDER_PAID: e-mail sent twice"]);
    });
  });
});
