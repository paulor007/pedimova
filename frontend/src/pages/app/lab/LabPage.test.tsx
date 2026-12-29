import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import "../../../index.css";
import type { LabFault } from "../../../domain/lab";
import { ServiceError } from "../../../services/serviceCall";
import { orderOf, ordersApi } from "../orders/fakeOrders";
import { paymentsApi, pixOf } from "../payments/fakePayments";
import { renderScreen } from "../records/screenHarness";
import { ANOTHER_LAB_CODE, LAB_CODE, labApi, labSessionOf } from "./fakeLab";
import { LabPage } from "./LabPage";

const inMinutes = (minutes: number) =>
  new Date(Date.now() + minutes * 60_000).toISOString();

async function showLab({
  lab = labApi({ session: labSessionOf() }),
  payments = paymentsApi(),
  orders = ordersApi(),
} = {}) {
  const { router } = await renderScreen({
    path: "/app/laboratorio",
    services: {
      lab: lab.service,
      payments: payments.service,
      orders: orders.service,
    },
    routes: [
      { path: "laboratorio", Component: LabPage },
      { path: "pedidos/novo", element: <h1>Novo pedido</h1> },
    ],
  });
  return { lab, payments, orders, router };
}

/** Coming back to the page reads everything again, without the wait. */
const comeBack = () => document.dispatchEvent(new Event("visibilitychange"));

const button = (name: string) => page.getByRole("button", { name });
const fault = (name: string) => page.getByRole("switch", { name });
const region = (name: string) => page.getByRole("region", { name });
const dialog = () => page.getByRole("dialog");

beforeEach(async () => {
  await page.viewport(1440, 1000);
});

describe("the lab without a session (T16)", () => {
  it("invites to start one, and then shows it", async () => {
    const { lab } = await showLab({ lab: labApi() });

    await expect
      .element(page.getByText("1 de 5 sessões em uso."))
      .toBeVisible();
    expect(page.getByRole("switch").elements()).toEqual([]);
    expect(
      page.getByRole("link", { name: "Criar pedido de teste" }).elements(),
    ).toEqual([]);
    await userEvent.click(button("Iniciar sessão"));

    await expect.element(region("Sessão lab-7F3K")).toBeVisible();
    await expect
      .element(region("Sessão lab-7F3K"))
      .toMatchTextContent(
        /Iniciada às 14:22 por Marina Duarte\. 2 de 5 sessões em uso\./,
      );
    await expect
      .element(page.getByText("Sessão lab-7F3K iniciada."))
      .toBeVisible();
    expect(lab.service.start).toHaveBeenCalledOnce();
    // The button went away, and whoever uses the keyboard is still here.
    expect(document.activeElement).not.toBe(document.body);
  });

  it("says when there is a place, with all of them taken (RN31)", async () => {
    const { lab } = await showLab({ lab: labApi({ others: 5 }) });

    await expect
      .element(page.getByText("Todas as vagas estão ocupadas"))
      .toBeVisible();
    await expect
      .element(page.getByText(/A próxima abre até as 14:52, ou antes/))
      .toBeVisible();
    expect(button("Iniciar sessão").elements()).toEqual([]);

    lab.take(4);
    comeBack();
    await expect.element(button("Iniciar sessão")).toBeVisible();
  });

  it("says so when the last place went to someone else", async () => {
    const { lab } = await showLab({ lab: labApi({ others: 4 }) });
    await expect.element(button("Iniciar sessão")).toBeVisible();

    lab.take(5);
    await userEvent.click(button("Iniciar sessão"));

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/Todas as vagas do laboratório estão ocupadas\./);
  });
});

