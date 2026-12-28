/*
 * The payments from end to end, with the simulated provider in the place of a
 * real one: a PIX paid, out of time, or paid too late (RN10, RN21, RN22); a
 * card approved or refused (RN11); one charge per order and each confirmation
 * once, however many times they come (RN13, RN19); the money that goes back
 * (RN15, RN25); a provider that does not answer (RN20); and the screens. The
 * stack runs apart, as the README tells:
 *
 *   E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:pagamentos
 *
 * E2E_COMPOSE_PROJECT is the name of the Compose project that is up: the test
 * stops some of its containers for a moment and, instead of waiting for a
 * deadline, brings it forward in the database of the payments. It never runs
 * without the name of one. E2E_BROWSERS chooses the browsers of the screens
 * (all three, if not said), and E2E_SCREENSHOTS is a folder for the pictures.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, it } from "node:test";

import type { APIResponse, Page } from "playwright";

import {
  API_URL,
  APP_URL,
  PROFILES,
  apiAs,
  signIn,
  type Profile,
} from "./auth.ts";
import {
  BROWSERS,
  CHOSEN,
  admin,
  attendant,
  balanceOf,
  cancel,
  confirmOrder,
  create,
  created,
  fillOrder,
  history,
  movementsOf,
  newCustomer,
  now,
  openedOrder,
  picture,
  productWith,
  typeOf,
  type Order,
} from "./orders.ts";
import { compose, containers, eventually, without } from "./stack.ts";

/** The provider, as this computer reaches it, and its key for development. */
const PROVIDER_URL = process.env.E2E_PROVIDER_URL ?? "http://127.0.0.1:8085";
const PROVIDER_KEY = "payments-development-key";

const APPROVED = "4111111111111111";
const NO_LIMIT = "4000000000009995";

const finance = apiAs("Financeiro");
after(() => finance.dispose());

type Payment = {
  id: string;
  shortId: string;
  status: string;
  declineReason: string | null;
  amountCents: number;
  charge: {
    pixCode: string | null;
    expiresAt: string | null;
    cardLastDigits: string | null;
  } | null;
  attempts: { outcome: string }[];
  confirmations: { providerTransactionId: string; outcome: string }[];
  refund: { late: boolean } | null;
};

/** What the simulated provider answers about a charge, or does with it. */
async function atProvider(
  payment: Payment,
  { path = "", method = "GET", body }: RequestOf = {},
): Promise<{ status: string }> {
  const answer = await fetch(
    `${PROVIDER_URL}${path || "/charges/:id"}`.replace(":id", payment.id),
    {
      method,
      headers: {
        Authorization: `Bearer ${PROVIDER_KEY}`,
        "Content-Type": "application/json",
      },
      body: body && JSON.stringify(body),
    },
  );
  assert.equal(answer.status, 200, await answer.clone().text());
  return (await answer.json()) as { status: string };
}
type RequestOf = { path?: string; method?: string; body?: object };

/** The person pays, by the bank and not by the button of the screen. */
const payAtProvider = (payment: Payment, late = false) =>
  atProvider(payment, {
    path: "/simulation/charges/:id/payment",
    method: "POST",
    body: { approved: true, late },
  });
const confirmAgain = (payment: Payment) =>
  atProvider(payment, {
    path: "/simulation/charges/:id/confirmation",
    method: "POST",
  });

/** The payment of an order, once it is as expected. */
function paymentOf(number: number, ...statuses: string[]): Promise<Payment> {
  return eventually(`${statuses.join(" or ")}, order ${number}`, async () => {
    const answer = await admin.get(`/payments/orders/${number}`);
    if (answer.status() !== 200) return undefined;
    const payment = (await answer.json()) as Payment;
    return statuses.includes(payment.status) ? payment : undefined;
  });
}

function orderIn(number: number, status: string): Promise<Order> {
  return eventually(`order ${number} ${status}`, async () => {
    const order = await now<Order>(`/orders/${number}`);
    return order.status === status ? order : undefined;
  });
}

