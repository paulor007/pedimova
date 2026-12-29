import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import "../../../index.css";
import type { LabSession } from "../../../domain/lab";
import type { OrderStatus } from "../../../domain/orderStatus";
import type { UserProfile } from "../../../domain/userProfile";
import { ServiceError } from "../../../services/serviceCall";
import { deliveryOf, eventOf, eventsApi } from "../events/fakeEvents";
import { ANOTHER_LAB_CODE, LAB_CODE, labSessionOf } from "../lab/fakeLab";
import { paymentsApi, pixOf } from "../payments/fakePayments";
import { renderScreen } from "../records/screenHarness";
import { OrderPage } from "./OrderPage";
import { mailOf, notificationsApi } from "./fakeNotifications";
import { orderOf, ordersApi } from "./fakeOrders";

/** Longer than the pause between two reads of a Pending order. */
const NEXT_READ = { timeout: 5_000 };

async function showOrder({
  api = ordersApi([orderOf(1042)]),
  payments = paymentsApi(),
  notifications = notificationsApi(),
  events = eventsApi(),
  path = "/app/pedidos/1042",
  profile = "ATTENDANT" as UserProfile,
  labSession = null as LabSession | null,
} = {}) {
  const { router } = await renderScreen({
    path,
    profile,
    labSession,
    services: {
      orders: api.service,
      payments: payments.service,
      notifications: notifications.service,
      events: events.service,
    },
    routes: [
      { path: "pedidos", element: <h1>Lista de pedidos</h1> },
      { path: "pedidos/:numero", Component: OrderPage },
      { path: "eventos", element: <h1>Eventos</h1> },
    ],
  });
  return { api, payments, notifications, events, router };
}

const heading = () => page.getByRole("heading", { name: "Pedido 1042" });
const cancelButton = () =>
  page.getByRole("button", { name: "Cancelar pedido" });
const dialog = () => page.getByRole("dialog");
const timeline = () =>
  page
    .getByRole("listitem")
    .elements()
    .map((item) => item.textContent)
    .filter((text) => /\d{2}\/\d{2}\/\d{4}/.test(text));

let hidden = false;

