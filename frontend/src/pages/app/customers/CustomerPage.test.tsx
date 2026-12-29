import type { InitialEntry } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import type { Customer } from "../../../domain/customer";
import type { CustomerId } from "../../../domain/ids";
import type { UserProfile } from "../../../domain/userProfile";
import type {
  CustomerDetail,
  CustomerDraft,
  CustomerService,
} from "../../../services/customerService";
import type { OrderService } from "../../../services/orderService";
import { ServiceError } from "../../../services/serviceCall";
import { orderOf, ordersApi } from "../orders/fakeOrders";
import { deferred, renderScreen } from "../records/screenHarness";
import { CustomerPage, NewCustomerPage } from "./CustomerPage";

const ANA_ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0101" as CustomerId;

/** Fictitious data: the documents only have valid check digits. */
const ANA: Customer = {
  id: ANA_ID,
  kind: "PERSON",
  name: "Ana Souza",
  document: "52998224725",
  email: "ana.souza@exemplo.com.br",
  phone: "31987654321",
  address: {
    postalCode: "30140071",
    street: "Rua dos Exemplos",
    number: "120",
    complement: null,
    district: "Centro",
    city: "Belo Horizonte",
    state: "MG",
  },
  active: true,
  inUse: true,
  createdAt: "2026-11-02T13:00:00Z",
  updatedAt: "2026-11-02T13:00:00Z",
  version: 2,
};

const SERRA_AZUL: Customer = {
  ...ANA,
  id: "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0102" as CustomerId,
  kind: "COMPANY",
  name: "Empório Serra Azul Ltda",
  document: "11222333000181",
  email: "compras@serraazul.exemplo.com.br",
};

function detailOf(customer: Customer): CustomerDetail {
  return { customer };
}

/**
 * A substitute of the contract that behaves as the API does: versions,
 * a document only one customer has, and a conflict for a change over an
 * old version. Someone else can change a customer in the middle of a test.
 */
function customersApi(initial: readonly Customer[] = [ANA]) {
  const saved = new Map(initial.map((customer) => [customer.id, customer]));
  let next = 200;

  function taken(document: string, except?: CustomerId) {
    return [...saved.values()].some(
      (customer) => customer.document === document && customer.id !== except,
    );
  }

  function documentTaken() {
    return new ServiceError("INVALID", "Confira os campos destacados.", {
      fields: [{ field: "document", rule: "Unique" }],
    });
  }

  function change(id: CustomerId, changes: Partial<Customer>) {
    const current = saved.get(id);
    if (!current) throw new Error(`No customer ${id}`);
    const changed: Customer = {
      ...current,
      ...changes,
      version: current.version + 1,
      updatedAt: "2026-12-15T15:30:00Z",
    };
    saved.set(id, changed);
    return changed;
  }

  const service = {
    list: vi.fn<CustomerService["list"]>(() =>
      Promise.reject(new Error("not in this test")),
    ),
    get: vi.fn<CustomerService["get"]>(async (id) => {
      const customer = saved.get(id);
      return customer ? detailOf(customer) : null;
    }),
    create: vi.fn<CustomerService["create"]>(async (draft) => {
      if (taken(draft.document)) throw documentTaken();
      const id =
        `0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f${String(next++).padStart(4, "0")}` as CustomerId;
      const customer: Customer = {
        id,
        ...draft,
        active: true,
        inUse: false,
        createdAt: "2026-12-15T15:00:00Z",
        updatedAt: "2026-12-15T15:00:00Z",
        version: 0,
      };
      saved.set(id, customer);
      return customer;
    }),
    update: vi.fn<CustomerService["update"]>(async ({ id, version }, draft) => {
      const current = saved.get(id);
      if (!current) {
        throw new ServiceError("NOT_FOUND", "Este cliente não existe mais.");
      }
      if (current.version !== version) {
        throw new ServiceError(
          "OUTDATED",
          "Este cliente mudou depois que você o abriu. Confira a versão atual antes de salvar.",
        );
      }
      if (taken(draft.document, id)) throw documentTaken();
      return change(id, draft);
    }),
    activate: vi.fn<CustomerService["activate"]>(async (id) => {
      change(id, { active: true });
    }),
    deactivate: vi.fn<CustomerService["deactivate"]>(async (id) => {
      change(id, { active: false });
    }),
    delete: vi.fn<CustomerService["delete"]>(async ({ id, version }) => {
      const current = saved.get(id);
      if (!current) {
        throw new ServiceError("NOT_FOUND", "Este cliente não existe mais.");
      }
      if (current.inUse) {
        throw new ServiceError(
          "IN_USE",
          "Este cliente já foi usado em pedidos e não pode ser excluído. Você pode desativá-lo.",
        );
      }
      if (current.version !== version) {
        throw new ServiceError(
          "OUTDATED",
          "Este cliente mudou depois que você o abriu, e nada foi excluído. Confira a versão atual.",
        );
      }
      saved.delete(id);
    }),
  } satisfies CustomerService;

  return { service, saved, changeBySomeoneElse: change };
}

