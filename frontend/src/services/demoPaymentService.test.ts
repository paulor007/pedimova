import { describe, expect, it } from "vitest";

import { DEMO_SEED, REFERENCE_MOMENT } from "../demo/scenario";
import type { PaymentId } from "../domain/ids";
import { createPlatformStore } from "../storage/platformStore";
import { memoryRecordStorage } from "../storage/recordStorage";
import type { PaymentQuery, PaymentSummary } from "./paymentService";
import { demoServices } from "./platformServices";

/** The payments of the briefing (section 11), at 14:30. */
function setup() {
  const store = createPlatformStore({
    storage: memoryRecordStorage(),
    now: () => REFERENCE_MOMENT,
    seed: DEMO_SEED,
    report: () => undefined,
  });
  return demoServices(store, { latencyMs: 0, isDown: () => false }).payments;
}

const orders = (rows: readonly PaymentSummary[]) =>
  rows.map((r) => r.orderNumber);

/** The id of the payment of an order, through the contract. */
async function paymentOf(orderNumber: number): Promise<PaymentId> {
  const page = await setup().list({});
  const found = page.items.find((r) => r.orderNumber === orderNumber);
  if (found === undefined) {
    throw new Error("The scenario changed: a payment the test uses is missing");
  }
  return found.id;
}

describe("the payment list (RF23)", () => {
  it("lists every payment, newest first", async () => {
    const page = await setup().list({});

    expect(orders(page.items)).toEqual([
      1044, 1043, 1042, 1041, 1040, 1039, 1038, 1037, 1036,
    ]);
  });

  it("shows of each payment what the list needs (T12)", async () => {
    const page = await setup().list({ statuses: ["REFUNDED"] });

    expect(page.items).toEqual([
      {
        id: expect.any(String),
        shortId: "pay_7d58a2",
        orderNumber: 1040,
        method: "CARD",
        amountCents: 65800,
        status: "REFUNDED",
        labSession: null,
        expiresAt: null,
        createdAt: "2026-10-17T15:05:00-03:00",
        updatedAt: "2026-10-18T09:30:00-03:00",
      },
    ]);
  });

  // Each line: a filter, and the payments the briefing says pass it.
  it.each<[string, PaymentQuery, number[]]>([
    ["one situation", { statuses: ["APPROVED"] }, [1042, 1041, 1039, 1038]],
    ["a way of paying", { methods: ["CARD"] }, [1044, 1042, 1040, 1039, 1037]],
    [
      "today, from 0h",
      { createdFrom: "2026-10-19T00:00:00-03:00" },
      [1044, 1043, 1042],
    ],
    [
      // #1040 was created on 17/10 and refunded on 18/10: creation counts.
      "the day of creation, not of the last change",
      {
        createdFrom: "2026-10-17T00:00:00-03:00",
        createdBefore: "2026-10-18T00:00:00-03:00",
      },
      [1040],
    ],
    [
      "a situation and a way of paying",
      { statuses: ["APPROVED"], methods: ["PIX"] },
      [1041, 1038],
    ],
  ])("filters by %s", async (_, query, expected) => {
    expect(orders((await setup().list(query)).items)).toEqual(expected);
  });

  it("sorts by amount, smallest first", async () => {
    const page = await setup().list({ sortColumn: "amount", direction: "asc" });

    expect(orders(page.items)).toEqual([
      1036, 1044, 1041, 1043, 1039, 1038, 1037, 1040, 1042,
    ]);
  });
});

describe("the PIX that wait to be paid", () => {
  it("come by their deadline, what never expires last", async () => {
    const waiting = await setup().list({
      statuses: ["AWAITING_PAYMENT"],
      sortColumn: "expiresAt",
      direction: "asc",
    });
    expect(waiting.items.map((r) => [r.orderNumber, r.expiresAt])).toEqual([
      [1043, "2026-10-19T14:33:00-03:00"],
    ]);

    const all = await setup().list({
      sortColumn: "expiresAt",
      direction: "asc",
    });
    expect(all.items.at(-1)?.method).toBe("CARD");
  });
});

describe("the detail of a payment (T13)", () => {
  it("shows the confirmations, the duplicate one included", async () => {
    const payment = await setup().get(await paymentOf(1041));

    expect(payment?.confirmations.map((c) => c.outcome)).toEqual([
      "PROCESSED",
      "DUPLICATE_IGNORED",
    ]);
  });

  it("shows each attempt with the provider", async () => {
    const payment = await setup().get(await paymentOf(1044));

    expect(payment?.attempts.map((a) => a.outcome)).toEqual([
      "TIMED_OUT",
      "TIMED_OUT",
      "TIMED_OUT",
      "NOT_SENT",
    ]);
  });

  it("is found by its order too (T06), with all it has", async () => {
    const payments = setup();
    const refunded = await payments.ofOrder(1040);

    expect(refunded).toMatchObject({
      shortId: "pay_7d58a2",
      status: "REFUNDED",
      amountCents: 65800,
      charge: { pixCode: null, expiresAt: null },
      declineReason: null,
      refund: { late: false },
    });
    expect(refunded).toEqual(await payments.get(refunded!.id));
    expect(await payments.ofOrder(999)).toBeNull();
  });

  it("answers null for an id no payment has", async () => {
    const unknown = "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f" as PaymentId;

    expect(await setup().get(unknown)).toBeNull();
  });
});