beforeEach(async () => {
  hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  await page.viewport(1280, 900);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("an order (T06)", () => {
  it("shows its items, its total, who it is for and its history", async () => {
    await showOrder();

    await expect.element(heading()).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Garrafa térmica 1 L" }))
      .toBeVisible();
    await expect
      .element(page.getByText(/3 unidades × R\$\s89,90/))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Ana Souza" }))
      .toBeVisible();
    expect(timeline()).toEqual([
      "Pendente28/12/2026, 11:30 · Bruno Dias (Atendente)",
    ]);
  });

  // RF17: the person sees the answer of the stock without doing anything.
  it("changes in front of the person when the stock answers", async () => {
    const { api } = await showOrder();
    await expect.element(page.getByText("Atualizado agora")).toBeVisible();

    api.move(1042, "AWAITING_PAYMENT", { note: "Estoque reservado" });

    await expect
      .poll(() => timeline().at(-1), NEXT_READ)
      .toBe(
        "Aguardando pagamento28/12/2026, 11:30 · Estoque (automático)Estoque reservado",
      );
    await expect
      .element(page.getByText("Situação do pedido: Aguardando pagamento"))
      .toBeInTheDocument();
  });

  it("says why the platform cancelled it, and stops asking", async () => {
    const { api } = await showOrder();
    await expect.element(heading()).toBeVisible();

    api.move(1042, "CANCELLED", { reason: "INSUFFICIENT_STOCK" });

    await expect
      .element(
        page.getByText("Estoque insuficiente: nenhum item foi separado."),
        NEXT_READ,
      )
      .toBeVisible();
    expect(page.getByText("Atualizado agora").elements()).toEqual([]);
    expect(cancelButton().elements()).toEqual([]);
    const reads = api.service.get.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 2_500));
    expect(api.service.get).toHaveBeenCalledTimes(reads);
  });

  it("asks nothing while the page is hidden, and at once when it is back", async () => {
    const { api } = await showOrder();
    await expect.element(heading()).toBeVisible();

    hidden = true;
    const reads = api.service.get.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 2_500));
    expect(api.service.get).toHaveBeenCalledTimes(reads);

    api.move(1042, "AWAITING_PAYMENT");
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    await expect
      .element(page.getByText("Situação do pedido: Aguardando pagamento"))
      .toBeInTheDocument();
  });

  it("keeps what it has when an update fails, and says so", async () => {
    const { api } = await showOrder();
    await expect.element(heading()).toBeVisible();
    api.service.get.mockRejectedValue(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível carregar o pedido agora.",
      ),
    );

    await expect
      .element(
        page.getByText("Sem atualização agora; tentando de novo"),
        NEXT_READ,
      )
      .toBeVisible();
    await expect.element(heading()).toBeVisible();
  });

  it.each(["/app/pedidos/999", "/app/pedidos/abc"])(
    "says there is no such order at %s",
    async (path) => {
      await showOrder({ path });

      await expect
        .element(
          page.getByRole("heading", { name: "Não encontramos este pedido" }),
        )
        .toBeVisible();
    },
  );

  it("says when it could not be read, and reads it again", async () => {
    const api = ordersApi([orderOf(1042)]);
    api.service.get.mockRejectedValueOnce(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível carregar o pedido agora.",
      ),
    );
    await showOrder({ api });

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/Não foi possível carregar o pedido agora\./);
    await userEvent.click(page.getByRole("button", { name: "Tentar de novo" }));
    await expect.element(heading()).toBeVisible();
  });

  // RF02: who sees the customers, who cancels, and who follows the traces.
  it.each<[UserProfile, boolean, boolean, boolean]>([
    ["ADMIN", true, true, true],
    ["ATTENDANT", true, true, false],
    ["STOCK_CLERK", false, false, false],
    ["FINANCE", true, false, false],
  ])(
    "offers to %s only what the profile may do",
    async (profile, customer, cancel, traces) => {
      await showOrder({ profile });
      await expect.element(heading()).toBeVisible();

      const shown = (role: "link" | "button", name: string | RegExp) =>
        page.getByRole(role, { name }).elements().length > 0;
      expect(shown("link", "Ana Souza")).toBe(customer);
      expect(shown("button", "Cancelar pedido")).toBe(cancel);
      expect(shown("link", /Abrir no Jaeger/)).toBe(traces);
    },
  );
});

describe("the events of an order (T06)", () => {
  const card = () => page.getByRole("group", { name: "Eventos do pedido" });

  it("go from the first to the last, with the worst situation of each", async () => {
    const events = eventsApi([
      eventOf(1, { type: "ORDER_CREATED" }),
      eventOf(2, {
        deliveries: [
          deliveryOf({ queue: "inventory.orders", service: "INVENTORY" }),
          deliveryOf({ status: "DEAD" }),
        ],
      }),
      eventOf(3, { orderNumber: 1041 }),
    ]);
    const { router } = await showOrder({ events, profile: "ADMIN" });

    await expect.element(card().getByText("OrderPaid")).toBeVisible();
    expect(
      card()
        .getByRole("listitem")
        .elements()
        .map((item) => item.textContent),
    ).toEqual([
      "OrderCreatedProcessado29/12/2026, 11:30:01",
      "OrderPaidNa DLQ29/12/2026, 11:30:02",
    ]);

    await userEvent.click(card().getByRole("link", { name: "Ver na trilha" }));
    expect(router.state.location.pathname).toBe("/app/eventos");
    expect(router.state.location.search).toBe("?pedido=1042");
  });

  it("fail alone", async () => {
    const events = eventsApi();
    events.service.list.mockRejectedValue(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível carregar os eventos agora.",
      ),
    );
    await showOrder({ events, profile: "ADMIN" });

    await expect
      .element(card().getByRole("alert"))
      .toMatchTextContent(/Não foi possível carregar os eventos agora\./);
    await expect.element(heading()).toBeVisible();
  });

  it("are asked only for the Administrador", async () => {
    const { events } = await showOrder();

    await expect.element(heading()).toBeVisible();
    expect(card().elements()).toEqual([]);
    expect(events.service.list).not.toHaveBeenCalled();
  });
});

