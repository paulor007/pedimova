import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import "../../../index.css";
import type { UserProfile } from "../../../domain/userProfile";
import { ServiceError } from "../../../services/serviceCall";
import { renderScreen } from "../records/screenHarness";
import { OrderPage } from "./OrderPage";
import { orderOf, ordersApi } from "./fakeOrders";

/** Longer than the pause between two reads of a Pending order. */
const NEXT_READ = { timeout: 5_000 };

async function showOrder({
  api = ordersApi([orderOf(1042)]),
  path = "/app/pedidos/1042",
  profile = "ATTENDANT" as UserProfile,
} = {}) {
  const { router } = await renderScreen({
    path,
    profile,
    services: { orders: api.service },
    routes: [
      { path: "pedidos", element: <h1>Lista de pedidos</h1> },
      { path: "pedidos/:numero", Component: OrderPage },
    ],
  });
  return { api, router };
}

const heading = () => page.getByRole("heading", { name: "Pedido 1042" });
const cancelButton = () =>
  page.getByRole("button", { name: "Cancelar pedido" });
const dialog = () => page.getByRole("dialog");
const timeline = () =>
  page
    .getByRole("listitem")
    .elements()
    .map((item) => item.textContent)
    .filter((text) => /\d{2}\/\d{2}\/\d{4}/.test(text));

let hidden = false;

beforeEach(async () => {
  hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  await page.viewport(1280, 900);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("an order (T06)", () => {
  it("shows its items, its total, who it is for and its history", async () => {
    await showOrder();

    await expect.element(heading()).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Garrafa térmica 1 L" }))
      .toBeVisible();
    await expect
      .element(page.getByText(/3 unidades × R\$\s89,90/))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Ana Souza" }))
      .toBeVisible();
    expect(timeline()).toEqual([
      "Pendente28/12/2026, 11:30 · Bruno Dias (Atendente)",
    ]);
  });

  // RF17: the person sees the answer of the stock without doing anything.
  it("changes in front of the person when the stock answers", async () => {
    const { api } = await showOrder();
    await expect.element(page.getByText("Atualizado agora")).toBeVisible();

    api.move(1042, "AWAITING_PAYMENT", { note: "Estoque reservado" });

    await expect
      .poll(() => timeline().at(-1), NEXT_READ)
      .toBe(
        "Aguardando pagamento28/12/2026, 11:30 · Estoque (automático)Estoque reservado",
      );
    await expect
      .element(page.getByText("Situação do pedido: Aguardando pagamento"))
      .toBeInTheDocument();
  });

  it("says why the platform cancelled it, and stops asking", async () => {
    const { api } = await showOrder();
    await expect.element(heading()).toBeVisible();

    api.move(1042, "CANCELLED", { reason: "INSUFFICIENT_STOCK" });

    await expect
      .element(
        page.getByText("Estoque insuficiente: nenhum item foi separado."),
        NEXT_READ,
      )
      .toBeVisible();
    expect(page.getByText("Atualizado agora").elements()).toEqual([]);
    expect(cancelButton().elements()).toEqual([]);
    const reads = api.service.get.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 2_500));
    expect(api.service.get).toHaveBeenCalledTimes(reads);
  });

  it("asks nothing while the page is hidden, and at once when it is back", async () => {
    const { api } = await showOrder();
    await expect.element(heading()).toBeVisible();

    hidden = true;
    const reads = api.service.get.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 2_500));
    expect(api.service.get).toHaveBeenCalledTimes(reads);

    api.move(1042, "AWAITING_PAYMENT");
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    await expect
      .element(page.getByText("Situação do pedido: Aguardando pagamento"))
      .toBeInTheDocument();
  });

  it("keeps what it has when an update fails, and says so", async () => {
    const { api } = await showOrder();
    await expect.element(heading()).toBeVisible();
    api.service.get.mockRejectedValue(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível carregar o pedido agora.",
      ),
    );

    await expect
      .element(
        page.getByText("Sem atualização agora; tentando de novo"),
        NEXT_READ,
      )
      .toBeVisible();
    await expect.element(heading()).toBeVisible();
  });

  it.each(["/app/pedidos/999", "/app/pedidos/abc"])(
    "says there is no such order at %s",
    async (path) => {
      await showOrder({ path });

      await expect
        .element(
          page.getByRole("heading", { name: "Não encontramos este pedido" }),
        )
        .toBeVisible();
    },
  );

  it("says when it could not be read, and reads it again", async () => {
    const api = ordersApi([orderOf(1042)]);
    api.service.get.mockRejectedValueOnce(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível carregar o pedido agora.",
      ),
    );
    await showOrder({ api });

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/Não foi possível carregar o pedido agora\./);
    await userEvent.click(page.getByRole("button", { name: "Tentar de novo" }));
    await expect.element(heading()).toBeVisible();
  });

  // RF02: who sees the customers, who cancels, and who follows the traces.
  it.each<[UserProfile, boolean, boolean, boolean]>([
    ["ADMIN", true, true, true],
    ["ATTENDANT", true, true, false],
    ["STOCK_CLERK", false, false, false],
    ["FINANCE", true, false, false],
  ])(
    "offers to %s only what the profile may do",
    async (profile, customer, cancel, traces) => {
      await showOrder({ profile });
      await expect.element(heading()).toBeVisible();

      const shown = (role: "link" | "button", name: string | RegExp) =>
        page.getByRole(role, { name }).elements().length > 0;
      expect(shown("link", "Ana Souza")).toBe(customer);
      expect(shown("button", "Cancelar pedido")).toBe(cancel);
      expect(shown("link", /Abrir no Jaeger/)).toBe(traces);
    },
  );
});