/**
 * The deadline of a payment comes now: from here on the platform closes the
 * charge, as it does when the fifteen minutes of a PIX, or the ten of a
 * provider that does not answer, are over.
 */
async function bringForward(payment: Payment) {
  await compose(
    ...["exec", "-T", "payment-db", "psql", "-U", "payments", "-d", "payments"],
    ...["-v", "ON_ERROR_STOP=1", "-c"],
    `UPDATE payment SET step = 'CLOSE', next_try_at = now(), tries = 0 WHERE id = '${payment.id}' AND step IS NOT NULL`,
  );
}

function tokenize(number: string, expiry = "12/30"): Promise<APIResponse> {
  return attendant.post("/card-tokens", {
    data: { number, expiry, holder: "ANA DE TESTE" },
  });
}

async function tokenOf(number: string): Promise<string> {
  const answer = await tokenize(number);
  assert.equal(answer.status(), 201, await answer.text());
  return ((await answer.json()) as { token: string }).token;
}

/** An order of two units of a product with five, paid as said. */
async function anOrder(cardToken?: string) {
  const customer = await newCustomer();
  const product = await productWith(5);
  const items = [{ productId: product.id, quantity: 2 }];
  const { number } = await created(
    await create(customer.id, items, { cardToken }),
  );
  return { customer, product, items, number };
}

async function aPixToPay() {
  const order = await anOrder();
  return {
    ...order,
    payment: await paymentOf(order.number, "AWAITING_PAYMENT"),
  };
}

const stepsOf = (order: Order) =>
  order.history.map(({ status, area }) => `${status} ${area ?? "person"}`);

const pay = (payment: Payment, as = admin) =>
  as.post(`/payments/${payment.id}/simulated-payment`);

describe("Um pedido pago por PIX", () => {
  it("espera quinze minutos, e é pago uma vez só", async () => {
    const { number, payment, product } = await aPixToPay();
    const left = Date.parse(payment.charge!.expiresAt!) - Date.now();
    assert.ok(left > 13 * 60_000 && left <= 15 * 60_000, `${left} ms`);
    assert.match(payment.charge!.pixCode!, /SIMULADO/);
    assert.equal(payment.amountCents, 17980);

    assert.equal((await pay(payment, attendant)).status(), 403);
    assert.equal((await pay(payment)).status(), 202);
    const paid = await orderIn(number, "PAID");
    assert.deepEqual(stepsOf(paid), [
      "PENDING person",
      "AWAITING_PAYMENT INVENTORY",
      "PAID PAYMENTS",
    ]);

    // RN13: the provider says it three more times, two of them together.
    await Promise.all([confirmAgain(payment), confirmAgain(payment)]);
    await confirmAgain(payment);
    const { confirmations } = await eventually("four of them", async () => {
      const read = await paymentOf(number, "APPROVED");
      return read.confirmations.length === 4 ? read : undefined;
    });
    assert.deepEqual(
      confirmations.map(({ outcome }) => outcome),
      ["PROCESSED", ...Array(3).fill("DUPLICATE_IGNORED")],
    );
    assert.equal(
      new Set(confirmations.map((c) => c.providerTransactionId)).size,
      1,
    );
    assert.deepEqual(stepsOf(await now(`/orders/${number}`)), stepsOf(paid));
    // The units leave the warehouse only when the order is sent.
    const { physical, reserved } = await balanceOf(product.id);
    assert.deepEqual([physical, reserved], [5, 2]);
    assert.equal((await pay(payment)).status(), 409);
  });

  it("vence sem pagamento, e o estoque volta", async () => {
    const { number, payment, product } = await aPixToPay();

    await bringForward(payment);

    const order = await orderIn(number, "CANCELLED");
    assert.equal(order.cancellationReason, "PAYMENT_EXPIRED");
    await paymentOf(number, "EXPIRED");
    assert.equal((await atProvider(payment)).status, "CANCELLED");
    await balanceOf(product.id, ({ available }) => available === 5);
    assert.equal((await pay(payment)).status(), 409);
  });

  // RN22: the money of a payment that comes too late only passes through.
  it("pago depois de vencido, não reabre: o valor é devolvido", async () => {
    const { number, payment, product } = await aPixToPay();
    await bringForward(payment);
    await paymentOf(number, "EXPIRED");

    await payAtProvider(payment, true);
    await confirmAgain(payment);

    const { refund } = await paymentOf(number, "REFUNDED");
    assert.equal(refund?.late, true);
    assert.equal((await atProvider(payment)).status, "REFUNDED");
    const order = await eventually("the refund in the order", async () => {
      const read = await now<Order>(`/orders/${number}`);
      return read.refund ? read : undefined;
    });
    assert.deepEqual([order.status, order.refund?.late], ["CANCELLED", true]);
    assert.deepEqual(await movementsOf(product.id), [
      `RELEASE 2 5 ${number}`,
      `RESERVATION 2 3 ${number}`,
      "ADJUSTMENT 5 5 null",
    ]);
  });

  // RN21: before it gives up, the platform asks, and "paid" is what counts.
  it("pago no último instante, vale mesmo com o prazo já vencido aqui", async () => {
    const { number, payment } = await aPixToPay();

    await without("payment-service", async () => {
      await payAtProvider(payment);
      await bringForward(payment);
    });

    await orderIn(number, "PAID");
    const { confirmations } = await paymentOf(number, "APPROVED");
    assert.equal(
      confirmations.filter(({ outcome }) => outcome === "PROCESSED").length,
      1,
    );
  });
});

