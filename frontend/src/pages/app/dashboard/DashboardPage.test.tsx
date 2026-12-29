import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import "../../../index.css";
import type { ProductId } from "../../../domain/ids";
import type { UserProfile } from "../../../domain/userProfile";
import { calendarDay } from "../../../lib/dates";
import { paginate } from "../../../lib/pagination";
import type {
  InventoryService,
  StockRow,
} from "../../../services/inventoryService";
import { ServiceError } from "../../../services/serviceCall";
import { deadOf, eventsApi } from "../events/fakeEvents";
import { orderOf, ordersApi } from "../orders/fakeOrders";
import { paymentsApi, pixOf } from "../payments/fakePayments";
import { deferred, renderScreen } from "../records/screenHarness";
import { DashboardPage } from "./DashboardPage";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const at = (ms: number) => new Date(Date.now() + ms).toISOString();
const unavailable = (what: string) =>
  new ServiceError("UNAVAILABLE", `Não foi possível carregar ${what} agora.`);

function product(n: number, available: number, minimum: number): StockRow {
  return {
    productId: `0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f000${n}` as ProductId,
    sku: `COZ-00${n}`,
    name: `Produto ${n}`,
    active: true,
    physical: available,
    reserved: 0,
    available,
    minimum,
    alert: available === 0 ? "OUT_OF_STOCK" : "BELOW_MINIMUM",
  };
}

/** Orders of today, of five days ago and of twenty days ago. */
const ORDERS = [
  orderOf(1041, {
    status: "DELIVERED",
    totalCents: 100_000,
    createdAt: at(-20 * DAY),
  }),
  orderOf(1042, { status: "PAID", totalCents: 5_000, createdAt: at(-5 * DAY) }),
  orderOf(1043, { status: "SHIPPED", totalCents: 2_001, createdAt: at(0) }),
  orderOf(1044, { status: "AWAITING_PAYMENT", createdAt: at(0) }),
  orderOf(1045, { status: "CANCELLED", totalCents: 9_000, createdAt: at(0) }),
];

async function openPanel({
  path = "/app",
  profile = "ADMIN" as UserProfile,
  orders = ordersApi(ORDERS),
  payments = paymentsApi(),
  stock = [] as readonly StockRow[],
  events = eventsApi(),
} = {}) {
  const balances = vi.fn<InventoryService["balances"]>(async (query) =>
    paginate(stock, query.page ?? 1, 20),
  );
  const opened = await renderScreen({
    path,
    profile,
    services: {
      orders: orders.service,
      payments: payments.service,
      inventory: { balances } as unknown as InventoryService,
      events: events.service,
    },
    routes: [
      { index: true, Component: DashboardPage },
      { path: "*", element: <h1>Outra tela</h1> },
    ],
  });
  return { ...opened, orders, payments, balances, events };
}

/** Coming back to the page reads everything again, without the wait. */
const comeBack = () => document.dispatchEvent(new Event("visibilitychange"));

const figure = (name: string) =>
  page.getByRole("term").filter({ hasText: name }).element().parentElement!
    .textContent;