async function openCustomer(
  customers: CustomerService,
  path: InitialEntry,
  profile: UserProfile = "ATTENDANT",
  orders: OrderService = ordersApi().service,
) {
  return renderScreen({
    path,
    profile,
    services: { customers, orders },
    routes: [
      { path: "clientes", element: <h1>Lista de clientes</h1> },
      { path: "clientes/novo", Component: NewCustomerPage },
      { path: "clientes/:id", Component: CustomerPage },
      { path: "pedidos/:id", element: <h1>Um pedido</h1> },
    ],
  });
}

const field = (name: string) => page.getByRole("textbox", { name });
const select = (name: string) => page.getByRole("combobox", { name });
const save = () => page.getByRole("button", { name: "Salvar cliente" });

async function fillNewCompany() {
  await userEvent.selectOptions(select("Tipo de cliente"), "Pessoa jurídica");
  await userEvent.type(field("Razão social"), "Papelaria Modelo Ltda");
  await userEvent.type(field("CNPJ"), "12abc34501de35");
  await userEvent.type(field("E-mail"), "compras@exemplo.com.br");
  await userEvent.type(field("Telefone"), "3133334444");
  await userEvent.type(field("CEP"), "30140071");
  await userEvent.type(field("Rua"), "Avenida dos Exemplos");
  await userEvent.type(field("Número"), "S/N");
  await userEvent.type(field("Complemento"), "Loja 2");
  await userEvent.type(field("Bairro"), "Funcionários");
  await userEvent.type(field("Cidade"), "Belo Horizonte");
  await userEvent.selectOptions(select("UF"), "MG");
}

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe("a new customer (T08)", () => {
  it("is saved without punctuation, announced and opened", async () => {
    const api = customersApi();
    const { router } = await openCustomer(api.service, "/app/clientes/novo");

    await fillNewCompany();
    await expect.element(field("CNPJ")).toHaveValue("12.ABC.345/01DE-35");
    await expect.element(field("Telefone")).toHaveValue("(31) 3333-4444");
    await expect.element(field("CEP")).toHaveValue("30140-071");
    await userEvent.click(save());

    await expect
      .element(page.getByText("Cliente Papelaria Modelo Ltda cadastrado."))
      .toBeVisible();
    expect(api.service.create.mock.calls[0][0]).toEqual({
      kind: "COMPANY",
      name: "Papelaria Modelo Ltda",
      document: "12ABC34501DE35",
      email: "compras@exemplo.com.br",
      phone: "3133334444",
      address: {
        postalCode: "30140071",
        street: "Avenida dos Exemplos",
        number: "S/N",
        complement: "Loja 2",
        district: "Funcionários",
        city: "Belo Horizonte",
        state: "MG",
      },
    } satisfies CustomerDraft);
    await expect
      .element(page.getByRole("heading", { name: "Papelaria Modelo Ltda" }))
      .toBeVisible();
    await expect
      .poll(() => router.state.location.pathname)
      .toMatch(/^\/app\/clientes\/0190/);
    expect(router.state.historyAction).toBe("REPLACE");
  });

  it("swaps the labels of name and document with the kind", async () => {
    await openCustomer(customersApi().service, "/app/clientes/novo");

    await expect.element(field("Nome")).toBeVisible();
    await userEvent.type(field("CPF"), "52998224725");
    await userEvent.selectOptions(select("Tipo de cliente"), "Pessoa jurídica");

    await expect.element(field("Razão social")).toBeVisible();
    // The digits stay, with the punctuation of a CNPJ.
    await expect.element(field("CNPJ")).toHaveValue("52.998.224/725");
    expect(page.getByRole("textbox", { name: "CPF" }).elements()).toEqual([]);
  });

  it("says at each field what is missing, and focuses the first", async () => {
    const api = customersApi();
    await openCustomer(api.service, "/app/clientes/novo");

    await userEvent.click(save());

    await expect
      .element(field("Nome"))
      .toHaveAccessibleDescription(/Informe o nome\./);
    await expect.element(field("Nome")).toHaveFocus();
    await expect
      .element(field("CPF"))
      .toHaveAccessibleDescription(/Informe o CPF\./);
    await expect
      .element(field("E-mail"))
      .toHaveAccessibleDescription(/Informe o e-mail, que recebe os avisos/);
    await expect
      .element(field("CEP"))
      .toHaveAccessibleDescription(/Informe o CEP\./);
    await expect
      .element(select("UF"))
      .toHaveAccessibleDescription(/Escolha a UF\./);
    expect(api.service.create).not.toHaveBeenCalled();
  });

  it("checks the check digits of the CPF when the person leaves it", async () => {
    await openCustomer(customersApi().service, "/app/clientes/novo");

    await userEvent.type(field("CPF"), "52998224726");
    await userEvent.tab();

    await expect
      .element(field("CPF"))
      .toHaveAccessibleDescription(/CPF inválido\. Confira os 11 dígitos\./);
  });

  it("points at a document another customer has, as the API answers", async () => {
    const api = customersApi([
      { ...ANA, kind: "COMPANY", document: "12ABC34501DE35" },
    ]);
    await openCustomer(api.service, "/app/clientes/novo");

    await fillNewCompany();
    await userEvent.click(save());

    await expect
      .element(field("CNPJ"))
      .toHaveAccessibleDescription(/Já existe um cliente com este CNPJ\./);
    await expect.element(field("CNPJ")).toHaveFocus();
  });

  it("points at a field of the address the API refused", async () => {
    const api = customersApi();
    api.service.create.mockRejectedValueOnce(
      new ServiceError("INVALID", "Confira os campos destacados.", {
        fields: [{ field: "address.city", rule: "Size" }],
      }),
    );
    await openCustomer(api.service, "/app/clientes/novo");

    await fillNewCompany();
    await userEvent.click(save());

    await expect
      .element(field("Cidade"))
      .toHaveAccessibleDescription(/Use no máximo 80 caracteres\./);
    await expect.element(field("Cidade")).toHaveFocus();
  });

  it("saves once, however many times the button is pressed", async () => {
    const api = customersApi();
    const answer = deferred<Customer>();
    api.service.create.mockImplementationOnce(() => answer.promise);
    await openCustomer(api.service, "/app/clientes/novo");

    await fillNewCompany();
    await userEvent.click(save());
    await userEvent.click(page.getByRole("button", { name: "Salvando…" }), {
      force: true,
    });
    await userEvent.click(field("Rua"));
    await userEvent.keyboard("{Enter}");
    // A submit that reaches the form without the button, as a script
    // would send it, meets the guard of the form itself.
    document.querySelector("form")?.requestSubmit();

    answer.resolve({ ...ANA, name: "Papelaria Modelo Ltda" });
    await expect
      .element(page.getByText("Cliente Papelaria Modelo Ltda cadastrado."))
      .toBeVisible();
    expect(api.service.create).toHaveBeenCalledOnce();
  });

  it("keeps what was typed when the API cannot be reached", async () => {
    const api = customersApi();
    api.service.create.mockRejectedValueOnce(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível salvar o cliente agora.",
      ),
    );
    await openCustomer(api.service, "/app/clientes/novo");

    await fillNewCompany();
    await userEvent.click(save());

    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(
        "Não foi possível salvar o cliente agora. Os dados continuam no formulário.",
      );
    await expect.element(field("CNPJ")).toHaveValue("12.ABC.345/01DE-35");
  });
});

