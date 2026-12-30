import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import type { CustomerKind } from "../../../domain/customer";
import type { CustomerId } from "../../../domain/ids";
import type { UserProfile } from "../../../domain/userProfile";
import { normalizeDocument } from "../../../lib/documents";
import { paginate } from "../../../lib/pagination";
import { sortRows } from "../../../lib/sort";
import { normalizeText } from "../../../lib/text";
import type {
  CustomerQuery,
  CustomerService,
  CustomerSummary,
} from "../../../services/customerService";
import type { OrderService } from "../../../services/orderService";
import { ServiceError } from "../../../services/serviceCall";
import { renderScreen } from "../records/screenHarness";
import { orderOf, ordersApi } from "../orders/fakeOrders";
import { CustomersPage } from "./CustomersPage";

/** Fictitious customers; the documents only have valid check digits. */
function customer(
  n: number,
  name: string,
  kind: CustomerKind,
  document: string,
  active = true,
): CustomerSummary {
  return {
    id: `0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f${String(n).padStart(4, "0")}` as CustomerId,
    kind,
    name,
    document,
    email: `contato${n}@exemplo.com.br`,
    phone: "31987654321",
    active,
  };
}

const CUSTOMERS: CustomerSummary[] = [
  customer(1, "Ana Souza", "PERSON", "52998224725"),
  customer(2, "Papelaria Modelo Ltda", "COMPANY", "11444777000161"),
  customer(3, "Bruno Lima", "PERSON", "11144477735", false),
  customer(4, "Comércio Alfa Ltda", "COMPANY", "12ABC34501DE35"),
];

/** Two orders of the first customer, and none of the others. */
const ordersOfAna = () =>
  ordersApi(
    [1041, 1042].map((number) =>
      orderOf(number, { customer: { id: CUSTOMERS[0].id, name: "Ana Souza" } }),
    ),
  );

/**
 * A substitute of the contract, as the API answers it: the search looks in
 * the name and in the document without punctuation, and the list goes by
 * name in pages of 20.
 */
function customersOver(rows: readonly CustomerSummary[]) {
  const queries: CustomerQuery[] = [];
  const list = vi.fn<CustomerService["list"]>(async (query) => {
    queries.push(query);
    const term = normalizeText(query.search ?? "");
    const document = normalizeDocument(query.search ?? "");
    const found = rows.filter(
      (row) =>
        (term === "" ||
          normalizeText(row.name).includes(term) ||
          (document !== "" && row.document.includes(document))) &&
        (query.active === undefined || row.active === query.active),
    );
    return paginate(
      sortRows(found, (row) => row.name, query.direction ?? "asc"),
      query.page ?? 1,
      20,
    );
  });
  const unused = () => Promise.reject(new Error("not in this test"));
  const service: CustomerService = {
    list,
    get: unused,
    create: unused,
    update: unused,
    activate: unused,
    deactivate: unused,
    delete: unused,
  };
  return { service, queries };
}

async function showCustomers(
  customers: CustomerService,
  {
    path = "/app/clientes",
    profile = "ATTENDANT" as UserProfile,
    orders = ordersOfAna().service as OrderService,
  } = {},
) {
  return renderScreen({
    path,
    profile,
    services: { customers, orders },
    routes: [
      { path: "clientes", Component: CustomersPage },
      { path: "clientes/novo", element: <h1>Novo cliente</h1> },
      { path: "clientes/:id", element: <h1>Um cliente</h1> },
    ],
  });
}

