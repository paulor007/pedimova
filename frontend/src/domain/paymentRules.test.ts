import { describe, expect, it } from "vitest";

import type { Id } from "./ids";
import type { Payment, PaymentMethod } from "./payment";
import {
  cancellationReasonFor,
  cancelPayment,
  expirePix,
  giveUpOnProvider,
  providerDeadline,
  receiveConfirmation,
  recordCardAnswer,
  recordPixCharge,
  recordProviderFailure,
  requestPayment,
  shortPaymentId,
  type ConfirmationInput,
  type ProviderPayment,
  type RequestInput,
} from "./paymentRules";
import type { PaymentStatus } from "./paymentStatus";
import { valueOrThrow, type RuleResult } from "./rule";

function id<Entity extends string>(uuid: string): Id<Entity> {
  return uuid as Id<Entity>;
}

// #1043 of the briefing: PIX of R$ 328,80, charged at 14:18.
const AT = "2026-10-19T14:18:00-03:00";
const EXPIRES = "2026-10-19T14:33:00-03:00";
const LATER = "2026-10-19T14:40:00-03:00";

function requestFor(method: PaymentMethod): RequestInput {
  return {
    id: id("a1d74300-1a2b-4c3d-8e4f-5a6b7c8d9e0f"),
    request: {
      orderId: id("1a2b3c4d-0000-4000-8000-000000001043"),
      orderNumber: 1043,
      amountCents: 32880,
      method,
    },
    existing: null,
    at: AT,
  };
}

const paid: ConfirmationInput = {
  providerTransactionId: "txn_0043",
  result: "APPROVED",
};
const paidAtProvider: ProviderPayment = { providerTransactionId: "txn_0043" };

type CardStatus = Exclude<PaymentStatus, "AWAITING_PAYMENT" | "EXPIRED">;

/** The #1043 PIX moved, through the rules themselves, to the status asked. */
function pixIn(status: PaymentStatus): Payment {
  const waiting = valueOrThrow(requestPayment(requestFor("PIX")));
  const charged = () =>
    valueOrThrow(
      recordPixCharge(
        waiting,
        { providerChargeId: "pix_0043", pixCode: "000201exemplo1043" },
        180,
        AT,
      ),
    );
  const steps: Record<PaymentStatus, () => Payment> = {
    AWAITING_PROVIDER: () => waiting,
    AWAITING_PAYMENT: charged,
    APPROVED: () => valueOrThrow(receiveConfirmation(charged(), paid, AT)),
    DECLINED: () =>
      valueOrThrow(
        receiveConfirmation(charged(), { ...paid, result: "DECLINED" }, AT),
      ),
    EXPIRED: () => valueOrThrow(expirePix(charged(), null, EXPIRES)),
    CANCELLED: () => valueOrThrow(cancelPayment(charged(), null, AT)),
    REFUNDED: () => valueOrThrow(cancelPayment(steps.APPROVED(), null, LATER)),
  };
  return steps[status]();
}

/** The same for a card, which never waits for payment or expires. */
function cardIn(status: CardStatus): Payment {
  const waiting = valueOrThrow(requestPayment(requestFor("CARD")));
  const approved = () =>
    valueOrThrow(
      recordCardAnswer(
        waiting,
        {
          approved: true,
          providerChargeId: "card_0043",
          cardLastDigits: "1111",
        },
        240,
        AT,
      ),
    );
  const steps: Record<CardStatus, () => Payment> = {
    AWAITING_PROVIDER: () => waiting,
    APPROVED: approved,
    DECLINED: () =>
      valueOrThrow(recordCardAnswer(waiting, { approved: false }, 240, AT)),
    CANCELLED: () => valueOrThrow(cancelPayment(waiting, null, AT)),
    REFUNDED: () => valueOrThrow(cancelPayment(approved(), null, LATER)),
  };
  return steps[status]();
}

describe("shortPaymentId and providerDeadline", () => {
  it("shows the first characters of the id (T12, T13)", () => {
    expect(shortPaymentId(id("b5e08c7d-1a2b-4c3d-8e4f-5a6b7c8d9e0f"))).toBe(
      "pay_b5e08c",
    );
  });

  it("gives the provider 10 minutes from the request (RN20)", () => {
    expect(providerDeadline(pixIn("AWAITING_PROVIDER"))).toBe(
      "2026-10-19T14:28:00-03:00",
    );
  });
});

