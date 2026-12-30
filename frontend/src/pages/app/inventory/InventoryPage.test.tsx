import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import "../../../index.css";
import type { ProductId, StockMovementId } from "../../../domain/ids";
import type { UserProfile } from "../../../domain/userProfile";
import { paginate } from "../../../lib/pagination";
import type {
  InventoryService,
  MovementRow,
  StockRow,
} from "../../../services/inventoryService";
import { ServiceError } from "../../../services/serviceCall";
import { deferred, renderScreen } from "../records/screenHarness";
import { InventoryPage } from "./InventoryPage";

const productId = (n: number) =>
  `0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f${String(n).padStart(4, "0")}` as ProductId;

function row(
  n: number,
  sku: string,
  name: string,
  [physical, reserved, minimum]: readonly [number, number, number],
  active = true,
): StockRow {
  const available = physical - reserved;
  return {
    productId: productId(n),
    sku,
    name,
    active,
    physical,
    reserved,
    available,
    minimum,
    alert:
      available === 0
        ? "OUT_OF_STOCK"
        : available < minimum
          ? "BELOW_MINIMUM"
          : "NORMAL",
  };
}

const BOTTLE = row(1, "COZ-001", "Garrafa térmica 1 L", [42, 2, 10]);
const BLENDER = row(2, "ELE-002", "Liquidificador 900 W", [0, 0, 4]);
const DETERGENT = row(3, "LIM-003", "Detergente 5 L", [6, 3, 5], false);

function unavailable(message: string) {
  return new ServiceError("UNAVAILABLE", message);
}

/** A stock that adjusts what it has, as the API does, without its rules. */
function stockWith(rows: readonly StockRow[]) {
  let stock = [...rows];
  const movements: MovementRow[] = [];
  const service = {
    balances: vi.fn<InventoryService["balances"]>(async (query) =>
      paginate(
        stock.filter(
          (r) =>
            (!query.belowMinimum || r.alert !== "NORMAL") &&
            r.name.toLowerCase().includes(query.search ?? ""),
        ),
        query.page ?? 1,
        20,
      ),
    ),
    balance: vi.fn<InventoryService["balance"]>(
      async (id) => stock.find((r) => r.productId === id) ?? null,
    ),
    movements: vi.fn<InventoryService["movements"]>(async (query) =>
      paginate(
        movements.filter(
          (m) =>
            query.productId === undefined || m.product.id === query.productId,
        ),
        query.page ?? 1,
        20,
      ),
    ),
    adjust: vi.fn<InventoryService["adjust"]>(async (draft) => {
      const units =
        draft.adjustment.direction === "IN" ? draft.quantity : -draft.quantity;
      stock = stock.map((r) =>
        r.productId === draft.productId
          ? {
              ...r,
              physical: r.physical + units,
              available: r.available + units,
            }
          : r,
      );
      const after = stock.find((r) => r.productId === draft.productId)!;
      const movement: MovementRow = {
        id: `movement-${movements.length + 1}` as StockMovementId,
        at: "2026-12-27T17:30:00Z",
        product: { id: after.productId, sku: after.sku, name: after.name },
        kind: "ADJUSTMENT",
        adjustment: draft.adjustment,
        quantity: draft.quantity,
        availableAfter: after.available,
        reason: draft.reason,
        origin: { kind: "USER", name: "Joana Ribeiro" },
      };
      movements.unshift(movement);
      return movement;
    }),
  };
  return service;
}

async function openStock(
  inventory: InventoryService,
  { path = "/app/estoque", profile = "STOCK_CLERK" as UserProfile } = {},
) {
  return renderScreen({
    path,
    profile,
    services: { inventory },
    routes: [
      { path: "estoque", Component: InventoryPage },
      { path: "produtos/:id", element: <h1>Um produto</h1> },
      { path: "pedidos/:numero", element: <h1>Um pedido</h1> },
    ],
  });
}

const balances = () => page.getByRole("table", { name: "Saldos" });
const history = () => page.getByRole("table", { name: "Movimentações" });
const dialog = () => page.getByRole("dialog");
const adjustButton = (sku: string) =>
  page.getByRole("button", { name: `Ajustar estoque de ${sku}` });
const quantity = () => dialog().getByRole("textbox", { name: "Quantidade" });
const reason = () => dialog().getByRole("textbox", { name: "Motivo" });
const type = () => dialog().getByRole("combobox", { name: "Tipo de ajuste" });
const confirm = () => dialog().getByRole("button", { name: "Ajustar estoque" });

