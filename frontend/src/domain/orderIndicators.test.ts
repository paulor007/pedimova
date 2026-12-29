import { describe, expect, it } from "vitest";

import { orderIndicators } from "./orderIndicators";

describe("the indicators of a group of orders (RF26)", () => {
  it("add up the orders, and the money of the paid ones only", () => {
    expect(
      orderIndicators([
        { status: "AWAITING_PAYMENT", totalCents: 1000 },
        { status: "PAID", totalCents: 100 },
        { status: "DELIVERED", totalCents: 101 },
        { status: "CANCELLED", totalCents: 9000 },
      ]),
    ).toEqual({
      createdOrders: 4,
      paidOrders: 2,
      paidCents: 201,
      averageTicketCents: 101,
      byStatus: [
        { status: "PENDING", orders: 0 },
        { status: "AWAITING_PAYMENT", orders: 1 },
        { status: "PAID", orders: 1 },
        { status: "PICKING", orders: 0 },
        { status: "SHIPPED", orders: 0 },
        { status: "DELIVERED", orders: 1 },
        { status: "CANCELLED", orders: 1 },
      ],
    });
  });

  it("have no average without a paid order: zero would be a price", () => {
    expect(
      orderIndicators([{ status: "PENDING", totalCents: 1000 }]),
    ).toMatchObject({ paidOrders: 0, paidCents: 0, averageTicketCents: null });
  });
});
