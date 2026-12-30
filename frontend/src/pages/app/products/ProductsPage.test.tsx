import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import type { ProductId } from "../../../domain/ids";
import type { ProductCategory } from "../../../domain/product";
import type { UserProfile } from "../../../domain/userProfile";
import { normalizeText } from "../../../lib/text";
import { paginate } from "../../../lib/pagination";
import { sortRows } from "../../../lib/sort";
import type { InventoryService } from "../../../services/inventoryService";
import type {
  ProductQuery,
  ProductService,
  ProductSummary,
} from "../../../services/productService";
import { ServiceError } from "../../../services/serviceCall";
import { deferred, renderScreen } from "../records/screenHarness";
import { ProductsPage } from "./ProductsPage";

function product(
  n: number,
  name: string,
  category: ProductCategory,
  priceCents: number,
  active = true,
): ProductSummary {
  return {
    id: `0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f${String(n).padStart(4, "0")}` as ProductId,
    sku: `SKU-${String(n).padStart(3, "0")}`,
    name,
    category,
    priceCents,
    active,
  };
}

const CATALOG: ProductSummary[] = [
  product(1, "Garrafa térmica 1 L", "KITCHEN", 8990),
  product(2, "Grampeador de mesa", "OFFICE", 2590),
  product(3, "Detergente neutro 5 L", "CLEANING", 3870, false),
  product(4, "Cafeteira elétrica", "APPLIANCES", 21990),
];

/**
 * A substitute of the contract, as the API answers it: filters, order and
 * pages of 20 over the rows given. It records each query it gets.
 */
function productsOver(rows: readonly ProductSummary[]) {
  const queries: ProductQuery[] = [];
  const list = vi.fn<ProductService["list"]>(async (query) => {
    queries.push(query);
    const term = normalizeText(query.search ?? "");
    const found = rows.filter(
      (row) =>
        (term === "" ||
          normalizeText(row.name).includes(term) ||
          normalizeText(row.sku).includes(term)) &&
        (query.category === undefined || row.category === query.category) &&
        (query.active === undefined || row.active === query.active),
    );
    const column = query.sortColumn ?? "sku";
    const sorted = sortRows(
      found,
      (row) =>
        column === "price"
          ? row.priceCents
          : column === "name"
            ? row.name
            : row.sku,
      query.direction ?? "asc",
    );
    return paginate(sorted, query.page ?? 1, 20);
  });
  const unused = () => Promise.reject(new Error("not in this test"));
  const service: ProductService = {
    list,
    get: unused,
    create: unused,
    update: unused,
    activate: unused,
    deactivate: unused,
    delete: unused,
  };
  return { service, queries, list };
}

/** The stock of these products: 7 units available of each one it knows. */
function stockOf(rows: readonly ProductSummary[]) {
  const balances = vi.fn<InventoryService["balances"]>(async (query) =>
    paginate(
      rows
        .filter((row) => query.productIds?.includes(row.id))
        .map((row) => ({
          productId: row.id,
          sku: row.sku,
          name: row.name,
          active: row.active,
          physical: 9,
          reserved: 2,
          available: 7,
          minimum: 3,
          alert: "NORMAL" as const,
        })),
      1,
      20,
    ),
  );
  const unused = () => Promise.reject(new Error("not in this test"));
  const service: InventoryService = {
    balances,
    balance: unused,
    movements: unused,
    adjust: unused,
  };
  return { service, balances };
}

async function showProducts(
  products: ProductService,
  {
    path = "/app/produtos",
    profile = "ADMIN" as UserProfile,
    inventory = stockOf(CATALOG).service,
  } = {},
) {
  return renderScreen({
    path,
    profile,
    services: { products, inventory },
    routes: [
      { path: "produtos", Component: ProductsPage },
      { path: "produtos/novo", element: <h1>Novo produto</h1> },
      { path: "produtos/:id", element: <h1>Um produto</h1> },
    ],
  });
}