describe("Um pedido pago com cartão", () => {
  it("aprovado, segue para a separação sem o número em lugar nenhum", async () => {
    const { number } = await anOrder(await tokenOf(APPROVED));

    const order = await orderIn(number, "PAID");
    const payment = await paymentOf(number, "APPROVED");
    assert.equal(payment.charge?.cardLastDigits, "1111");
    assert.deepEqual(
      payment.attempts.map(({ outcome }) => outcome),
      ["APPROVED"],
    );

    const everywhere = [JSON.stringify([order, payment])];
    for (const [database, name] of [
      ["order-db", "orders"],
      ["payment-db", "payments"],
      ["payment-provider-db", "provider"],
    ]) {
      everywhere.push(
        await compose(
          ...["exec", "-T", database, "pg_dump", "-U", name, "-d", name],
          "--data-only",
        ),
      );
    }
    for (const { Service } of await containers()) {
      everywhere.push(await compose("logs", "--no-log-prefix", Service));
    }
    assert.ok(everywhere.some((text) => text.includes(payment.id)));
    for (const text of everywhere) {
      assert.equal(text.includes(APPROVED), false);
      assert.equal(text.includes("ANA DE TESTE"), false);
    }
  });

  it("recusado, cancela o pedido e devolve o estoque, sem tentar de novo", async () => {
    const { number, product } = await anOrder(await tokenOf(NO_LIMIT));

    const order = await orderIn(number, "CANCELLED");
    assert.equal(order.cancellationReason, "PAYMENT_DECLINED");
    const payment = await paymentOf(number, "DECLINED");
    assert.equal(payment.declineReason, "REFUSED");
    assert.deepEqual(
      payment.attempts.map(({ outcome }) => outcome),
      ["DECLINED"],
    );
    await balanceOf(product.id, ({ available }) => available === 5);
  });

  // RN12 and RN19: however many times the request comes, one charge.
  it("é cobrado uma vez, mesmo pedido várias vezes juntas", async () => {
    const customer = await newCustomer();
    const product = await productWith(9);
    const items = [{ productId: product.id, quantity: 1 }];
    const cardToken = await tokenOf(APPROVED);
    const key = randomUUID();

    const numbers = await Promise.all(
      Array.from({ length: 6 }, async () => {
        const answer = await create(customer.id, items, { key, cardToken });
        return (await created(answer)).number;
      }),
    );
    assert.equal(new Set(numbers).size, 1);
    await orderIn(numbers[0]!, "PAID");

    // What stands for a card pays for one order, and no other.
    const again = await created(
      await create(customer.id, items, { cardToken }),
    );
    await orderIn(again.number, "CANCELLED");
    await paymentOf(again.number, "DECLINED");
    await balanceOf(product.id, ({ reserved }) => reserved === 1);
  });

  it("só aceita os números de teste", async () => {
    const refused = await tokenize("4539148803436467");
    assert.equal(refused.status(), 422);
    assert.equal(
      await typeOf(refused),
      "urn:pedimova:problem:card-not-accepted",
    );
    assert.equal((await tokenize(APPROVED, "01/20")).status(), 422);
    assert.equal((await tokenOf(APPROVED)).includes("4111"), false);
    // The number goes to the provider only from who has entered.
    const stranger = await fetch(`${API_URL}/card-tokens`, { method: "POST" });
    assert.equal(stranger.status, 401);
  });
});