describe("the payment of an order (T06)", () => {
  const waiting = () =>
    ordersApi([orderOf(1042, { status: "AWAITING_PAYMENT" })]);
  const card = () => page.getByRole("group", { name: "Pagamento" });
  const payButton = () =>
    page.getByRole("button", { name: "Pagar no simulador" });

  const ofTheLab = (labSession: string) => ({
    api: ordersApi([orderOf(1042, { status: "AWAITING_PAYMENT", labSession })]),
    payments: paymentsApi([pixOf(1042, { labSession })]),
    profile: "ADMIN" as UserProfile,
    labSession: labSessionOf(),
  });

  it("says that an order is of the lab, and pays it in its session", async () => {
    const { payments } = await showOrder(ofTheLab(LAB_CODE));

    await expect
      .element(page.getByText("Laboratório", { exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByText(/Da sessão de laboratório lab-7F3K/))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Abrir o laboratório" }))
      .toHaveAttribute("href", "/app/laboratorio");
    await userEvent.click(payButton());
    expect(payments.service.simulatePayment).toHaveBeenCalledOnce();
  });

  it("lets nobody else pay an order of a session of the lab", async () => {
    await showOrder(ofTheLab(ANOTHER_LAB_CODE));

    await expect
      .element(
        page.getByText(
          /da sessão de laboratório lab-K2P9: só o navegador que a abriu/,
        ),
      )
      .toBeVisible();
    expect(payButton().elements()).toEqual([]);
  });

  it("shows the code to pay, until when, and copies it", async () => {
    const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue();
    const payment = pixOf(1042);
    await showOrder({
      api: waiting(),
      payments: paymentsApi([
        { ...payment, charge: { ...payment.charge!, expiresAt } },
      ]),
    });

    await expect
      .element(card())
      .toMatchTextContent(/Situação\s*Aguardando pagamento/);
    await expect.element(page.getByText("00020126PEDIMOVA1042")).toBeVisible();
    await expect
      .element(page.getByRole("timer"))
      .toMatchTextContent(/^1[45]:\d\d$/);
    await userEvent.click(page.getByRole("button", { name: "Copiar código" }));
    await expect.element(page.getByText("Código PIX copiado.")).toBeVisible();
    expect(writeText).toHaveBeenCalledWith("00020126PEDIMOVA1042");
    await expect
      .element(page.getByRole("link", { name: /Ver o pagamento pay_3c9110/ }))
      .toHaveAttribute("href", `/app/pagamentos/${payment.id}`);
    // Paying for the customer is a demonstration, and only of the ADMIN.
    expect(payButton().elements()).toEqual([]);
  });

  it("is paid in the simulator, and the order goes on by itself", async () => {
    const { api, payments } = await showOrder({
      api: waiting(),
      payments: paymentsApi([pixOf(1042)]),
      profile: "ADMIN",
    });

    await userEvent.dblClick(payButton());
    await expect
      .element(page.getByText(/A confirmação do provedor chega em instantes/))
      .toBeVisible();
    expect(payments.service.simulatePayment).toHaveBeenCalledOnce();
    expect(payButton().elements()).toEqual([]);

    payments.change(1042, { status: "APPROVED" });
    api.move(1042, "PAID", {
      actor: { kind: "SYSTEM", area: "PAYMENTS" },
      note: "PIX recebido",
    });
    await expect
      .poll(() => timeline().at(-1), { timeout: 8_000 })
      .toMatch(/^Pago.*Pagamentos \(automático\)PIX recebido$/);
    await expect.element(card()).toMatchTextContent(/Situação\s*Aprovado/);
    expect(page.getByRole("timer").elements()).toEqual([]);
  });

  it("says when it could not be paid any more", async () => {
    const { payments } = await showOrder({
      api: waiting(),
      payments: paymentsApi([pixOf(1042)]),
      profile: "ADMIN",
    });
    await expect.element(payButton()).toBeVisible();
    payments.change(1042, { status: "EXPIRED" });

    await userEvent.click(payButton());

    await expect
      .element(page.getByText("Este pagamento não espera mais pelo PIX."))
      .toBeVisible();
    await expect.element(card()).toMatchTextContent(/Situação\s*Expirado/);
  });

  it("fits the narrowest phone, with the longest situation", async () => {
    // 320 px, less the margins of the internal area.
    await page.viewport(272, 740);
    await showOrder({
      api: waiting(),
      payments: paymentsApi([pixOf(1042)]),
      profile: "ADMIN",
    });

    await expect.element(payButton()).toBeVisible();
    // The bar at the foot goes to the edges of the area, which is not here.
    expect(card().element().getBoundingClientRect().right).toBeLessThanOrEqual(
      272,
    );
  });

  // RN20: a provider that does not answer has its explanation.
  it("explains the wait for the provider", async () => {
    await showOrder({
      api: waiting(),
      payments: paymentsApi([
        pixOf(1042, { status: "AWAITING_PROVIDER", charge: null }),
      ]),
    });

    await expect
      .element(page.getByText("O provedor ainda não respondeu"))
      .toBeVisible();
    await expect.element(page.getByText(/por até 10 minutos/)).toBeVisible();
  });

  it("follows the refund of a cancelled order until it is there", async () => {
    const { api, payments } = await showOrder({
      api: ordersApi([
        orderOf(1042, {
          status: "CANCELLED",
          cancellationReason: "USER_REQUEST",
        }),
      ]),
      payments: paymentsApi([pixOf(1042, { status: "APPROVED" })]),
      profile: "FINANCE",
    });
    await expect
      .element(page.getByText(/O valor está sendo devolvido/))
      .toBeVisible();

    const at = "2026-12-28T14:35:00Z";
    payments.change(1042, { status: "REFUNDED", refund: { at, late: true } });
    api.refund(1042, true);

    await expect
      .poll(() => timeline().at(-1), NEXT_READ)
      .toMatch(
        /^Estorno de R\$\s269,70.*Pagamento recebido após o cancelamento, estornado$/,
      );
    await expect
      .element(page.getByText("Devolvido por inteiro em 28/12/2026, 11:35."))
      .toBeVisible();
    expect(page.getByText("Atualizado agora").elements()).toEqual([]);
  });

  it("does not take the order with it when the payments are down", async () => {
    const { payments } = await showOrder({
      api: ordersApi([orderOf(1042, { status: "PAID" })]),
      payments: {
        ...paymentsApi(),
        service: {
          ...paymentsApi().service,
          ofOrder: vi.fn(() =>
            Promise.reject(new ServiceError("UNAVAILABLE", "Parado.")),
          ),
        },
      },
    });

    await expect.element(heading()).toBeVisible();
    await expect
      .element(page.getByText(/O pagamento não pôde ser carregado agora/))
      .toBeVisible();
    expect(payments.service.ofOrder).toHaveBeenCalledOnce();
  });

  // RF02: the Estoquista sees the orders, and not the payments.
  it("is not even asked for by the profile that may not see it", async () => {
    const { payments } = await showOrder({
      api: waiting(),
      payments: paymentsApi([pixOf(1042)]),
      profile: "STOCK_CLERK",
    });

    await expect.element(card()).toMatchTextContent(/Forma\s*PIX/);
    expect(card().element().textContent).not.toContain("PEDIMOVA");
    expect(payments.service.ofOrder).not.toHaveBeenCalled();
  });
});

describe("the way of a paid order to the customer (RF15)", () => {
  const button = (name: string) => page.getByRole("button", { name });
  const paid = (status: OrderStatus = "PAID") =>
    ordersApi([orderOf(1042, { status })]);
  const delivery = () => page.getByRole("group", { name: "Entrega" });

  it("goes one step at a time, and the history says who took each", async () => {
    const { api } = await showOrder({ api: paid(), profile: "STOCK_CLERK" });

    await expect.element(button("Iniciar separação")).toBeVisible();
    const start = button("Iniciar separação").element() as HTMLButtonElement;
    start.click();
    start.click();
    await expect
      .element(page.getByText("Separação do pedido 1042 iniciada."))
      .toBeVisible();
    expect(api.service.startPicking).toHaveBeenCalledOnce();
    expect(delivery().elements()).toEqual([]);

    await userEvent.click(button("Marcar como enviado"));
    await expect
      .element(dialog())
      .toMatchTextContent(/3 unidades saem do estoque/);
    await userEvent.type(
      page.getByRole("textbox", { name: /Código de rastreio/ }),
      " AA123456789BR ",
    );
    await userEvent.click(
      dialog().getByRole("button", { name: "Marcar como enviado" }),
    );
    await expect.element(page.getByText("Pedido 1042 enviado.")).toBeVisible();
    await expect.element(delivery()).toMatchTextContent(/AA123456789BR/);

    await userEvent.click(button("Confirmar entrega"));
    await userEvent.click(
      dialog().getByRole("button", { name: "Confirmar entrega" }),
    );
    await expect
      .element(page.getByText("Entrega do pedido 1042 confirmada."))
      .toBeVisible();
    expect(timeline().slice(-3)).toEqual([
      "Em separação28/12/2026, 11:30 · Joana Ribeiro (Estoquista)",
      "Enviado28/12/2026, 11:30 · Joana Ribeiro (Estoquista)",
      "Entregue28/12/2026, 11:30 · Joana Ribeiro (Estoquista)",
    ]);
    await expect.element(delivery()).toMatchTextContent(/AA123456789BR/);
    expect(button("Confirmar entrega").elements()).toEqual([]);
  });

  it("may have no tracking code, but not a wrong one", async () => {
    const { api } = await showOrder({
      api: paid("PICKING"),
      profile: "STOCK_CLERK",
    });
    await userEvent.click(button("Marcar como enviado"));
    const code = page.getByRole("textbox", { name: /Código de rastreio/ });
    const confirm = dialog().getByRole("button", {
      name: "Marcar como enviado",
    });

    await userEvent.type(code, "AA 123");
    await userEvent.click(confirm);
    await expect
      .element(page.getByText("Use só letras, números e hífen."))
      .toBeVisible();
    await expect.element(code).toHaveFocus();
    expect(api.service.ship).not.toHaveBeenCalled();

    await userEvent.clear(code);
    await userEvent.click(confirm);
    await expect
      .element(delivery())
      .toMatchTextContent(/Enviado sem código de rastreio/);
    expect(api.service.ship.mock.calls[0]?.[1]).toBeNull();
  });

  // RF02: the step of the warehouse, beside what the others may still do.
  it.each<[UserProfile, OrderStatus, readonly string[]]>([
    ["ADMIN", "PAID", ["Iniciar separação", "Cancelar pedido"]],
    ["STOCK_CLERK", "PAID", ["Iniciar separação"]],
    ["ATTENDANT", "PAID", []],
    ["FINANCE", "PICKING", ["Cancelar pedido"]],
    ["ADMIN", "SHIPPED", ["Confirmar entrega"]],
    ["FINANCE", "SHIPPED", []],
    ["ADMIN", "DELIVERED", []],
  ])("offers to %s, of an order %s: %s", async (profile, status, names) => {
    await showOrder({ api: paid(status), profile });
    await expect.element(heading()).toBeVisible();

    const offered = page
      .getByRole("button", { name: /separação|enviado|entrega|Cancelar/ })
      .elements()
      .map((element) => element.textContent);
    expect(offered).toEqual(names);
  });

  // RN15 and RN23: it was cancelled while the parcel was being closed.
  it("looks again at an order that was cancelled meanwhile", async () => {
    const { api } = await showOrder({
      api: paid("PICKING"),
      profile: "STOCK_CLERK",
    });
    await userEvent.click(button("Marcar como enviado"));
    api.move(1042, "CANCELLED", { reason: "USER_REQUEST" });

    await userEvent.click(
      dialog().getByRole("button", { name: "Marcar como enviado" }),
    );

    await expect
      .element(page.getByText(/A situação deste pedido mudou/))
      .toBeVisible();
    await expect.element(page.getByText("Pedido cancelado")).toBeVisible();
    await expect.element(dialog()).not.toBeInTheDocument();
  });

  it("says when the step could not be taken, and offers it again", async () => {
    const api = paid();
    api.service.startPicking.mockRejectedValueOnce(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível mudar o pedido agora. Confira a situação dele e tente de novo.",
      ),
    );
    await showOrder({ api, profile: "STOCK_CLERK" });

    await userEvent.click(button("Iniciar separação"));
    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/Não foi possível mudar o pedido agora/);

    await userEvent.click(button("Iniciar separação"));
    await expect.element(button("Marcar como enviado")).toBeVisible();
    expect(page.getByRole("alert").elements()).toEqual([]);
  });

  it("keeps the two buttons at hand on the narrowest phone", async () => {
    await page.viewport(320, 740);
    await showOrder({ api: paid(), profile: "ADMIN" });

    await expect.element(button("Iniciar separação")).toBeInViewport();
    await expect.element(cancelButton()).toBeInViewport();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
  });
});

