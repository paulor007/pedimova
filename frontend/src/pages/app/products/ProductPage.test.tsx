import type { InitialEntry } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import type { ProductId } from "../../../domain/ids";
import type { Product } from "../../../domain/product";
import type { UserProfile } from "../../../domain/userProfile";
import type {
  ProductDraft,
  ProductService,
} from "../../../services/productService";
import { ServiceError } from "../../../services/serviceCall";
import { deferred, renderScreen } from "../records/screenHarness";
import { NewProductPage, ProductPage } from "./ProductPage";

const BOTTLE_ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0001" as ProductId;
const STAPLER_ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f0002" as ProductId;

const BOTTLE: Product = {
  id: BOTTLE_ID,
  sku: "COZ-001",
  name: "Garrafa térmica 1 L",
  description: "Aço inox, tampa de rosca.",
  category: "KITCHEN",
  priceCents: 8990,
  minimumStock: 5,
  active: true,
  inUse: true,
  createdAt: "2026-11-02T13:00:00Z",
  updatedAt: "2026-11-02T13:00:00Z",
  version: 3,
};

const STAPLER: Product = {
  ...BOTTLE,
  id: STAPLER_ID,
  sku: "ESC-002",
  name: "Grampeador de mesa",
  description: "",
  category: "OFFICE",
  priceCents: 2590,
  inUse: false,
  version: 0,
};

/**
 * A substitute of the contract that behaves as the API does: versions that
 * grow at each change, a SKU that only one product has, and a conflict
 * for a change over an old version. Someone else can change a product in
 * the middle of a test.
 */
function productsApi(initial: readonly Product[] = [BOTTLE, STAPLER]) {
  const saved = new Map(initial.map((product) => [product.id, product]));
  let next = initial.length + 1;

  function skuTaken(sku: string, except?: ProductId) {
    return [...saved.values()].some(
      (product) => product.sku === sku && product.id !== except,
    );
  }

  function taken() {
    return new ServiceError("INVALID", "Confira os campos destacados.", {
      fields: [{ field: "sku", rule: "Unique" }],
    });
  }

  function change(id: ProductId, changes: Partial<Product>) {
    const current = saved.get(id);
    if (!current) throw new Error(`No product ${id}`);
    const changed: Product = {
      ...current,
      ...changes,
      version: current.version + 1,
      updatedAt: "2026-12-15T15:30:00Z",
    };
    saved.set(id, changed);
    return changed;
  }

  const service = {
    list: vi.fn<ProductService["list"]>(() =>
      Promise.reject(new Error("not in this test")),
    ),
    get: vi.fn<ProductService["get"]>(async (id) => saved.get(id) ?? null),
    create: vi.fn<ProductService["create"]>(async (draft) => {
      if (skuTaken(draft.sku)) throw taken();
      const id =
        `0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f${String(next++).padStart(4, "0")}` as ProductId;
      const product: Product = {
        id,
        ...draft,
        active: true,
        inUse: false,
        createdAt: "2026-12-15T15:00:00Z",
        updatedAt: "2026-12-15T15:00:00Z",
        version: 0,
      };
      saved.set(id, product);
      return product;
    }),
    update: vi.fn<ProductService["update"]>(async ({ id, version }, draft) => {
      const current = saved.get(id);
      if (!current) {
        throw new ServiceError("NOT_FOUND", "Este produto não existe mais.");
      }
      if (current.version !== version) {
        throw new ServiceError(
          "OUTDATED",
          "Este produto mudou depois que você o abriu. Confira a versão atual antes de salvar.",
        );
      }
      if (skuTaken(draft.sku, id)) throw taken();
      return change(id, draft);
    }),
    activate: vi.fn<ProductService["activate"]>(async (id) => {
      change(id, { active: true });
    }),
    deactivate: vi.fn<ProductService["deactivate"]>(async (id) => {
      change(id, { active: false });
    }),
    delete: vi.fn<ProductService["delete"]>(async ({ id, version }) => {
      const current = saved.get(id);
      if (!current) {
        throw new ServiceError("NOT_FOUND", "Este produto não existe mais.");
      }
      if (current.inUse) {
        throw new ServiceError(
          "IN_USE",
          "Este produto já foi usado em pedidos ou no estoque e não pode ser excluído. Você pode desativá-lo.",
        );
      }
      if (current.version !== version) {
        throw new ServiceError(
          "OUTDATED",
          "Este produto mudou depois que você o abriu, e nada foi excluído. Confira a versão atual.",
        );
      }
      saved.delete(id);
    }),
  } satisfies ProductService;

  return {
    service,
    saved,
    /** A change made in another tab or by another person */
    changeBySomeoneElse: change,
  };
}