describe("Um pedido cancelado", () => {
  it("antes de pagar, tem a cobrança encerrada no provedor", async () => {
    const { number, payment, product } = await aPixToPay();

    assert.equal((await cancel(number)).status(), 200);

    await paymentOf(number, "CANCELLED");
    assert.equal((await atProvider(payment)).status, "CANCELLED");
    await balanceOf(product.id, ({ available }) => available === 5);
  });

  it("depois de pago, tem o valor devolvido uma vez, por quem pode", async () => {
    const { number, payment, product } = await aPixToPay();
    await pay(payment);
    await orderIn(number, "PAID");

    const refused = await cancel(number);
    assert.equal(refused.status(), 403);
    assert.equal(
      await typeOf(refused),
      "urn:pedimova:problem:cancellation-not-allowed",
    );
    const answers = await Promise.all([
      cancel(number, undefined, finance),
      cancel(number, undefined, admin),
    ]);
    assert.equal(answers.filter((a) => a.status() === 200).length, 1);

    const { refund } = await paymentOf(number, "REFUNDED");
    assert.equal(refund?.late, false);
    assert.equal((await atProvider(payment)).status, "REFUNDED");
    await balanceOf(product.id, ({ available }) => available === 5);
    assert.deepEqual(await movementsOf(product.id), [
      `RELEASE 2 5 ${number}`,
      `RESERVATION 2 3 ${number}`,
      "ADJUSTMENT 5 5 null",
    ]);
  });
});

describe("Com uma parte parada, o pagamento espera por ela", () => {
  it("o provedor: a cobrança é pedida de novo, e sai uma só", async () => {
    const { number } = await without("payment-provider", async () => {
      const order = await anOrder();
      const waiting = await paymentOf(order.number, "AWAITING_PROVIDER");
      await eventually("a second attempt", async () => {
        const read = await paymentOf(order.number, "AWAITING_PROVIDER");
        return read.attempts.length > 1 ? true : undefined;
      });
      assert.equal(waiting.charge, null);
      assert.equal(
        (await now<Order>(`/orders/${order.number}`)).status,
        "AWAITING_PAYMENT",
      );
      return order;
    });

    const { attempts } = await paymentOf(number, "AWAITING_PAYMENT");
    assert.equal(
      attempts.filter(({ outcome }) => outcome === "CREATED").length,
      1,
    );
  });

  // RN20: ten minutes, and the order waits no more.
  it("o provedor, por dez minutos: o pedido é cancelado", async () => {
    await without("payment-provider", async () => {
      const { number, product } = await anOrder();
      const payment = await paymentOf(number, "AWAITING_PROVIDER");
      await bringForward(payment);

      const order = await orderIn(number, "CANCELLED");
      assert.equal(order.cancellationReason, "PROVIDER_UNAVAILABLE");
      assert.equal(
        (await paymentOf(number, "DECLINED")).declineReason,
        "PROVIDER_UNAVAILABLE",
      );
      await balanceOf(product.id, ({ available }) => available === 5);
    });
  });

  for (const service of ["payment-service", "rabbitmq"]) {
    it(`${service}: o pedido é aceito, e cobrado quando ele volta`, async () => {
      const customer = await newCustomer();
      const product = await productWith(5);
      const { number } = await without(service, async () =>
        created(
          await create(customer.id, [{ productId: product.id, quantity: 1 }]),
        ),
      );

      await pay(await paymentOf(number, "AWAITING_PAYMENT"));

      assert.deepEqual(stepsOf(await orderIn(number, "PAID")), [
        "PENDING person",
        "AWAITING_PAYMENT INVENTORY",
        "PAID PAYMENTS",
      ]);
    });
  }
});