describe("requestPayment (RN19)", () => {
  it("records the payment before the provider is called, with no charge", () => {
    expect(pixIn("AWAITING_PROVIDER")).toEqual({
      id: requestFor("PIX").id,
      orderId: requestFor("PIX").request.orderId,
      orderNumber: 1043,
      amountCents: 32880,
      method: "PIX",
      status: "AWAITING_PROVIDER",
      charge: null,
      nextAttemptAt: AT,
      attempts: [],
      confirmations: [],
      createdAt: AT,
      updatedAt: AT,
    });
  });

  it("creates nothing for an order that already has a payment", () => {
    const existing = pixIn("AWAITING_PROVIDER");
    expect(requestPayment({ ...requestFor("PIX"), existing })).toEqual({
      ok: false,
      refusal: "ALREADY_DONE",
    });
  });
});

describe("answers of the provider (RF18, RF19, RN11, RN20)", () => {
  it("starts the 15 minutes of a PIX when the charge is created (RN10)", () => {
    const charged = pixIn("AWAITING_PAYMENT");

    expect(charged).toMatchObject({
      status: "AWAITING_PAYMENT",
      charge: { providerChargeId: "pix_0043", expiresAt: EXPIRES },
      attempts: [{ at: AT, outcome: "CREATED", responseTimeMs: 180 }],
    });
    // The time of the next attempt belongs to the previous situation only.
    expect(charged).not.toHaveProperty("nextAttemptAt");
  });

  it("counts the 15 minutes from the charge, not from the request (RN10)", () => {
    // The provider failed once, and the charge came three minutes late.
    const failed = valueOrThrow(
      recordProviderFailure(
        pixIn("AWAITING_PROVIDER"),
        "TIMED_OUT",
        "2026-10-19T14:21:00-03:00",
        "2026-10-19T14:18:05-03:00",
      ),
    );
    const charged = valueOrThrow(
      recordPixCharge(
        failed,
        { providerChargeId: "pix_0043", pixCode: "000201exemplo1043" },
        180,
        "2026-10-19T14:21:00-03:00",
      ),
    );

    expect(charged).toMatchObject({
      charge: { expiresAt: "2026-10-19T14:36:00-03:00" },
    });
    // The customer keeps the whole 15 minutes to pay.
    expect(expirePix(charged, null, EXPIRES)).toEqual({
      ok: false,
      refusal: "NOT_YET",
    });
  });

  it("approves or declines a card at once", () => {
    expect(cardIn("APPROVED")).toMatchObject({
      status: "APPROVED",
      charge: { providerChargeId: "card_0043", cardLastDigits: "1111" },
      attempts: [{ outcome: "APPROVED", responseTimeMs: 240 }],
    });
    expect(cardIn("DECLINED")).toMatchObject({
      status: "DECLINED",
      charge: null,
      declineReason: "REFUSED",
      attempts: [{ outcome: "DECLINED" }],
    });
    expect(cardIn("APPROVED")).not.toHaveProperty("nextAttemptAt");
  });

  it("keeps waiting while the provider fails, as pay_b5e08c in the briefing", () => {
    // #1044: a card of R$ 219,90 requested at 14:26:05.
    let payment = valueOrThrow(
      requestPayment({
        id: id("b5e08c7d-1a2b-4c3d-8e4f-5a6b7c8d9e0f"),
        request: {
          orderId: id("1a2b3c4d-0000-4000-8000-000000001044"),
          orderNumber: 1044,
          amountCents: 21990,
          method: "CARD",
        },
        existing: null,
        at: "2026-10-19T14:26:05-03:00",
      }),
    );
    for (const at of ["14:26:05", "14:26:08", "14:26:11"]) {
      payment = valueOrThrow(
        recordProviderFailure(
          payment,
          "TIMED_OUT",
          null,
          `2026-10-19T${at}-03:00`,
        ),
      );
    }
    // After three failures in a row the next attempt waits (RN20).
    payment = valueOrThrow(
      recordProviderFailure(
        payment,
        "NOT_SENT",
        "2026-10-19T14:31:00-03:00",
        "2026-10-19T14:26:35-03:00",
      ),
    );

    expect(payment).toMatchObject({
      status: "AWAITING_PROVIDER",
      charge: null,
      nextAttemptAt: "2026-10-19T14:31:00-03:00",
      updatedAt: "2026-10-19T14:26:35-03:00",
    });
    expect(providerDeadline(payment)).toBe("2026-10-19T14:36:05-03:00");
    expect(payment.attempts.map((a) => a.outcome)).toEqual([
      "TIMED_OUT",
      "TIMED_OUT",
      "TIMED_OUT",
      "NOT_SENT",
    ]);
  });

  it("gives up only when the deadline comes (RN20)", () => {
    const waiting = cardIn("AWAITING_PROVIDER");

    expect(giveUpOnProvider(waiting, "2026-10-19T14:27:59-03:00")).toEqual({
      ok: false,
      refusal: "NOT_YET",
    });
    const declined = valueOrThrow(
      giveUpOnProvider(waiting, "2026-10-19T14:28:00-03:00"),
    );
    expect(declined).toMatchObject({
      status: "DECLINED",
      charge: null,
      declineReason: "PROVIDER_UNAVAILABLE",
    });
    expect(declined).not.toHaveProperty("nextAttemptAt");
  });
});