describe("the cancellation of an order (RF16)", () => {
  it("needs a reason, and shows it in the history", async () => {
    const { api } = await showOrder();

    await userEvent.click(cancelButton());
    await userEvent.click(
      dialog().getByRole("button", { name: "Cancelar pedido" }),
    );
    await expect
      .element(page.getByText("Escreva o motivo do cancelamento."))
      .toBeVisible();
    expect(api.service.cancel).not.toHaveBeenCalled();

    await userEvent.type(
      page.getByRole("textbox", { name: "Motivo" }),
      "O cliente desistiu",
    );
    await userEvent.click(
      dialog().getByRole("button", { name: "Cancelar pedido" }),
    );

    await expect
      .element(page.getByText("Pedido 1042 cancelado."))
      .toBeVisible();
    expect(timeline().at(-1)).toBe(
      "Cancelado28/12/2026, 11:30 · Bruno Dias (Atendente)O cliente desistiu",
    );
    expect(cancelButton().elements()).toEqual([]);
  });

  // RN23: the first of two changes wins, and the second one looks again.
  it("asks to check an order that changed meanwhile", async () => {
    const { api } = await showOrder({
      api: ordersApi([orderOf(1042, { status: "AWAITING_PAYMENT" })]),
    });
    await userEvent.click(cancelButton());
    await userEvent.type(
      page.getByRole("textbox", { name: "Motivo" }),
      "O cliente desistiu",
    );
    api.move(1042, "CANCELLED", {
      reason: "USER_REQUEST",
      note: "Outra pessoa",
    });
    await userEvent.click(
      dialog().getByRole("button", { name: "Cancelar pedido" }),
    );

    await expect
      .element(
        page.getByText(
          "A situação deste pedido mudou. Confira antes de continuar.",
        ),
      )
      .toBeVisible();
    await expect.element(page.getByText("Outra pessoa")).toBeVisible();
    await expect.element(dialog()).not.toBeInTheDocument();
  });

  it("stays at hand on a phone, with nothing wider than the screen", async () => {
    await page.viewport(360, 740);
    await showOrder();

    await expect.element(cancelButton()).toBeInViewport();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
  });
});
