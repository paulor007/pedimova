import { describe, expect, it } from "vitest";

import { generateDemoData } from "../demo/generator";
import { DEMO_SEED, REFERENCE_MOMENT } from "../demo/scenario";
import type { UserActor } from "./common";
import type { Id } from "./ids";
import { checkInvariants } from "./invariants";
import { cancelByUser, createOrder } from "./orderRules";
import { receiveConfirmation } from "./paymentRules";
import type { PlatformData } from "./platformData";
import { valueOrThrow } from "./rule";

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

  describe("use (RN17)", () => {
    it("finds a customer and a product of an order not marked as used", () => {
      const cited = order(1042);
      const [item] = cited.items;

      expect(
        checkInvariants(
          changed({
            customers: data.customers.map((c) =>
              c.id === cited.customer.id ? { ...c, inUse: false } : c,
            ),
            products: data.products.map((p) =>
              p.id === item.productId ? { ...p, inUse: false } : p,
            ),
          }),
        ),
      ).toEqual([
        `customer ${cited.customer.id}: cited, but not in use`,
        `${item.sku}: cited, but not in use`,
      ]);
    });

    it("accepts what nothing cites yet as never used", () => {
      const cited = new Set(data.orders.map((o) => o.customer.id));
      const free = data.customers.filter((c) => !cited.has(c.id));

      expect(free.every((c) => !c.inUse)).toBe(true);
      expect(
        data.customers.filter((c) => cited.has(c.id)).every((c) => c.inUse),
      ).toBe(true);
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

  describe("every other check", () => {
    const reservation = (number: number) =>
      one(data.reservations, (r) => r.orderNumber === number);
    const payment = (number: number) =>
      one(data.payments, (p) => p.orderNumber === number);
    const reservedFor1044 = one(
      data.movements,
      (m) => m.kind === "RESERVATION" && m.orderNumber === 1044,
    );
    const pots = one(
      data.balances,
      (b) => b.productId === product("COZ-003").id,
    );
    const bottles = one(
      data.balances,
      (b) => b.productId === product("COZ-001").id,
    );
    const [firstHeld, ...otherHeld] = reservation(1043).items;
    const halfABottle = [
      { ...firstHeld, quantity: 2.5 },
      ...otherHeld,
    ] as const;
    const mark = { orderId: order(1043).id, markedAt: REFERENCE_MOMENT };

    // Each line breaks one check the cases above do not reach, so deleting
    // any check of checkInvariants makes at least one test fail.
    it.each<[string, Partial<PlatformData>, string[]]>([
      [
        "an order number used twice",
        { orders: [...data.orders, { ...order(1036), id: id(NEW_ID) }] },
        ["orders: #1036 repeats"],
      ],
      [
        "units that are not whole",
        {
          balances: data.balances.map((b) =>
            b === pots ? { ...b, physical: 180.5 } : b,
          ),
        },
        [
          "COZ-003: physical 180.5, reserved 3",
          "COZ-003: last movement left 177, available is 177.5",
        ],
      ],
      [
        // A reservation of half a unit hides the half from the count above.
        "reserved units that are not whole",
        {
          balances: data.balances.map((b) =>
            b === bottles ? { ...b, reserved: 2.5 } : b,
          ),
          reservations: data.reservations.map((r) =>
            r === reservation(1043) ? { ...r, items: halfABottle } : r,
          ),
        },
        [
          "COZ-001: physical 42, reserved 2.5",
          "COZ-001: last movement left 40, available is 39.5",
          "#1043: the reservation holds other items",
        ],
      ],
      [
        "a stock balance of a product that does not exist",
        { balances: [...data.balances, { ...pots, productId: id(NEW_ID) }] },
        [`stock balance of unknown product ${NEW_ID}`],
      ],
      [
        "a movement of a product that does not exist",
        {
          movements: [
            ...data.movements,
            { ...reservedFor1044, id: id(NEW_ID), productId: id(NEW_ID) },
          ],
        },
        [`movement ${NEW_ID}: unknown product`],
      ],
      [
        "a movement of an order that does not exist",
        {
          movements: data.movements.map((m) =>
            m === reservedFor1044
              ? { ...reservedFor1044, orderNumber: 999 }
              : m,
          ),
        },
        [`movement ${reservedFor1044.id}: no order #999`],
      ],
      [
        "an item of a product that does not exist",
        {
          orders: data.orders.map((o) =>
            o.number === 1044
              ? {
                  ...o,
                  items: [{ ...o.items[0], productId: id(NEW_ID) }] as const,
                }
              : o,
          ),
        },
        // The reservation still holds the old product: two facts disagree.
        [
          "#1044: unknown product ELE-001",
          "#1044: the reservation holds other items",
        ],
      ],
      [
        "a timeline that skips a step",
        {
          orders: data.orders.map((o) =>
            o.number === 1042
              ? {
                  ...o,
                  timeline: o.timeline.filter(
                    (entry) =>
                      entry.kind !== "STATUS_CHANGED" ||
                      entry.status !== "AWAITING_PAYMENT",
                  ),
                }
              : o,
          ),
        },
        ["#1042: the timeline does not lead to PAID"],
      ],
      [
        "a second reservation for one order",
        { reservations: [...data.reservations, reservation(1040)] },
        ["#1040: more than one reservation"],
      ],
      [
        "a reservation of an order that does not exist",
        {
          reservations: data.reservations.map((r) =>
            r === reservation(1040) ? { ...r, orderNumber: 999 } : r,
          ),
        },
        ["reservation of #999: no such order"],
      ],
      [
        "two cancellation marks for one order",
        { marks: [mark, mark] },
        [
          "#1043: reserved after its cancellation mark",
          "#1043: more than one cancellation mark",
        ],
      ],
      [
        "a cancellation mark of an order that does not exist",
        { marks: [{ ...mark, orderId: id(NEW_ID) }] },
        [`cancellation mark of unknown order ${NEW_ID}`],
      ],
      [
        "a payment of an order that does not exist",
        {
          payments: [
            ...data.payments,
            { ...payment(1043), id: id(NEW_ID), orderId: id(NEW_ID) },
          ],
        },
        [`payment ${NEW_ID}: unknown order`],
      ],
      [
        "a payment with the number of another order",
        {
          payments: data.payments.map((p) =>
            p === payment(1043) ? { ...p, orderNumber: 1042 } : p,
          ),
        },
        ["#1043: the payment does not match the order"],
      ],
      [
        "an order paid by another method than its payment",
        {
          orders: data.orders.map((o) =>
            o.number === 1043 ? { ...o, paymentMethod: "CARD" as const } : o,
          ),
        },
        ["#1043: the payment does not match the order"],
      ],
      [
        "an e-mail of an order that does not exist",
        {
          notifications: [
            ...data.notifications,
            { ...data.notifications[0], id: id(NEW_ID), orderId: id(NEW_ID) },
          ],
        },
        [`e-mail ${NEW_ID}: unknown order`],
      ],
    ])("finds %s", (_, lists, problems) => {
      expect(checkInvariants(changed(lists))).toEqual(problems);
    });
  });

  // The areas answer one another through events, so for a moment they may
  // disagree. These moments are coherent: no invariant may refuse them.
  describe("the moments in between of the saga", () => {
    const rafael: UserActor = {
      kind: "USER",
      name: "Rafael Lima",
      profile: "ATTENDANT",
    };
    const ana = one(data.customers, (c) => c.name === "Ana Beatriz Souza");
    const justCreated = valueOrThrow(
      createOrder({
        id: id(NEW_ID),
        number: 1045,
        customer: ana,
        lines: [{ productId: product("LIM-001").id, quantity: 2 }],
        paymentMethod: "PIX",
        products: data.products,
        actor: rafael,
        at: REFERENCE_MOMENT,
      }),
    );
    const pix1043 = one(data.payments, (p) => p.orderNumber === 1043);
    const approved = valueOrThrow(
      receiveConfirmation(
        pix1043,
        { providerTransactionId: "txn-test", result: "APPROVED" },
        REFERENCE_MOMENT,
      ),
    );
    const cancelled = valueOrThrow(
      cancelByUser(order(1043), rafael, "Cliente desistiu", REFERENCE_MOMENT),
    );

    it.each<[string, Partial<PlatformData>]>([
      [
        "an order just created, before the stock reserves it",
        { orders: [...data.orders, justCreated] },
      ],
      [
        "a PIX paid, before the order hears of it",
        { payments: data.payments.map((p) => (p === pix1043 ? approved : p)) },
      ],
      [
        "an order cancelled, before the stock releases it",
        { orders: data.orders.map((o) => (o === order(1043) ? cancelled : o)) },
      ],
      [
        "an order paid, before its e-mail goes out",
        {
          notifications: data.notifications.filter(
            (n) => n.orderId !== order(1042).id,
          ),
        },
      ],
    ])("accepts %s", (_, lists) => {
      expect(checkInvariants(changed(lists))).toEqual([]);
    });
  });
});