beforeEach(async () => {
  await page.viewport(1440, 900);
});

describe("the balances (T11)", () => {
  it("show the numbers of each product, and the alert", async () => {
    await openStock(stockWith([BOTTLE, BLENDER, DETERGENT]));

    const rows = balances().getByRole("row");
    await expect
      .element(rows.nth(1))
      .toHaveTextContent("Garrafa térmica 1 LCOZ-0014224010NormalAjustar");
    await expect
      .element(rows.nth(2))
      .toHaveTextContent("Liquidificador 900 WELE-0020004Sem estoqueAjustar");
    await expect
      .element(rows.nth(3))
      .toHaveTextContent(
        "Detergente 5 L (inativo)LIM-0036335Abaixo do mínimoAjustar",
      );
    await expect
      .element(page.getByText("Mostrando 1–3 de 3 produtos"))
      .toBeVisible();
  });

  it("keep the filter of the products to restock in the address", async () => {
    const inventory = stockWith([BOTTLE, BLENDER, DETERGENT]);
    const { router } = await openStock(inventory);
    await expect.element(balances()).toBeVisible();

    await userEvent.click(
      page.getByRole("checkbox", { name: "Abaixo do mínimo" }),
    );

    await expect.element(balances().getByRole("row")).toHaveLength(3);
    expect(router.state.location.search).toBe("?abaixo=sim");
    expect(inventory.balances).toHaveBeenLastCalledWith(
      expect.objectContaining({ belowMinimum: true }),
      expect.anything(),
    );
  });

  it("ask the API for the order of a column", async () => {
    const inventory = stockWith([BOTTLE]);
    await openStock(inventory);

    await userEvent.click(
      balances().getByRole("button", { name: "Disponível" }),
    );

    await expect
      .poll(() => inventory.balances.mock.lastCall?.[0])
      .toMatchObject({ sortColumn: "available", direction: "asc" });
  });

  it("open the product from its row, and not from a button in it", async () => {
    const { router } = await openStock(stockWith([BOTTLE]));

    await userEvent.click(adjustButton("COZ-001"));
    await expect.element(dialog()).toBeVisible();
    expect(router.state.location.pathname).toBe("/app/estoque");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(balances().getByRole("cell", { name: "42" }));

    await expect
      .poll(() => router.state.location.pathname)
      .toBe(`/app/produtos/${BOTTLE.productId}`);
  });

  it("say when they could not be read, and are read again", async () => {
    const inventory = stockWith([BOTTLE]);
    inventory.balances.mockRejectedValueOnce(
      unavailable("Não foi possível carregar o estoque agora."),
    );
    await openStock(inventory);

    await expect
      .element(page.getByText("Não foi possível carregar o estoque agora."))
      .toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Tentar de novo" }));

    await expect.element(balances()).toBeVisible();
  });

  it("fit a small computer, with the actions in sight", async () => {
    await page.viewport(1280, 800);
    await openStock(stockWith([BOTTLE, BLENDER, DETERGENT]));
    await expect.element(balances()).toBeVisible();

    const frame = balances().element().parentElement!;
    expect(frame.scrollWidth).toBe(frame.clientWidth);
  });

  it("are cards on a phone, with the same actions", async () => {
    await page.viewport(375, 812);
    await openStock(stockWith([BOTTLE]));

    const card = page.getByRole("list", { name: "Saldos" });
    await expect
      .element(card)
      .toHaveTextContent(
        "Garrafa térmica 1 LNormalCOZ-001Físico42Reservado2Disponível40Mínimo10AjustarHistórico",
      );
    expect(document.documentElement.scrollWidth).toBe(375);
    await userEvent.click(adjustButton("COZ-001"));
    await expect.element(quantity()).toBeVisible();
  });
});