async function openProduct(
  products: ProductService,
  path: InitialEntry,
  profile: UserProfile = "ADMIN",
) {
  return renderScreen({
    path,
    profile,
    services: { products },
    routes: [
      { path: "produtos", element: <h1>Lista de produtos</h1> },
      { path: "produtos/novo", Component: NewProductPage },
      { path: "produtos/:id", Component: ProductPage },
    ],
  });
}

const field = (name: string) => page.getByRole("textbox", { name });
/** An amount as the fields show it, with the space of the locale. */
const money = (amount: string) => `R$\u00a0${amount}`;
const save = () => page.getByRole("button", { name: "Salvar produto" });

async function fillNewProduct() {
  await userEvent.type(field("SKU"), "esc-010");
  await userEvent.type(field("Nome"), "Caneta esferográfica azul");
  await userEvent.selectOptions(
    page.getByRole("combobox", { name: "Categoria" }),
    "Escritório",
  );
  await userEvent.type(field("Preço"), "350");
  await userEvent.clear(field("Estoque mínimo"));
  await userEvent.type(field("Estoque mínimo"), "40");
}

beforeEach(async () => {
  await page.viewport(1280, 900);
});

describe("a new product (T10)", () => {
  it("is saved, announced and opened at its own address", async () => {
    const api = productsApi();
    const { router } = await openProduct(api.service, "/app/produtos/novo");

    await fillNewProduct();
    await userEvent.click(save());

    await expect
      .element(page.getByText("Produto ESC-010 cadastrado."))
      .toBeVisible();
    expect(api.service.create).toHaveBeenCalledOnce();
    expect(api.service.create.mock.calls[0][0]).toEqual({
      sku: "ESC-010",
      name: "Caneta esferográfica azul",
      description: "",
      category: "OFFICE",
      priceCents: 350,
      minimumStock: 40,
    } satisfies ProductDraft);
    const created = [...api.saved.values()].find((p) => p.sku === "ESC-010");
    await expect
      .element(page.getByRole("heading", { name: "Caneta esferográfica azul" }))
      .toBeVisible();
    await expect
      .poll(() => router.state.location.pathname)
      .toBe(`/app/produtos/${created?.id}`);
    // Back goes to where the person came from, not to an empty form.
    expect(router.state.historyAction).toBe("REPLACE");
  });

  it("says at each field what is missing, and focuses the first", async () => {
    const api = productsApi();
    await openProduct(api.service, "/app/produtos/novo");

    await userEvent.click(save());

    await expect
      .element(field("SKU"))
      .toHaveAccessibleDescription(/Informe o SKU\./);
    await expect.element(field("SKU")).toHaveFocus();
    await expect
      .element(field("Nome"))
      .toHaveAccessibleDescription(/Informe o nome do produto\./);
    await expect
      .element(page.getByRole("combobox", { name: "Categoria" }))
      .toHaveAccessibleDescription(/Escolha a categoria\./);
    expect(api.service.create).not.toHaveBeenCalled();
  });

  it("checks a field when the person leaves it", async () => {
    await openProduct(productsApi().service, "/app/produtos/novo");

    await userEvent.type(field("SKU"), "esc 10");
    await expect.element(field("SKU")).toHaveValue("ESC 10");
    await expect
      .element(field("SKU"))
      .not.toHaveAccessibleDescription(/Use letras/);
    await userEvent.tab();

    await expect
      .element(field("SKU"))
      .toHaveAccessibleDescription(
        /Use letras maiúsculas e números, com hífen entre as partes, como ESC-010\./,
      );
  });

  it("takes no more letters than the API keeps", async () => {
    await openProduct(productsApi().service, "/app/produtos/novo");

    await expect.element(field("SKU")).toHaveAttribute("maxlength", "32");
    await expect.element(field("Nome")).toHaveAttribute("maxlength", "120");
    await expect
      .element(field("Descrição"))
      .toHaveAttribute("maxlength", "2000");
  });

  it("points at a SKU another product has, as the API answers", async () => {
    const api = productsApi();
    await openProduct(api.service, "/app/produtos/novo");

    await fillNewProduct();
    await userEvent.clear(field("SKU"));
    await userEvent.type(field("SKU"), "COZ-001");
    await userEvent.click(save());

    await expect
      .element(field("SKU"))
      .toHaveAccessibleDescription(/Já existe um produto com este SKU\./);
    await expect.element(field("SKU")).toHaveFocus();
    // A new SKU clears what the API said about the old one.
    await userEvent.type(field("SKU"), "X");
    await expect
      .element(field("SKU"))
      .not.toHaveAccessibleDescription(/Já existe/);
  });

  it("saves once, however many times the button is pressed", async () => {
    const api = productsApi();
    const answer = deferred<Product>();
    api.service.create.mockImplementationOnce(() => answer.promise);
    await openProduct(api.service, "/app/produtos/novo");

    await fillNewProduct();
    await userEvent.click(save());
    await expect
      .element(page.getByRole("button", { name: "Salvando…" }))
      .toHaveAttribute("aria-disabled", "true");
    // The button says it is busy; a click that reaches it anyway, and an
    // Enter in a field, send nothing more.
    await userEvent.click(page.getByRole("button", { name: "Salvando…" }), {
      force: true,
    });
    await userEvent.click(field("Nome"));
    await userEvent.keyboard("{Enter}");
    // A submit that reaches the form without the button, as a script
    // would send it, meets the guard of the form itself.
    document.querySelector("form")?.requestSubmit();

    answer.resolve({ ...STAPLER, id: BOTTLE_ID, sku: "ESC-010" });
    await expect
      .element(page.getByText("Produto ESC-010 cadastrado."))
      .toBeVisible();
    expect(api.service.create).toHaveBeenCalledOnce();
  });

  it("keeps what was typed when the API cannot be reached", async () => {
    const api = productsApi();
    api.service.create.mockRejectedValueOnce(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível salvar o produto agora.",
      ),
    );
    await openProduct(api.service, "/app/produtos/novo");

    await fillNewProduct();
    await userEvent.click(save());

    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(
        "Não foi possível salvar o produto agora. Os dados continuam no formulário.",
      );
    await expect
      .element(field("Nome"))
      .toHaveValue("Caneta esferográfica azul");

    await userEvent.click(save());
    await expect
      .element(page.getByText("Produto ESC-010 cadastrado."))
      .toBeVisible();
  });
});

