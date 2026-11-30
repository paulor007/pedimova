import { describe, expect, it, vi } from "vitest";

import type { UserActor } from "./common";
import type { Id, ProductId, StockMovementId } from "./ids";
import type {
  StockAdjustment,
  StockBalance,
  StockReservation,
} from "./inventory";
import {
  adjustStock,
  availableQuantity,
  deductReservation,
  releaseForCancellation,
  reserveStock,
  stockAlert,
  type AdjustInput,
  type CancellationInput,
  type ReserveInput,
} from "./inventoryRules";
import { valueOrThrow } from "./rule";

function id<Entity extends string>(uuid: string): Id<Entity> {
  return uuid as Id<Entity>;
}

const AT = "2026-10-19T14:18:00-03:00";

const bottle: ProductId = id("33333333-3333-4333-8333-333333333333");
const knives: ProductId = id("44444444-4444-4444-8444-444444444444");

function balance(
  productId: ProductId,
  physical: number,
  reserved: number,
): StockBalance {
  return { productId, physical, reserved, version: 1 };
}

/** Ids in sequence (…0001, …0002), so a test controls them. */
function counter(): () => StockMovementId {
  let next = 0;
  return () => {
    next += 1;
    return id(`00000000-0000-4000-8000-${String(next).padStart(12, "0")}`);
  };
}

// #1043 of the briefing: 2 bottles and 1 knife set.
const order1043 = {
  id: id<"Order">("1a2b3c4d-0000-4000-8000-000000001043"),
  number: 1043,
  items: [
    { productId: bottle, quantity: 2 },
    { productId: knives, quantity: 1 },
  ],
} as const;

const reserveInput: ReserveInput = {
  order: order1043,
  balances: [balance(bottle, 42, 0), balance(knives, 8, 1)],
  marks: [],
  reservation: null,
  at: AT,
  newMovementId: counter(),
};

const clerk: UserActor = {
  kind: "USER",
  name: "Joana Ribeiro",
  profile: "STOCK_CLERK",
};

describe("availableQuantity and stockAlert (RN06, T11)", () => {
  it.each([
    [8, 2, 8, 6, "BELOW_MINIMUM"],
    [0, 0, 3, 0, "OUT_OF_STOCK"],
    [42, 2, 10, 40, "NORMAL"],
    [10, 2, 8, 8, "NORMAL"],
  ] as const)(
    "physical %i, reserved %i, minimum %i: %i available, %s",
    (physical, reserved, minimum, available, alert) => {
      const b = balance(bottle, physical, reserved);
      expect(availableQuantity(b)).toBe(available);
      expect(stockAlert(b, minimum)).toBe(alert);
    },
  );
});

describe("reserveStock (RN07, RN08, RN25)", () => {
  it("reserves every item without touching the physical stock", () => {
    const { reservation, balances, movements } = valueOrThrow(
      reserveStock(reserveInput),
    );

    expect(reservation).toEqual({
      orderId: order1043.id,
      orderNumber: 1043,
      items: order1043.items,
      status: "ACTIVE",
      createdAt: AT,
      updatedAt: AT,
    });
    expect(balances).toEqual([
      { productId: bottle, physical: 42, reserved: 2, version: 2 },
      { productId: knives, physical: 8, reserved: 2, version: 2 },
    ]);
    expect(
      movements.map((m) => [m.kind, m.quantity, m.availableAfter]),
    ).toEqual([
      ["RESERVATION", 2, 40],
      ["RESERVATION", 1, 6],
    ]);
  });

  it("reserves nothing when one item is short (all or nothing)", () => {
    const short = {
      ...reserveInput,
      balances: [balance(bottle, 42, 0), balance(knives, 1, 1)],
    };

    expect(reserveStock(short)).toEqual({
      ok: false,
      refusal: "INSUFFICIENT_STOCK",
    });
  });

  it("takes no id when nothing changes", () => {
    const newMovementId = vi.fn(counter());
    const short = {
      ...reserveInput,
      balances: [balance(bottle, 42, 0), balance(knives, 1, 1)],
      newMovementId,
    };

    reserveStock(short);

    expect(newMovementId).not.toHaveBeenCalled();
  });

  it("stops on mistakes in the code: a missing balance or a repeated product", () => {
    expect(() =>
      reserveStock({ ...reserveInput, balances: [balance(bottle, 42, 0)] }),
    ).toThrow(`No stock balance for product ${knives}`);

    const repeated = {
      ...order1043,
      items: [order1043.items[0], order1043.items[0]],
    } as const;
    expect(() => reserveStock({ ...reserveInput, order: repeated })).toThrow(
      "Order 1043 repeats a product",
    );
  });

  it("keeps only the stock fields of a whole order", () => {
    const fullItems = [
      { ...order1043.items[0], sku: "COZ-003", unitPriceCents: 6990 },
      { ...order1043.items[1], sku: "COZ-001", unitPriceCents: 14900 },
    ] as const;
    const { reservation } = valueOrThrow(
      reserveStock({
        ...reserveInput,
        order: { ...order1043, items: fullItems },
      }),
    );

    expect(reservation.items).toEqual(order1043.items);
  });

  it("never reserves an order cancelled before (RN25)", () => {
    const marked = {
      ...reserveInput,
      marks: [{ orderId: order1043.id, markedAt: AT }],
    };
    expect(reserveStock(marked)).toEqual({
      ok: false,
      refusal: "CANCELLED_BEFORE",
    });
  });

  it("does not reserve twice for a repeated event (RN24)", () => {
    const { reservation } = valueOrThrow(reserveStock(reserveInput));
    expect(reserveStock({ ...reserveInput, reservation })).toEqual({
      ok: false,
      refusal: "ALREADY_DONE",
    });
  });
});

