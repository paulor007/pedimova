/*
 * The panel (T03) from end to end: its numbers are those of the orders kept
 * by the order service (RF26), it follows the operation by itself, shows to
 * each profile what is of that profile, and loses only a part when a service
 * stops. Nothing here is simulated but the provider of the payments; the
 * stack runs apart, as the README tells:
 *
 *   E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:painel
 *
 * E2E_COMPOSE_PROJECT is the name of the Compose project that is up: the test
 * stops some of its containers for a moment, and never runs without the name
 * of one. E2E_BROWSERS chooses the browsers of the screens (all three, if
 * not said), and E2E_SCREENSHOTS is a folder for a picture of each step.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, it } from "node:test";

import { chromium, type Page } from "playwright";

import {
  API_URL,
  APP_URL,
  PROFILES,
  apiAs,
  signIn,
  type Profile,
} from "./auth.ts";
import {
  APPROVED,
  BROWSERS,
  CHOSEN,
  admin,
  aPaidOrder,
  attendant,
  balanceOf,
  cancel,
  clerk,
  create,
  created,
  newCustomer,
  now,
  orderIn,
  picture,
  productData,
  productWith,
  step,
  tokenOf,
  type Product,
} from "./orders.ts";
import { compose, eventually, without } from "./stack.ts";

const finance = apiAs("Financeiro");
after(() => finance.dispose());

type Indicators = {
  createdOrders: number;
  paidOrders: number;
  paidCents: number;
  averageTicketCents: number | null;
  byStatus: { status: string; orders: number; totalCents: number }[];
};

const indicators = (filter = "") =>
  now<Indicators>(`/orders/indicators${filter}`);

/** Midnight of today in Brasília, where every day of the platform begins. */
function today(): string {
  const day = new Date().toLocaleDateString("sv-SE", {
    timeZone: "America/Sao_Paulo",
  });
  return `${day}T00:00:00-03:00`;
}

/** An order that waits for its PIX, with this long until the deadline. */
async function aPixAboutToExpire(minutes: number) {
  const customer = await newCustomer();
  const product = await productWith(5);
  const { number } = await created(
    await create(customer.id, [{ productId: product.id, quantity: 1 }]),
  );
  await orderIn(number, "AWAITING_PAYMENT");
  const { id } = await eventually(`the PIX of ${number}`, async () => {
    const answer = await admin.get(`/payments/orders/${number}`);
    if (answer.status() !== 200) return undefined;
    const payment = (await answer.json()) as { id: string; status: string };
    return payment.status === "AWAITING_PAYMENT" ? payment : undefined;
  });
  await compose(
    ...["exec", "-T", "payment-db", "psql", "-U", "payments", "-d", "payments"],
    ...["-v", "ON_ERROR_STOP=1", "-c"],
    `UPDATE payment SET expires_at = now() + interval '${minutes} minutes' WHERE id = '${id}'`,
  );
  return number;
}

/** A product with fewer units than its minimum. */
async function aProductBelowMinimum(): Promise<Product & { name: string }> {
  const sku = `MIN-${randomUUID().slice(0, 8).toUpperCase()}`;
  const answer = await admin.post("/products", {
    data: { ...productData(sku, 1990), minimumStock: 4 },
  });
  assert.equal(answer.status(), 201);
  const product = (await answer.json()) as Product & { name: string };
  await balanceOf(product.id);
  return product;
}