describe("a product already saved (T10)", () => {
  it("opens with its values and saves a change over the version read", async () => {
    const api = productsApi();
    const { router } = await openProduct(
      api.service,
      `/app/produtos/${BOTTLE_ID}`,
    );

    await expect.element(field("Nome")).toHaveValue("Garrafa térmica 1 L");
    await expect.element(field("Preço")).toHaveValue(money("89,90"));
    await expect.element(field("Estoque mínimo")).toHaveValue("5");
    await userEvent.clear(field("Nome"));
    await userEvent.type(field("Nome"), "Garrafa térmica 1,2 L");
    await userEvent.click(save());

    await expect
      .element(page.getByText("Produto COZ-001 salvo."))
      .toBeVisible();
    expect(api.service.update).toHaveBeenCalledWith(
      { id: BOTTLE_ID, version: 3 },
      expect.objectContaining({ name: "Garrafa térmica 1,2 L" }),
    );
    await expect
      .element(page.getByRole("heading", { name: "Garrafa térmica 1,2 L" }))
      .toBeVisible();
    expect(router.state.location.pathname).toBe(`/app/produtos/${BOTTLE_ID}`);

    // The next change goes over the version just saved.
    await userEvent.clear(field("Estoque mínimo"));
    await userEvent.type(field("Estoque mínimo"), "8");
    await userEvent.click(save());
    await expect
      .poll(() => api.service.update.mock.calls.at(-1)?.[0])
      .toEqual({ id: BOTTLE_ID, version: 4 });
  });

  it("puts back the saved values when the changes are discarded", async () => {
    await openProduct(productsApi().service, `/app/produtos/${BOTTLE_ID}`);

    await userEvent.clear(field("Nome"));
    await userEvent.type(field("Nome"), "Outro nome");
    await userEvent.click(
      page.getByRole("button", { name: "Descartar alterações" }),
    );

    await expect.element(field("Nome")).toHaveValue("Garrafa térmica 1 L");
    expect(
      page.getByRole("button", { name: "Descartar alterações" }).elements(),
    ).toEqual([]);
  });

  it("says it does not exist, for an address of no product", async () => {
    await openProduct(
      productsApi().service,
      "/app/produtos/0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f9999",
    );

    await expect
      .element(
        page.getByRole("heading", { name: "Não encontramos este produto" }),
      )
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Ver produtos" }))
      .toBeVisible();
  });

  it("does not ask the API for an address that is not an id", async () => {
    const api = productsApi();
    await openProduct(api.service, "/app/produtos/garrafa");

    await expect
      .element(
        page.getByRole("heading", { name: "Não encontramos este produto" }),
      )
      .toBeVisible();
    expect(api.service.get).not.toHaveBeenCalled();
  });

  it("says when it could not be read, and reads it again", async () => {
    const api = productsApi();
    api.service.get.mockRejectedValueOnce(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível carregar o produto agora.",
      ),
    );
    await openProduct(api.service, `/app/produtos/${BOTTLE_ID}`);

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/^Não foi possível carregar o produto agora\./);
    await userEvent.click(page.getByRole("button", { name: "Tentar de novo" }));

    await expect.element(field("Nome")).toHaveValue("Garrafa térmica 1 L");
  });
});