describe("the adjustment of the stock (RF09)", () => {
  it("records an entry, says so and shows the new balance", async () => {
    const inventory = stockWith([BOTTLE, BLENDER]);
    const { router } = await openStock(inventory);
    await userEvent.click(adjustButton("COZ-001"));
    await expect
      .element(dialog())
      .toMatchTextContent(/42 no depósito, 2 para pedidos e 40 disponíveis/);

    await userEvent.fill(quantity(), "5");
    await expect
      .element(dialog().getByText("Disponível depois do ajuste: 45"))
      .toBeVisible();
    await userEvent.fill(reason(), "  Compra de maio ");
    await userEvent.click(confirm());

    await expect
      .element(
        page.getByText(
          "Estoque ajustado: COZ-001 com 45 unidades disponíveis.",
        ),
      )
      .toBeVisible();
    await expect.poll(() => dialog().elements()).toEqual([]);
    await expect
      .element(balances().getByRole("row").nth(1))
      .toMatchTextContent(/COZ-0014724510Normal/);
    expect(inventory.adjust.mock.calls.map(([draft]) => draft)).toEqual([
      {
        key: expect.stringMatching(/^[0-9a-f-]{36}$/),
        productId: BOTTLE.productId,
        adjustment: { type: "ENTRY", direction: "IN" },
        quantity: 5,
        reason: "Compra de maio",
      },
    ]);
    // Neither the window nor its closing is a step of Back.
    expect(router.state.location.search).toBe("");
    await expect.element(adjustButton("COZ-001")).toHaveFocus();
  });

  it("asks what the count found, only for a count", async () => {
    const inventory = stockWith([BOTTLE]);
    await openStock(inventory);
    await userEvent.click(adjustButton("COZ-001"));
    const counted = dialog().getByRole("combobox", {
      name: "A contagem encontrou",
    });
    await expect.element(type()).toBeVisible();
    expect(counted.elements()).toEqual([]);

    await userEvent.selectOptions(type(), "Correção de inventário");
    await userEvent.fill(quantity(), "2");
    await userEvent.fill(reason(), "Contagem de maio");
    await userEvent.click(confirm());

    await expect.element(counted).toHaveFocus();
    await expect
      .element(dialog().getByText("Diga o que a contagem encontrou."))
      .toBeVisible();
    expect(inventory.adjust).not.toHaveBeenCalled();
    await userEvent.selectOptions(counted, "Unidades a menos");
    await userEvent.click(confirm());

    await expect.poll(() => inventory.adjust.mock.calls).toHaveLength(1);
    expect(inventory.adjust.mock.calls[0][0].adjustment).toEqual({
      type: "COUNT_CORRECTION",
      direction: "OUT",
    });
  });

  it("sends nothing without a quantity and a reason, or below zero", async () => {
    const inventory = stockWith([BOTTLE]);
    await openStock(inventory);
    await userEvent.click(adjustButton("COZ-001"));
    await userEvent.click(confirm());

    await expect.element(quantity()).toHaveFocus();
    await expect
      .element(dialog().getByText("Informe a quantidade."))
      .toBeVisible();
    await expect
      .element(dialog().getByText("Informe o motivo do ajuste."))
      .toBeVisible();

    await userEvent.selectOptions(type(), "Saída por perda");
    await userEvent.fill(quantity(), "41");
    await userEvent.fill(reason(), "Quebra");
    await userEvent.click(confirm());

    await expect
      .element(dialog().getByText("Só há 40 unidades disponíveis."))
      .toBeVisible();
    expect(inventory.adjust).not.toHaveBeenCalled();
  });

  it("is made once, however many times it is confirmed", async () => {
    const inventory = stockWith([BOTTLE]);
    const answer = deferred<MovementRow>();
    inventory.adjust.mockReturnValueOnce(answer.promise);
    await openStock(inventory);
    await userEvent.click(adjustButton("COZ-001"));
    await userEvent.fill(quantity(), "5");
    await userEvent.fill(reason(), "Compra");

    await userEvent.click(confirm());
    dialog().element().querySelector("form")?.requestSubmit();
    dialog().element().querySelector("form")?.requestSubmit();

    await expect
      .element(dialog().getByRole("button", { name: "Ajustando…" }))
      .toBeVisible();
    expect(inventory.adjust).toHaveBeenCalledTimes(1);
  });

  // The answer never came: only the same key tells the API that this is the
  // same adjustment.
  it("tries again with the same key, and another one next time", async () => {
    const inventory = stockWith([BOTTLE]);
    inventory.adjust.mockRejectedValueOnce(
      unavailable("Não foi possível confirmar o ajuste agora."),
    );
    await openStock(inventory);
    await userEvent.click(adjustButton("COZ-001"));
    await userEvent.fill(quantity(), "5");
    await userEvent.fill(reason(), "Compra");
    await userEvent.click(confirm());
    await expect
      .element(dialog().getByRole("alert"))
      .toHaveTextContent("Não foi possível confirmar o ajuste agora.");
    await expect.element(quantity()).toHaveValue("5");

    await userEvent.click(confirm());
    await expect.poll(() => dialog().elements()).toEqual([]);
    await userEvent.click(adjustButton("COZ-001"));
    await expect.element(quantity()).toHaveValue("");
    await userEvent.fill(quantity(), "1");
    await userEvent.fill(reason(), "Compra");
    await userEvent.click(confirm());
    await expect.poll(() => inventory.adjust.mock.calls).toHaveLength(3);

    const [first, again, next] = inventory.adjust.mock.calls.map(
      ([draft]) => draft.key,
    );
    expect(again).toBe(first);
    expect(next).not.toBe(first);
  });

  it("shows the balance of now when the units were taken meanwhile", async () => {
    const inventory = stockWith([BOTTLE]);
    await openStock(inventory);
    await userEvent.click(adjustButton("COZ-001"));
    await userEvent.selectOptions(type(), "Saída por perda");
    await userEvent.fill(quantity(), "10");
    await userEvent.fill(reason(), "Quebra");
    inventory.adjust.mockRejectedValueOnce(
      new ServiceError("OUTDATED", "Não há tantas unidades disponíveis."),
    );
    inventory.balance.mockResolvedValue({
      ...BOTTLE,
      physical: 5,
      available: 3,
    });
    await userEvent.click(confirm());

    await expect
      .element(dialog().getByRole("alert"))
      .toHaveTextContent("Não há tantas unidades disponíveis.");
    await expect
      .element(dialog())
      .toMatchTextContent(/5 no depósito, 2 para pedidos e 3 disponíveis/);
    await expect
      .element(dialog().getByText("Só há 3 unidades disponíveis."))
      .toBeVisible();
  });

  it("reads the list again when it closes without an answer", async () => {
    const inventory = stockWith([BOTTLE]);
    inventory.adjust.mockRejectedValueOnce(unavailable("Sem resposta."));
    await openStock(inventory);
    await userEvent.click(adjustButton("COZ-001"));
    await userEvent.fill(quantity(), "5");
    await userEvent.fill(reason(), "Compra");
    await userEvent.click(confirm());
    await expect.element(dialog().getByRole("alert")).toBeVisible();
    const reads = inventory.balances.mock.calls.length;

    await userEvent.click(dialog().getByRole("button", { name: "Voltar" }));

    await expect
      .poll(() => inventory.balances.mock.calls.length)
      .toBe(reads + 1);
  });

  it("opens from the address, with the product chosen", async () => {
    await openStock(stockWith([BOTTLE, BLENDER]), {
      path: `/app/estoque?ajustar=${BLENDER.productId}`,
    });

    await expect
      .element(dialog())
      .toHaveAccessibleName("Ajustar o estoque de ELE-002?");
    await expect.element(type()).toHaveValue("ENTRY");
  });

  // The news of a product takes a moment to arrive (ADR 0021).
  it("waits for a product the stock does not know yet", async () => {
    const inventory = stockWith([BOTTLE]);
    inventory.balance.mockResolvedValueOnce(null);
    await openStock(inventory, {
      path: `/app/estoque?ajustar=${BOTTLE.productId}`,
    });

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/O estoque ainda não conhece este produto/);
    await userEvent.click(page.getByRole("button", { name: "Tentar de novo" }));

    await expect.element(quantity()).toBeVisible();
    expect(page.getByRole("alert").elements()).toEqual([]);
  });

  it("is not for ATTENDANT, not even by the address", async () => {
    const inventory = stockWith([BOTTLE]);
    await openStock(inventory, {
      path: `/app/estoque?ajustar=${BOTTLE.productId}`,
      profile: "ATTENDANT",
    });

    await expect.element(balances()).toBeVisible();
    expect(adjustButton("COZ-001").elements()).toEqual([]);
    expect(dialog().elements()).toEqual([]);
    expect(inventory.balance).not.toHaveBeenCalled();
  });
});