it("Os pagamentos seguem a matriz de perfis", async () => {
  const { number, payment } = await aPixToPay();
  const expected: Record<Profile, readonly number[]> = {
    Administrador: [200, 200, 200, 202],
    Atendente: [200, 200, 200, 403],
    Estoquista: [403, 403, 403, 403],
    Financeiro: [200, 200, 200, 403],
  };
  // The Administrador last: it is the one that pays.
  for (const profile of PROFILES.toReversed()) {
    const api = apiAs(profile);
    const answers = [
      await api.get("/payments"),
      await api.get(`/payments/${payment.id}`),
      await api.get(`/payments/orders/${number}`),
      await pay(payment, api),
    ];
    assert.deepEqual(
      answers.map((answer) => answer.status()),
      expected[profile],
      profile,
    );
    await api.dispose();
  }
});

// ---------------------------------------------------------------------------
// The screens.

const payment = (page: Page) => page.getByRole("group", { name: "Pagamento" });
const field = (page: Page, name: string) => page.getByRole("textbox", { name });

async function fillCard(page: Page, number: string) {
  await page.getByRole("radio", { name: "Cartão" }).check();
  await field(page, "Número do cartão").fill(number);
  await field(page, "Validade").fill("1230");
  await field(page, "Nome no cartão").fill("ANA DE TESTE");
}