describe("a customer already saved (T08)", () => {
  it("opens with its values and saves a change over the version read", async () => {
    const api = customersApi();
    await openCustomer(api.service, `/app/clientes/${ANA_ID}`);

    await expect.element(field("CPF")).toHaveValue("529.982.247-25");
    await expect.element(field("Telefone")).toHaveValue("(31) 98765-4321");
    await expect.element(field("CEP")).toHaveValue("30140-071");
    await expect.element(select("UF")).toHaveValue("MG");
    await userEvent.type(field("Complemento"), "Apto 302");
    await userEvent.click(save());

    await expect
      .element(page.getByText("Cliente Ana Souza salvo."))
      .toBeVisible();
    expect(api.service.update).toHaveBeenCalledWith(
      { id: ANA_ID, version: 2 },
      expect.objectContaining({
        document: "52998224725",
        address: expect.objectContaining({ complement: "Apto 302" }),
      }),
    );
  });

  // RF05: the last ones here, and all of them in the list of orders.
  it("shows the last orders of the customer, with the way to each and to all", async () => {
    const { service } = ordersApi(
      [1, 2, 3, 4, 5, 6].map((n) => orderOf(1040 + n)),
    );
    const { router } = await openCustomer(
      customersApi().service,
      `/app/clientes/${ANA_ID}`,
      "ATTENDANT",
      service,
    );

    const orders = page.getByRole("list", { name: "Pedidos do cliente" });
    await expect
      .element(orders.getByRole("listitem").first())
      .toMatchTextContent(/Pedido 1046.*Pendente.*R\$\s269,70/);
    expect(orders.getByRole("listitem").elements()).toHaveLength(5);
    // Without those of the lab, as in every number of the screens.
    expect(service.list.mock.lastCall?.[0]).toEqual({
      customerId: ANA_ID,
      lab: false,
    });
    await expect
      .element(page.getByRole("link", { name: "Ver os 6 pedidos" }))
      .toHaveAttribute("href", `/app/pedidos?cliente=${ANA_ID}&origem=comum`);

    await userEvent.click(page.getByRole("link", { name: "Pedido 1046" }));
    await expect
      .element(page.getByRole("heading", { name: "Um pedido" }))
      .toBeVisible();
    expect(router.state.location.pathname).toBe("/app/pedidos/1046");
  });

  // RF05: only what was paid, and stayed paid, was bought.
  it("shows how much the customer bought", async () => {
    const { service } = ordersApi([
      orderOf(1041, { status: "DELIVERED", totalCents: 10_000 }),
      orderOf(1042, { status: "PAID", totalCents: 2_550 }),
      orderOf(1043, { status: "CANCELLED", totalCents: 90_000 }),
      orderOf(1044, { status: "AWAITING_PAYMENT", totalCents: 70_000 }),
    ]);
    await openCustomer(
      customersApi().service,
      `/app/clientes/${ANA_ID}`,
      "ATTENDANT",
      service,
    );

    await expect
      .element(page.getByText(/^Total comprado:/))
      .toMatchTextContent(/^Total comprado: R\$\s125,50 em 2 pedidos pagos$/);
    expect(service.indicators.mock.lastCall?.[0]).toEqual({
      customerId: ANA_ID,
    });
  });

  it("shows the orders without the total, when it cannot be read", async () => {
    const { service } = ordersApi([orderOf(1044)]);
    service.indicators.mockRejectedValue(
      new ServiceError("UNAVAILABLE", "Não foi possível."),
    );
    await openCustomer(
      customersApi().service,
      `/app/clientes/${ANA_ID}`,
      "ATTENDANT",
      service,
    );

    await expect
      .element(page.getByText(/^Total comprado:/))
      .toMatchTextContent(/^Total comprado: indisponível agora$/);
    await expect
      .element(page.getByRole("link", { name: "Pedido 1044" }))
      .toBeVisible();
  });

  it("goes on without the orders, when they cannot be read", async () => {
    const { service } = ordersApi();
    service.list.mockRejectedValueOnce(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível carregar os pedidos agora.",
      ),
    );
    await openCustomer(
      customersApi().service,
      `/app/clientes/${ANA_ID}`,
      "ATTENDANT",
      service,
    );

    await expect.element(field("Nome")).toHaveValue("Ana Souza");
    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/Não foi possível carregar os pedidos agora\./);
    await userEvent.click(page.getByRole("button", { name: "Tentar de novo" }));
    await expect.element(page.getByText("Nenhum pedido ainda.")).toBeVisible();
  });

  it("says it does not exist, for an address of no customer", async () => {
    await openCustomer(
      customersApi().service,
      "/app/clientes/0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f9999",
    );

    await expect
      .element(
        page.getByRole("heading", { name: "Não encontramos este cliente" }),
      )
      .toBeVisible();
  });

  it("says when it could not be read, and reads it again", async () => {
    const api = customersApi();
    api.service.get.mockRejectedValueOnce(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível carregar o cliente agora.",
      ),
    );
    await openCustomer(api.service, `/app/clientes/${ANA_ID}`);

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/^Não foi possível carregar o cliente agora\./);
    await userEvent.click(page.getByRole("button", { name: "Tentar de novo" }));

    await expect.element(field("Nome")).toHaveValue("Ana Souza");
  });
});