describe("ending a reservation (RN08, RN25)", () => {
  const reserved = valueOrThrow(reserveStock(reserveInput));
  const cancellation: CancellationInput = {
    orderId: order1043.id,
    reservation: reserved.reservation,
    marks: [],
    balances: reserved.balances,
    at: AT,
    newMovementId: counter(),
  };

  it("deducts on shipping: physical and reserved go down, available stays", () => {
    const { reservation, balances, movements } = valueOrThrow(
      deductReservation(reserved.reservation, reserved.balances, AT, counter()),
    );

    expect(reservation.status).toBe("DEDUCTED");
    expect(balances.map((b) => [b.physical, b.reserved])).toEqual([
      [40, 0],
      [7, 1],
    ]);
    expect(balances.map(availableQuantity)).toEqual(
      reserved.balances.map(availableQuantity),
    );
    expect(movements.map((m) => m.kind)).toEqual(["DEDUCTION", "DEDUCTION"]);
  });

  it("releases on cancellation, back to the balances before the order", () => {
    const result = valueOrThrow(releaseForCancellation(cancellation));

    expect(result.kind).toBe("RELEASED");
    if (result.kind === "RELEASED") {
      expect(result.reservation.status).toBe("RELEASED");
      expect(result.balances.map((b) => [b.physical, b.reserved])).toEqual(
        reserveInput.balances.map((b) => [b.physical, b.reserved]),
      );
    }
  });

  it("marks an order cancelled before its reservation, once (RN24, RN25)", () => {
    const early = { ...cancellation, reservation: null };
    const mark = { orderId: order1043.id, markedAt: AT };

    expect(releaseForCancellation(early)).toEqual({
      ok: true,
      value: { kind: "MARKED", mark },
    });
    expect(releaseForCancellation({ ...early, marks: [mark] })).toEqual({
      ok: false,
      refusal: "ALREADY_DONE",
    });
  });

  it("ends each reservation only once (RN25)", () => {
    const deducted = valueOrThrow(
      deductReservation(reserved.reservation, reserved.balances, AT, counter()),
    );
    const released: StockReservation = {
      ...reserved.reservation,
      status: "RELEASED",
    };
    const twice = { ok: false, refusal: "ALREADY_DONE" };

    expect(
      deductReservation(deducted.reservation, deducted.balances, AT, counter()),
    ).toEqual(twice);
    expect(
      releaseForCancellation({
        ...cancellation,
        reservation: deducted.reservation,
      }),
    ).toEqual(twice);
    expect(
      releaseForCancellation({ ...cancellation, reservation: released }),
    ).toEqual(twice);
  });
});

describe("adjustStock (RF09, RN09)", () => {
  const entry: StockAdjustment = { type: "ENTRY", direction: "IN" };
  const loss: StockAdjustment = { type: "LOSS", direction: "OUT" };
  const input: AdjustInput = {
    balance: balance(knives, 8, 2),
    adjustment: entry,
    quantity: 24,
    reason: "  Reposição do fornecedor  ",
    actor: clerk,
    at: AT,
    newMovementId: counter(),
  };

  it("adds to the physical stock and records why", () => {
    const { balance: after, movement } = valueOrThrow(adjustStock(input));

    expect(after).toEqual({
      productId: knives,
      physical: 32,
      reserved: 2,
      version: 2,
    });
    expect(movement).toMatchObject({
      kind: "ADJUSTMENT",
      quantity: 24,
      availableAfter: 30,
      reason: "Reposição do fornecedor",
      actor: clerk,
    });
  });

  it("takes out up to the available quantity, never what orders hold", () => {
    expect(
      valueOrThrow(adjustStock({ ...input, adjustment: loss, quantity: 6 }))
        .balance.physical,
    ).toBe(2);
    expect(adjustStock({ ...input, adjustment: loss, quantity: 7 })).toEqual({
      ok: false,
      refusal: "NEGATIVE_AVAILABLE",
    });
  });

  it.each([
    ["IN", 10],
    ["OUT", 6],
  ] as const)("corrects a count in direction %s", (direction, physical) => {
    const counted = valueOrThrow(
      adjustStock({
        ...input,
        adjustment: { type: "COUNT_CORRECTION", direction },
        quantity: 2,
      }),
    );
    expect(counted.balance.physical).toBe(physical);
    expect(counted.movement).toMatchObject({
      adjustment: { type: "COUNT_CORRECTION", direction },
    });
  });

  it.each([
    ["NOT_ALLOWED", { actor: { ...clerk, profile: "ATTENDANT" } }],
    ["INVALID_QUANTITY", { quantity: 0 }],
    ["INVALID_QUANTITY", { quantity: 2.5 }],
    ["REASON_REQUIRED", { reason: "   " }],
  ] as const)("refuses with %s", (refusal, change) => {
    expect(adjustStock({ ...input, ...change })).toEqual({
      ok: false,
      refusal,
    });
  });
});