describe("the movements (RF10)", () => {
  async function withMovements() {
    const inventory = stockWith([BOTTLE, BLENDER]);
    const draft = { key: "key", productId: BOTTLE.productId };
    await inventory.adjust({
      ...draft,
      adjustment: { type: "ENTRY", direction: "IN" },
      quantity: 5,
      reason: "Compra de maio",
    });
    await inventory.adjust({
      ...draft,
      adjustment: { type: "LOSS", direction: "OUT" },
      quantity: 1,
      reason: "Quebra",
    });
    return inventory;
  }

  it("show when, what, how many, the balance after and who", async () => {
    await openStock(await withMovements(), {
      path: "/app/estoque?aba=movimentacoes",
      profile: "ATTENDANT",
    });

    const rows = history().getByRole("row");
    await expect
      .element(rows.nth(1))
      .toHaveTextContent(
        "27/12/2026, 14:30Garrafa térmica 1 L COZ-001Ajuste: Saída por perda Quebra−144Joana Ribeiro",
      );
    await expect
      .element(rows.nth(2))
      .toMatchTextContent(/Ajuste: Entrada Compra de maio\+545Joana Ribeiro/);
    await expect
      .element(page.getByRole("link", { name: "Movimentações" }))
      .toHaveAttribute("aria-current", "page");
  });

  it.each([1440, 375])(
    "lead to the order that made them, at %i px",
    async (width) => {
      await page.viewport(width, 812);
      const inventory = await withMovements();
      const [adjustment] = (await inventory.movements({})).items;
      inventory.movements.mockResolvedValue(
        paginate(
          [
            {
              ...adjustment,
              kind: "RESERVATION",
              adjustment: null,
              reason: null,
              quantity: 3,
              origin: { kind: "ORDER", number: 1042 },
            },
          ],
          1,
          20,
        ),
      );
      const { router } = await openStock(inventory, {
        path: "/app/estoque?aba=movimentacoes",
      });

      await userEvent.click(page.getByRole("link", { name: "Pedido 1042" }));

      await expect
        .poll(() => router.state.location.pathname)
        .toBe("/app/pedidos/1042");
    },
  );

  it("are those of one product from its row, and all again", async () => {
    const inventory = await withMovements();
    const { router } = await openStock(inventory);

    await userEvent.click(
      page.getByRole("link", { name: "Histórico de ELE-002" }),
    );

    await expect
      .element(
        page.getByRole("heading", { name: "Liquidificador 900 W (ELE-002)" }),
      )
      .toBeVisible();
    await expect
      .element(page.getByText("Nenhuma movimentação ainda", { exact: true }))
      .toBeVisible();
    await userEvent.click(
      page.getByRole("link", { name: "Ver as de todos os produtos" }),
    );
    await expect.element(history().getByRole("row")).toHaveLength(3);
    expect(router.state.location.search).toBe("?aba=movimentacoes");
  });

  it("turn around by the date", async () => {
    const inventory = await withMovements();
    const { router } = await openStock(inventory, {
      path: "/app/estoque?aba=movimentacoes",
    });

    await userEvent.click(
      history().getByRole("button", { name: "Data e hora" }),
    );

    await expect
      .poll(() => router.state.location.search)
      .toBe("?aba=movimentacoes&sentido=asc");
    await expect
      .poll(() => inventory.movements.mock.lastCall?.[0])
      .toMatchObject({ direction: "asc" });
  });

  it("turn around by a field where they are cards", async () => {
    await page.viewport(1024, 800);
    const inventory = await withMovements();
    const { router } = await openStock(inventory, {
      path: "/app/estoque?aba=movimentacoes",
    });

    await userEvent.selectOptions(
      page.getByRole("combobox", { name: "Ordenar por" }),
      "Mais antigas",
    );

    await expect
      .poll(() => router.state.location.search)
      .toBe("?aba=movimentacoes&sentido=asc");
    await expect
      .poll(() => inventory.movements.mock.lastCall?.[0])
      .toMatchObject({ direction: "asc" });
  });

  it("fit a small computer, whole", async () => {
    await page.viewport(1280, 800);
    await openStock(await withMovements(), {
      path: "/app/estoque?aba=movimentacoes",
    });

    await expect.element(history()).toBeVisible();
    const table = history().element();
    const room = table.parentElement as HTMLElement;
    // What the menu at the side, which is not here, leaves for the table.
    room.style.width = "876px";
    expect(room.scrollWidth).toBeLessThanOrEqual(room.clientWidth);
  });

  it("fit a phone", async () => {
    await page.viewport(375, 812);
    await openStock(await withMovements(), {
      path: "/app/estoque?aba=movimentacoes",
    });

    await expect
      .element(page.getByRole("list", { name: "Movimentações" }))
      .toMatchTextContent(/−1Ajuste: Saída por perdaQuebra/);
    expect(document.documentElement.scrollWidth).toBe(375);
  });
});
