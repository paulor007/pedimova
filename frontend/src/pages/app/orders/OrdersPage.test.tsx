import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import "../../../index.css";
import type { UserProfile } from "../../../domain/userProfile";
import { paginate } from "../../../lib/pagination";
import type {
  CustomerService,
  CustomerSummary,
} from "../../../services/customerService";
import { ServiceError } from "../../../services/serviceCall";
import { renderScreen } from "../records/screenHarness";
import { LAB_CODE } from "../lab/fakeLab";
import { OrdersPage } from "./OrdersPage";
import { ANA_ID, orderOf, ordersApi } from "./fakeOrders";

const ANA: CustomerSummary = {
  id: ANA_ID,
  kind: "PERSON",
  name: "Ana Souza",
  document: "52998224725",
  email: "ana@exemplo.com.br",
  phone: "31987654321",
  active: true,
};

const ORDERS = [
  orderOf(1042),
  orderOf(1041, {
    status: "AWAITING_PAYMENT",
    paymentMethod: "CARD",
    createdAt: "2026-12-27T02:59:00Z",
  }),
  orderOf(1040, {
    status: "CANCELLED",
    cancellationReason: "INSUFFICIENT_STOCK",
    createdAt: "2026-12-20T12:00:00Z",
  }),
];

async function showOrders({
  api = ordersApi(ORDERS),
  path = "/app/pedidos",
  profile = "ATTENDANT" as UserProfile,
} = {}) {
  const customers = {
    list: async () => paginate([ANA], 1, 20),
    get: async () => ({ customer: { ...ANA } }),
  } as unknown as CustomerService;
  const { router } = await renderScreen({
    path,
    profile,
    services: { orders: api.service, customers },
    routes: [
      { path: "pedidos", Component: OrdersPage },
      { path: "pedidos/novo", element: <h1>Novo pedido</h1> },
      { path: "pedidos/:numero", element: <h1>Um pedido</h1> },
    ],
  });
  const lastQuery = () => api.service.list.mock.lastCall?.[0];
  return { api, router, lastQuery };
}