const table = () => page.getByRole("table", { name: "Produtos" });

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe("the product list (T09)", () => {
  it("shows the products of the API, by SKU, with their situation", async () => {
    const { service } = productsOver(CATALOG);
    await showProducts(service);

    await expect.element(table()).toBeVisible();
    const rows = table().getByRole("row");
    await expect
      .element(rows.nth(1))
      .toHaveTextContent("SKU-001Garrafa térmica 1 LCozinhaR$ 89,907Ativo");
    await expect
      .element(rows.nth(3))
      .toHaveTextContent("SKU-003Detergente neutro 5 LLimpezaR$ 38,707Inativo");
    await expect
      .element(page.getByText("Mostrando 1–4 de 4 produtos"))
      .toBeVisible();
  });

  it("asks the stock what is available of the products it shows", async () => {
    const { service, balances } = stockOf(CATALOG.slice(1));
    await showProducts(productsOver(CATALOG).service, { inventory: service });

    const rows = table().getByRole("row");
    await expect.element(rows.nth(2)).toMatchTextContent(/25,907Ativo/);
    // The stock has not heard of the first one yet: no number is made up.
    await expect.element(rows.nth(1)).toMatchTextContent(/89,90—Ativo/);
    expect(balances.mock.calls.map(([query]) => query)).toEqual([
      { productIds: CATALOG.map((row) => row.id) },
    ]);
  });

  // The products do not depend on the stock: only its column says so.
  it("works without the stock, saying it is not available now", async () => {
    const { service } = stockOf(CATALOG);
    await showProducts(productsOver(CATALOG).service, {
      inventory: {
        ...service,
        balances: () =>
          Promise.reject(
            new ServiceError(
              "UNAVAILABLE",
              "Não foi possível carregar o estoque agora.",
            ),
          ),
      },
    });

    await expect
      .element(table().getByRole("row").nth(1))
      .toMatchTextContent(/89,90indisponível agoraAtivo/);
    expect(page.getByRole("alert").elements()).toEqual([]);
  });

  it("does not wait for the stock to show the products", async () => {
    const answer =
      deferred<Awaited<ReturnType<InventoryService["balances"]>>>();
    const { service } = stockOf(CATALOG);
    await showProducts(productsOver(CATALOG).service, {
      inventory: { ...service, balances: () => answer.promise },
    });

    await expect
      .element(table().getByRole("row").nth(1))
      .toMatchTextContent(/Garrafa térmica 1 LCozinhaR\$ 89,90Ativo/);
    answer.resolve(paginate([], 1, 20));
    await expect
      .element(table().getByRole("row").nth(1))
      .toMatchTextContent(/89,90—Ativo/);
  });

  it("shows placeholders while the API answers, and says it is loading", async () => {
    const answer = deferred<Awaited<ReturnType<ProductService["list"]>>>();
    const { service } = productsOver(CATALOG);
    const slow: ProductService = { ...service, list: () => answer.promise };
    await showProducts(slow);

    await expect
      .element(page.getByText("Carregando produtos…"))
      .toBeInTheDocument();
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();

    answer.resolve(paginate(CATALOG, 1, 20));
    await expect.element(table()).toBeVisible();
    expect(document.querySelector("[aria-busy='true']")).toBeNull();
  });

  it("asks the API once for a search, and puts it in the address", async () => {
    const { service, queries } = productsOver(CATALOG);
    const { router } = await showProducts(service);
    await expect.element(table()).toBeVisible();

    // The word at once: useSearchBox.test.tsx has the letters and the pause.
    await userEvent.fill(
      page.getByRole("searchbox", { name: "Buscar produto" }),
      "gramp",
    );

    await expect.element(table().getByRole("row")).toHaveLength(2);
    expect(queries.map((q) => q.search)).toEqual([undefined, "gramp"]);
    expect(router.state.location.search).toBe("?busca=gramp");
  });

  it("shows the search of the address again after Back", async () => {
    const { service } = productsOver(CATALOG);
    const { router } = await showProducts(service, {
      path: "/app/produtos?busca=garrafa",
    });
    const box = page.getByRole("searchbox", { name: "Buscar produto" });
    await expect.element(table().getByRole("row")).toHaveLength(2);

    await userEvent.clear(box);
    await userEvent.type(box, "caf");
    await expect.poll(() => router.state.location.search).toBe("?busca=caf");
    // As a person would, Back comes after the list shows the new search.
    await expect
      .element(table().getByRole("row").nth(1))
      .toMatchTextContent(/Cafeteira/);
    await router.navigate(-1);

    await expect.element(box).toHaveValue("garrafa");
    await expect
      .element(table().getByRole("row").nth(1))
      .toMatchTextContent(/Garrafa térmica/);
  });

  it("filters by category and situation, in the address too", async () => {
    const { service, queries } = productsOver(CATALOG);
    const { router } = await showProducts(service);
    await expect.element(table()).toBeVisible();

    await userEvent.selectOptions(
      page.getByRole("combobox", { name: "Categoria" }),
      "Limpeza",
    );
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: "Situação" }),
      "Inativos",
    );

    // The only product of cleaning is inactive: the table is the same
    // after each filter, so the test waits for the query of both.
    await expect
      .poll(() => queries.at(-1))
      .toMatchObject({
        category: "CLEANING",
        active: false,
        page: 1,
      });
    await expect.element(table().getByRole("row")).toHaveLength(2);
    expect(router.state.location.search).toBe(
      "?categoria=CLEANING&situacao=inativo",
    );
  });

  it("opens with the filters of the address", async () => {
    const { service, queries } = productsOver(CATALOG);
    await showProducts(service, {
      path: "/app/produtos?busca=caf&categoria=APPLIANCES&situacao=ativo&ordem=price&sentido=desc&pagina=2",
    });

    await expect
      .element(page.getByRole("searchbox", { name: "Buscar produto" }))
      .toHaveValue("caf");
    expect(queries[0]).toEqual({
      search: "caf",
      category: "APPLIANCES",
      active: true,
      sortColumn: "price",
      direction: "desc",
      page: 2,
    });
  });

  it("sorts by the column clicked, then the other way", async () => {
    const { service, queries } = productsOver(CATALOG);
    await showProducts(service);
    await expect.element(table()).toBeVisible();

    await userEvent.click(page.getByRole("button", { name: "Preço" }));
    await expect
      .element(table().getByRole("row").nth(1))
      .toMatchTextContent(/Grampeador/);
    await userEvent.click(page.getByRole("button", { name: "Preço" }));
    await expect
      .element(table().getByRole("row").nth(1))
      .toMatchTextContent(/Cafeteira/);

    expect(queries.slice(1).map((q) => [q.sortColumn, q.direction])).toEqual([
      ["price", "asc"],
      ["price", "desc"],
    ]);
  });

  it("goes to the next page of 20", async () => {
    const many = Array.from({ length: 23 }, (_, i) =>
      product(i + 1, `Produto ${i + 1}`, "OFFICE", 1000 + i),
    );
    const { service, queries } = productsOver(many);
    const { router } = await showProducts(service);
    await expect
      .element(page.getByText("Mostrando 1–20 de 23 produtos"))
      .toBeVisible();

    await userEvent.click(page.getByRole("button", { name: /próxima/i }));

    await expect
      .element(page.getByText("Mostrando 21–23 de 23 produtos"))
      .toBeVisible();
    expect(queries.at(-1)?.page).toBe(2);
    expect(router.state.location.search).toBe("?pagina=2");
  });

  it("opens a product from its row", async () => {
    const { router } = await showProducts(productsOver(CATALOG).service);

    await userEvent.click(table().getByRole("link", { name: "SKU-002" }));

    await expect
      .element(page.getByRole("heading", { name: "Um produto" }))
      .toBeVisible();
    expect(router.state.location.pathname).toBe(
      `/app/produtos/${CATALOG[1].id}`,
    );
  });
});

