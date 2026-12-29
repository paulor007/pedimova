import { describe, expect, it } from "vitest";

import type { PaymentId } from "../domain/ids";
import { fakeApi, fakeLabKey, problem, type FakeAnswer } from "./fakeApi";
import { httpPaymentService } from "./httpPaymentService";
import type { PaymentModel, PaymentSummaryModel } from "./paymentApi";

const PAYMENT_ID = "3c91e0a2-c3d4-4e5f-8a9b-0c1d2e3f0901" as PaymentId;

const SUMMARY: PaymentSummaryModel = {
  id: PAYMENT_ID,
  shortId: "pay_3c91e0",
  orderNumber: 1042,
  method: "PIX",
  amountCents: 26970,
  status: "AWAITING_PAYMENT",
  expiresAt: "2026-12-28T14:45:02Z",
  createdAt: "2026-12-28T14:30:01Z",
  updatedAt: "2026-12-28T14:30:02Z",
  labSession: null,
};

const { expiresAt, ...PAYMENT } = SUMMARY;

const MODEL: PaymentModel = {
  ...PAYMENT,
  orderId: "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0901",
  declineReason: null,
  nextAttemptAt: null,
  charge: {
    providerChargeId: "ch_1",
    pixCode: "00020126PEDIMOVA",
    expiresAt,
    cardLastDigits: null,
  },
  attempts: [
    { at: "2026-12-28T14:30:02Z", outcome: "CREATED", responseTimeMs: 84 },
  ],
  confirmations: [],
  refund: null,
};

const CARD = { number: "4111111111111111", expiry: "09/30", holder: "ANA" };

function setup(answer: FakeAnswer) {
  const api = fakeApi(() => answer);
  return {
    api,
    payments: httpPaymentService(api.client, fakeLabKey("a-chave")),
  };
}

describe("the payments over HTTP", () => {
  it("are asked and read in the terms of the screens", async () => {
    const body = {
      items: [SUMMARY],
      page: 1,
      pageCount: 1,
      first: 1,
      last: 1,
      total: 1,
    };
    const { api, payments } = setup({ status: 200, body });

    const page = await payments.list({
      statuses: ["AWAITING_PAYMENT", "EXPIRED"],
      methods: ["PIX"],
      createdFrom: "2026-12-28T00:00:00-03:00",
      sortColumn: "expiresAt",
      direction: "asc",
    });

    expect(page).toEqual(body);
    expect(api.requests[0]).toMatchObject({
      method: "GET",
      path: "/payments",
      query: {
        status: ["AWAITING_PAYMENT", "EXPIRED"],
        method: "PIX",
        createdFrom: "2026-12-28T00:00:00-03:00",
        sortColumn: "EXPIRES_AT",
        direction: "ASC",
      },
    });
  });

  it.each([
    [
      "its id",
      `/payments/${PAYMENT_ID}`,
      (s: ReturnType<typeof setup>) => s.payments.get(PAYMENT_ID),
    ],
    [
      "its order",
      "/payments/orders/1042",
      (s: ReturnType<typeof setup>) => s.payments.ofOrder(1042),
    ],
  ])("come one by one, by %s", async (_, path, read) => {
    const found = setup({ status: 200, body: MODEL });

    expect(await read(found)).toMatchObject({
      shortId: "pay_3c91e0",
      expiresAt,
      charge: { pixCode: "00020126PEDIMOVA" },
      attempts: [{ outcome: "CREATED", responseTimeMs: 84 }],
    });
    expect(found.api.requests[0]?.path).toBe(path);
    expect(await read(setup(problem(404)))).toBeNull();
    await expect(read(setup(problem(503)))).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message: "Não foi possível carregar o pagamento agora.",
    });
  });
});

describe("the exchange of a card over HTTP", () => {
  it("brings only what stands for it", async () => {
    const { api, payments } = setup({
      status: 201,
      body: { token: "card_1", lastDigits: "1111" },
    });

    expect(await payments.cardToken(CARD)).toBe("card_1");
    expect(api.requests).toEqual([
      expect.objectContaining({
        method: "POST",
        path: "/card-tokens",
        body: CARD,
      }),
    ]);
  });

  it("names the fields that were not accepted", async () => {
    const answer = problem(
      422,
      [
        { pointer: "#/number", code: "TestCard" },
        { pointer: "#/expiry", code: "Expiry" },
      ],
      "urn:pedimova:problem:card-not-accepted",
    );

    await expect(setup(answer).payments.cardToken(CARD)).rejects.toMatchObject({
      kind: "INVALID",
      fields: [
        { field: "number", rule: "TestCard" },
        { field: "expiry", rule: "Expiry" },
      ],
    });
  });

  it("says that nothing was made when the provider is down", async () => {
    await expect(
      setup(problem(504)).payments.cardToken(CARD),
    ).rejects.toMatchObject({
      kind: "UNAVAILABLE",
      message: expect.stringContaining("nada foi criado"),
    });
  });
});

describe("the simulated payment over HTTP", () => {
  it("is asked for, and answered later", async () => {
    const { api, payments } = setup({ status: 202 });

    await payments.simulatePayment(PAYMENT_ID);

    expect(api.requests[0]).toMatchObject({
      method: "POST",
      path: `/payments/${PAYMENT_ID}/simulated-payment`,
    });
  });

  // Only the session of the lab that made a payment plays with it (RN27).
  it.each([
    ["simulatePayment", "simulated-payment"],
    ["simulateRefusal", "simulated-refusal"],
    ["repeatConfirmation", "simulated-confirmation"],
  ] as const)("says which session of the lab asks: %s", async (act, path) => {
    const { api, payments } = setup({ status: 202 });

    await payments[act](PAYMENT_ID);

    expect(api.requests[0].path).toBe(`/payments/${PAYMENT_ID}/${path}`);
    expect(api.requests[0].headers["x-lab-session"]).toBe("a-chave");
  });

  it("says that there is no confirmation to repeat yet", async () => {
    await expect(
      setup(problem(409)).payments.repeatConfirmation(PAYMENT_ID),
    ).rejects.toMatchObject({
      kind: "OUTDATED",
      message: "O provedor ainda não confirmou nada deste pagamento.",
    });
  });

  it.each([
    [
      "OUTDATED",
      problem(409, undefined, "urn:pedimova:problem:not-waiting-for-payment"),
    ],
    ["UNAVAILABLE", problem(503)],
    ["FORBIDDEN", problem(403)],
  ])("rejects with %s", async (kind, answer) => {
    await expect(
      setup(answer).payments.simulatePayment(PAYMENT_ID),
    ).rejects.toMatchObject({ kind });
  });
});
