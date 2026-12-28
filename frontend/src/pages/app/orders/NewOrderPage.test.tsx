import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import "../../../index.css";
import type { Customer } from "../../../domain/customer";
import { paginate } from "../../../lib/pagination";
import type { CustomerService } from "../../../services/customerService";
import type {
  InventoryService,
  StockRow,
} from "../../../services/inventoryService";
import type {
  ProductService,
  ProductSummary,
} from "../../../services/productService";
import { ServiceError } from "../../../services/serviceCall";
import { deferred, renderScreen } from "../records/screenHarness";
import { NewOrderPage } from "./NewOrderPage";
import { ANA_ID, BOTTLE_ID, PAN_ID, ordersApi } from "./fakeOrders";

const ANA: Customer = {
  id: ANA_ID,
  kind: "PERSON",
  name: "Ana Souza",
  document: "52998224725",
  email: "ana@exemplo.com.br",
  phone: "31987654321",
  address: {
    postalCode: "30140071",
    street: "Rua dos Exemplos",
    number: "100",
    complement: null,
    district: "Funcionários",
    city: "Belo Horizonte",
    state: "MG",
  },
  active: true,
  inUse: false,
  createdAt: "2026-12-01T12:00:00Z",
  updatedAt: "2026-12-01T12:00:00Z",
  version: 0,
};

const BOTTLE: ProductSummary = {
  id: BOTTLE_ID,
  sku: "COZ-001",
  name: "Garrafa térmica 1 L",
  category: "KITCHEN",
  priceCents: 8990,
  active: true,
};
const PAN: ProductSummary = {
  ...BOTTLE,
  id: PAN_ID,
  sku: "COZ-002",
  name: "Panela de ferro",
  priceCents: 15000,
};

async function newOrder({ stockDown = false } = {}) {
  const api = ordersApi();
  const customers = {
    list: vi.fn<CustomerService["list"]>(async () =>
      paginate([{ ...ANA, orderCount: null }], 1, 20),
    ),
    get: async () => ({ customer: ANA }),
  };
  const products = {
    list: vi.fn<ProductService["list"]>(async ({ search = "" }) =>
      paginate(
        [BOTTLE, PAN].filter((product) =>
          product.name.toLowerCase().includes(search.toLowerCase()),
        ),
        1,
        20,
      ),
    ),
  };
  const inventory = {
    balances: vi.fn<InventoryService["balances"]>(async ({ productIds }) => {
      if (stockDown) {
        throw new ServiceError("UNAVAILABLE", "Sem estoque agora.");
      }
      return paginate(
        (productIds ?? []).map(
          (productId) => ({ productId, available: 5 }) as StockRow,
        ),
        1,
        20,
      );
    }),
  };
  const { router } = await renderScreen({
    path: "/app/pedidos/novo",
    profile: "ATTENDANT",
    services: {
      orders: api.service,
      customers: customers as unknown as CustomerService,
      products: products as unknown as ProductService,
      inventory: inventory as unknown as InventoryService,
    },
    routes: [
      { path: "pedidos", element: <h1>Lista de pedidos</h1> },
      { path: "pedidos/novo", Component: NewOrderPage },
      { path: "pedidos/:numero", element: <h1>Um pedido</h1> },
    ],
  });
  return { api, router, customers, products };
}

const customerSearch = () =>
  page.getByRole("combobox", { name: "Buscar cliente" });
const productSearch = () =>
  page.getByRole("combobox", { name: "Incluir produto" });
const quantityOf = (product: string) =>
  page.getByRole("textbox", { name: `Quantidade de ${product}` });
const summary = () => page.getByRole("group", { name: "Resumo do pedido" });
const confirm = () => page.getByRole("button", { name: "Confirmar pedido" });

async function chooseAna() {
  await userEvent.type(customerSearch(), "ana");
  await userEvent.click(page.getByRole("option", { name: /Ana Souza/ }));
}