const situations = () =>
  page
    .getByRole("listitem")
    .filter({ hasText: /pedidos?$/ })
    .elements()
    .map((line) => line.textContent);

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe("the numbers of the panel (RF26)", () => {
  it("are those of the last 7 days, today included", async () => {
    const { orders } = await openPanel();

    await expect.element(page.getByText("Faturamento pago")).toBeVisible();
    expect(figure("Pedidos criados")).toBe("Pedidos criados4últimos 7 dias");
    expect(figure("Aguardando pagamento")).toMatch(/pagamento1PIX e cartão$/);
    expect(figure("Faturamento pago")).toMatch(/R\$\s70,012 pedidos pagos$/);
    expect(figure("Ticket médio")).toMatch(
      /R\$\s35,01faturamento ÷ pedidos pagos$/,
    );
    expect(orders.service.indicators.mock.calls).toEqual([
      [
        { createdFrom: `${calendarDay(Date.now(), 6)}T00:00:00-03:00` },
        { signal: expect.any(AbortSignal) },
      ],
    ]);
    await expect.element(page.getByText("Atualizado agora")).toBeVisible();
  });

  it("follow the period, which stays in the address", async () => {
    const { router } = await openPanel();
    await expect
      .element(page.getByRole("radio", { name: "7 dias" }))
      .toBeChecked();

    await userEvent.click(page.getByText("30 dias", { exact: true }));
    await expect.element(page.getByText("últimos 30 dias")).toBeVisible();
    expect(figure("Pedidos criados")).toBe("Pedidos criados5últimos 30 dias");
    expect(router.state.location.search).toBe("?periodo=30dias");

    await userEvent.click(page.getByText("Hoje", { exact: true }));
    await expect.element(page.getByText("hoje", { exact: true })).toBeVisible();
    expect(figure("Pedidos criados")).toBe("Pedidos criados3hoje");
    expect(router.state.location.search).toBe("?periodo=hoje");

    // The keyboard goes from one to the next, as in any choice.
    await userEvent.keyboard("{ArrowRight}");
    await expect
      .element(page.getByRole("radio", { name: "7 dias" }))
      .toBeChecked();
    expect(router.state.location.search).toBe("");
  });

  it("opens in the period of the address, and ignores one it does not know", async () => {
    const { screen } = await openPanel({ path: "/app?periodo=hoje" });
    await expect
      .element(page.getByRole("radio", { name: "Hoje" }))
      .toBeChecked();
    await screen.unmount();

    await openPanel({ path: "/app?periodo=ano" });
    await expect
      .element(page.getByRole("radio", { name: "7 dias" }))
      .toBeChecked();
  });

  it("have no average when nothing was sold", async () => {
    await openPanel({ orders: ordersApi() });

    await expect.element(page.getByText("nenhum pedido pago")).toBeVisible();
    expect(figure("Ticket médio")).toBe("Ticket médio—nenhum pedido pago");
    await expect.element(page.getByText("Nenhum pedido ainda.")).toBeVisible();
  });

  it("show each situation, and open the list of its orders", async () => {
    const { router } = await openPanel();
    await expect.element(page.getByText("Em separação")).toBeVisible();

    expect(situations()).toEqual([
      "Pendente0 pedidos",
      "Aguardando pagamento1 pedido",
      "Pago1 pedido",
      "Em separação0 pedidos",
      "Enviado1 pedido",
      "Entregue0 pedidos",
      "Cancelado1 pedido",
    ]);

    await userEvent.click(page.getByRole("link", { name: "Pago 1 pedido" }));
    expect(router.state.location.pathname).toBe("/app/pedidos");
    expect(router.state.location.search).toBe(
      `?situacao=PAID&de=${calendarDay(Date.now(), 6)}&origem=comum`,
    );
  });
});

describe("the last orders of the panel", () => {
  it("are the ten newest, whatever the period, and each one opens", async () => {
    const orders = ordersApi(
      Array.from({ length: 12 }, (_, n) =>
        orderOf(1041 + n, { createdAt: at(-90 * DAY) }),
      ),
    );
    const { router } = await openPanel({ orders, path: "/app?periodo=hoje" });

    const links = page.getByRole("link", { name: /^Pedido \d+$/ });
    await expect.element(links.first()).toHaveTextContent("Pedido 1052");
    expect(links.elements()).toHaveLength(10);

    await userEvent.click(page.getByRole("link", { name: "Pedido 1050" }));
    expect(router.state.location.pathname).toBe("/app/pedidos/1050");
  });
});