describe("the e-mails to the customer (RF25)", () => {
  const card = () => page.getByRole("group", { name: "Notificações" });
  const orderIn = (status: OrderStatus) =>
    ordersApi([orderOf(1042, { status })]);

  it("says when there will be one, while there is none", async () => {
    const { notifications } = await showOrder({ api: orderIn("PENDING") });

    await expect.element(card()).toMatchTextContent(/Nenhum e-mail até agora/);
    expect(notifications.service.ofOrder).toHaveBeenCalledOnce();
  });

  it("shows how each one went", async () => {
    await showOrder({
      api: orderIn("DELIVERED"),
      notifications: notificationsApi([
        mailOf("ORDER_PAID"),
        mailOf("ORDER_SHIPPED", { attempts: 3 }),
        mailOf("ORDER_DELIVERED", { status: "FAILED", attempts: 5 }),
      ]),
      profile: "STOCK_CLERK",
    });

    await expect.element(card().getByRole("listitem").nth(2)).toBeVisible();
    expect(
      card()
        .getByRole("listitem")
        .elements()
        .map((item) => item.textContent),
    ).toEqual([
      "Pedido confirmadoEnviadoE-mail enviado em 28/12/2026, 11:31.",
      "Pedido enviadoEnviadoE-mail enviado em 28/12/2026, 11:31, na 3ª tentativa.",
      "Pedido entregueNão enviadoO e-mail não saiu depois de 5 tentativas. O pedido segue normalmente.",
    ]);
  });

  // The change is here at once, and its e-mail a moment later.
  it("shows by itself the e-mail of a change made here", async () => {
    const { notifications } = await showOrder({
      api: orderIn("SHIPPED"),
      notifications: notificationsApi([mailOf("ORDER_SHIPPED")]),
      profile: "STOCK_CLERK",
    });
    await expect.element(card()).toMatchTextContent(/Pedido enviado/);

    await userEvent.click(
      page.getByRole("button", { name: "Confirmar entrega" }),
    );
    await userEvent.click(
      dialog().getByRole("button", { name: "Confirmar entrega" }),
    );
    await expect
      .element(page.getByText("Situação do pedido: Entregue"))
      .toBeInTheDocument();
    notifications.put(mailOf("ORDER_DELIVERED"));

    await expect
      .element(card(), NEXT_READ)
      .toMatchTextContent(/Pedido entregueEnviado/);
  });

  it("follows an e-mail that is tried again until it is sent", async () => {
    const { notifications } = await showOrder({
      api: orderIn("PAID"),
      notifications: notificationsApi([
        mailOf("ORDER_PAID", {
          status: "RETRYING",
          nextTryAt: "2026-12-28T14:31:10Z",
        }),
      ]),
    });
    await expect
      .element(card())
      .toMatchTextContent(
        /Em nova tentativaTentativa 1 de 5 sem sucesso\. A próxima é em 28\/12\/2026, 11:31\./,
      );

    notifications.put(mailOf("ORDER_PAID", { attempts: 2 }));

    await expect
      .element(card(), { timeout: 8_000 })
      .toMatchTextContent(/enviado em 28\/12\/2026, 11:31, na 2ª tentativa/);
    const reads = notifications.service.ofOrder.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 2_500));
    expect(notifications.service.ofOrder).toHaveBeenCalledTimes(reads);
  });

  it("does not take the order with them when the service is down", async () => {
    const notifications = notificationsApi();
    notifications.service.ofOrder.mockRejectedValue(
      new ServiceError("UNAVAILABLE", "Parado."),
    );
    await showOrder({ notifications });

    await expect.element(heading()).toBeVisible();
    await expect
      .element(card())
      .toMatchTextContent(/não puderam ser carregadas agora/);
  });

  it("fits the narrowest phone", async () => {
    await page.viewport(320, 740);
    await showOrder({
      api: orderIn("PAID"),
      notifications: notificationsApi([
        mailOf("ORDER_PAID", {
          status: "RETRYING",
          attempts: 4,
          nextTryAt: "2026-12-28T14:36:10Z",
        }),
      ]),
    });

    await expect.element(card()).toMatchTextContent(/Tentativa 4 de 5/);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
  });
});