describe("Os indicadores", () => {
  it("contam cada pedido do cliente na situação em que está", async () => {
    const { customer, product, number } = await aPaidOrder();
    const items = [{ productId: product.id, quantity: 1 }];
    for (const [name, trackingCode] of [
      ["picking"],
      ["shipment", "AA123456785BR"],
      ["delivery"],
    ] as const) {
      const done = await step(name, number, { trackingCode });
      assert.equal(done.status(), 200, await done.text());
    }
    const paid = await created(
      await create(customer.id, items, { cardToken: await tokenOf(APPROVED) }),
    );
    await orderIn(paid.number, "PAID");
    const waiting = await created(await create(customer.id, items));
    await orderIn(waiting.number, "AWAITING_PAYMENT");
    // Paid and then given back: it was not sold.
    const given = await created(
      await create(customer.id, items, { cardToken: await tokenOf(APPROVED) }),
    );
    await orderIn(given.number, "PAID");
    assert.equal(
      (await cancel(given.number, undefined, finance)).status(),
      200,
    );

    const numbers = await indicators(`?customerId=${customer.id}`);

    assert.deepEqual(
      [numbers.createdOrders, numbers.paidOrders, numbers.paidCents],
      [4, 2, 17980 + 8990],
    );
    assert.equal(numbers.averageTicketCents, 13485);
    assert.deepEqual(
      numbers.byStatus
        .filter(({ orders }) => orders > 0)
        .map(({ status, orders }) => `${status} ${orders}`)
        .sort(),
      ["AWAITING_PAYMENT 1", "CANCELLED 1", "DELIVERED 1", "PAID 1"],
    );
    assert.deepEqual(await now(`/orders/customers?customerId=${customer.id}`), [
      { customerId: customer.id, orders: 4 },
    ]);
  });

  it("são de quem entrou, em qualquer perfil", async () => {
    const path = `/orders/indicators?createdFrom=${encodeURIComponent(today())}`;
    assert.equal((await fetch(`${API_URL}${path}`)).status, 401);
    for (const api of [admin, attendant, clerk, finance]) {
      assert.equal((await api.get(path)).status(), 200);
    }
  });
});

/** The value of one of the four numbers, as the screen shows it. */
async function figure(page: Page, name: string): Promise<string> {
  const value = page
    .getByRole("main")
    .locator("dl > div")
    .filter({ has: page.getByText(name, { exact: true }) })
    .locator("dd")
    .first();
  return (await value.innerText()).replaceAll("\u00a0", " ");
}

const money = (cents: number) =>
  (cents / 100)
    .toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
    .replaceAll("\u00a0", " ");

/** The four numbers on the screen, once they are the ones of the service. */
function showsTheNumbersOf(page: Page, filter: () => string) {
  return eventually("the numbers of the service on the panel", async () => {
    const numbers = await indicators(filter());
    const waiting = numbers.byStatus.find(
      ({ status }) => status === "AWAITING_PAYMENT",
    );
    const expected = [
      String(numbers.createdOrders),
      String(waiting?.orders ?? 0),
      money(numbers.paidCents),
      numbers.averageTicketCents === null
        ? "—"
        : money(numbers.averageTicketCents),
    ];
    const shown = [
      await figure(page, "Pedidos criados"),
      await figure(page, "Aguardando pagamento"),
      await figure(page, "Faturamento pago"),
      await figure(page, "Ticket médio"),
    ];
    return shown.join(" | ") === expected.join(" | ") ? numbers : undefined;
  });
}

const sinceToday = () => `?createdFrom=${encodeURIComponent(today())}`;
const attention = (page: Page) =>
  page.getByRole("main").getByText("Precisa de atenção");

describe("Com uma parte parada, o Painel perde só essa parte", () => {
  for (const { service, lost } of [
    { service: "payment-service", lost: "Cobranças PIX perto de expirar" },
    { service: "inventory-service", lost: "Produtos abaixo do mínimo" },
  ]) {
    it(`${service}: os números continuam`, async () => {
      const browser = await chromium.launch();
      try {
        const page = await browser.newPage();
        await signIn(page, "Administrador");
        await without(service, async () => {
          await page.goto(`${APP_URL}/app`);
          const part = page
            .getByRole("main")
            .locator("div")
            .filter({ has: page.getByText(lost, { exact: true }) })
            .last();
          await part.getByRole("button", { name: "Tentar de novo" }).waitFor();
          await page.getByText("Atualizado agora").waitFor();
          await page
            .getByRole("main")
            .getByRole("link", { name: /^Pedido \d+$/ })
            .first()
            .waitFor();
          assert.equal(await page.getByRole("alert").count(), 1);
          await picture(page, "chromium", `painel-sem-${service}`);
        });
        // It comes back by itself: nobody has to reload the page.
        await page.getByRole("alert").waitFor({ state: "detached" });
      } finally {
        await browser.close();
      }
    });
  }
});