describe("what needs attention", () => {
  it("has the PIX about to expire, the most urgent first", async () => {
    const payments = paymentsApi([
      pixOf(1041, { expiresAt: at(4 * MINUTE) }),
      pixOf(1042, { expiresAt: at(14 * MINUTE) }),
      pixOf(1043, { expiresAt: at(-MINUTE) }),
      pixOf(1044, { expiresAt: at(MINUTE), status: "APPROVED" }),
    ]);
    const { router } = await openPanel({ payments });

    const charge = page.getByRole("link", { name: /^PIX do pedido/ });
    await expect.element(charge).toHaveTextContent("PIX do pedido 1041");
    await expect
      .element(page.getByRole("timer"))
      .toMatchTextContent(/^03:5\d$/);
    expect(payments.service.list.mock.lastCall?.[0]).toEqual({
      statuses: ["AWAITING_PAYMENT"],
      methods: ["PIX"],
      lab: false,
      sortColumn: "expiresAt",
      direction: "asc",
    });

    await userEvent.click(charge);
    expect(router.state.location.pathname).toBe("/app/pedidos/1041");
  });

  it("has the products below the minimum, and the way to all of them", async () => {
    const { balances, router } = await openPanel({
      stock: [0, 1, 2, 3, 4, 5].map((n) => product(n + 1, n, 8)),
    });

    await expect
      .element(page.getByRole("listitem").filter({ hasText: "Produto 2" }))
      .toHaveTextContent("Produto 21 disponível · mínimo 8");
    expect(page.getByText("Produto 6").elements()).toHaveLength(0);
    expect(balances.mock.lastCall?.[0]).toEqual({
      belowMinimum: true,
      sortColumn: "available",
      direction: "asc",
    });

    await userEvent.click(
      page.getByRole("link", { name: "Ver os 6 produtos" }),
    );
    expect(router.state.location.pathname).toBe("/app/estoque");
    expect(router.state.location.search).toBe("?abaixo=sim");
  });

  it("has the messages that failed, and the way to decide about them", async () => {
    const { router } = await openPanel({
      events: eventsApi([], [deadOf(1), deadOf(2)]),
    });

    const failed = page.getByRole("link", { name: "2 mensagens na DLQ" });
    await expect.element(failed).toBeVisible();
    await userEvent.click(failed);
    expect(router.state.location.pathname).toBe("/app/eventos");
  });

  it("says when there is nothing", async () => {
    await openPanel();

    await expect.element(page.getByText("Nenhum agora.")).toBeVisible();
    // Neither a PIX about to expire nor a message that failed.
    await expect
      .poll(() => page.getByText("Nenhuma agora.").elements())
      .toHaveLength(2);
  });

  // RF02: a profile neither sees nor asks what it may not.
  it.each([
    ["ADMIN", true, true, true, true],
    ["ATTENDANT", true, true, true, false],
    ["STOCK_CLERK", false, true, false, false],
    ["FINANCE", true, false, false, false],
  ] as const)(
    "to %s, shows what the profile may see",
    async (profile, charges, products, creates, failures) => {
      const { payments, balances, events } = await openPanel({ profile });
      await expect.element(page.getByText("Faturamento pago")).toBeVisible();

      const shown = (text: string) => page.getByText(text).elements().length;
      expect(shown("Cobranças PIX perto de expirar")).toBe(charges ? 1 : 0);
      expect(shown("Produtos abaixo do mínimo")).toBe(products ? 1 : 0);
      expect(shown("Mensagens com falha entre os serviços")).toBe(
        failures ? 1 : 0,
      );
      expect(payments.service.list.mock.calls.length > 0).toBe(charges);
      expect(events.service.countDeadMessages.mock.calls.length > 0).toBe(
        failures,
      );
      expect(balances.mock.calls.length > 0).toBe(products);
      expect(
        page.getByRole("link", { name: "Novo pedido" }).elements(),
      ).toHaveLength(creates ? 1 : 0);
    },
  );
});