async function include(text: string, name: RegExp) {
  await userEvent.type(productSearch(), text);
  await userEvent.click(page.getByRole("option", { name }));
}

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe("a new order (T05)", () => {
  it("goes from the customer and the products to the order", async () => {
    const { api, router, customers, products } = await newOrder();

    await chooseAna();
    await expect.element(page.getByText("ana@exemplo.com.br")).toBeVisible();
    await expect
      .element(page.getByText(/Rua dos Exemplos, 100 · Funcionários/))
      .toBeVisible();
    // RN01 and RN02: only who, and what, an order can have.
    expect(customers.list.mock.lastCall?.[0]).toMatchObject({ active: true });

    await include("garrafa", /Garrafa térmica/);
    expect(products.list.mock.lastCall?.[0]).toMatchObject({ active: true });
    await userEvent.fill(quantityOf("Garrafa térmica 1 L"), "3");
    await include("panela", /Panela de ferro/);
    await expect
      .element(summary())
      .toMatchTextContent(/2 produtosTotal: R\$\s419,70/);
    await userEvent.click(page.getByRole("radio", { name: "Cartão" }));
    await userEvent.click(confirm());

    await expect
      .element(page.getByRole("heading", { name: "Um pedido" }))
      .toBeVisible();
    expect(router.state.location.pathname).toBe("/app/pedidos/1042");
    await expect.element(page.getByText("Pedido 1042 criado.")).toBeVisible();
    expect(api.service.create).toHaveBeenCalledExactlyOnceWith({
      key: expect.stringMatching(/^[0-9a-f-]{36}$/),
      customerId: ANA_ID,
      items: [
        { productId: BOTTLE_ID, quantity: 3 },
        { productId: PAN_ID, quantity: 1 },
      ],
      paymentMethod: "CARD",
    });
  });

  it("is filled in with the keyboard alone", async () => {
    await newOrder();

    await userEvent.type(productSearch(), "a");
    await expect
      .element(page.getByRole("option", { name: /Garrafa/ }))
      .toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowDown}{Enter}");

    await expect.element(quantityOf("Panela de ferro")).toHaveValue("1");
    await expect.element(productSearch()).toHaveFocus();
    // The same product again is one more unit, and not another line.
    await userEvent.type(productSearch(), "panela");
    await expect.element(page.getByRole("option")).toBeVisible();
    await userEvent.keyboard("{Enter}");
    await expect.element(quantityOf("Panela de ferro")).toHaveValue("2");
  });

  it("says what is missing, and creates nothing", async () => {
    const { api } = await newOrder();

    await userEvent.click(confirm());
    await expect
      .element(page.getByText("Escolha o cliente do pedido."))
      .toBeVisible();
    await expect
      .element(page.getByText("Inclua pelo menos um produto."))
      .toBeVisible();
    await expect.element(customerSearch()).toHaveFocus();

    await chooseAna();
    await include("garrafa", /Garrafa térmica/);
    await userEvent.fill(quantityOf("Garrafa térmica 1 L"), "0");
    await userEvent.click(confirm());
    await expect
      .element(page.getByText("Informe pelo menos 1 unidade."))
      .toBeVisible();
    await expect.element(quantityOf("Garrafa térmica 1 L")).toHaveFocus();
    expect(api.service.create).not.toHaveBeenCalled();
  });

  // The stock decides when the order arrives; here it is only a warning.
  it("warns of more units than there are, and lets the order go", async () => {
    const { api } = await newOrder();
    await chooseAna();
    await include("garrafa", /Garrafa térmica/);
    await expect.element(page.getByText(/5 disponíveis/)).toBeVisible();

    await userEvent.fill(quantityOf("Garrafa térmica 1 L"), "6");
    await expect
      .element(page.getByText(/Há 5 unidades disponíveis agora/))
      .toBeVisible();
    await userEvent.click(confirm());

    await vi.waitFor(() => expect(api.service.create).toHaveBeenCalledOnce());
  });

  it("can be confirmed with the stock out of reach", async () => {
    const { api } = await newOrder({ stockDown: true });
    await chooseAna();
    await include("garrafa", /Garrafa térmica/);

    await expect
      .element(page.getByText(/estoque indisponível agora/))
      .toBeVisible();
    await userEvent.click(confirm());
    await vi.waitFor(() => expect(api.service.create).toHaveBeenCalledOnce());
  });

  // RN12: two clicks, or a second try after no answer, are one order.
  it("is sent once by two clicks, and again with the same key", async () => {
    const { api } = await newOrder();
    await chooseAna();
    await include("garrafa", /Garrafa térmica/);
    const first = deferred<never>();
    api.service.create.mockImplementationOnce(() => first.promise);

    await userEvent.dblClick(confirm());
    await expect
      .element(page.getByRole("button", { name: "Confirmando…" }))
      .toBeVisible();
    expect(api.service.create).toHaveBeenCalledOnce();

    first.reject(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível confirmar o pedido agora.",
      ),
    );
    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/Não foi possível confirmar o pedido agora\./);
    await userEvent.click(confirm());

    await vi.waitFor(() => expect(api.service.create).toHaveBeenCalledTimes(2));
    const [one, two] = api.service.create.mock.calls.map(
      ([draft]) => draft.key,
    );
    expect(two).toBe(one);
  });

  it("starts another key when the first one already made an order", async () => {
    const { api } = await newOrder();
    await chooseAna();
    await include("garrafa", /Garrafa térmica/);
    api.service.create.mockRejectedValueOnce(
      new ServiceError("ALREADY_RECORDED", "Uma tentativa já criou o pedido."),
    );

    await userEvent.click(confirm());
    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/Uma tentativa já criou o pedido\./);
    await userEvent.click(confirm());

    await vi.waitFor(() => expect(api.service.create).toHaveBeenCalledTimes(2));
    const [one, two] = api.service.create.mock.calls.map(
      ([draft]) => draft.key,
    );
    expect(two).not.toBe(one);
  });

  it("marks the product that can no longer be sold", async () => {
    const { api } = await newOrder();
    await chooseAna();
    await include("garrafa", /Garrafa térmica/);
    await include("panela", /Panela de ferro/);
    api.service.create.mockRejectedValueOnce(
      new ServiceError(
        "INVALID",
        "Há produtos que não podem mais ser vendidos.",
        {
          fields: [{ field: `items.${PAN_ID}`, rule: "Unavailable" }],
        },
      ),
    );

    await userEvent.click(confirm());

    await expect
      .element(quantityOf("Panela de ferro"))
      .toHaveAccessibleDescription(/não pode mais ser vendido/);
    await expect.element(quantityOf("Panela de ferro")).toHaveFocus();
    await userEvent.click(
      page.getByRole("button", { name: "Remover Panela de ferro" }),
    );
    await userEvent.click(confirm());
    await expect
      .element(page.getByRole("heading", { name: "Um pedido" }))
      .toBeVisible();
  });

  it("asks before leaving what was filled in", async () => {
    await newOrder();
    await chooseAna();

    await userEvent.click(page.getByRole("link", { name: "Cancelar" }));
    await expect
      .element(page.getByRole("dialog"))
      .toMatchTextContent(/Sair sem confirmar o pedido\?/);
    await userEvent.click(
      page.getByRole("button", { name: "Sair sem salvar" }),
    );
    await expect
      .element(page.getByRole("heading", { name: "Lista de pedidos" }))
      .toBeVisible();
  });

  it("is three steps on a phone, with the total always in sight", async () => {
    await page.viewport(360, 740);
    const { api } = await newOrder();
    const next = () => page.getByRole("button", { name: "Continuar" });

    await expect.element(page.getByText("Passo 1 de 3: Cliente")).toBeVisible();
    await expect.element(productSearch()).not.toBeInTheDocument();
    await userEvent.click(next());
    await expect
      .element(page.getByText("Escolha o cliente do pedido."))
      .toBeVisible();
    await chooseAna();
    await userEvent.click(next());

    await expect.element(page.getByText("Passo 2 de 3: Itens")).toHaveFocus();
    await include("garrafa", /Garrafa térmica/);
    await expect.element(summary()).toMatchTextContent(/R\$\s89,90/);
    await expect.element(summary()).toBeInViewport();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
    await userEvent.click(next());

    await expect
      .element(page.getByText("Passo 3 de 3: Pagamento"))
      .toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Voltar" }));
    await expect.element(quantityOf("Garrafa térmica 1 L")).toBeVisible();
    await userEvent.click(next());
    await userEvent.click(confirm());
    await vi.waitFor(() => expect(api.service.create).toHaveBeenCalledOnce());
  });
});
