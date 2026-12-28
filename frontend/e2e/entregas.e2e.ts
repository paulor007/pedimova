/*
 * The way of a paid order to the customer, from end to end: picked, shipped
 * and delivered (RF15), with the units that leave the warehouse once (RN08,
 * RN25), who may take each step (RF02), what happens when two people decide at
 * the same moment (RN23) or when a part of the platform is stopped, and the
 * screens. The stack runs apart, as the README tells:
 *
 *   E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:entregas
 *
 * E2E_COMPOSE_PROJECT is the name of the Compose project that is up: the test
 * stops some of its containers for a moment, and never runs without the name
 * of one. E2E_BROWSERS chooses the browsers of the screens (all three, if not
 * said), and E2E_SCREENSHOTS is a folder for the pictures.
 */
import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import {
  APP_URL,
  PROFILES,
  accountOf,
  apiAs,
  signIn,
  type Profile,
} from "./auth.ts";
import {
  BROWSERS,
  CHOSEN,
  aPaidOrder,
  admin,
  balanceOf,
  cancel,
  history,
  movementsOf,
  now,
  orderIn,
  picture,
  step,
  typeOf,
  type Order,
} from "./orders.ts";
import { without } from "./stack.ts";

const finance = apiAs("Financeiro");
after(() => finance.dispose());

const TRACKING_CODE = "AA123456789BR";

/** What the stock tells of a product whose two units left with the order. */
const movementsAfter = (number: number) => [
  `DEDUCTION 2 3 ${number}`,
  `RESERVATION 2 3 ${number}`,
  "ADJUSTMENT 5 5 null",
];

describe("Um pedido pago", () => {
  it("é separado, enviado e entregue, e o estoque baixa no envio", async () => {
    const { number, product } = await aPaidOrder();

    assert.equal((await step("picking", number)).status(), 200);
    // RN08: still in the warehouse, promised to this order.
    const picked = await balanceOf(product.id);
    assert.deepEqual([picked.physical, picked.reserved], [5, 2]);

    const shipped = await step("shipment", number, {
      trackingCode: TRACKING_CODE,
    });
    assert.equal(shipped.status(), 200, await shipped.text());
    const left = await balanceOf(product.id, ({ reserved }) => reserved === 0);
    assert.deepEqual([left.physical, left.available], [3, 3]);

    assert.equal((await step("delivery", number)).status(), 200);
    const order = await now<Order>(`/orders/${number}`);
    const { name } = await accountOf("Estoquista");
    assert.equal(order.trackingCode, TRACKING_CODE);
    assert.deepEqual(
      order.history
        .slice(-3)
        .map(({ status, accountName }) => [status, accountName]),
      [
        ["PICKING", name],
        ["SHIPPED", name],
        ["DELIVERED", name],
      ],
    );
    assert.deepEqual(await movementsOf(product.id), movementsAfter(number));
  });

  it("não pula etapas nem volta, e depois de enviado não se cancela", async () => {
    const { number } = await aPaidOrder();
    const refuses = async (name: Parameters<typeof step>[0]) => {
      const answer = await step(name, number);
      assert.equal(answer.status(), 409, name);
      assert.equal(
        await typeOf(answer),
        "urn:pedimova:problem:transition-not-allowed",
      );
    };

    await refuses("shipment");
    await refuses("delivery");
    await step("picking", number);
    await refuses("picking");
    await step("shipment", number);
    await refuses("shipment");
    assert.equal((await cancel(number, undefined, admin)).status(), 409);
    assert.equal((await now<Order>(`/orders/${number}`)).status, "SHIPPED");
  });

  it("segue a matriz de perfis", async () => {
    const expected: Record<Profile, number> = {
      Administrador: 200,
      Atendente: 403,
      Estoquista: 200,
      Financeiro: 403,
    };
    for (const profile of PROFILES) {
      const { number } = await aPaidOrder();
      const api = apiAs(profile);
      for (const name of ["picking", "shipment", "delivery"] as const) {
        const answer = await step(name, number, { as: api });
        assert.equal(answer.status(), expected[profile], `${profile} ${name}`);
      }
      await api.dispose();
    }
  });

  // RN15 and RN23: the first one counts, and the units and the money follow it.
  it("enviado e cancelado no mesmo instante, fica com um dos dois", async () => {
    const { number, product } = await aPaidOrder();
    await step("picking", number);
    const read = await admin.get(`/orders/${number}`);
    const version = read.headers()["etag"]!;

    const [shipped, cancelled] = await Promise.all([
      step("shipment", number, { version }),
      cancel(number, version, finance),
    ]);

    assert.deepEqual([shipped.status(), cancelled.status()].sort(), [200, 412]);
    const { physical } = await balanceOf(
      product.id,
      ({ reserved }) => reserved === 0,
    );
    assert.equal(physical, shipped.status() === 200 ? 3 : 5);
  });
});