describe("a customer changed by someone else meanwhile", () => {
  it("saves nothing until the person chooses, then keeps both changes", async () => {
    const api = customersApi();
    await openCustomer(api.service, `/app/clientes/${ANA_ID}`);
    await expect.element(field("Nome")).toHaveValue("Ana Souza");

    api.changeBySomeoneElse(ANA_ID, { email: "ana@exemplo.com.br" });
    await userEvent.clear(field("Telefone"));
    await userEvent.type(field("Telefone"), "31912345678");
    await userEvent.click(save());

    const alert = page.getByRole("alert");
    await expect
      .element(alert)
      .toMatchTextContent(/Este cliente mudou depois que você o abriu/);
    await expect.element(alert).toMatchTextContent(/Mudaram: E-mail\./);
    await expect
      .element(field("E-mail"))
      .toHaveAccessibleDescription(/Valor atual: ana@exemplo\.com\.br/);
    await expect.element(save()).toBeDisabled();

    await userEvent.click(
      page.getByRole("button", { name: "Manter minhas alterações" }),
    );
    await expect.element(field("E-mail")).toHaveValue("ana@exemplo.com.br");
    await expect.element(field("Telefone")).toHaveValue("(31) 91234-5678");
    await userEvent.click(save());

    await expect
      .element(page.getByText("Cliente Ana Souza salvo."))
      .toBeVisible();
    expect(api.saved.get(ANA_ID)).toMatchObject({
      email: "ana@exemplo.com.br",
      phone: "31912345678",
      version: 4,
    });
  });

  it("takes the current version when asked", async () => {
    const api = customersApi();
    await openCustomer(api.service, `/app/clientes/${ANA_ID}`);
    await expect.element(field("Nome")).toHaveValue("Ana Souza");

    api.changeBySomeoneElse(ANA_ID, { name: "Ana Souza Lima" });
    await userEvent.clear(field("Nome"));
    await userEvent.type(field("Nome"), "Ana S.");
    await userEvent.click(save());
    await userEvent.click(
      page.getByRole("button", { name: "Usar a versão atual" }),
    );

    await expect.element(field("Nome")).toHaveValue("Ana Souza Lima");
    expect(api.service.update).toHaveBeenCalledOnce();
  });
});

