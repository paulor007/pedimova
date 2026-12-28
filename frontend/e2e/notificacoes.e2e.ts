/*
 * The e-mails to the customer of an order, from end to end: one in each
 * moment (RF24), what it says and to whom, the record of each one in the
 * order (RF25), the attempts while the mail server is stopped and what is
 * given up after the last one (RN18), who may see it (RF02) and the screens.
 * The mail server is the Mailpit of the stack: it delivers none. The stack
 * runs apart, as the README tells:
 *
 *   E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:notificacoes
 *
 * E2E_COMPOSE_PROJECT is the name of the Compose project that is up: the test
 * stops some of its containers for a moment, and never runs without the name
 * of one. E2E_MAIL_URL is the page of the Mailpit, if not the usual one,
 * E2E_BROWSERS chooses the browsers of the screens (all three, if not said),
 * and E2E_SCREENSHOTS is a folder for the pictures.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Page } from "playwright";

import { API_URL, APP_URL, PROFILES, apiAs, signIn } from "./auth.ts";
import {
  BROWSERS,
  CHOSEN,
  aPaidOrder,
  admin,
  cancel,
  create,
  created,
  newCustomer,
  now,
  orderIn,
  picture,
  productWith,
  step,
  type Order,
} from "./orders.ts";
import { compose, containers, eventually, without } from "./stack.ts";

const MAIL_URL = process.env.E2E_MAIL_URL ?? "http://localhost:8025";
const TRACKING_CODE = "AA123456789BR";
const DEAD_LETTERS = "notifications.orders.dlq";

type Mail = {
  ID: string;
  MessageID: string;
  Subject: string;
  From: { Address: string };
  To: { Address: string }[];
};
type Notification = {
  id: string;
  kind: string;
  status: string;
  attempts: number;
  nextTryAt: string | null;
};

async function mailpit<Answer>(path: string): Promise<Answer> {
  const answer = await fetch(`${MAIL_URL}/api/v1${path}`);
  assert.equal(answer.status, 200, path);
  return (await answer.json()) as Answer;
}

/** What the customer of the order got, oldest first. */
async function mailsOf(number: number): Promise<Mail[]> {
  const { messages } = await mailpit<{ messages: Mail[] }>(
    `/search?query=${encodeURIComponent(`subject:"Pedido ${number}"`)}`,
  );
  return messages
    .filter(({ Subject }) => Subject.startsWith(`Pedido ${number} `))
    .toReversed();
}

const textOf = async ({ ID }: Mail) =>
  (await mailpit<{ Text: string }>(`/message/${ID}`)).Text;

const notificationsOf = (number: number) =>
  now<Notification[]>(`/notifications/orders/${number}`);

/** The e-mail once its record is in the situation. */
function mailIn(
  number: number,
  kind: string,
  status: string,
): Promise<Notification> {
  return eventually(`${kind} of ${number} ${status}`, async () =>
    (await notificationsOf(number)).find(
      (mail) => mail.kind === kind && mail.status === status,
    ),
  );
}

async function takeToTheCustomer(number: number) {
  assert.equal((await step("picking", number)).status(), 200);
  const shipped = await step("shipment", number, {
    trackingCode: TRACKING_CODE,
  });
  assert.equal(shipped.status(), 200);
  assert.equal((await step("delivery", number)).status(), 200);
}

async function deadLetters(): Promise<number> {
  const queues = await compose(
    ...["exec", "-T", "rabbitmq", "rabbitmqctl", "list_queues"],
    ...["-p", "pedimova", "--quiet", "name", "messages_ready"],
  );
  const line = queues.split("\n").find((row) => row.startsWith(DEAD_LETTERS));
  assert.ok(line, "The dead letter queue is not there");
  return Number(line.split(/\s+/)[1]);
}