describe("a product changed by someone else meanwhile", () => {
  async function meetTheConflict() {
    const api = productsApi();
    await openProduct(api.service, `/app/produtos/${BOTTLE_ID}`);
    await expect.element(field("Nome")).toHaveValue("Garrafa térmica 1 L");

    api.changeBySomeoneElse(BOTTLE_ID, { priceCents: 9490 });
    await userEvent.clear(field("Nome"));
    await userEvent.type(field("Nome"), "Garrafa térmica inox");
    await userEvent.click(save());

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/Este produto mudou depois que você o abriu/);
    return api;
  }

  it("saves nothing, and tells what the other person changed", async () => {
    const api = await meetTheConflict();

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/Mudaram: Preço\./);
    await expect
      .element(field("Preço"))
      .toHaveAccessibleDescription(/Valor atual: R\$\s94,90/);
    await expect.element(field("Nome")).toHaveValue("Garrafa térmica inox");
    await expect.element(save()).toBeDisabled();
    expect(api.service.update).toHaveBeenCalledOnce();
    expect(api.saved.get(BOTTLE_ID)?.name).toBe("Garrafa térmica 1 L");
  });

  it("takes the current version, leaving the changes made here", async () => {
    const api = await meetTheConflict();

    await userEvent.click(
      page.getByRole("button", { name: "Usar a versão atual" }),
    );

    await expect.element(field("Nome")).toHaveValue("Garrafa térmica 1 L");
    await expect.element(field("Preço")).toHaveValue(money("94,90"));
    expect(page.getByRole("alert").elements()).toEqual([]);
    await expect.element(save()).toBeEnabled();
    expect(api.service.update).toHaveBeenCalledOnce();
  });

  it("keeps the changes made here over the current version, when asked", async () => {
    const api = await meetTheConflict();

    await userEvent.click(
      page.getByRole("button", { name: "Manter minhas alterações" }),
    );
    // The field the other person changed takes their value.
    await expect.element(field("Preço")).toHaveValue(money("94,90"));
    await expect.element(field("Nome")).toHaveValue("Garrafa térmica inox");
    await userEvent.click(save());

    await expect
      .element(page.getByText("Produto COZ-001 salvo."))
      .toBeVisible();
    expect(api.service.update.mock.calls.at(-1)).toEqual([
      { id: BOTTLE_ID, version: 4 },
      expect.objectContaining({
        name: "Garrafa térmica inox",
        priceCents: 9490,
      }),
    ]);
  });
});

describe("the situation of a product", () => {
  it("is deactivated after a confirmation, and read again", async () => {
    const api = productsApi();
    await openProduct(api.service, `/app/produtos/${BOTTLE_ID}`);

    await userEvent.click(
      page.getByRole("button", { name: "Desativar produto" }),
    );
    const dialog = page.getByRole("dialog", {
      name: "Desativar o produto COZ-001?",
    });
    await expect.element(dialog).toBeVisible();
    await userEvent.click(
      dialog.getByRole("button", { name: "Desativar produto" }),
    );

    await expect.element(page.getByText("Produto desativado.")).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Ativar produto" }))
      .toBeVisible();
    expect(api.service.deactivate).toHaveBeenCalledExactlyOnceWith(BOTTLE_ID);
    expect(api.service.get).toHaveBeenCalledTimes(2);
    // The form follows the version the change made, so saving does not
    // meet a conflict of its own.
    await userEvent.clear(field("Nome"));
    await userEvent.type(field("Nome"), "Garrafa térmica 1 L preta");
    await userEvent.click(save());
    await expect
      .element(page.getByText("Produto COZ-001 salvo."))
      .toBeVisible();
    expect(api.service.update.mock.calls[0][0]).toEqual({
      id: BOTTLE_ID,
      version: 4,
    });
  });

  it("stays when the confirmation is declined", async () => {
    const api = productsApi();
    await openProduct(api.service, `/app/produtos/${BOTTLE_ID}`);

    await userEvent.click(
      page.getByRole("button", { name: "Desativar produto" }),
    );
    await userEvent.click(
      page.getByRole("button", { name: "Manter produto ativo" }),
    );

    expect(api.service.deactivate).not.toHaveBeenCalled();
    await expect
      .element(page.getByRole("button", { name: "Desativar produto" }))
      .toBeVisible();
  });

  it("is activated without a confirmation", async () => {
    const api = productsApi([{ ...BOTTLE, active: false }]);
    await openProduct(api.service, `/app/produtos/${BOTTLE_ID}`);

    await userEvent.click(page.getByRole("button", { name: "Ativar produto" }));

    await expect.element(page.getByText("Produto ativado.")).toBeVisible();
    expect(api.service.activate).toHaveBeenCalledExactlyOnceWith(BOTTLE_ID);
    await expect
      .element(page.getByRole("button", { name: "Desativar produto" }))
      .toBeVisible();
  });

  it("waits for the changes of the form to be saved or discarded", async () => {
    await openProduct(productsApi().service, `/app/produtos/${BOTTLE_ID}`);

    await userEvent.type(field("Nome"), " preta");

    const button = page.getByRole("button", { name: "Desativar produto" });
    await expect.element(button).toBeDisabled();
    await expect
      .element(button)
      .toHaveAccessibleDescription(
        "Salve ou descarte as alterações antes de mudar a situação.",
      );
  });

  it("says when it could not change, and keeps the situation", async () => {
    const api = productsApi();
    api.service.deactivate.mockRejectedValueOnce(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível ativar ou desativar o produto agora.",
      ),
    );
    await openProduct(api.service, `/app/produtos/${BOTTLE_ID}`);

    await userEvent.click(
      page.getByRole("button", { name: "Desativar produto" }),
    );
    const dialog = page.getByRole("dialog");
    await userEvent.click(
      dialog.getByRole("button", { name: "Desativar produto" }),
    );

    await expect
      .element(dialog)
      .toMatchTextContent(
        /Não foi possível ativar ou desativar o produto agora\./,
      );
    expect(api.saved.get(BOTTLE_ID)?.active).toBe(true);
  });
});