for (const name of CHOSEN) {
  describe(`As telas de pagamentos, no ${name}`, () => {
    it("levam do PIX ao pedido pago e ao estorno, sem recarregar", async () => {
      const customer = await newCustomer();
      const product = await productWith(5);
      const browser = await BROWSERS[name].launch();
      try {
        const page = await browser.newPage({
          viewport: { width: 1440, height: 900 },
        });
        await signIn(page, "Administrador");
        await fillOrder(page, customer, product, 2);
        await page.evaluate("window.semRecarga = true");
        await confirmOrder(page);
        const number = await openedOrder(page);

        await payment(page).getByText("PIX-SIMULADO-PEDIMOVA-").waitFor();
        assert.match(
          await payment(page).getByRole("timer").innerText(),
          /^1[45]:\d\d$/,
        );
        await picture(page, name, "pagamento-pix");
        await page.getByRole("button", { name: "Pagar no simulador" }).click();
        await history(page).getByText("PIX recebido").waitFor();
        await payment(page).getByText("Aprovado").waitFor();
        await picture(page, name, "pagamento-pago");

        await page.getByRole("button", { name: "Cancelar pedido" }).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByText(/179,80 será devolvido por inteiro/).waitFor();
        await field(page, "Motivo").fill("O cliente desistiu da compra");
        await picture(page, name, "pagamento-cancelar-pago");
        await dialog.getByRole("button", { name: "Cancelar pedido" }).click();
        await history(page)
          .getByText(/^Estorno de/)
          .waitFor();
        await payment(page).getByText("Estornado").waitFor();
        assert.equal(await page.evaluate("window.semRecarga"), true);
        await picture(page, name, "pagamento-estornado");

        await page.getByRole("link", { name: /^Ver o pagamento pay_/ }).click();
        await page.getByRole("heading", { name: /^pay_/ }).waitFor();
        await page
          .getByRole("main")
          .getByRole("list", { name: "Confirmações recebidas" })
          .getByText("Pagamento recebido. Processada")
          .waitFor();
        await page.getByRole("heading", { name: "Estorno" }).waitFor();
        await picture(page, name, "pagamento-detalhe");
        await page.getByRole("link", { name: `Pedido ${number}` }).click();
        await history(page).waitFor();
      } finally {
        await browser.close();
      }
    });

    it("cobram o cartão de teste, e não enviam outro número", async () => {
      const customer = await newCustomer();
      const product = await productWith(5);
      const browser = await BROWSERS[name].launch();
      try {
        const page = await browser.newPage({
          viewport: { width: 1440, height: 900 },
        });
        const sent: string[] = [];
        page.on("request", (request) => {
          if (request.method() === "POST") sent.push(request.url());
        });
        await signIn(page, "Atendente");
        await fillOrder(page, customer, product, 1);
        sent.length = 0;
        await fillCard(page, "4539148803436467");
        await confirmOrder(page);
        await page.getByText("Use um dos números de teste da lista.").waitFor();
        assert.deepEqual(sent, []);
        await picture(page, name, "cartao-que-nao-e-de-teste");

        await fillCard(page, APPROVED);
        await confirmOrder(page);
        await openedOrder(page);
        await history(page).getByText("Cartão aprovado").waitFor();
        await payment(page).getByText("Cartão final 1111").waitFor();
        // RN15: this profile gives no money back.
        assert.equal(
          await page.getByRole("button", { name: "Cancelar pedido" }).count(),
          0,
        );
        await picture(page, name, "cartao-aprovado");

        await fillOrder(page, customer, product, 1);
        await fillCard(page, NO_LIMIT);
        await confirmOrder(page);
        const refused = await openedOrder(page);
        await history(page).getByText("Cancelado").waitFor();
        await payment(page).getByText("Recusado").waitFor();
        await picture(page, name, "cartao-recusado");

        await page.goto(`${APP_URL}/app/pagamentos?situacao=DECLINED`);
        const table = page.getByRole("table", { name: "Pagamentos" });
        await table.getByRole("link", { name: `Pedido ${refused}` }).waitFor();
        assert.equal(await table.getByText("Aprovado").count(), 0);
        await picture(page, name, "pagamentos-lista");
      } finally {
        await browser.close();
      }
    });

    it("cabem no celular, e mostram a cada perfil o que é dele", async () => {
      const { number, payment: charged } = await aPixToPay();
      const browser = await BROWSERS[name].launch();
      try {
        const phone = await browser.newPage({
          viewport: { width: 390, height: 844 },
        });
        const fits = async (screen: string) => {
          assert.equal(
            await phone.evaluate("document.documentElement.scrollWidth"),
            390,
            screen,
          );
          await picture(phone, name, `pagamentos-celular-${screen}`);
        };
        await signIn(phone, "Financeiro");
        await phone.goto(`${APP_URL}/app/pedidos/${number}`);
        await payment(phone).getByText("PIX-SIMULADO-PEDIMOVA-").waitFor();
        assert.equal(
          await phone
            .getByRole("button", { name: "Pagar no simulador" })
            .count(),
          0,
        );
        await fits("pedido");
        await phone.goto(`${APP_URL}/app/pagamentos`);
        await phone
          .getByRole("list", { name: "Pagamentos" })
          .getByRole("link", { name: new RegExp(`Pedido ${number}`) })
          .click();
        await phone.getByRole("heading", { name: charged.shortId }).waitFor();
        await fits("detalhe");
        await phone.goto(`${APP_URL}/app/pagamentos`);
        await phone.getByRole("list", { name: "Pagamentos" }).waitFor();
        await fits("lista");
        await phone.close();

        const clerk = await browser.newPage();
        const asked: string[] = [];
        clerk.on("request", (request) => asked.push(request.url()));
        await signIn(clerk, "Estoquista");
        await clerk.goto(`${APP_URL}/app/pedidos/${number}`);
        await payment(clerk).getByText("PIX").first().waitFor();
        await clerk.goto(`${APP_URL}/app/pagamentos`);
        await clerk
          .getByText("Seu perfil não tem acesso a esta área")
          .waitFor();
        assert.deepEqual(
          asked.filter((url) => url.includes("/api/payments")),
          [],
        );
      } finally {
        await browser.close();
      }
    });
  });
}