const table = () => page.getByRole("table", { name: "Pedidos" });

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe("the order list (T04)", () => {
  it("shows what identifies each order, newest first", async () => {
    const { router } = await showOrders();

    await expect.element(table()).toBeVisible();
    expect(
      table()
        .getByRole("columnheader")
        .elements()
        .map((th) => th.textContent),
    ).toEqual([
      "Número",
      "Data e hora",
      "Cliente",
      "Itens",
      "Total",
      "Pagamento",
      "Situação",
    ]);
    await expect
      .element(table().getByRole("row").nth(2))
      .toMatchTextContent(
        /104126\/12\/2026, 23:59Ana Souza3R\$\s269,70CartãoAguardando pagamento/,
      );

    await userEvent.click(page.getByRole("link", { name: "1042" }));
    await expect
      .element(page.getByRole("heading", { name: "Um pedido" }))
      .toBeVisible();
    expect(router.state.location.pathname).toBe("/app/pedidos/1042");
  });

  // RN27: for everybody, and apart from the others when someone wants.
  it("marks the orders of the lab, and can leave them out", async () => {
    const { router, lastQuery } = await showOrders({
      api: ordersApi([orderOf(1044, { labSession: LAB_CODE }), ...ORDERS]),
    });
    await expect.element(table()).toBeVisible();
    const rows = () =>
      table()
        .getByRole("row")
        .elements()
        .slice(1)
        .map((row) => row.textContent);
    expect(rows()[0]).toMatch(/^1044.*Ana SouzaLaboratório/);
    expect(rows()[1]).not.toContain("Laboratório");
    expect(lastQuery()).toMatchObject({ lab: undefined });

    await userEvent.click(page.getByRole("checkbox", { name: "Comuns" }));
    await expect.poll(rows).toHaveLength(3);
    expect(lastQuery()).toMatchObject({ lab: false });
    expect(router.state.location.search).toBe("?origem=comum");

    await userEvent.click(
      page.getByRole("checkbox", { name: "Do laboratório" }),
    );
    await expect.poll(rows).toHaveLength(4);
    expect(lastQuery()).toMatchObject({ lab: undefined });

    await userEvent.click(page.getByRole("checkbox", { name: "Comuns" }));
    await expect.poll(rows).toHaveLength(1);
    expect(lastQuery()).toMatchObject({ lab: true });
  });

  it("keeps the situation in sight, also with the mark of the lab", async () => {
    await showOrders({
      api: ordersApi([
        orderOf(1044, { labSession: LAB_CODE, status: "AWAITING_PAYMENT" }),
      ]),
    });
    await expect.element(table()).toBeVisible();

    const place = table().element().parentElement!;
    // What the menu leaves for it in a window of 1280 px.
    place.style.width = "876px";
    expect(place.scrollWidth).toBeLessThanOrEqual(place.clientWidth);
  });

  it.each([320, 640])(
    "fits %i pixels with the mark of the lab",
    async (width) => {
      await page.viewport(width, 800);
      await showOrders({
        api: ordersApi([
          orderOf(1044, { labSession: LAB_CODE, status: "AWAITING_PAYMENT" }),
          orderOf(1043, { labSession: LAB_CODE, status: "AWAITING_PAYMENT" }),
        ]),
      });
      await expect
        .element(page.getByRole("link", { name: /Pedido 1044/ }))
        .toBeVisible();

      for (const card of page.getByRole("listitem").elements()) {
        expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
      }
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    },
  );

  it("filters by several situations, by period and by number, in the address", async () => {
    const { router, lastQuery } = await showOrders();
    await expect.element(table()).toBeVisible();

    await userEvent.click(page.getByRole("checkbox", { name: "Pendente" }));
    await userEvent.click(page.getByRole("checkbox", { name: "Cancelado" }));
    await userEvent.fill(page.getByLabelText("Criados de"), "2026-12-20");
    await userEvent.fill(page.getByLabelText("Até"), "2026-12-26");
    await userEvent.type(
      page.getByRole("searchbox", { name: "Buscar pelo número" }),
      "104",
    );

    // Days of Brasília, both of them included.
    await vi.waitFor(() =>
      expect(lastQuery()).toMatchObject({
        search: "104",
        statuses: ["PENDING", "CANCELLED"],
        createdFrom: "2026-12-20T00:00:00-03:00",
        createdBefore: "2026-12-27T00:00:00-03:00",
      }),
    );
    expect(router.state.location.search).toBe(
      "?busca=104&situacao=PENDING&situacao=CANCELLED&de=2026-12-20&ate=2026-12-26",
    );
    await expect
      .element(page.getByText("Mostrando 1–1 de 1 pedido"))
      .toBeVisible();

    await userEvent.click(page.getByRole("button", { name: "Limpar filtros" }));
    await expect
      .element(page.getByText("Mostrando 1–3 de 3 pedidos"))
      .toBeVisible();
    expect(router.state.location.search).toBe("");
  });

  it("filters by a customer found by name", async () => {
    const { router, lastQuery } = await showOrders();

    await userEvent.type(
      page.getByRole("combobox", { name: "Cliente" }),
      "ana",
    );
    await userEvent.click(page.getByRole("option", { name: /Ana Souza/ }));

    await expect.element(page.getByText("Pedidos de Ana Souza")).toBeVisible();
    expect(lastQuery()).toMatchObject({ customerId: ANA_ID });

    await userEvent.click(
      page.getByRole("button", { name: "Tirar o filtro de cliente" }),
    );
    await vi.waitFor(() => expect(router.state.location.search).toBe(""));
  });

  it("sorts by date and by total", async () => {
    const { lastQuery } = await showOrders();
    await expect.element(table()).toBeVisible();
    expect(lastQuery()).toMatchObject({
      sortColumn: "createdAt",
      direction: "desc",
    });

    await userEvent.click(table().getByRole("button", { name: "Total" }));

    await vi.waitFor(() =>
      expect(lastQuery()).toMatchObject({
        sortColumn: "total",
        direction: "asc",
      }),
    );
  });

  // RF02: the Estoquista sees the orders, creates none and has no customers.
  it.each<[UserProfile, boolean, boolean]>([
    ["ADMIN", true, true],
    ["ATTENDANT", true, true],
    ["STOCK_CLERK", false, false],
    ["FINANCE", false, true],
  ])(
    "offers to %s only what the profile may do",
    async (profile, creates, finds) => {
      await showOrders({ profile });
      await expect.element(table()).toBeVisible();

      expect(
        page.getByRole("link", { name: "Novo pedido" }).elements(),
      ).toHaveLength(creates ? 1 : 0);
      expect(
        page.getByRole("combobox", { name: "Cliente" }).elements(),
      ).toHaveLength(finds ? 1 : 0);
    },
  );

  it("names the customer of the address to who cannot see customers", async () => {
    await showOrders({
      path: `/app/pedidos?cliente=${ANA_ID}`,
      profile: "STOCK_CLERK",
    });

    await expect.element(page.getByText("Pedidos de Ana Souza")).toBeVisible();
  });

  it("says there is none yet, and invites to the first", async () => {
    await showOrders({ api: ordersApi() });

    await expect
      .element(page.getByText("Nenhum pedido ainda", { exact: true }))
      .toBeVisible();
    await userEvent.click(
      page.getByRole("link", { name: "Registrar o primeiro pedido" }),
    );
    await expect
      .element(page.getByRole("heading", { name: "Novo pedido" }))
      .toBeVisible();
  });

  it("says when it could not load, and tries again", async () => {
    const api = ordersApi(ORDERS);
    api.service.list.mockRejectedValueOnce(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível carregar os pedidos agora.",
      ),
    );
    await showOrders({ api });

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/Não foi possível carregar os pedidos agora\./);
    await userEvent.click(page.getByRole("button", { name: "Tentar de novo" }));
    await expect.element(table()).toBeVisible();
  });

  it("is a list of cards on a phone, with nothing wider than the screen", async () => {
    await page.viewport(360, 740);
    await showOrders();

    await expect
      .element(
        page
          .getByRole("list", { name: "Pedidos" })
          .getByRole("link", { name: /Pedido 1042/ }),
      )
      .toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
  });
});