describe("the situation of a customer", () => {
  it("is deactivated after a confirmation that names the customer", async () => {
    const api = customersApi();
    await openCustomer(api.service, `/app/clientes/${ANA_ID}`, "ADMIN");

    await userEvent.click(
      page.getByRole("button", { name: "Desativar cliente" }),
    );
    const dialog = page.getByRole("dialog", {
      name: "Desativar o cliente Ana Souza?",
    });
    await expect
      .element(dialog)
      .toMatchTextContent(
        /O cadastro e os pedidos já feitos continuam guardados/,
      );
    await userEvent.click(
      dialog.getByRole("button", { name: "Desativar cliente" }),
    );

    await expect.element(page.getByText("Cliente desativado.")).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Ativar cliente" }))
      .toBeVisible();
    expect(api.service.deactivate).toHaveBeenCalledExactlyOnceWith(ANA_ID);
    expect(api.saved.get(ANA_ID)?.active).toBe(false);
  });

  it("is activated again without a confirmation", async () => {
    const api = customersApi([{ ...ANA, active: false }]);
    await openCustomer(api.service, `/app/clientes/${ANA_ID}`, "ADMIN");

    await userEvent.click(page.getByRole("button", { name: "Ativar cliente" }));

    await expect.element(page.getByText("Cliente ativado.")).toBeVisible();
    expect(api.service.activate).toHaveBeenCalledExactlyOnceWith(ANA_ID);
  });

  // The Atendente edits customers, but only the Administrador changes their
  // situation; the heading still says whether the customer is active.
  it("is shown to ATTENDANT in the heading, without the action", async () => {
    await openCustomer(customersApi().service, `/app/clientes/${ANA_ID}`);

    await expect.element(field("Nome")).toHaveValue("Ana Souza");
    await expect.element(save()).toBeVisible();
    await expect
      .element(page.getByText("Ativo", { exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("heading", { name: "Situação" }))
      .not.toBeInTheDocument();
    expect(
      page
        .getByRole("button", { name: /^(Ativar|Desativar) cliente$/ })
        .elements(),
    ).toEqual([]);
    await expect
      .element(page.getByRole("button", { name: "Mais ações do cliente" }))
      .not.toBeInTheDocument();
  });
});

describe("the other actions of a customer", () => {
  const more = () =>
    page.getByRole("button", { name: "Mais ações do cliente" });
  const action = (name: string) => page.getByRole("menuitem", { name });

  /**
   * Takes the place of the clipboard of the browser, and answers what the
   * page copied. The real one belongs to the whole machine, and WebKit for
   * Windows may have none.
   */
  function clipboard(answer: () => Promise<void> = () => Promise.resolve()) {
    const writeText = vi.fn(answer);
    replaceClipboard({ writeText });
    return writeText;
  }

  function replaceClipboard(value: Partial<Clipboard> | undefined) {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value,
    });
  }

  afterEach(() => {
    // The one of the browser is in the prototype, and shows again.
    Reflect.deleteProperty(navigator, "clipboard");
  });

  it("wait beside the button of the situation, which stays", async () => {
    await openCustomer(
      customersApi().service,
      `/app/clientes/${ANA_ID}`,
      "ADMIN",
    );

    await expect
      .element(page.getByRole("button", { name: "Desativar cliente" }))
      .toBeVisible();
    await userEvent.click(more());
    await expect.element(action("Copiar CPF")).toBeVisible();

    expect(
      page
        .getByRole("menuitem")
        .elements()
        .map((item) => item.textContent),
    ).toEqual(["Copiar CPF", "Copiar link do cliente"]);
  });

  it("copy the CPF as the screen writes it, changing nothing", async () => {
    const api = customersApi();
    const copied = clipboard();
    await openCustomer(api.service, `/app/clientes/${ANA_ID}`, "ADMIN");

    await userEvent.click(more());
    await userEvent.click(action("Copiar CPF"));

    await expect.element(page.getByText("CPF copiado.")).toBeVisible();
    expect(copied).toHaveBeenCalledExactlyOnceWith("529.982.247-25");
    expect(api.service.update).not.toHaveBeenCalled();
    expect(api.service.activate).not.toHaveBeenCalled();
    expect(api.service.deactivate).not.toHaveBeenCalled();
  });

  it("copy the CNPJ of a company, and offer no CPF", async () => {
    const api = customersApi([SERRA_AZUL]);
    const copied = clipboard();
    await openCustomer(api.service, `/app/clientes/${SERRA_AZUL.id}`, "ADMIN");

    await userEvent.click(more());
    await expect.element(action("Copiar CNPJ")).toBeVisible();
    expect(action("Copiar CPF").elements()).toHaveLength(0);
    await userEvent.click(action("Copiar CNPJ"));

    await expect.element(page.getByText("CNPJ copiado.")).toBeVisible();
    expect(copied).toHaveBeenCalledExactlyOnceWith("11.222.333/0001-81");
    expect(api.service.update).not.toHaveBeenCalled();
  });

  it("copy a link with nothing but the id", async () => {
    const copied = clipboard();
    await openCustomer(
      customersApi().service,
      {
        pathname: `/app/clientes/${ANA_ID}`,
        state: { listSearch: "?busca=ana" },
      },
      "ADMIN",
    );

    await userEvent.click(more());
    await userEvent.click(action("Copiar link do cliente"));

    await expect.element(page.getByText("Link copiado.")).toBeVisible();
    expect(copied).toHaveBeenCalledExactlyOnceWith(
      `${window.location.origin}/app/clientes/${ANA_ID}`,
    );
  });

  it("say when the browser has no clipboard to offer", async () => {
    // As in a page without HTTPS.
    replaceClipboard(undefined);
    await openCustomer(
      customersApi().service,
      `/app/clientes/${ANA_ID}`,
      "ADMIN",
    );

    await userEvent.click(more());
    await userEvent.click(action("Copiar CPF"));

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/Não foi possível copiar o CPF\./);
    await expect
      .element(page.getByText("CPF copiado."))
      .not.toBeInTheDocument();
  });

  it("stay open to who has unsaved changes, with the saved values", async () => {
    const api = customersApi();
    const copied = clipboard();
    await openCustomer(api.service, `/app/clientes/${ANA_ID}`, "ADMIN");
    // The very field the menu copies: another CPF, valid and not saved.
    await userEvent.fill(field("CPF"), "111.444.777-35");
    await expect.element(field("CPF")).toHaveValue("111.444.777-35");
    await expect
      .element(page.getByRole("button", { name: "Desativar cliente" }))
      .toBeDisabled();

    await userEvent.click(more());
    await userEvent.click(action("Copiar CPF"));

    await expect.element(page.getByText("CPF copiado.")).toBeVisible();
    expect(copied).toHaveBeenCalledExactlyOnceWith("529.982.247-25");
    await expect.element(field("CPF")).toHaveValue("111.444.777-35");
    expect(api.service.update).not.toHaveBeenCalled();
  });

  it("follow what was just saved, as the confirmation does", async () => {
    const copied = clipboard();
    await openCustomer(
      customersApi().service,
      `/app/clientes/${ANA_ID}`,
      "ADMIN",
    );
    await userEvent.fill(field("CPF"), "111.444.777-35");
    await userEvent.fill(field("Nome"), "Ana Souza Lima");
    await userEvent.click(save());
    await expect
      .element(page.getByText("Cliente Ana Souza Lima salvo."))
      .toBeVisible();

    await userEvent.click(more());
    await userEvent.click(action("Copiar CPF"));
    await expect.element(page.getByText("CPF copiado.")).toBeVisible();
    expect(copied).toHaveBeenCalledExactlyOnceWith("111.444.777-35");

    await userEvent.click(
      page.getByRole("button", { name: "Desativar cliente" }),
    );
    await expect
      .element(
        page.getByRole("dialog", {
          name: "Desativar o cliente Ana Souza Lima?",
        }),
      )
      .toBeVisible();
  });

  it("copy, in a conflict, what the other person saved", async () => {
    const api = customersApi();
    const copied = clipboard();
    await openCustomer(api.service, `/app/clientes/${ANA_ID}`, "ADMIN");
    await userEvent.fill(field("Nome"), "Ana S. Lima");
    api.changeBySomeoneElse(ANA_ID, {
      document: "11144477735",
      active: false,
    });
    await userEvent.click(save());
    // The card already shows the situation the other person left.
    await expect
      .element(page.getByRole("button", { name: "Ativar cliente" }))
      .toBeVisible();

    await userEvent.click(more());
    await userEvent.click(action("Copiar CPF"));

    await expect.element(page.getByText("CPF copiado.")).toBeVisible();
    expect(copied).toHaveBeenCalledExactlyOnceWith("111.444.777-35");
  });
});