describe("a panel left open", () => {
  it("shows what changed when the person comes back to it", async () => {
    const orders = ordersApi(ORDERS);
    await openPanel({ orders });
    await expect.element(page.getByText("últimos 7 dias")).toBeVisible();

    orders.move(1044, "PAID");
    comeBack();

    await expect.element(page.getByText("3 pedidos pagos")).toBeVisible();
    expect(figure("Aguardando pagamento")).toMatch(/pagamento0PIX/);
  });

  // T03: a service that stops takes only its own part with it.
  it("keeps the rest when one service does not answer", async () => {
    const payments = paymentsApi();
    payments.service.list.mockRejectedValueOnce(unavailable("os pagamentos"));
    await openPanel({ payments, stock: [product(1, 0, 8)] });

    const alert = page.getByRole("alert");
    await expect
      .element(alert)
      .toMatchTextContent(/^Não foi possível carregar os pagamentos agora\./);
    await expect.element(page.getByText("Faturamento pago")).toBeVisible();
    await expect.element(page.getByText("Produto 1")).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Pedido 1045" }))
      .toBeVisible();

    await userEvent.click(
      alert.getByRole("button", { name: "Tentar de novo" }),
    );
    await expect
      .poll(() => page.getByText("Nenhuma agora.").elements())
      .toHaveLength(2);
    expect(alert.elements()).toHaveLength(0);
  });

  it("keeps the last numbers, and says how old they are", async () => {
    const orders = ordersApi(ORDERS);
    await openPanel({ orders });
    await expect.element(page.getByText("Atualizado agora")).toBeVisible();

    orders.service.indicators.mockRejectedValue(unavailable("os números"));
    comeBack();

    await expect
      .element(
        page.getByText(/^Sem atualização agora; os dados são de \d\d:\d\d\.$/),
      )
      .toBeVisible();
    expect(page.getByText("Atualizado agora").elements()).toHaveLength(0);
    expect(figure("Pedidos criados")).toBe("Pedidos criados4últimos 7 dias");
    expect(page.getByRole("alert").elements()).toHaveLength(0);
  });

  it("never shows the numbers of another period", async () => {
    const orders = ordersApi(ORDERS);
    await openPanel({ orders });
    await expect.element(page.getByText("últimos 7 dias")).toBeVisible();

    const late =
      deferred<Awaited<ReturnType<typeof orders.service.indicators>>>();
    orders.service.indicators.mockReturnValueOnce(late.promise);
    await userEvent.click(page.getByText("30 dias", { exact: true }));
    await expect
      .element(page.getByText("Faturamento pago"))
      .not.toBeInTheDocument();
    await userEvent.click(page.getByText("Hoje", { exact: true }));
    await expect.element(page.getByText("hoje", { exact: true })).toBeVisible();

    late.resolve({
      createdOrders: 999,
      paidOrders: 0,
      paidCents: 0,
      averageTicketCents: null,
      byStatus: [],
    });
    await new Promise((done) => setTimeout(done, 50));
    expect(figure("Pedidos criados")).toBe("Pedidos criados3hoje");
  });
});

describe("the panel on a narrow screen", () => {
  it.each([320, 360, 768])("fits in %i px", async (width) => {
    await page.viewport(width, 740);
    await openPanel({
      orders: ordersApi([
        orderOf(1041, {
          status: "PAID",
          totalCents: 99_999_999_999,
          createdAt: at(0),
        }),
      ]),
      payments: paymentsApi([pixOf(1041, { expiresAt: at(MINUTE) })]),
      stock: [
        {
          ...product(1, 0, 8),
          name: "Nomemuitocompridosemnenhumespaco".repeat(3),
        },
      ],
    });
    await expect.element(page.getByText("Faturamento pago")).toBeVisible();
    await expect.element(page.getByText("Ver no estoque")).toBeInTheDocument();

    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  });
});

describe("the areas of the panel", () => {
  it("stay still under the mouse, so a click at the edge is not lost", async () => {
    await openPanel();
    const card = page.getByRole("listitem").filter({ hasText: "Produtos" });
    await expect.element(page.getByText("Faturamento pago")).toBeVisible();
    card.element().scrollIntoView({ block: "center" });

    await userEvent.hover(card);
    const before = card.element().getBoundingClientRect();
    await Promise.all(
      card
        .element()
        .getAnimations()
        .map((animation) => animation.finished),
    );

    expect(card.element().matches(":hover")).toBe(true);
    expect(card.element().getBoundingClientRect().top).toBe(before.top);
    // The whole card is the link, up to its last line.
    expect(
      document
        .elementFromPoint(before.left + 40, before.bottom - 2)
        ?.closest("a")
        ?.getAttribute("href"),
    ).toBe("/app/produtos");
  });
});