describe("O cliente de um pedido", () => {
  it("recebe um e-mail quando ele é pago, enviado e entregue", async () => {
    const { number, customer } = await aPaidOrder();
    await mailIn(number, "ORDER_PAID", "SENT");
    await takeToTheCustomer(number);
    await mailIn(number, "ORDER_DELIVERED", "SENT");
    await mailIn(number, "ORDER_SHIPPED", "SENT");

    const mails = await mailsOf(number);
    assert.deepEqual(
      mails.map(({ Subject }) => Subject),
      ["confirmado", "enviado", "entregue"].map((s) => `Pedido ${number} ${s}`),
    );
    const { email } = await now<{ email: string }>(`/customers/${customer.id}`);
    for (const mail of mails) {
      assert.deepEqual(
        mail.To.map(({ Address }) => Address),
        [email],
      );
      assert.equal(mail.From.Address, "pedidos@pedimova.test");
      const text = await textOf(mail);
      assert.ok(text.startsWith(`Olá, ${customer.name}.`), text);
      assert.match(text, /A Pedimova é uma demonstração/);
    }
    assert.match(await textOf(mails[0]!), /no valor de R\$\s179,80/);
    assert.match(await textOf(mails[1]!), new RegExp(TRACKING_CODE));

    // RF25: the record of each one, which does not say to whom.
    const record = await notificationsOf(number);
    assert.deepEqual(
      record.map(({ kind, status, attempts }) => [kind, status, attempts]),
      ["ORDER_PAID", "ORDER_SHIPPED", "ORDER_DELIVERED"].map((kind) => [
        ...[kind, "SENT", 1],
      ]),
    );
    assert.ok(!JSON.stringify(record).includes("@"));
  });

  it("sabe por que o pedido foi cancelado e o que acontece com o dinheiro", async () => {
    const { number } = await aPaidOrder();
    assert.equal((await cancel(number, undefined, admin)).status(), 200);
    await mailIn(number, "ORDER_CANCELLED", "SENT");

    const text = await textOf((await mailsOf(number)).at(-1)!);
    assert.match(text, /O valor de R\$\s179,80 será devolvido por inteiro/);
    // The words of whoever cancelled it are for the company.
    assert.ok(!text.includes("O cliente desistiu"));

    // Without units for it, nothing was ever charged.
    const customer = await newCustomer();
    const product = await productWith(1);
    const other = await created(
      await create(customer.id, [{ productId: product.id, quantity: 2 }]),
    );
    await orderIn(other.number, "CANCELLED");
    await mailIn(other.number, "ORDER_CANCELLED", "SENT");
    const [only, ...more] = await mailsOf(other.number);
    assert.equal(more.length, 0);
    assert.match(await textOf(only!), /não há mais unidades/);
    assert.match(await textOf(only!), /Nada foi cobrado/);
  });
});

describe("O registro dos e-mails", () => {
  it("é lido pelos quatro perfis, e por ninguém sem sessão", async () => {
    const { number } = await aPaidOrder();
    await mailIn(number, "ORDER_PAID", "SENT");
    const path = `/notifications/orders/${number}`;

    for (const profile of PROFILES) {
      const api = apiAs(profile);
      const answer = await api.get(path);
      assert.equal(answer.status(), 200, profile);
      assert.equal(((await answer.json()) as Notification[]).length, 1);
      assert.equal((await api.post(path)).status(), 403, profile);
      await api.dispose();
    }
    assert.equal((await fetch(`${API_URL}${path}`)).status, 401);
  });

  it("não deixa o cliente em nenhum log nem no banco dos e-mails", async () => {
    const { number, customer } = await aPaidOrder();
    await mailIn(number, "ORDER_PAID", "SENT");

    const everywhere = [
      await compose(
        ...["exec", "-T", "notification-db", "pg_dump"],
        ...["-U", "notifications", "-d", "notifications", "--data-only"],
      ),
    ];
    for (const { Service } of await containers()) {
      everywhere.push(await compose("logs", "--no-log-prefix", Service));
    }
    for (const text of everywhere) {
      assert.ok(!text.includes(customer.name));
      assert.ok(!text.includes("@exemplo.com.br"));
    }
  });
});