describe("deleting a customer for good (RN17)", () => {
  const more = () =>
    page.getByRole("button", { name: "Mais ações do cliente" });
  const action = () =>
    page.getByRole("menuitem", { name: "Excluir definitivamente" });
  const dialog = () => page.getByRole("dialog");
  const confirm = () =>
    dialog().getByRole("button", { name: "Excluir definitivamente" });

  async function askToDelete() {
    await userEvent.click(more());
    await userEvent.click(action());
    await expect.element(dialog()).toBeVisible();
  }

  it.each([
    ["CPF", "with its punctuation", "529.982.247-25"],
    ["CPF", "without punctuation", "52998224725"],
    ["CNPJ", "with its punctuation", "11.222.333/0001-81"],
  ])("takes the %s %s: %s", async (label, _how, typed) => {
    const customer =
      label === "CPF"
        ? { ...ANA, inUse: false }
        : { ...SERRA_AZUL, inUse: false };
    const api = customersApi([customer]);
    const { router } = await openCustomer(
      api.service,
      {
        pathname: `/app/clientes/${customer.id}`,
        state: { listSearch: "?busca=a" },
      },
      "ADMIN",
    );

    await askToDelete();
    await expect
      .element(dialog())
      .toHaveAccessibleName(
        `Excluir definitivamente o cliente ${customer.name}?`,
      );
    await userEvent.fill(
      dialog().getByRole("textbox", { name: `${label} do cliente` }),
      typed,
    );
    await userEvent.click(confirm());

    await expect
      .element(page.getByRole("heading", { name: "Lista de clientes" }))
      .toBeVisible();
    await expect
      .element(page.getByText(`Cliente ${customer.name} excluído.`))
      .toBeVisible();
    expect(api.service.delete).toHaveBeenCalledExactlyOnceWith(
      { id: customer.id, version: 2 },
      customer.document,
    );
    expect(router.state.location.search).toBe("?busca=a");
    expect(router.state.historyAction).toBe("REPLACE");
  });

  it("waits for the document of this customer", async () => {
    const api = customersApi([{ ...ANA, inUse: false }]);
    await openCustomer(api.service, `/app/clientes/${ANA_ID}`, "ADMIN");
    await askToDelete();

    for (const typed of ["", "529.982.247-2", "111.444.777-35", "Ana Souza"]) {
      await userEvent.fill(dialog().getByRole("textbox"), typed);
      await expect.element(confirm()).toBeDisabled();
      dialog().element().querySelector("form")?.requestSubmit();
    }
    expect(api.service.delete).not.toHaveBeenCalled();
  });

  it("is not offered for a customer with orders, and says why", async () => {
    await openCustomer(
      customersApi().service,
      `/app/clientes/${ANA_ID}`,
      "ADMIN",
    );

    await expect
      .element(
        page.getByText(
          "Já foi usado em pedidos: pode ser desativado, mas não excluído.",
        ),
      )
      .toBeVisible();
    await userEvent.click(more());
    await expect
      .element(page.getByRole("menuitem", { name: "Copiar CPF" }))
      .toBeVisible();
    await expect.element(action()).not.toBeInTheDocument();
  });

  it("gives up when the first order comes with the window open", async () => {
    const api = customersApi([{ ...ANA, inUse: false }]);
    await openCustomer(api.service, `/app/clientes/${ANA_ID}`, "ADMIN");
    await askToDelete();
    await userEvent.fill(dialog().getByRole("textbox"), ANA.document);
    api.changeBySomeoneElse(ANA_ID, { inUse: true });

    await userEvent.click(confirm());

    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(
        "Este cliente já foi usado em pedidos e não pode ser excluído. Você pode desativá-lo.",
      );
    await expect.element(dialog()).not.toBeInTheDocument();
    await expect.element(page.getByText(/^Já foi usado/)).toBeVisible();
    expect(api.saved.has(ANA_ID)).toBe(true);
  });

  // ATTENDANT creates and edits customers, and never meets the deletion.
  it("is not shown to ATTENDANT, nor why it would be refused", async () => {
    for (const inUse of [true, false]) {
      const { screen } = await openCustomer(
        customersApi([{ ...ANA, inUse }]).service,
        `/app/clientes/${ANA_ID}`,
      );
      await expect.element(field("Nome")).toHaveValue("Ana Souza");
      await expect.element(more()).not.toBeInTheDocument();
      await expect.element(page.getByText(/exclu/i)).not.toBeInTheDocument();
      await screen.unmount();
    }
  });
});

