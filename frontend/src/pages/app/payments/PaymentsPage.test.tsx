import { beforeEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import "../../../index.css";
import { ServiceError } from "../../../services/serviceCall";
import { LAB_CODE } from "../lab/fakeLab";
import { renderScreen } from "../records/screenHarness";
import { PaymentsPage } from "./PaymentsPage";
import { paymentsApi, pixOf } from "./fakePayments";

const CARD = pixOf(1043, {
  method: "CARD",
  status: "DECLINED",
  amountCents: 8990,
});

async function showPayments({
  api = paymentsApi([pixOf(1042), CARD]),
  path = "/app/pagamentos",
} = {}) {
  const { router } = await renderScreen({
    path,
    profile: "FINANCE",
    services: { payments: api.service },
    routes: [
      { path: "pagamentos", Component: PaymentsPage },
      { path: "pagamentos/:id", element: <h1>Um pagamento</h1> },
      { path: "pedidos/:numero", element: <h1>Um pedido</h1> },
    ],
  });
  return { api, router };
}

const table = () => page.getByRole("table", { name: "Pagamentos" });
const rows = () =>
  table()
    .getByRole("row")
    .elements()
    .slice(1)
    .map((row) => row.textContent);

beforeEach(async () => {
  await page.viewport(1440, 900);
});

describe("the payments (T12)", () => {
  it("show what each one is, and lead to it and to its order", async () => {
    const { router } = await showPayments();

    await expect.element(table()).toBeVisible();
    expect(rows()).toEqual([
      expect.stringMatching(/^pay_3c9110Pedido 1043CartãoR\$\s89,90Recusado/),
      expect.stringMatching(
        /^pay_3c9110Pedido 1042PIXR\$\s269,70Aguardando pagamento28\/12\/2026, 11:30/,
      ),
    ]);
    await userEvent.click(page.getByRole("link", { name: "Pedido 1042" }));
    expect(router.state.location.pathname).toBe("/app/pedidos/1042");
  });

  it("of the lab have its mark, on the computer and on the phone", async () => {
    await page.viewport(1280, 800);
    await showPayments({
      api: paymentsApi([pixOf(1044, { labSession: LAB_CODE }), pixOf(1042)]),
    });
    await expect.element(table()).toBeVisible();
    expect(rows()[0]).toMatch(/Pedido 1044Laboratório/);
    expect(rows()[1]).not.toMatch(/Laboratório/);
    const place = table().element().parentElement!;
    // What the menu leaves for it in a window of 1280 px.
    place.style.width = "876px";
    expect(place.scrollWidth).toBeLessThanOrEqual(place.clientWidth);

    await page.viewport(320, 800);
    await expect
      .element(page.getByRole("listitem").first())
      .toMatchTextContent(/Pedido 1044Laboratório/);
    for (const card of page.getByRole("listitem").elements()) {
      expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
    }
  });

  it("are filtered by the way of paying, the situation and the days", async () => {
    const { api, router } = await showPayments({
      path: "/app/pagamentos?de=2026-12-28&ate=2026-12-28",
    });
    await expect.element(table()).toBeVisible();
    expect(api.service.list.mock.lastCall?.[0]).toMatchObject({
      createdFrom: "2026-12-28T00:00:00-03:00",
      createdBefore: "2026-12-29T00:00:00-03:00",
    });

    await userEvent.click(page.getByRole("checkbox", { name: "Cartão" }));
    await userEvent.click(page.getByRole("checkbox", { name: "Recusado" }));

    await expect.poll(rows).toHaveLength(1);
    expect(router.state.location.search).toBe(
      "?situacao=DECLINED&forma=CARD&de=2026-12-28&ate=2026-12-28",
    );
    await userEvent.click(page.getByRole("button", { name: "Limpar filtros" }));
    await expect.poll(rows).toHaveLength(2);
    expect(router.state.location.search).toBe("");
  });

  it("are put in order by the amount", async () => {
    const { api } = await showPayments();

    await userEvent.click(page.getByRole("button", { name: /Valor/ }));

    await expect
      .poll(() => api.service.list.mock.lastCall?.[0])
      .toMatchObject({ sortColumn: "amount" });
  });

  it("say when there is none, and when none was found", async () => {
    await showPayments({ api: paymentsApi() });

    await expect
      .element(page.getByText("Nenhum pagamento ainda", { exact: true }))
      .toBeVisible();
    await userEvent.click(page.getByRole("checkbox", { name: "PIX" }));
    await expect
      .element(
        page.getByText("Nenhum resultado para esses filtros", { exact: true }),
      )
      .toBeVisible();
  });

  it("say when they could not be loaded, and try again", async () => {
    const api = paymentsApi([pixOf(1042)]);
    api.service.list.mockRejectedValueOnce(
      new ServiceError(
        "UNAVAILABLE",
        "Não foi possível carregar os pagamentos agora.",
      ),
    );
    await showPayments({ api });

    await expect
      .element(page.getByRole("alert"))
      .toMatchTextContent(/Não foi possível carregar os pagamentos agora\./);
    await userEvent.click(page.getByRole("button", { name: "Tentar de novo" }));
    await expect.element(table()).toBeVisible();
  });

  it("are cards on a phone, with nothing wider than the screen", async () => {
    await page.viewport(360, 740);
    const { router } = await showPayments();

    const card = page
      .getByRole("list", { name: "Pagamentos" })
      .getByRole("link", { name: /Pedido 1042/ });
    await expect.element(card).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(360);
    await userEvent.click(card);
    expect(router.state.location.pathname).toBe(
      `/app/pagamentos/${pixOf(1042).id}`,
    );
  });
});