const table = () => page.getByRole("table", { name: "Clientes" });
const searchBox = () => page.getByRole("searchbox", { name: "Buscar cliente" });

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe("the customer list (T07)", () => {
  it("shows name, document, kind, e-mail, phone and situation, by name", async () => {
    await showCustomers(customersOver(CUSTOMERS).service);

    await expect.element(table()).toBeVisible();
    expect(
      table()
        .getByRole("columnheader")
        .elements()
        .map((th) => th.textContent),
    ).toEqual(["Nome", "Documento", "Contato", "Situação", "Pedidos"]);
    const rows = table().getByRole("row");
    await expect
      .element(rows.nth(1))
      .toHaveTextContent(
        "Ana Souza529.982.247-25Pessoa físicacontato1@exemplo.com.br(31) 98765-4321Ativo2",
      );
    await expect
      .element(rows.nth(3))
      .toMatchTextContent(
        /Comércio Alfa Ltda12\.ABC\.345\/01DE-35Pessoa jurídica/,
      );
  });

  // They are of the orders, which are asked once for the whole page.
  it("shows how many orders each customer has", async () => {
    const { service } = ordersOfAna();
    await showCustomers(customersOver(CUSTOMERS).service, { orders: service });

    const rows = table().getByRole("row");
    await expect.element(rows.nth(1)).toMatchTextContent(/^Ana Souza.*Ativo2$/);
    await expect.element(rows.nth(2)).toMatchTextContent(/^Bruno.*Inativo0$/);
    expect(service.countByCustomer.mock.calls.map(([ids]) => ids)).toEqual([
      expect.arrayContaining(CUSTOMERS.map((row) => row.id)),
    ]);

    await page.viewport(360, 740);
    await expect
      .element(page.getByRole("list", { name: "Clientes" }))
      .toMatchTextContent(/Pedidos: 2/);
  });

  it("works without the orders, saying they are not available now", async () => {
    const { service } = ordersApi();
    service.countByCustomer.mockRejectedValue(
      new ServiceError("UNAVAILABLE", "Não foi possível."),
    );
    await showCustomers(customersOver(CUSTOMERS).service, { orders: service });

    await expect
      .element(table().getByRole("row").nth(1))
      .toMatchTextContent(/^Ana Souza.*Ativoindisponível agora$/);
  });

  it.each([
    ["papelaria", "Papelaria Modelo Ltda"],
    ["529.982.247-25", "Ana Souza"],
    ["0001-61", "Papelaria Modelo Ltda"],
    ["12.abc.345", "Comércio Alfa Ltda"],
  ])("finds by name or document: %s", async (search, name) => {
    const { service, queries } = customersOver(CUSTOMERS);
    const { router } = await showCustomers(service);
    await expect.element(table()).toBeVisible();

    // The word at once: useSearchBox.test.tsx has the letters and the pause.
    await userEvent.fill(searchBox(), search);

    await expect.element(table().getByRole("row")).toHaveLength(2);
    await expect
      .element(table().getByRole("row").nth(1))
      .toMatchTextContent(name);
    expect(queries.map((q) => q.search)).toEqual([undefined, search]);
    expect(new URLSearchParams(router.state.location.search).get("busca")).toBe(
      search,
    );
  });

  it("filters by situation and sorts by name the other way", async () => {
    const { service, queries } = customersOver(CUSTOMERS);
    const { router } = await showCustomers(service);
    await expect.element(table()).toBeVisible();

    await userEvent.selectOptions(
      page.getByRole("combobox", { name: "Situação" }),
      "Ativos",
    );
    // The list is by name already: a click turns it the other way.
    await userEvent.click(page.getByRole("button", { name: "Nome" }));

    await expect
      .element(table().getByRole("row").nth(1))
      .toMatchTextContent(/Papelaria Modelo/);
    await expect.element(table().getByRole("row")).toHaveLength(4);
    expect(queries.at(-1)).toEqual({
      search: undefined,
      active: true,
      sortColumn: "name",
      direction: "desc",
      page: 1,
    });
    expect(router.state.location.search).toBe("?situacao=ativo&sentido=desc");
  });

  it("goes to the next page of 20", async () => {
    const many = Array.from({ length: 21 }, (_, i) =>
      customer(
        i + 1,
        `Cliente ${String(i + 1).padStart(2, "0")}`,
        "PERSON",
        "52998224725",
      ),
    );
    const { service, queries } = customersOver(many);
    await showCustomers(service);
    await expect
      .element(page.getByText("Mostrando 1–20 de 21 clientes"))
      .toBeVisible();

    await userEvent.click(page.getByRole("button", { name: /próxima/i }));

    await expect
      .element(page.getByText("Mostrando 21–21 de 21 clientes"))
      .toBeVisible();
    expect(queries.at(-1)?.page).toBe(2);
  });

  it("opens a customer from its row", async () => {
    const { router } = await showCustomers(customersOver(CUSTOMERS).service);

    await userEvent.click(table().getByRole("link", { name: "Bruno Lima" }));

    await expect
      .element(page.getByRole("heading", { name: "Um cliente" }))
      .toBeVisible();
    expect(router.state.location.pathname).toBe(
      `/app/clientes/${CUSTOMERS[2].id}`,
    );
  });
});