describe("Com uma parte parada, a baixa espera por ela", () => {
  for (const service of ["inventory-service", "rabbitmq"]) {
    it(`${service}: o pedido é enviado, e o estoque baixa uma vez`, async () => {
      const { number, product } = await aPaidOrder();

      await without(service, async () => {
        for (const name of ["picking", "shipment", "delivery"] as const) {
          assert.equal((await step(name, number)).status(), 200, name);
        }
      });

      await balanceOf(product.id, ({ physical }) => physical === 3);
      assert.deepEqual(await movementsOf(product.id), movementsAfter(number));
    });
  }
});

// ---------------------------------------------------------------------------
// The screens.

for (const name of CHOSEN) {
  describe(`As telas da entrega, no ${name}`, () => {
    it("levam do pedido pago à entrega, e o estoque conta a baixa", async () => {
      const { number, product } = await aPaidOrder();
      const browser = await BROWSERS[name].launch();
      try {
        const page = await browser.newPage({
          viewport: { width: 1440, height: 900 },
        });
        await signIn(page, "Estoquista");
        await page.goto(`${APP_URL}/app/pedidos/${number}`);
        const start = page.getByRole("button", { name: "Iniciar separação" });
        await start.waitFor();
        await picture(page, name, "entrega-pago");
        await start.click();
        await history(page).getByText("Em separação").waitFor();

        await page.getByRole("button", { name: "Marcar como enviado" }).click();
        const dialog = page.getByRole("dialog");
        await dialog
          .getByRole("textbox", { name: /Código de rastreio/ })
          .fill(TRACKING_CODE);
        await picture(page, name, "entrega-enviar");
        await dialog
          .getByRole("button", { name: "Marcar como enviado" })
          .click();
        await page
          .getByRole("group", { name: "Entrega" })
          .getByText(TRACKING_CODE)
          .waitFor();
        await picture(page, name, "entrega-enviado");

        await page.getByRole("button", { name: "Confirmar entrega" }).click();
        await dialog.getByRole("button", { name: "Confirmar entrega" }).click();
        await history(page).getByText("Entregue").waitFor();
        await picture(page, name, "entrega-entregue");

        await balanceOf(product.id, ({ physical }) => physical === 3);
        await page.goto(
          `${APP_URL}/app/estoque?aba=movimentacoes&produto=${product.id}`,
        );
        const row = page
          .getByRole("table")
          .getByRole("row")
          .filter({ hasText: "Baixa" });
        await row.getByText(`Pedido ${number}`).waitFor();
        assert.match(await row.innerText(), /−2/);
        await picture(page, name, "entrega-baixa-no-estoque");
      } finally {
        await browser.close();
      }
    });

    it("dizem que o pedido foi cancelado antes do envio", async () => {
      const { number } = await aPaidOrder();
      await step("picking", number);
      const browser = await BROWSERS[name].launch();
      try {
        const page = await browser.newPage({
          viewport: { width: 1440, height: 900 },
        });
        await signIn(page, "Estoquista");
        await page.goto(`${APP_URL}/app/pedidos/${number}`);
        await page.getByRole("button", { name: "Marcar como enviado" }).click();
        await cancel(number, undefined, finance);
        await orderIn(number, "CANCELLED");

        await page
          .getByRole("dialog")
          .getByRole("button", { name: "Marcar como enviado" })
          .click();

        await page.getByText(/A situação deste pedido mudou/).waitFor();
        await history(page).getByText("Cancelado").waitFor();
        assert.equal(await page.getByRole("dialog").count(), 0);
        await picture(page, name, "entrega-cancelado-antes");
      } finally {
        await browser.close();
      }
    });

    it("cabem no celular mais estreito, e só oferecem a quem pode", async () => {
      const { number } = await aPaidOrder();
      const browser = await BROWSERS[name].launch();
      try {
        const offered: Record<Profile, readonly string[]> = {
          Administrador: ["Iniciar separação", "Cancelar pedido"],
          Atendente: [],
          Estoquista: ["Iniciar separação"],
          Financeiro: ["Cancelar pedido"],
        };
        for (const profile of PROFILES) {
          const phone = await browser.newPage({
            viewport: { width: 320, height: 720 },
          });
          await signIn(phone, profile);
          await phone.goto(`${APP_URL}/app/pedidos/${number}`);
          await history(phone).getByText("Cartão aprovado").waitFor();
          const buttons = phone.getByRole("button", {
            name: /separação|enviado|entrega|Cancelar pedido/,
          });
          assert.deepEqual(
            await buttons.allInnerTexts(),
            offered[profile],
            profile,
          );
          assert.equal(
            await phone.evaluate("document.documentElement.scrollWidth"),
            320,
            profile,
          );
          await picture(phone, name, `entrega-celular-${profile}`);
          await phone.close();
        }
      } finally {
        await browser.close();
      }
    });
  });
}
