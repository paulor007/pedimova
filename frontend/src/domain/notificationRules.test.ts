import { describe, expect, it } from "vitest";

import type { Id } from "./ids";
import type { Notification } from "./notification";
import {
  firstSend,
  MAX_SEND_ATTEMPTS,
  NOTIFICATION_FOR_STATUS,
  retrySend,
  type NotifiedOrder,
} from "./notificationRules";
import type { OrderStatus } from "./orderStatus";
import { valueOrThrow } from "./rule";

function id<Entity extends string>(uuid: string): Id<Entity> {
  return uuid as Id<Entity>;
}

// #1039 of the briefing: shipped on 18/10, and the e-mail kept failing.
const AT = "2026-10-18T16:05:00-03:00";
const NOTIFICATION_ID = id<"Notification">(
  "4e2f1a0b-9c8d-4e7f-8a6b-5c4d3e2f1a0b",
);

function order1039(status: OrderStatus): NotifiedOrder {
  return {
    id: id("1a2b3c4d-0000-4000-8000-000000001039"),
    status,
    customer: {
      id: id("8b2d4f6a-3c5e-4a7b-9d1f-2b4d6f8a0c3e"),
      name: "Cantina Bela Vista Ltda",
      email: "financeiro.belavista@exemplo.com.br",
    },
  };
}

function shippedEmail(delivered: boolean): Notification {
  return valueOrThrow(
    firstSend(NOTIFICATION_ID, order1039("SHIPPED"), delivered, AT),
  );
}

/** Minutes after AT, to write the times of the attempts. */
function minutesLater(minutes: number): string {
  return `2026-10-18T16:${String(5 + minutes).padStart(2, "0")}:00-03:00`;
}

describe("NOTIFICATION_FOR_STATUS (RF24)", () => {
  it("sends each e-mail only when the customer needs to know", () => {
    expect(NOTIFICATION_FOR_STATUS).toEqual({
      PENDING: null,
      AWAITING_PAYMENT: null,
      PAID: "ORDER_PAID",
      PICKING: null,
      SHIPPED: "ORDER_SHIPPED",
      DELIVERED: "ORDER_DELIVERED",
      CANCELLED: "ORDER_CANCELLED",
    });
  });
});

describe("firstSend (RF24, RN18)", () => {
  it("records the e-mail of the status, to the customer's address", () => {
    expect(shippedEmail(true)).toEqual({
      id: NOTIFICATION_ID,
      orderId: order1039("SHIPPED").id,
      kind: "ORDER_SHIPPED",
      recipient: "financeiro.belavista@exemplo.com.br",
      status: "SENT",
      attempts: 1,
      createdAt: AT,
      updatedAt: AT,
    });
  });

  it("leaves a failed e-mail for a new attempt", () => {
    expect(shippedEmail(false)).toMatchObject({
      status: "RETRYING",
      attempts: 1,
    });
  });

  it.each(["PENDING", "AWAITING_PAYMENT", "PICKING"] as const)(
    "sends nothing for an order %s",
    (status) => {
      expect(firstSend(NOTIFICATION_ID, order1039(status), true, AT)).toEqual({
        ok: false,
        refusal: "NOTHING_TO_SEND",
      });
    },
  );
});

describe("retrySend (RN18)", () => {
  it("gives the e-mail up after the fifth failure, as #1039 in the briefing", () => {
    let email = shippedEmail(false);
    for (const minutes of [1, 2, 4, 7]) {
      email = valueOrThrow(retrySend(email, false, minutesLater(minutes)));
    }

    expect(email).toMatchObject({
      status: "FAILED",
      attempts: MAX_SEND_ATTEMPTS,
      createdAt: AT,
      updatedAt: "2026-10-18T16:12:00-03:00",
    });
  });

  it("keeps trying until the last attempt", () => {
    let email = shippedEmail(false);
    for (const minutes of [1, 2, 4]) {
      email = valueOrThrow(retrySend(email, false, minutesLater(minutes)));
    }

    expect(email).toMatchObject({ status: "RETRYING", attempts: 4 });
  });

  it("accepts the e-mail that works on the last attempt", () => {
    let email = shippedEmail(false);
    for (const minutes of [1, 2, 4]) {
      email = valueOrThrow(retrySend(email, false, minutesLater(minutes)));
    }
    const sent = valueOrThrow(retrySend(email, true, minutesLater(7)));

    // Delivered on the fifth try: nothing goes to the DLQ.
    expect(sent).toMatchObject({ status: "SENT", attempts: MAX_SEND_ATTEMPTS });
  });

  it("stops when an attempt works", () => {
    const sent = valueOrThrow(
      retrySend(shippedEmail(false), true, minutesLater(1)),
    );

    expect(sent).toMatchObject({ status: "SENT", attempts: 2 });
  });

  it("does nothing more with a sent or given-up e-mail", () => {
    let failed = shippedEmail(false);
    for (const minutes of [1, 2, 4, 7]) {
      failed = valueOrThrow(retrySend(failed, false, minutesLater(minutes)));
    }

    for (const email of [shippedEmail(true), failed]) {
      expect(retrySend(email, true, minutesLater(9))).toEqual({
        ok: false,
        refusal: "ALREADY_DONE",
      });
    }
  });
});