describe("the cancellation of an order (RF16)", () => {
  // RN15: a paid order is given back, and by who may give money back.
  it.each<[UserProfile, boolean]>([
    ["ADMIN", true],
    ["FINANCE", true],
    ["ATTENDANT", false],
    ["STOCK_CLERK", false],
  ])("of a paid order, by %s: %s", async (profile, allowed) => {
    await showOrder({
      api: ordersApi([orderOf(1042, { status: "PAID" })]),
      payments: paymentsApi([pixOf(1042, { status: "APPROVED" })]),
      profile,
    });
    await expect.element(heading()).toBeVisible();
    expect(cancelButton().elements()).toHaveLength(allowed ? 1 : 0);

    if (allowed) {
      await userEvent.click(cancelButton());
      await expect
        .element(dialog())
        .toMatchTextContent(/R\$\s269,70 será devolvido por inteiro/);
    }
  });

  it("needs a reason, and shows it in the history", async () => {
    const { api } = await showOrder();

    await userEvent.click(cancelButton());
    await userEvent.click(
      dialog().getByRole("button", { name: "Cancelar pedido" }),
    );
    await expect
      .element(page.getByText("Escreva o motivo do cancelamento."))
      .toBeVisible();
    expect(api.service.cancel).not.toHaveBeenCalled();

    await userEvent.type(
      page.getByRole("textbox", { name: "Motivo" }),
      "O cliente desistiu",
    );
    await userEvent.click(
      dialog().getByRole("button", { name: "Cancelar pedido" }),
    );

    await expect
      .element(page.getByText("Pedido 1042 cancelado."))
      .toBeVisible();
    expect(timeline().at(-1)).toBe(
      "Cancelado28/12/2026, 11:30 · Bruno Dias (Atendente)O cliente desistiu",
    );
    expect(cancelButton().elements()).toEqual([]);
  });

  // RN23: the first of two changes wins, and the second one looks again.
  it("asks to check an order that changed meanwhile", async () => {
    const { api } = await showOrder({
      api: ordersApi([orderOf(1042, { status: "AWAITING_PAYMENT" })]),
    });
    await userEvent.click(cancelButton());
    await userEvent.type(
      page.getByRole("textbox", { name: "Motivo" }),
      "O cliente desistiu",
    );
    api.move(1042, "CANCELLED", {
      reason: "USER_REQUEST",
      note: "Outra pessoa",
    });
    await userEvent.click(
      dialog().getByRole("button", { name: "Cancelar pedido" }),
    );

    await expect
      .element(
        page.getByText(
          "A situação deste pedido mudou. Confira antes de continuar.",
        ),
      )
      .toBeVisible();
    await expect.element(page.getByText("Outra pessoa")).toBeVisible();
    await expect.element(dialog()).not.toBeInTheDocument();
  });

  it("stays at hand on a phone, with nothing wider than the screen", async () => {
    await page.viewport(360, 740);
    await showOrder();

    await expect.element(cancelButton()).toBeInViewport();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
  });
});
