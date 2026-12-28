import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import "../../../index.css";
import type { PaymentRecord } from "../../../services/paymentService";
import { ServiceError } from "../../../services/serviceCall";
import { renderScreen } from "../records/screenHarness";
import { PaymentPage } from "./PaymentPage";
import { paymentsApi, pixOf } from "./fakePayments";

async function showPayment(
  payment: PaymentRecord = pixOf(1042),
  { api = paymentsApi([payment]), path = `/app/pagamentos/${payment.id}` } = {},
) {
  await renderScreen({
    path,
    profile: "FINANCE",
    services: { payments: api.service },
    routes: [
      { path: "pagamentos", element: <h1>Lista de pagamentos</h1> },
      { path: "pagamentos/:id", Component: PaymentPage },
    ],
  });
  return api;
}

const entries = (name: string) =>
  page
    .getByRole("list", { name })
    .getByRole("listitem")
    .elements()
    .map((item) => item.textContent);

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe("a payment (T13)", () => {
  it("shows its charge and the order it is of", async () => {
    await showPayment();

    await expect
      .element(page.getByRole("heading", { name: "pay_3c9110" }))
      .toBeVisible();
    await expect.element(page.getByText("ch_1042")).toBeVisible();
    await expect.element(page.getByText("00020126PEDIMOVA1042")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Pedido 1042" }))
      .toHaveAttribute("href", "/app/pedidos/1042");
    expect(entries("Tentativas no provedor")).toEqual([
      "Cobrança criada28/12/2026, 11:30Respondeu em 84 ms",
    ]);
    await expect
      .element(page.getByText("Nenhuma confirmação chegou."))
      .toBeVisible();
  });

  // RN13 and RN22 in sight: the repeated confirmation, and the late one.
  it("shows each confirmation, and what was made of it", async () => {
    const at = "2026-12-28T14:50:00Z";
    await showPayment(
      pixOf(1042, {
        status: "REFUNDED",
        confirmations: [
          {
            receivedAt: at,
            providerTransactionId: "tx_1",
            result: "APPROVED",
            outcome: "LATE_REFUNDED",
          },
          {
            receivedAt: "2026-12-28T14:50:01Z",
            providerTransactionId: "tx_1",
            result: "APPROVED",
            outcome: "DUPLICATE_IGNORED",
          },
        ],
        refund: { at, late: true },
      }),
    );

    await expect
      .element(page.getByRole("heading", { name: "Estorno" }))
      .toBeVisible();
    expect(entries("Confirmações recebidas")).toEqual([
      "Pagamento recebido. Chegou depois do fim do pedido: estornada28/12/2026, 11:50tx_1",
      "Pagamento recebido. Ignorada: já processada28/12/2026, 11:50tx_1",
    ]);
    await expect
      .element(page.getByText(/chegou depois do cancelamento/))
      .toBeVisible();
    // Nothing here changes a payment (RN15).
    expect(page.getByRole("button").elements()).toEqual([]);
  });

  it("shows the attempts that had no answer, and when the next one is", async () => {
    const at = "2026-12-28T14:30:02Z";
    await showPayment(
      pixOf(1042, {
        status: "AWAITING_PROVIDER",
        charge: null,
        nextAttemptAt: "2026-12-28T14:31:00Z",
        attempts: [
          { at, outcome: "TIMED_OUT", responseTimeMs: null },
          { at, outcome: "FAILED", responseTimeMs: 12 },
          { at, outcome: "NOT_SENT", responseTimeMs: null },
        ],
      }),
    );

    await expect.element(page.getByText("Nenhuma cobrança")).toBeVisible();
    expect(entries("Tentativas no provedor")).toEqual([
      "Sem resposta28/12/2026, 11:30",
      "Resposta com erro28/12/2026, 11:30Respondeu em 12 ms",
      "Não enviada: o provedor vem falhando28/12/2026, 11:30",
    ]);
    await expect
      .element(page.getByText("Próxima tentativa: 28/12/2026, 11:31."))
      .toBeVisible();
  });

  it("says why a card was refused, and has no confirmations", async () => {
    await showPayment(
      pixOf(1042, {
        method: "CARD",
        status: "DECLINED",
        declineReason: "REFUSED",
        charge: {
          providerChargeId: "ch_1042",
          pixCode: null,
          expiresAt: null,
          cardLastDigits: "0002",
        },
      }),
    );

    await expect.element(page.getByText("Cartão final 0002")).toBeVisible();
    await expect.element(page.getByText("Pagamento recusado")).toBeVisible();
    expect(page.getByText("Confirmações recebidas").elements()).toEqual([]);
  });

  it.each(["/app/pagamentos/abc", `/app/pagamentos/${pixOf(9).id}`])(
    "says there is none at %s",
    async (path) => {
      await showPayment(pixOf(1042), { path });

      await expect
        .element(
          page.getByRole("heading", { name: "Não encontramos este pagamento" }),
        )
        .toBeVisible();
    },
  );

  it("says when it could not be read, and reads it again", async () => {
    const api = paymentsApi([pixOf(1042)]);
    api.service.get.mockRejectedValueOnce(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível carregar o pagamento agora.",
      ),
    );
    await showPayment(pixOf(1042), { api });

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/Não foi possível carregar o pagamento agora\./);
    await userEvent.click(page.getByRole("button", { name: "Tentar de novo" }));
    await expect
      .element(page.getByRole("heading", { name: "pay_3c9110" }))
      .toBeVisible();
  });

  it("fits a phone", async () => {
    await page.viewport(360, 740);
    await showPayment();

    await expect.element(page.getByText("ch_1042")).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
  });
});