describe("the other actions of a product", () => {
  const more = () =>
    page.getByRole("button", { name: "Mais ações do produto" });
  const action = (name: string) => page.getByRole("menuitem", { name });

  /**
   * Takes the place of the clipboard of the browser, and answers what the
   * page copied. The real one belongs to the whole machine, and WebKit for
   * Windows may have none.
   */
  function clipboard(answer: () => Promise<void> = () => Promise.resolve()) {
    const writeText = vi.fn(answer);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    return writeText;
  }

  afterEach(() => {
    // The one of the browser is in the prototype, and shows again.
    Reflect.deleteProperty(navigator, "clipboard");
  });

  it("wait beside the button of the situation, which stays", async () => {
    await openProduct(productsApi().service, `/app/produtos/${BOTTLE_ID}`);

    await expect
      .element(page.getByRole("button", { name: "Desativar produto" }))
      .toBeVisible();
    await userEvent.click(more());
    await expect.element(action("Copiar SKU")).toBeVisible();

    expect(
      page
        .getByRole("menuitem")
        .elements()
        .map((item) => item.textContent),
    ).toEqual(["Copiar SKU", "Copiar link do produto"]);
  });

  it("copy the SKU as the screen writes it, changing nothing", async () => {
    const api = productsApi();
    const copied = clipboard();
    await openProduct(api.service, `/app/produtos/${BOTTLE_ID}`);

    await userEvent.click(more());
    await userEvent.click(action("Copiar SKU"));

    await expect.element(page.getByText("SKU copiado.")).toBeVisible();
    expect(copied).toHaveBeenCalledExactlyOnceWith("COZ-001");
    expect(api.service.update).not.toHaveBeenCalled();
    expect(api.service.activate).not.toHaveBeenCalled();
    expect(api.service.deactivate).not.toHaveBeenCalled();
  });

  it("copy a link with nothing but the id", async () => {
    const copied = clipboard();
    await openProduct(productsApi().service, {
      pathname: `/app/produtos/${BOTTLE_ID}`,
      state: { listSearch: "?busca=ana" },
    });

    await userEvent.click(more());
    await userEvent.click(action("Copiar link do produto"));

    await expect.element(page.getByText("Link copiado.")).toBeVisible();
    expect(copied).toHaveBeenCalledExactlyOnceWith(
      `${window.location.origin}/app/produtos/${BOTTLE_ID}`,
    );
  });

  it("say when the browser did not let copy", async () => {
    clipboard(() => Promise.reject(new DOMException("", "NotAllowedError")));
    await openProduct(productsApi().service, `/app/produtos/${BOTTLE_ID}`);

    await userEvent.click(more());
    await userEvent.click(action("Copiar SKU"));

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/Não foi possível copiar o SKU\./);
    await expect
      .element(page.getByText("SKU copiado."))
      .not.toBeInTheDocument();
  });

  it("stay open to who has unsaved changes, with the saved values", async () => {
    const copied = clipboard();
    await openProduct(productsApi().service, `/app/produtos/${BOTTLE_ID}`);
    await userEvent.fill(field("SKU"), "COZ-999");
    await expect
      .element(page.getByRole("button", { name: "Desativar produto" }))
      .toBeDisabled();

    await userEvent.click(more());
    await userEvent.click(action("Copiar SKU"));

    await expect.element(page.getByText("SKU copiado.")).toBeVisible();
    expect(copied).toHaveBeenCalledExactlyOnceWith("COZ-001");
  });

  it("follow what was just saved, as the confirmation does", async () => {
    const copied = clipboard();
    await openProduct(productsApi().service, `/app/produtos/${BOTTLE_ID}`);
    await userEvent.fill(field("SKU"), "COZ-999");
    await userEvent.click(save());
    await expect
      .element(page.getByText("Produto COZ-999 salvo."))
      .toBeVisible();

    await userEvent.click(more());
    await userEvent.click(action("Copiar SKU"));
    await expect.element(page.getByText("SKU copiado.")).toBeVisible();
    expect(copied).toHaveBeenCalledExactlyOnceWith("COZ-999");

    await userEvent.click(
      page.getByRole("button", { name: "Desativar produto" }),
    );
    await expect
      .element(
        page.getByRole("dialog", { name: "Desativar o produto COZ-999?" }),
      )
      .toBeVisible();
  });
});

