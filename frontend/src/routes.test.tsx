import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { createMemoryRouter, RouterProvider } from "react-router";
import { render } from "vitest-browser-react";

import { ToastProvider } from "./components/ui/toast/ToastProvider";
import type { ProductId } from "./domain/ids";
import type { UserProfile } from "./domain/userProfile";
import { servicesWith } from "./pages/app/records/screenHarness";
import type { ProductService } from "./services/productService";
import { ServicesContext } from "./services/servicesContext";
import { endDemoSession, startDemoSession } from "./session/demoSession";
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
  };
}

/** The routes of the application, opened at the address, in a session. */
async function openApp(path: string, profile: UserProfile) {
  startDemoSession(profile);
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  await render(
    <ServicesContext value={servicesWith({ products: someProducts() })}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </ServicesContext>,
  );
  return router;
}

afterEach(() => {
  endDemoSession();
});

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