describe("receiveConfirmation (RF20, RN13, RN22)", () => {
  it("approves a PIX waiting for payment", () => {
    expect(pixIn("APPROVED")).toMatchObject({
      status: "APPROVED",
      updatedAt: AT,
      confirmations: [
        { providerTransactionId: "txn_0043", outcome: "PROCESSED" },
      ],
    });
  });

  it("records a repeated confirmation and changes nothing else (RN13)", () => {
    const approved = pixIn("APPROVED");
    const again = valueOrThrow(receiveConfirmation(approved, paid, LATER));

    expect(again).toEqual({
      ...approved,
      confirmations: [
        ...approved.confirmations,
        {
          ...approved.confirmations[0],
          receivedAt: LATER,
          outcome: "DUPLICATE_IGNORED",
        },
      ],
      updatedAt: LATER,
    });
  });

  it("declines a PIX the customer refused (RF31)", () => {
    expect(pixIn("DECLINED")).toMatchObject({
      status: "DECLINED",
      charge: { providerChargeId: "pix_0043" },
      declineReason: "REFUSED",
    });
  });

  it.each(["EXPIRED", "CANCELLED"] as const)(
    "refunds a payment received after the charge was %s (RN22)",
    (status) => {
      const refunded = valueOrThrow(
        receiveConfirmation(pixIn(status), paid, LATER),
      );

      expect(refunded).toMatchObject({
        status: "REFUNDED",
        refund: { at: LATER, late: true },
      });
      expect(refunded.confirmations.at(-1)?.outcome).toBe("LATE_REFUNDED");
    },
  );
});

describe("expirePix (RF21, RN10, RN21)", () => {
  const charged = pixIn("AWAITING_PAYMENT");

  it("waits until the deadline", () => {
    expect(expirePix(charged, null, "2026-10-19T14:32:59-03:00")).toEqual({
      ok: false,
      refusal: "NOT_YET",
    });
  });

  it("expires an unpaid charge at the deadline", () => {
    expect(valueOrThrow(expirePix(charged, null, EXPIRES)).status).toBe(
      "EXPIRED",
    );
  });

  it("approves a charge paid at the last second (RN21)", () => {
    const approved = valueOrThrow(expirePix(charged, paidAtProvider, EXPIRES));

    expect(approved.status).toBe("APPROVED");
    // The webhook that arrives later is then a duplicate (RN13).
    const webhook = valueOrThrow(receiveConfirmation(approved, paid, LATER));
    expect(webhook.confirmations.map((c) => c.outcome)).toEqual([
      "PROCESSED",
      "DUPLICATE_IGNORED",
    ]);
  });
});