describe("deleting a product for good (RN17)", () => {
  const STAPLER_PATH = `/app/produtos/${STAPLER_ID}`;
  const more = () =>
    page.getByRole("button", { name: "Mais ações do produto" });
  const action = () =>
    page.getByRole("menuitem", { name: "Excluir definitivamente" });
  const dialog = () => page.getByRole("dialog");
  const code = () => dialog().getByRole("textbox", { name: "SKU do produto" });
  const confirm = () =>
    dialog().getByRole("button", { name: "Excluir definitivamente" });

  async function askToDelete() {
    await userEvent.click(more());
    await userEvent.click(action());
    await expect.element(dialog()).toBeVisible();
  }

  it("goes back to the list as it was, leaving no way back to it", async () => {
    const api = productsApi();
    const { router } = await openProduct(api.service, {
      pathname: STAPLER_PATH,
      state: { listSearch: "?busca=gramp&pagina=2" },
    });

    await askToDelete();
    await expect
      .element(dialog())
      .toHaveAccessibleName("Excluir definitivamente o produto ESC-002?");
    await expect.element(code()).toHaveFocus();
    // The SKU in any case, as in the form.
    await userEvent.keyboard("esc-002");
    await userEvent.click(confirm());

    await expect
      .element(page.getByRole("heading", { name: "Lista de produtos" }))
      .toBeVisible();
    await expect
      .element(page.getByText("Produto ESC-002 excluído."))
      .toBeVisible();
    expect(api.service.delete).toHaveBeenCalledExactlyOnceWith(
      { id: STAPLER_ID, version: 0 },
      "ESC-002",
    );
    expect(router.state.location).toMatchObject({
      pathname: "/app/produtos",
      search: "?busca=gramp&pagina=2",
    });
    expect(router.state.historyAction).toBe("REPLACE");
  });

  it("waits for the whole SKU of this product", async () => {
    const api = productsApi();
    await openProduct(api.service, STAPLER_PATH);
    await askToDelete();
    await expect.element(confirm()).toBeDisabled();

    for (const typed of ["ESC-00", "COZ-001", "ESC-0022", "Grampeador"]) {
      await userEvent.fill(code(), typed);
      await expect.element(confirm()).toBeDisabled();
      await userEvent.keyboard("{Enter}");
      // A submit that reaches the form without the button.
      dialog().element().querySelector("form")?.requestSubmit();
    }
    expect(api.service.delete).not.toHaveBeenCalled();

    await userEvent.fill(code(), "ESC-002");
    await expect.element(confirm()).toBeEnabled();
  });

  it("changes nothing when the person gives up, and asks again from zero", async () => {
    const api = productsApi();
    await openProduct(api.service, STAPLER_PATH);
    await askToDelete();
    await userEvent.fill(code(), "ESC-002");

    await userEvent.click(
      dialog().getByRole("button", { name: "Manter produto" }),
    );

    await expect.element(dialog()).not.toBeInTheDocument();
    await expect.element(more()).toHaveFocus();
    expect(api.service.delete).not.toHaveBeenCalled();
    await askToDelete();
    await expect.element(code()).toHaveValue("");
    await expect.element(confirm()).toBeDisabled();
  });

  it("is not offered for a product already used, and says why", async () => {
    await openProduct(productsApi().service, `/app/produtos/${BOTTLE_ID}`);

    await expect
      .element(
        page.getByText(
          "Já foi usado em pedidos ou no estoque: pode ser desativado, mas não excluído.",
        ),
      )
      .toBeVisible();
    await userEvent.click(more());
    await expect
      .element(page.getByRole("menuitem", { name: "Copiar SKU" }))
      .toBeVisible();
    await expect.element(action()).not.toBeInTheDocument();
  });

  it("gives up when the product was used with the window open", async () => {
    const api = productsApi();
    await openProduct(api.service, STAPLER_PATH);
    await askToDelete();
    await userEvent.fill(code(), "ESC-002");
    api.changeBySomeoneElse(STAPLER_ID, { inUse: true });

    await userEvent.click(confirm());

    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(
        "Este produto já foi usado em pedidos ou no estoque e não pode ser excluído. Você pode desativá-lo.",
      );
    await expect.element(dialog()).not.toBeInTheDocument();
    // Read again, the screen no longer offers what the API refuses.
    await expect.element(page.getByText(/^Já foi usado/)).toBeVisible();
    expect(api.saved.has(STAPLER_ID)).toBe(true);
  });

  it("deletes nothing over a version the person did not read", async () => {
    const api = productsApi();
    await openProduct(api.service, STAPLER_PATH);
    await askToDelete();
    await userEvent.fill(code(), "ESC-002");
    api.changeBySomeoneElse(STAPLER_ID, { name: "Grampeador industrial" });

    await userEvent.click(confirm());

    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(
        "Este produto mudou depois que você o abriu, e nada foi excluído. Confira a versão atual.",
      );
    await expect
      .element(page.getByRole("heading", { name: "Grampeador industrial" }))
      .toBeVisible();
    expect(api.saved.has(STAPLER_ID)).toBe(true);

    await askToDelete();
    await userEvent.fill(code(), "ESC-002");
    await userEvent.click(confirm());
    await expect
      .element(page.getByText("Produto ESC-002 excluído."))
      .toBeVisible();
    expect(api.service.delete).toHaveBeenLastCalledWith(
      { id: STAPLER_ID, version: 1 },
      "ESC-002",
    );
  });

  // The first answer is lost on the way, after the deletion was done.
  it("can be tried again when no answer comes", async () => {
    const api = productsApi();
    api.service.delete.mockImplementationOnce(async ({ id }) => {
      api.saved.delete(id);
      throw new ServiceError(
        "UNAVAILABLE",
        "Não foi possível excluir o produto agora. Tente de novo.",
      );
    });
    await openProduct(api.service, STAPLER_PATH);
    await askToDelete();
    await userEvent.fill(code(), "ESC-002");
    await userEvent.click(confirm());
    await expect
      .element(dialog().getByRole("alert"))
      .toHaveTextContent(
        "Não foi possível excluir o produto agora. Tente de novo.",
      );
    await expect.element(code()).toHaveValue("ESC-002");

    await userEvent.click(confirm());

    await expect
      .element(page.getByText("Produto ESC-002 já não existe mais."))
      .toBeVisible();
    await expect
      .element(page.getByRole("heading", { name: "Lista de produtos" }))
      .toBeVisible();
  });

  it("deletes once, however many times it is confirmed", async () => {
    const api = productsApi();
    const answer = deferred<void>();
    api.service.delete.mockImplementationOnce(() => answer.promise);
    await openProduct(api.service, STAPLER_PATH);
    await askToDelete();
    await userEvent.fill(code(), "ESC-002");

    await userEvent.keyboard("{Enter}");
    await expect
      .element(dialog().getByRole("button", { name: "Excluindo…" }))
      .toHaveAttribute("aria-disabled", "true");
    await userEvent.keyboard("{Enter}");
    dialog().element().querySelector("form")?.requestSubmit();
    // Escape does not leave a deletion halfway.
    await userEvent.keyboard("{Escape}");
    await expect.element(dialog()).toBeVisible();

    answer.resolve();
    await expect
      .element(page.getByText("Produto ESC-002 excluído."))
      .toBeVisible();
    expect(api.service.delete).toHaveBeenCalledOnce();
  });

  it("waits for the changes of the form to be saved or discarded", async () => {
    await openProduct(productsApi().service, STAPLER_PATH);
    await userEvent.type(field("Nome"), " preto");

    await expect
      .element(
        page.getByText(
          "Salve ou descarte as alterações antes de mudar a situação ou excluir.",
        ),
      )
      .toBeVisible();
    await userEvent.click(more());
    await expect.element(action()).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(action(), { force: true });
    await expect.element(dialog()).not.toBeInTheDocument();
  });

  it("asks for the SKU just saved, over its version", async () => {
    const api = productsApi();
    await openProduct(api.service, STAPLER_PATH);
    await userEvent.fill(field("SKU"), "ESC-099");
    await userEvent.click(save());
    await expect
      .element(page.getByText("Produto ESC-099 salvo."))
      .toBeVisible();

    await askToDelete();
    await userEvent.fill(code(), "ESC-002");
    await expect.element(confirm()).toBeDisabled();
    await userEvent.fill(code(), "ESC-099");
    await userEvent.click(confirm());

    await expect
      .element(page.getByText("Produto ESC-099 excluído."))
      .toBeVisible();
    expect(api.service.delete).toHaveBeenCalledExactlyOnceWith(
      { id: STAPLER_ID, version: 1 },
      "ESC-099",
    );
  });
});

