import { describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { createMemoryRouter, RouterProvider } from "react-router";
import { render } from "vitest-browser-react";

import { configureAuth } from "./auth/currentAuth";
import { allowed, fakeAuthClient } from "./auth/fakeAuthClient";
import { ToastProvider } from "./components/ui/toast/ToastProvider";
import type { ProductId } from "./domain/ids";
import type { UserProfile } from "./domain/userProfile";
import { labApi, labSessionOf } from "./pages/app/lab/fakeLab";
import { ordersApi } from "./pages/app/orders/fakeOrders";
import { paymentsApi, pixOf } from "./pages/app/payments/fakePayments";
import { servicesWith } from "./pages/app/records/screenHarness";
import type { CustomerService } from "./services/customerService";
import type { InventoryService } from "./services/inventoryService";
import type { ProductService } from "./services/productService";
import { ServicesContext } from "./services/servicesContext";
import { routes } from "./routes";

const ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0001" as ProductId;

/** Products that answer one product and an empty list. */
function someProducts(): ProductService {
  const never = () => Promise.reject(new Error("not in this test"));
  return {
    list: vi.fn(async () => ({
      items: [],
      page: 1,
      pageCount: 1,
      first: 0,
      last: 0,
      total: 0,
    })),
    get: vi.fn(async (id) =>
      id === ID
        ? {
            id: ID,
            sku: "COZ-001",
            name: "Garrafa térmica 1 L",
            description: "",
            category: "KITCHEN" as const,
            priceCents: 8990,
            minimumStock: 5,
            active: true,
            inUse: true,
            createdAt: "2026-11-02T13:00:00Z",
            updatedAt: "2026-11-02T13:00:00Z",
            version: 0,
          }
        : null,
    ),
    create: never,
    update: never,
    activate: never,
    deactivate: never,
    delete: never,
  };
}

/** Customers that answer an empty list. */
function someCustomers(): CustomerService {
  const never = () => Promise.reject(new Error("not in this test"));
  return {
    list: vi.fn(async () => ({
      items: [],
      page: 1,
      pageCount: 1,
      first: 0,
      last: 0,
      total: 0,
    })),
    get: vi.fn(async () => null),
    create: never,
    update: never,
    activate: never,
    deactivate: never,
    delete: never,
  };
}

/** A stock that answers empty lists. */
function someStock(): InventoryService {
  const never = () => Promise.reject(new Error("not in this test"));
  const empty = async () => ({
    items: [],
    page: 1,
    pageCount: 1,
    first: 0,
    last: 0,
    total: 0,
  });
  return {
    balances: vi.fn(empty),
    balance: vi.fn(async () => null),
    movements: vi.fn(empty),
    adjust: never,
  };
}

/** The routes of the application, opened at the address, in a session. */
async function openApp(
  path: string,
  profile: UserProfile,
  lab = labApi().service,
) {
  configureAuth(fakeAuthClient({ session: allowed(profile) }));
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  await render(
    <ServicesContext
      value={servicesWith({
        products: someProducts(),
        customers: someCustomers(),
        inventory: someStock(),
        orders: ordersApi().service,
        payments: paymentsApi([pixOf(1042)]).service,
        lab,
      })}
    >
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </ServicesContext>,
  );
  return router;
}

describe("the routes of products", () => {
  it("lists the products at /app/produtos", async () => {
    await openApp("/app/produtos", "STOCK_CLERK");

    await expect
      .element(page.getByRole("heading", { level: 1, name: "Produtos" }))
      .toBeVisible();
    await expect
      .element(page.getByText("Nenhum produto cadastrado ainda"))
      .toBeVisible();
  });

  it("opens a product at its own address", async () => {
    await openApp(`/app/produtos/${ID}`, "ADMIN");

    await expect
      .element(page.getByRole("heading", { level: 1, name: "Produto" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("textbox", { name: "Nome" }))
      .toHaveValue("Garrafa térmica 1 L");
  });

  it("opens the form of a new product to who manages products", async () => {
    await openApp("/app/produtos/novo", "ADMIN");

    await expect
      .element(page.getByRole("heading", { level: 1, name: "Novo produto" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("form", { name: "Novo produto" }))
      .toBeVisible();
  });

  it.each<UserProfile>(["ATTENDANT", "STOCK_CLERK", "FINANCE"])(
    "refuses the form of a new product to %s",
    async (profile) => {
      await openApp("/app/produtos/novo", profile);

      await expect
        .element(page.getByText("Seu perfil não tem acesso a esta área"))
        .toBeVisible();
      expect(page.getByRole("form").elements()).toEqual([]);
    },
  );
});

describe("the routes of customers", () => {
  it.each<UserProfile>(["ADMIN", "ATTENDANT", "FINANCE"])(
    "list the customers to %s",
    async (profile) => {
      await openApp("/app/clientes", profile);

      await expect
        .element(page.getByRole("heading", { level: 1, name: "Clientes" }))
        .toBeVisible();
      await expect
        .element(page.getByText("Nenhum cliente cadastrado ainda"))
        .toBeVisible();
    },
  );

  it("refuse the customers to STOCK_CLERK", async () => {
    await openApp("/app/clientes", "STOCK_CLERK");

    await expect
      .element(page.getByText("Seu perfil não tem acesso a esta área"))
      .toBeVisible();
  });

  it.each<UserProfile>(["ADMIN", "ATTENDANT"])(
    "open the form of a new customer to %s",
    async (profile) => {
      await openApp("/app/clientes/novo", profile);

      await expect
        .element(page.getByRole("heading", { level: 1, name: "Novo cliente" }))
        .toBeVisible();
      await expect
        .element(page.getByRole("form", { name: "Novo cliente" }))
        .toBeVisible();
    },
  );

  it("refuse the form of a new customer to FINANCE", async () => {
    await openApp("/app/clientes/novo", "FINANCE");

    await expect
      .element(page.getByText("Seu perfil não tem acesso a esta área"))
      .toBeVisible();
  });

  it("open a customer at its own address, titled Cliente", async () => {
    await openApp(
      "/app/clientes/0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0101",
      "FINANCE",
    );

    await expect
      .element(page.getByRole("heading", { level: 1, name: "Cliente" }))
      .toBeVisible();
    await expect
      .element(page.getByText("Não encontramos este cliente"))
      .toBeVisible();
  });
});

describe("the route of the stock", () => {
  it.each<UserProfile>(["ADMIN", "ATTENDANT", "STOCK_CLERK"])(
    "opens to %s",
    async (profile) => {
      await openApp("/app/estoque", profile);

      await expect
        .element(page.getByRole("heading", { level: 1, name: "Estoque" }))
        .toBeVisible();
      await expect
        .element(
          page.getByText("Nenhum produto no estoque ainda", { exact: true }),
        )
        .toBeVisible();
    },
  );

  it("refuses FINANCE", async () => {
    await openApp("/app/estoque", "FINANCE");

    await expect
      .element(page.getByText("Seu perfil não tem acesso a esta área"))
      .toBeVisible();
  });
});

describe("the routes of the payments", () => {
  it.each<UserProfile>(["ADMIN", "ATTENDANT", "FINANCE"])(
    "open to %s, the list and each one",
    async (profile) => {
      const router = await openApp("/app/pagamentos", profile);
      await expect
        .element(page.getByRole("heading", { level: 1, name: "Pagamentos" }))
        .toBeVisible();

      await router.navigate(`/app/pagamentos/${pixOf(1042).id}`);
      await expect
        .element(page.getByRole("heading", { level: 1, name: "Pagamento" }))
        .toBeVisible();
      await expect.element(page.getByText("ch_1042")).toBeVisible();
    },
  );

  it.each(["/app/pagamentos", `/app/pagamentos/${pixOf(1042).id}`])(
    "refuse STOCK_CLERK at %s",
    async (path) => {
      await openApp(path, "STOCK_CLERK");

      await expect
        .element(page.getByText("Seu perfil não tem acesso a esta área"))
        .toBeVisible();
    },
  );
});

describe("the frame of the screens", () => {
  it("says the name of the screen that opened, and not of the first", async () => {
    const router = await openApp("/app/produtos", "ADMIN");
    await expect
      .element(page.getByRole("heading", { level: 1, name: "Produtos" }))
      .toBeVisible();
    // The lists say how many they found the same way.
    const said = (name: string) =>
      [...document.querySelectorAll("p[aria-live=polite].sr-only")].filter(
        (place) => place.textContent === name,
      ).length;
    expect(said("Produtos")).toBe(0);

    await router.navigate("/app/clientes");

    await expect.poll(() => said("Clientes")).toBe(1);
  });

  it("uses no id twice, with the menu of the phone open", async () => {
    await page.viewport(375, 812);
    await openApp("/app/produtos", "ADMIN");

    await page.getByRole("button", { name: "Abrir menu" }).click();
    await expect.element(page.getByRole("dialog")).toBeVisible();

    const ids = [...document.querySelectorAll("[id]")].map(({ id }) => id);
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  });
});

describe("the lab", () => {
  const banner = () =>
    page.getByRole("complementary", { name: "Sessão de laboratório" });

  it("opens to ADMIN, and its session follows to the other screens", async () => {
    const { service } = labApi({ session: labSessionOf() });
    const router = await openApp("/app/laboratorio", "ADMIN", service);

    await expect
      .element(page.getByRole("heading", { level: 1, name: "Laboratório" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("region", { name: "Sessão lab-7F3K" }))
      .toBeVisible();
    // The page of the lab already says it.
    expect(banner().elements()).toEqual([]);

    await router.navigate("/app/produtos");
    await expect
      .element(banner())
      .toMatchTextContent(/Sessão de laboratório ativa/);
  });

  it.each<UserProfile>(["ATTENDANT", "STOCK_CLERK", "FINANCE"])(
    "refuses %s",
    async (profile) => {
      await openApp("/app/laboratorio", profile);

      await expect
        .element(page.getByText("Seu perfil não tem acesso a esta área"))
        .toBeVisible();
    },
  );
});