describe("cancelPayment (RF22, RN15, RN21, RN25)", () => {
  it.each([
    ["PIX", "AWAITING_PROVIDER", null, "CANCELLED", null],
    ["CARD", "AWAITING_PROVIDER", null, "CANCELLED", null],
    ["PIX", "AWAITING_PAYMENT", null, "CANCELLED", null],
    ["PIX", "AWAITING_PAYMENT", paidAtProvider, "REFUNDED", true],
    ["PIX", "APPROVED", null, "REFUNDED", false],
    ["CARD", "APPROVED", null, "REFUNDED", false],
  ] as const)(
    "%s %s (paid at the provider: %o) becomes %s",
    (method, status, alreadyPaid, expected, late) => {
      const payment = method === "PIX" ? pixIn(status) : cardIn(status);
      const result = valueOrThrow(cancelPayment(payment, alreadyPaid, LATER));

      expect(result.status).toBe(expected);
      if (late === null) {
        expect(result).not.toHaveProperty("refund");
      } else {
        expect(result).toMatchObject({ refund: { at: LATER, late } });
      }
    },
  );

  it.each(["EXPIRED", "DECLINED", "CANCELLED", "REFUNDED"] as const)(
    "leaves a %s payment as it is: refunded once at most (RN25)",
    (status) => {
      expect(cancelPayment(pixIn(status), paidAtProvider, LATER)).toEqual({
        ok: false,
        refusal: "ALREADY_DONE",
      });
    },
  );
});

describe("cancellationReasonFor (RN10, RN11, RN20)", () => {
  it.each([
    ["an expired PIX", pixIn("EXPIRED"), "PAYMENT_EXPIRED"],
    ["a refused PIX", pixIn("DECLINED"), "PAYMENT_DECLINED"],
    ["a refused card", cardIn("DECLINED"), "PAYMENT_DECLINED"],
    [
      "a charge never created",
      valueOrThrow(giveUpOnProvider(pixIn("AWAITING_PROVIDER"), LATER)),
      "PROVIDER_UNAVAILABLE",
    ],
  ] as const)("cancels the order of %s", (_, payment, reason) => {
    expect(cancellationReasonFor(payment)).toBe(reason);
  });

  it.each([
    "AWAITING_PROVIDER",
    "AWAITING_PAYMENT",
    "APPROVED",
    "CANCELLED",
    "REFUNDED",
  ] as const)("asks nothing of the order for a %s payment", (status) => {
    expect(cancellationReasonFor(pixIn(status))).toBeNull();
  });
});

// Records keyed by status make the compiler list every status, and only them.
const PIX_STATUSES: Record<PaymentStatus, true> = {
  AWAITING_PROVIDER: true,
  AWAITING_PAYMENT: true,
  APPROVED: true,
  DECLINED: true,
  EXPIRED: true,
  CANCELLED: true,
  REFUNDED: true,
};

const CARD_STATUSES: Record<CardStatus, true> = {
  AWAITING_PROVIDER: true,
  APPROVED: true,
  DECLINED: true,
  CANCELLED: true,
  REFUNDED: true,
};

/*
 * Every change each rule accepts, written by hand from the specification.
 * The test below tries every rule from every situation and compares: a line
 * that appears or disappears means a rule changed what it accepts.
 */
const EXPECTED_MOVES = [
  "recordPixCharge: PIX AWAITING_PROVIDER → AWAITING_PAYMENT",
  "recordCardAnswer(refused): CARD AWAITING_PROVIDER → DECLINED",
  "recordCardAnswer(approved): CARD AWAITING_PROVIDER → APPROVED",
  "recordProviderFailure: PIX AWAITING_PROVIDER → AWAITING_PROVIDER",
  "recordProviderFailure: CARD AWAITING_PROVIDER → AWAITING_PROVIDER",
  "giveUpOnProvider: PIX AWAITING_PROVIDER → DECLINED",
  "giveUpOnProvider: CARD AWAITING_PROVIDER → DECLINED",
  "receiveConfirmation(paid): PIX AWAITING_PAYMENT → APPROVED",
  "receiveConfirmation(paid): PIX APPROVED → APPROVED",
  "receiveConfirmation(paid): PIX DECLINED → DECLINED",
  "receiveConfirmation(paid): PIX EXPIRED → REFUNDED",
  "receiveConfirmation(paid): PIX CANCELLED → REFUNDED",
  "receiveConfirmation(paid): PIX REFUNDED → REFUNDED",
  "receiveConfirmation(refused): PIX AWAITING_PAYMENT → DECLINED",
  "receiveConfirmation(refused): PIX APPROVED → APPROVED",
  "receiveConfirmation(refused): PIX DECLINED → DECLINED",
  "receiveConfirmation(refused): PIX REFUNDED → REFUNDED",
  "receiveConfirmation(another id): PIX AWAITING_PAYMENT → APPROVED",
  "receiveConfirmation(another id): PIX EXPIRED → REFUNDED",
  "receiveConfirmation(another id): PIX CANCELLED → REFUNDED",
  "expirePix(unpaid): PIX AWAITING_PAYMENT → EXPIRED",
  "expirePix(paid): PIX AWAITING_PAYMENT → APPROVED",
  "cancelPayment(unpaid): PIX AWAITING_PROVIDER → CANCELLED",
  "cancelPayment(unpaid): PIX AWAITING_PAYMENT → CANCELLED",
  "cancelPayment(unpaid): PIX APPROVED → REFUNDED",
  "cancelPayment(unpaid): CARD AWAITING_PROVIDER → CANCELLED",
  "cancelPayment(unpaid): CARD APPROVED → REFUNDED",
  "cancelPayment(paid): PIX AWAITING_PROVIDER → CANCELLED",
  "cancelPayment(paid): PIX AWAITING_PAYMENT → REFUNDED",
  "cancelPayment(paid): PIX APPROVED → REFUNDED",
  "cancelPayment(paid): CARD AWAITING_PROVIDER → CANCELLED",
  "cancelPayment(paid): CARD APPROVED → REFUNDED",
];