describe("the way back to the customer list", () => {
  it("goes with the customer and with a new one", async () => {
    const { router } = await showCustomers(customersOver(CUSTOMERS).service, {
      path: "/app/clientes?situacao=ativo&sentido=desc",
    });
    const listSearch = "?situacao=ativo&sentido=desc";

    await userEvent.click(table().getByRole("link").first());
    await expect
      .element(page.getByRole("heading", { name: "Um cliente" }))
      .toBeVisible();
    expect(router.state.location.state).toEqual({ listSearch });

    await router.navigate(-1);
    await userEvent.click(page.getByRole("link", { name: "Novo cliente" }));
    await expect
      .element(page.getByRole("heading", { name: "Novo cliente" }))
      .toBeVisible();
    expect(router.state.location.state).toEqual({ listSearch });
  });
});

describe("the customer list without customers", () => {
  it("invites who manages customers to register the first one", async () => {
    await showCustomers(customersOver([]).service);

    await expect
      .element(page.getByText("Nenhum cliente cadastrado ainda"))
      .toBeVisible();
    await userEvent.click(
      page.getByRole("link", { name: "Cadastrar o primeiro cliente" }),
    );
    await expect
      .element(page.getByRole("heading", { name: "Novo cliente" }))
      .toBeVisible();
  });

  it("offers no registration to who only views customers", async () => {
    await showCustomers(customersOver([]).service, { profile: "FINANCE" });

    await expect
      .element(
        page.getByText(
          "Os clientes aparecem aqui quando o atendimento os cadastrar.",
        ),
      )
      .toBeVisible();
    expect(page.getByRole("link", { name: /cliente/i }).elements()).toEqual([]);
  });

  it("says no customer passes the filters, and clears them", async () => {
    const { router } = await showCustomers(customersOver(CUSTOMERS).service, {
      path: "/app/clientes?busca=zzz&situacao=inativo&sentido=desc",
    });

    await expect
      .element(page.getByText("Nenhum resultado para esses filtros"))
      .toBeVisible();
    await userEvent.click(
      page.getByRole("button", { name: "Limpar filtros" }).last(),
    );

    await expect.element(table()).toBeVisible();
    await expect.element(searchBox()).toHaveValue("");
    expect(router.state.location.search).toBe("?sentido=desc");
  });

  it("says what failed and tries again with the same filters", async () => {
    const { service, queries } = customersOver(CUSTOMERS);
    let fail = true;
    const flaky: CustomerService = {
      ...service,
      list: (query, options) => {
        if (fail) {
          queries.push(query);
          return Promise.reject(
            new ServiceError(
              "UNAVAILABLE",
              "Não foi possível carregar os clientes agora.",
            ),
          );
        }
        return service.list(query, options);
      },
    };
    await showCustomers(flaky, { path: "/app/clientes?situacao=inativo" });

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/^Não foi possível carregar os clientes agora\./);
    fail = false;
    await userEvent.click(page.getByRole("button", { name: "Tentar de novo" }));

    await expect.element(table()).toBeVisible();
    expect(queries.map((q) => q.active)).toEqual([false, false]);
  });
});

describe("the customer list for each profile", () => {
  it.each<UserProfile>(["ADMIN", "ATTENDANT"])(
    "offers a new customer to %s",
    async (profile) => {
      await showCustomers(customersOver(CUSTOMERS).service, { profile });

      await expect
        .element(page.getByRole("link", { name: "Novo cliente" }))
        .toBeVisible();
    },
  );

  it("lists without a new customer for FINANCE", async () => {
    await showCustomers(customersOver(CUSTOMERS).service, {
      profile: "FINANCE",
    });

    await expect.element(table()).toBeVisible();
    expect(page.getByRole("link", { name: "Novo cliente" }).elements()).toEqual(
      [],
    );
  });
});

// Beside the menu, the table does not fit a window of 1024 px.
describe.each([390, 1024])("the customer list at %i px", (width) => {
  it("shows cards and the order to choose", async () => {
    await page.viewport(width, 844);
    const { service, queries } = customersOver(CUSTOMERS);
    await showCustomers(service);

    const cards = page.getByRole("list", { name: "Clientes" });
    await expect.element(cards).toBeVisible();
    await userEvent.selectOptions(
      page.getByRole("combobox", { name: "Ordenar por" }),
      "Nome, de Z a A",
    );

    await expect
      .element(cards.getByRole("link").first())
      .toMatchTextContent(/Papelaria Modelo Ltda/);
    expect(queries.at(-1)?.direction).toBe("desc");
  });
});