describe("leaving the form of a customer", () => {
  const LIST_SEARCH = "?situacao=ativo&pagina=2";
  const question = () =>
    page.getByRole("dialog", { name: "Sair sem salvar as alterações?" });
  const back = () => page.getByRole("link", { name: "Voltar para clientes" });

  it("goes back to the list with the filters the person had", async () => {
    const { router } = await openCustomer(customersApi().service, {
      pathname: `/app/clientes/${ANA_ID}`,
      state: { listSearch: LIST_SEARCH },
    });

    await userEvent.click(back());

    await expect
      .element(page.getByRole("heading", { name: "Lista de clientes" }))
      .toBeVisible();
    expect(router.state.location.search).toBe(LIST_SEARCH);
  });

  it("keeps the way back after a new one is saved, without a question", async () => {
    const { router } = await openCustomer(customersApi().service, {
      pathname: "/app/clientes/novo",
      state: { listSearch: LIST_SEARCH },
    });
    await expect
      .element(page.getByRole("link", { name: "Cancelar" }))
      .toHaveAttribute("href", `/app/clientes${LIST_SEARCH}`);

    await fillNewCompany();
    // Not even for a moment: the window would take the focus.
    const opened = vi.spyOn(HTMLDialogElement.prototype, "showModal");
    await userEvent.click(save());

    await expect
      .poll(() => router.state.location.pathname)
      .not.toMatch(/novo$/);
    await expect
      .element(back())
      .toHaveAttribute("href", `/app/clientes${LIST_SEARCH}`);
    expect(opened).not.toHaveBeenCalled();
    opened.mockRestore();
  });

  it("asks when there are changes, and not after they are discarded", async () => {
    const { router } = await openCustomer(
      customersApi().service,
      `/app/clientes/${ANA_ID}`,
    );
    await expect.element(field("Nome")).toHaveValue("Ana Souza");
    await userEvent.type(field("Nome"), " X");

    await userEvent.click(back());
    await expect.element(question()).toBeVisible();
    await userEvent.click(
      page.getByRole("button", { name: "Continuar editando" }),
    );
    await expect.element(field("Nome")).toHaveValue("Ana Souza X");
    expect(router.state.location.pathname).toBe(`/app/clientes/${ANA_ID}`);

    await userEvent.click(
      page.getByRole("button", { name: "Descartar alterações" }),
    );
    await userEvent.click(back());
    await expect
      .element(page.getByRole("heading", { name: "Lista de clientes" }))
      .toBeVisible();
  });
});

describe("a customer for who only views customers", () => {
  it("shows its values to FINANCE, without a form or actions", async () => {
    await openCustomer(
      customersApi().service,
      `/app/clientes/${ANA_ID}`,
      "FINANCE",
    );

    await expect
      .element(page.getByRole("heading", { name: "Ana Souza" }))
      .toBeVisible();
    await expect.element(page.getByText("529.982.247-25")).toBeVisible();
    await expect.element(page.getByText(/CEP 30140-071/)).toBeVisible();
    expect(page.getByRole("textbox").elements()).toEqual([]);
    expect(page.getByRole("button").elements()).toEqual([]);
  });
});