describe("leaving the form of a product", () => {
  const LIST_SEARCH = "?situacao=ativo&pagina=2";
  const question = () =>
    page.getByRole("dialog", { name: "Sair sem salvar as alterações?" });
  const back = () => page.getByRole("link", { name: "Voltar para produtos" });

  it("goes back to the list with the filters the person had", async () => {
    const { router } = await openProduct(productsApi().service, {
      pathname: `/app/produtos/${BOTTLE_ID}`,
      state: { listSearch: LIST_SEARCH },
    });

    await userEvent.click(back());

    await expect
      .element(page.getByRole("heading", { name: "Lista de produtos" }))
      .toBeVisible();
    expect(router.state.location.search).toBe(LIST_SEARCH);
  });

  it("keeps the way back after a new one is saved, without a question", async () => {
    const { router } = await openProduct(productsApi().service, {
      pathname: "/app/produtos/novo",
      state: { listSearch: LIST_SEARCH },
    });
    await expect
      .element(page.getByRole("link", { name: "Cancelar" }))
      .toHaveAttribute("href", `/app/produtos${LIST_SEARCH}`);

    await fillNewProduct();
    // Not even for a moment: the window would take the focus.
    const opened = vi.spyOn(HTMLDialogElement.prototype, "showModal");
    await userEvent.click(save());

    await expect
      .poll(() => router.state.location.pathname)
      .not.toMatch(/novo$/);
    await expect
      .element(back())
      .toHaveAttribute("href", `/app/produtos${LIST_SEARCH}`);
    expect(opened).not.toHaveBeenCalled();
    opened.mockRestore();
  });

  it("asks when there are changes, and not after they are discarded", async () => {
    const { router } = await openProduct(
      productsApi().service,
      `/app/produtos/${BOTTLE_ID}`,
    );
    await expect.element(field("Nome")).toHaveValue("Garrafa térmica 1 L");
    await userEvent.type(field("Nome"), " X");

    await userEvent.click(back());
    await expect.element(question()).toBeVisible();
    await userEvent.click(
      page.getByRole("button", { name: "Continuar editando" }),
    );
    await expect.element(field("Nome")).toHaveValue("Garrafa térmica 1 L X");
    expect(router.state.location.pathname).toBe(`/app/produtos/${BOTTLE_ID}`);

    await userEvent.click(
      page.getByRole("button", { name: "Descartar alterações" }),
    );
    await userEvent.click(back());
    await expect
      .element(page.getByRole("heading", { name: "Lista de produtos" }))
      .toBeVisible();
  });
});