describe("the way back to the product list", () => {
  it("goes with the product and with a new one", async () => {
    const { router } = await showProducts(productsOver(CATALOG).service, {
      path: "/app/produtos?situacao=ativo&ordem=price&sentido=desc",
    });
    const listSearch = "?situacao=ativo&ordem=price&sentido=desc";

    await userEvent.click(table().getByRole("link").first());
    await expect
      .element(page.getByRole("heading", { name: "Um produto" }))
      .toBeVisible();
    expect(router.state.location.state).toEqual({ listSearch });

    await router.navigate(-1);
    await userEvent.click(page.getByRole("link", { name: "Novo produto" }));
    await expect
      .element(page.getByRole("heading", { name: "Novo produto" }))
      .toBeVisible();
    expect(router.state.location.state).toEqual({ listSearch });
  });
});

describe("the empty product list", () => {
  it("invites who manages products to register the first one", async () => {
    await showProducts(productsOver([]).service);

    await expect
      .element(page.getByText("Nenhum produto cadastrado ainda"))
      .toBeVisible();
    await userEvent.click(
      page.getByRole("link", { name: "Cadastrar o primeiro produto" }),
    );
    await expect
      .element(page.getByRole("heading", { name: "Novo produto" }))
      .toBeVisible();
  });

  it.each<UserProfile>(["ATTENDANT", "STOCK_CLERK", "FINANCE"])(
    "offers no registration to %s",
    async (profile) => {
      await showProducts(productsOver([]).service, { profile });

      await expect
        .element(
          page.getByText(
            "Os produtos aparecem aqui quando um administrador os cadastrar.",
          ),
        )
        .toBeVisible();
      expect(page.getByRole("link", { name: /produto/i }).elements()).toEqual(
        [],
      );
    },
  );

  it("says no product passes the filters, and clears them", async () => {
    const { service } = productsOver(CATALOG);
    const { router } = await showProducts(service, {
      path: "/app/produtos?busca=inexistente&categoria=OFFICE&ordem=name&sentido=desc",
    });

    await expect
      .element(page.getByText("Nenhum resultado para esses filtros"))
      .toBeVisible();
    await userEvent.click(
      page.getByRole("button", { name: "Limpar filtros" }).last(),
    );

    await expect.element(table()).toBeVisible();
    // The order is not a filter, so it stays.
    expect(router.state.location.search).toBe("?ordem=name&sentido=desc");
    await expect
      .element(page.getByRole("searchbox", { name: "Buscar produto" }))
      .toHaveFocus();
  });
});