describe("the faults of the session (T16)", () => {
  it.each<[string, LabFault]>([
    ["Provedor lento", "PROVIDER_SLOW"],
    ["Provedor fora do ar", "PROVIDER_DOWN"],
    ["Recusar todos os cartões", "CARDS_REFUSED"],
    ["Falha no envio de e-mail", "MAIL_FAILING"],
  ])("turns on and off: %s", async (name, code) => {
    const { lab } = await showLab();
    await expect.element(fault(name)).toHaveAttribute("aria-checked", "false");

    await userEvent.click(fault(name));
    await expect.element(fault(name)).toHaveAttribute("aria-checked", "true");
    await expect
      .element(region("Falhas controladas"))
      .toMatchTextContent(/Desliga sozinha em (10:00|09:5\d)/);
    expect(lab.service.turnOn.mock.calls.map(([asked]) => asked)).toEqual([
      code,
    ]);

    await userEvent.click(fault(name));
    await expect.element(fault(name)).toHaveAttribute("aria-checked", "false");
    expect(lab.service.turnOff.mock.calls.map(([asked]) => asked)).toEqual([
      code,
    ]);
  });

  it("restores everything, but only after a yes (RN30)", async () => {
    const until = inMinutes(5);
    const { lab } = await showLab({
      lab: labApi({
        session: labSessionOf({
          faults: [
            { fault: "PROVIDER_DOWN", until },
            { fault: "MAIL_FAILING", until },
          ],
        }),
      }),
    });

    await userEvent.click(button("Restaurar tudo"));
    await expect
      .element(dialog())
      .toMatchTextContent(/esperam a sua decisão na tela Eventos\./);
    expect(lab.service.restore).not.toHaveBeenCalled();
    await userEvent.click(
      dialog().getByRole("button", { name: "Restaurar tudo" }),
    );

    await expect
      .element(page.getByText("Todas as falhas da sessão foram desligadas."))
      .toBeVisible();
    await expect
      .poll(() =>
        page
          .getByRole("switch")
          .elements()
          .map((one) => one.getAttribute("aria-checked")),
      )
      .toEqual(["false", "false", "false", "false"]);
  });

  it("says that nothing changed when the session is over", async () => {
    const { lab } = await showLab();
    await expect.element(fault("Provedor lento")).toBeVisible();

    lab.change(null);
    await userEvent.click(fault("Provedor lento"));

    // What is left is to start another one.
    await expect.element(button("Iniciar sessão")).toBeVisible();
    expect(page.getByRole("switch").elements()).toEqual([]);
  });

  it("keeps the switch as it is when the lab does not answer", async () => {
    const { lab } = await showLab();
    lab.service.turnOn.mockRejectedValueOnce(
      new ServiceError("UNAVAILABLE", "O laboratório não respondeu agora."),
    );

    await userEvent.click(fault("Provedor lento"));

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/O laboratório não respondeu agora\./);
    await expect
      .element(fault("Provedor lento"))
      .toHaveAttribute("aria-checked", "false");
  });
});

describe("the simulator of the session (T16, RF31)", () => {
  const list = () =>
    page.getByRole("list", { name: "Cobranças PIX da sessão" });

  it("shows only the PIX of the session, each with what fits it", async () => {
    const { payments } = await showLab({
      payments: paymentsApi([
        pixOf(1041),
        pixOf(1043, { labSession: ANOTHER_LAB_CODE }),
        pixOf(1044, { labSession: LAB_CODE, expiresAt: inMinutes(2) }),
        pixOf(1045, { labSession: LAB_CODE, status: "APPROVED" }),
        pixOf(1046, { labSession: LAB_CODE, status: "EXPIRED" }),
        pixOf(1047, { labSession: LAB_CODE, method: "CARD" }),
      ]),
    });

    await expect.element(list()).toBeVisible();
    const lines = list().getByRole("listitem");
    expect(
      lines
        .elements()
        .map((line) => [
          /Pedido (\d+)/.exec(line.textContent)?.[1],
          ...[...line.querySelectorAll("button")].map((b) => b.textContent),
        ]),
    ).toEqual([
      ["1046"],
      ["1045", "Reenviar confirmação"],
      ["1044", "Pagar", "Recusar"],
    ]);
    await expect
      .element(lines.nth(2))
      .toMatchTextContent(/Vence em 0[12]:\d\d/);

    await userEvent.click(button("Recusar o PIX do pedido 1044"));
    expect(payments.service.simulateRefusal).toHaveBeenCalledExactlyOnceWith(
      pixOf(1044).id,
    );
    await userEvent.click(button("Pagar o PIX do pedido 1044"));
    expect(payments.service.simulatePayment).toHaveBeenCalledExactlyOnceWith(
      pixOf(1044).id,
    );
    await userEvent.click(button("Reenviar confirmação do pedido 1045"));
    expect(payments.service.repeatConfirmation).toHaveBeenCalledExactlyOnceWith(
      pixOf(1045).id,
    );
    await expect
      .element(page.getByText(/ela aparece como ignorada\./))
      .toBeVisible();
  });

  it("follows what the provider answers", async () => {
    const { payments } = await showLab({
      payments: paymentsApi([pixOf(1044, { labSession: LAB_CODE })]),
    });
    await expect.element(button("Pagar o PIX do pedido 1044")).toBeVisible();

    payments.change(1044, { status: "APPROVED" });
    comeBack();

    await expect
      .element(button("Reenviar confirmação do pedido 1044"))
      .toBeVisible();
    expect(button("Pagar o PIX do pedido 1044").elements()).toEqual([]);
  });

  it("says that there is none", async () => {
    await showLab();

    await expect
      .element(page.getByText("Nenhuma cobrança PIX nesta sessão."))
      .toBeVisible();
  });
});