describe("every rule from every situation", () => {
  // After every deadline, so time never holds a move back.
  const LAST = "2026-10-19T15:00:00-03:00";

  // "paid" and "refused" reuse the transaction of the fixtures (txn_0043).
  const tries: Record<
    string,
    (payment: Payment) => RuleResult<Payment, string>
  > = {
    recordPixCharge: (p) =>
      recordPixCharge(p, { providerChargeId: "pix_9", pixCode: "9" }, 1, LAST),
    "recordCardAnswer(refused)": (p) =>
      recordCardAnswer(p, { approved: false }, 1, LAST),
    "recordCardAnswer(approved)": (p) =>
      recordCardAnswer(
        p,
        { approved: true, providerChargeId: "card_9", cardLastDigits: "9999" },
        1,
        LAST,
      ),
    recordProviderFailure: (p) =>
      recordProviderFailure(p, "TIMED_OUT", null, LAST),
    giveUpOnProvider: (p) => giveUpOnProvider(p, LAST),
    "receiveConfirmation(paid)": (p) => receiveConfirmation(p, paid, LAST),
    "receiveConfirmation(refused)": (p) =>
      receiveConfirmation(p, { ...paid, result: "DECLINED" }, LAST),
    "receiveConfirmation(another id)": (p) =>
      receiveConfirmation(p, { ...paid, providerTransactionId: "txn_9" }, LAST),
    "expirePix(unpaid)": (p) => expirePix(p, null, LAST),
    "expirePix(paid)": (p) => expirePix(p, paidAtProvider, LAST),
    "cancelPayment(unpaid)": (p) => cancelPayment(p, null, LAST),
    "cancelPayment(paid)": (p) => cancelPayment(p, paidAtProvider, LAST),
  };

  const situations = [
    ...(Object.keys(PIX_STATUSES) as PaymentStatus[]).map(pixIn),
    ...(Object.keys(CARD_STATUSES) as CardStatus[]).map(cardIn),
  ];

  /** Every change some rule accepted, with what it started from. */
  function acceptedChanges() {
    return situations.flatMap((payment) =>
      Object.entries(tries).flatMap(([name, attempt]) => {
        const result = attempt(payment);
        return result.ok ? [{ name, payment, changed: result.value }] : [];
      }),
    );
  }

  it("accepts exactly the moves of the specification", () => {
    const moves = acceptedChanges().map(
      ({ name, payment, changed }) =>
        `${name}: ${payment.method} ${payment.status} → ${changed.status}`,
    );

    expect(moves.sort()).toEqual([...EXPECTED_MOVES].sort());
  });

  it("keeps who the payment is and only adds to its history", () => {
    for (const { payment, changed } of acceptedChanges()) {
      expect(changed).toMatchObject({
        id: payment.id,
        method: payment.method,
        orderId: payment.orderId,
        orderNumber: payment.orderNumber,
        amountCents: payment.amountCents,
        createdAt: payment.createdAt,
        updatedAt: LAST,
      });
      expect(changed.attempts.slice(0, payment.attempts.length)).toEqual(
        payment.attempts,
      );
      expect(
        changed.confirmations.slice(0, payment.confirmations.length),
      ).toEqual(payment.confirmations);
    }
  });
});