describe("Com uma parte parada", () => {
  for (const service of ["notification-service", "rabbitmq"]) {
    it(`${service}: o pedido segue, e cada e-mail sai uma vez depois`, async () => {
      const { number } = await aPaidOrder();
      await mailIn(number, "ORDER_PAID", "SENT");

      await without(service, () => takeToTheCustomer(number));

      await mailIn(number, "ORDER_SHIPPED", "SENT");
      await mailIn(number, "ORDER_DELIVERED", "SENT");
      assert.equal((await mailsOf(number)).length, 3);
    });
  }

  // RN18: what fails is tried again later, and the order never waits for it.
  it("servidor de e-mail: tenta de novo, e o pedido segue", async () => {
    const { number } = await without("mailpit", async () => {
      const paid = await aPaidOrder();
      const waiting = await mailIn(paid.number, "ORDER_PAID", "RETRYING");
      assert.ok(waiting.nextTryAt);
      await takeToTheCustomer(paid.number);
      assert.equal(
        (await now<Order>(`/orders/${paid.number}`)).status,
        "DELIVERED",
      );
      await mailIn(paid.number, "ORDER_SHIPPED", "RETRYING");
      await mailIn(paid.number, "ORDER_DELIVERED", "RETRYING");
      return paid;
    });

    for (const kind of ["ORDER_PAID", "ORDER_SHIPPED", "ORDER_DELIVERED"]) {
      const sent = await mailIn(number, kind, "SENT");
      assert.ok(sent.attempts > 1, `${kind} took ${sent.attempts}`);
      assert.equal(sent.nextTryAt, null);
    }
    assert.equal((await mailsOf(number)).length, 3);
  });

  // The five attempts take almost eight minutes: three of them are written down
  // by hand, and the last one is real.
  it("servidor de e-mail: desiste depois da quinta tentativa, sem perder a mensagem", async () => {
    const before = await deadLetters();
    const number = await without("mailpit", async () => {
      const paid = await aPaidOrder();
      const { id } = await mailIn(paid.number, "ORDER_PAID", "RETRYING");
      await compose(
        ...["exec", "-T", "notification-db", "psql", "-U", "notifications"],
        ...["-d", "notifications", "-v", "ON_ERROR_STOP=1", "-c"],
        `UPDATE notification SET attempts = 4 WHERE id = '${id}'`,
      );
      const failed = await mailIn(paid.number, "ORDER_PAID", "FAILED");
      assert.equal(failed.attempts, 5);
      return paid.number;
    });
    try {
      await eventually("the message in the dead letter queue", async () =>
        (await deadLetters()) === before + 1 ? true : undefined,
      );
      await takeToTheCustomer(number);
      await mailIn(number, "ORDER_DELIVERED", "SENT");
      const subjects = (await mailsOf(number)).map(({ Subject }) => Subject);
      assert.ok(!subjects.includes(`Pedido ${number} confirmado`));

      const name = CHOSEN[0]!;
      const browser = await BROWSERS[name]!.launch();
      try {
        const page = await browser.newPage({
          viewport: { width: 1440, height: 900 },
        });
        await signIn(page, "Atendente");
        await page.goto(`${APP_URL}/app/pedidos/${number}`);
        await mails(page)
          .getByText(/O e-mail não saiu depois de 5 tentativas/)
          .waitFor();
        await picture(page, name, "notificacoes-nao-enviado");
      } finally {
        await browser.close();
      }
    } finally {
      // Only this test puts messages there, in a stack of its own.
      await compose(
        ...["exec", "-T", "rabbitmq", "rabbitmqctl", "purge_queue"],
        ...["-p", "pedimova", DEAD_LETTERS],
      );
    }
  });
});

// ---------------------------------------------------------------------------
// The screens.

const mails = (page: Page) => page.getByRole("group", { name: "Notificações" });

for (const name of CHOSEN) {
  describe(`As telas das notificações, no ${name}`, () => {
    it("mostram sozinhas o e-mail de cada passo", async () => {
      const { number } = await aPaidOrder();
      const browser = await BROWSERS[name]!.launch();
      try {
        const page = await browser.newPage({
          viewport: { width: 1440, height: 900 },
        });
        await signIn(page, "Estoquista");
        await page.goto(`${APP_URL}/app/pedidos/${number}`);
        await mails(page).getByText("Pedido confirmado").waitFor();
        await page.getByRole("button", { name: "Iniciar separação" }).click();
        await page.getByRole("button", { name: "Marcar como enviado" }).click();
        await page
          .getByRole("dialog")
          .getByRole("button", { name: "Marcar como enviado" })
          .click();
        await mails(page).getByText("Pedido enviado").waitFor();
        await mails(page)
          .getByText(/E-mail enviado em/)
          .nth(1)
          .waitFor();
        await picture(page, name, "notificacoes-enviadas");
      } finally {
        await browser.close();
      }
    });

    it("cabem no celular mais estreito, em cada perfil", async () => {
      const { number } = await aPaidOrder();
      await mailIn(number, "ORDER_PAID", "SENT");
      const browser = await BROWSERS[name]!.launch();
      try {
        for (const profile of PROFILES) {
          const phone = await browser.newPage({
            viewport: { width: 320, height: 720 },
          });
          await signIn(phone, profile);
          await phone.goto(`${APP_URL}/app/pedidos/${number}`);
          await mails(phone)
            .getByText(/E-mail enviado em/)
            .waitFor();
          assert.equal(
            await phone.evaluate("document.documentElement.scrollWidth"),
            320,
            profile,
          );
          await picture(phone, name, `notificacoes-celular-${profile}`);
          await phone.close();
        }
      } finally {
        await browser.close();
      }
    });
  });
}