describe("the session itself (T16)", () => {
  it("shows its circuit and its orders, and leads to a new one", async () => {
    const lab = labApi({ session: labSessionOf() });
    lab.moveCircuit({ state: "OPEN", calls: 5, failures: 5 });
    const { router } = await showLab({
      lab,
      orders: ordersApi([
        orderOf(1042),
        orderOf(1044, { labSession: LAB_CODE, status: "PAID" }),
      ]),
    });

    await expect
      .element(region("Circuit breaker da sessão"))
      .toMatchTextContent(
        /payment-provider \(sessão lab-7F3K\)Aberto.*5 falhas nas últimas 5 chamadas\./,
      );
    await expect
      .element(region("Pedidos da sessão").getByRole("listitem"))
      .toHaveTextContent("Pedido 1044Pago");

    await userEvent.click(
      page.getByRole("link", { name: "Criar pedido de teste" }),
    );
    expect(router.state.location.pathname).toBe("/app/pedidos/novo");
  });

  it("ends after a yes, and invites again", async () => {
    const { lab } = await showLab();

    await userEvent.click(button("Encerrar sessão"));
    await expect
      .element(dialog())
      .toMatchTextContent(/Encerrar a sessão lab-7F3K\?/);
    await userEvent.click(
      dialog().getByRole("button", { name: "Manter sessão" }),
    );
    expect(lab.service.end).not.toHaveBeenCalled();

    await userEvent.click(button("Encerrar sessão"));
    await userEvent.click(
      dialog().getByRole("button", { name: "Encerrar sessão" }),
    );

    await expect.element(button("Iniciar sessão")).toBeVisible();
    expect(lab.service.end).toHaveBeenCalledOnce();
    expect(document.activeElement).not.toBe(document.body);
  });
});

describe("the guided scenarios (T16)", () => {
  it("are six, each with its steps and what to expect", async () => {
    await showLab({ lab: labApi() });
    const scenarios = region("Cenários guiados");

    expect(
      scenarios
        .getByRole("group")
        .elements()
        .map((one) => one.querySelector("summary")?.textContent),
    ).toEqual([
      "Estoque insuficiente",
      "Cartão recusado",
      "PIX expirado",
      "Provedor fora do ar",
      "Confirmação duplicada",
      "E-mail falhando",
    ]);

    await userEvent.click(page.getByText("Confirmação duplicada"));
    await expect
      .element(page.getByText(/a segunda como ignorada, e o pedido não muda/))
      .toBeVisible();
  });
});

it.each([320, 375, 768])("fits %i pixels", async (width) => {
  await page.viewport(width, 800);
  await showLab({
    lab: labApi({
      session: labSessionOf({
        faults: [{ fault: "PROVIDER_DOWN", until: inMinutes(5) }],
      }),
    }),
    payments: paymentsApi([pixOf(1044, { labSession: LAB_CODE })]),
    orders: ordersApi([orderOf(1044, { labSession: LAB_CODE })]),
  });

  await expect.element(button("Pagar o PIX do pedido 1044")).toBeVisible();
  await vi.waitFor(() =>
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width),
  );
});