describe("a product list that fails", () => {
  it("says what failed and tries again with the same filters", async () => {
    const { service, queries } = productsOver(CATALOG);
    let fail = true;
    const flaky: ProductService = {
      ...service,
      list: (query, options) => {
        if (fail) {
          queries.push(query);
          return Promise.reject(
            new ServiceError(
              "UNAVAILABLE",
              "Não foi possível carregar os produtos agora.",
            ),
          );
        }
        return service.list(query, options);
      },
    };
    await showProducts(flaky, { path: "/app/produtos?categoria=OFFICE" });

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/^Não foi possível carregar os produtos agora\./);
    fail = false;
    await userEvent.click(page.getByRole("button", { name: "Tentar de novo" }));

    await expect.element(table()).toBeVisible();
    expect(queries.map((q) => q.category)).toEqual(["OFFICE", "OFFICE"]);
  });
});

describe("the product list for each profile", () => {
  it("offers a new product to who manages products", async () => {
    await showProducts(productsOver(CATALOG).service);

    await expect
      .element(page.getByRole("link", { name: "Novo produto" }))
      .toBeVisible();
  });

  it.each<UserProfile>(["ATTENDANT", "STOCK_CLERK", "FINANCE"])(
    "lists without a new product for %s",
    async (profile) => {
      await showProducts(productsOver(CATALOG).service, { profile });

      await expect.element(table()).toBeVisible();
      expect(
        page.getByRole("link", { name: "Novo produto" }).elements(),
      ).toEqual([]);
    },
  );
});

// Beside the menu, the table does not fit a window of 1024 px.
describe.each([390, 1024])("the product list at %i px", (width) => {
  it("shows cards and an order to choose, instead of the table", async () => {
    await page.viewport(width, 844);
    const { service, queries } = productsOver(CATALOG);
    await showProducts(service);

    await expect
      .element(page.getByRole("list", { name: "Produtos" }))
      .toBeVisible();
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: "Ordenar por" }),
      "Maior preço primeiro",
    );

    await expect
      .element(
        page.getByRole("list", { name: "Produtos" }).getByRole("link").first(),
      )
      .toMatchTextContent(/Cafeteira elétrica/);
    expect(queries.at(-1)).toMatchObject({
      sortColumn: "price",
      direction: "desc",
    });
  });
});