for (const name of CHOSEN) {
  describe(`O Painel, no ${name}`, () => {
    it("mostra os números do serviço e acompanha a operação sozinho", async () => {
      const browser = await BROWSERS[name].launch();
      try {
        const { product, customer } = await aPaidOrder();
        const expiring = await aPixAboutToExpire(4);
        const low = await aProductBelowMinimum();
        const page = await browser.newPage({
          viewport: { width: 1440, height: 900 },
        });
        await signIn(page, "Administrador");
        await page.getByText("Hoje", { exact: true }).click();
        await page.waitForURL(/periodo=hoje/);
        const before = await showsTheNumbersOf(page, sinceToday);
        await attention(page).waitFor();
        await page
          .getByRole("link", { name: `PIX do pedido ${expiring}` })
          .waitFor();
        assert.match(
          await page.getByRole("timer").first().innerText(),
          /^0[0-4]:\d\d$/,
        );
        await page.getByText("Produtos abaixo do mínimo").waitFor();
        await picture(page, name, "painel");

        await page.evaluate("window.semRecarga = true");
        const { number } = await created(
          await create(customer.id, [{ productId: product.id, quantity: 1 }], {
            cardToken: await tokenOf(APPROVED),
          }),
        );
        await page.getByRole("link", { name: `Pedido ${number}` }).waitFor();
        await orderIn(number, "PAID");
        const later = await showsTheNumbersOf(page, sinceToday);
        assert.equal(later.createdOrders, before.createdOrders + 1);
        assert.equal(later.paidCents, before.paidCents + 8990);
        assert.equal(await page.evaluate("window.semRecarga"), true);

        // As many orders in the list as the line of the situation says.
        const paid = later.byStatus.find(({ status }) => status === "PAID");
        await page
          .getByRole("main")
          .getByRole("link", { name: /^Pago/ })
          .click();
        await page.waitForURL(/\/app\/pedidos\?.*situacao=/);
        await page
          .getByText(new RegExp(`\\bde ${paid?.orders} pedidos?\\b`))
          .first()
          .waitFor();

        await page.goto(`${APP_URL}/app`);
        await page
          .getByRole("main")
          .getByRole("link", { name: /^Ver (no estoque|os \d+ produtos)$/ })
          .click();
        await page.waitForURL(/\/app\/estoque\?abaixo=sim/);
        await page
          .getByRole("searchbox", { name: "Buscar produto" })
          .fill(low.sku);
        await page.getByText("Mostrando 1–1 de 1 produto").waitFor();
        await page.getByText(low.sku).first().waitFor();
      } finally {
        await browser.close();
      }
    });

    it("cabe no celular mais estreito, com o que é de cada perfil", async () => {
      const parts: Record<Profile, [pix: number, stock: number, add: number]> =
        {
          Administrador: [1, 1, 1],
          Atendente: [1, 1, 1],
          Estoquista: [0, 1, 0],
          Financeiro: [1, 0, 0],
        };
      const browser = await BROWSERS[name].launch();
      try {
        for (const profile of PROFILES) {
          const phone = await browser.newPage({
            viewport: { width: 320, height: 720 },
          });
          const refused: string[] = [];
          phone.on("response", (response) => {
            if (response.status() === 403) refused.push(response.url());
          });
          await signIn(phone, profile);
          await phone.goto(`${APP_URL}/app?periodo=30dias`);
          await phone.getByText("Atualizado agora").waitFor();
          await phone
            .getByRole("main")
            .getByRole("link", { name: /^Pedido \d+$/ })
            .first()
            .waitFor();
          const main = phone.getByRole("main");
          assert.deepEqual(
            [
              await main.getByText("Cobranças PIX perto de expirar").count(),
              await main.getByText("Produtos abaixo do mínimo").count(),
              await main.getByRole("link", { name: "Novo pedido" }).count(),
            ],
            parts[profile],
            profile,
          );
          assert.deepEqual(refused, [], profile);
          assert.equal(
            await phone.evaluate("document.documentElement.scrollWidth"),
            320,
            profile,
          );
          await picture(phone, name, `painel-celular-${profile}`);
          await phone.close();
        }
      } finally {
        await browser.close();
      }
    });
  });
}