describe("a product for who only views products", () => {
  it.each<UserProfile>(["ATTENDANT", "STOCK_CLERK", "FINANCE"])(
    "shows its values to %s, without a form or actions",
    async (profile) => {
      await openProduct(
        productsApi().service,
        `/app/produtos/${BOTTLE_ID}`,
        profile,
      );

      await expect
        .element(page.getByRole("heading", { name: "Garrafa térmica 1 L" }))
        .toBeVisible();
      await expect.element(page.getByText(money("89,90"))).toBeVisible();
      await expect.element(page.getByText("Cozinha")).toBeVisible();
      expect(page.getByRole("textbox").elements()).toEqual([]);
      expect(page.getByRole("button").elements()).toEqual([]);
    },
  );
});

describe("the way from a product to its stock", () => {
  const entry = () =>
    page.getByRole("link", { name: "Registrar entrada de estoque" });

  it.each<UserProfile>(["ADMIN", "STOCK_CLERK"])(
    "opens the adjustment of this product to %s",
    async (profile) => {
      await openProduct(
        productsApi().service,
        `/app/produtos/${BOTTLE_ID}`,
        profile,
      );

      await expect
        .element(entry())
        .toHaveAttribute("href", `/app/estoque?ajustar=${BOTTLE_ID}`);
    },
  );

  it.each<UserProfile>(["ATTENDANT", "FINANCE"])(
    "is not offered to %s, who does not adjust it",
    async (profile) => {
      await openProduct(
        productsApi().service,
        `/app/produtos/${BOTTLE_ID}`,
        profile,
      );

      await expect
        .element(page.getByRole("heading", { name: "Garrafa térmica 1 L" }))
        .toBeVisible();
      expect(entry().elements()).toEqual([]);
    },
  );

  it("is not offered before the product is saved", async () => {
    await openProduct(productsApi().service, "/app/produtos/novo");

    await expect.element(save()).toBeVisible();
    expect(entry().elements()).toEqual([]);
  });
});
