/*
 * The trail of the events and the messages that failed, from end to end: what
 * the services told each other about an order and how each one treated it
 * (RF27), the trail without the data of the customer, a message sent back to
 * its service or discarded (RF28), who may do it (RF02), what happens while a
 * part is stopped and the screens. The stack runs apart, as the README tells:
 *
 *   E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:eventos
 *
 * E2E_COMPOSE_PROJECT is the name of the Compose project that is up: the test
 * stops some of its containers for a moment, and never runs without the name
 * of one. E2E_TRACES_URL is the address of the Jaeger, if not the usual one,
 * E2E_BROWSERS chooses the browsers of the screens (all three, if not said),
 * and E2E_SCREENSHOTS is a folder for the pictures.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { Page } from "playwright";

import {
  API_URL,
  APP_URL,
  PROFILES,
  accountOf,
  apiAs,
  signIn,
} from "./auth.ts";
import {
  BROWSERS,
  CHOSEN,
  aPaidOrder,
  admin,
  created,
  create,
  newCustomer,
  now,
  orderIn,
  picture,
  productWith,
  step,
} from "./orders.ts";
import { compose, containers, eventually, without } from "./stack.ts";

const JAEGER_URL = process.env.E2E_TRACES_URL ?? "http://localhost:16686";
const QUEUE = "notifications.orders";

type Delivery = {
  service: string;
  status: string;
  attempts: number | null;
  reason: string | null;
  decidedBy: string | null;
};
type Event = {
  id: string;
  type: string;
  source: string;
  traceId: string | null;
  deliveries: Delivery[];
};
type DeadLetter = {
  queue: string;
  key: string;
  eventId: string | null;
  type: string;
  orderNumber: number;
  reason: string;
  attempts: number;
};
type Notification = { id: string; status: string; attempts: number };

/** What the trail has of an order, from the first event to the last. */
async function trailOf(number: number): Promise<Event[]> {
  const { items } = await now<{ items: Event[] }>(
    `/ops/events?orderNumber=${number}`,
  );
  return items.toReversed();
}

/** As in "ORDERS ORDER_PAID: NOTIFICATIONS PROCESSED". */
const lineOf = ({ source, type, deliveries }: Event) =>
  `${source} ${type}: ${deliveries.map((d) => `${d.service} ${d.status}`).join(", ")}`;

/** The trail once it tells just this. */
function trailLike(number: number, lines: readonly string[]) {
  return eventually(`the trail of ${number}`, async () => {
    const trail = await trailOf(number);
    return trail.map(lineOf).join() === lines.join() ? trail : undefined;
  });
}

const PAID = [
  "ORDERS ORDER_CREATED: INVENTORY PROCESSED",
  "INVENTORY STOCK_RESERVED: ORDERS PROCESSED",
  "ORDERS PAYMENT_REQUESTED: PAYMENTS PROCESSED",
  "PAYMENTS PAYMENT_APPROVED: ORDERS PROCESSED",
  "ORDERS ORDER_PAID: NOTIFICATIONS PROCESSED",
];

const deadLetters = () =>
  now<{ messages: DeadLetter[]; total: number }>("/ops/dead-letters");

const deadLetterOf = async (number: number) =>
  (await deadLetters()).messages.find(
    ({ orderNumber }) => orderNumber === number,
  );

const mailOf = async (number: number) =>
  (await now<Notification[]>(`/notifications/orders/${number}`))[0]!;

const deliveryOf = async (number: number) =>
  (await trailOf(number)).find(({ type }) => type === "ORDER_PAID")!
    .deliveries[0]!;

/**
 * Paid orders whose e-mail was given up, each one with its message in the dead
 * letter queue. The five attempts take almost eight minutes: three of them are
 * written down by hand, and the last one is real.
 */
async function ordersWithoutTheirMail(howMany: number): Promise<number[]> {
  return without("mailpit", async () => {
    const numbers: number[] = [];
    for (let order = 0; order < howMany; order++) {
      const { number } = await aPaidOrder();
      const { id } = await eventually(`the first try of ${number}`, async () =>
        (await mailOf(number))?.status === "RETRYING"
          ? mailOf(number)
          : undefined,
      );
      await compose(
        ...["exec", "-T", "notification-db", "psql", "-U", "notifications"],
        ...["-d", "notifications", "-v", "ON_ERROR_STOP=1", "-c"],
        `UPDATE notification SET attempts = 4 WHERE id = '${id}'`,
      );
      numbers.push(number);
    }
    for (const number of numbers) {
      await eventually(`the message of ${number} in the queue`, () =>
        deadLetterOf(number),
      );
    }
    return numbers;
  });
}

/** Two for the API, and two for each browser: one to send back, one to discard. */
let failed: number[] = [];
before(async () => {
  failed = await ordersWithoutTheirMail(2 + 2 * CHOSEN.length);
});
after(() =>
  // Whatever a test that failed left there, in a stack of its own.
  compose(
    ...["exec", "-T", "rabbitmq", "rabbitmqctl", "purge_queue"],
    ...["-p", "pedimova", `${QUEUE}.dlq`],
  ),
);

describe("A trilha dos eventos", () => {
  it("conta o que cada serviço avisou de um pedido, e quem já tratou", async () => {
    const { number } = await aPaidOrder();
    await trailLike(number, PAID);

    assert.equal((await step("picking", number)).status(), 200);
    assert.equal((await step("shipment", number)).status(), 200);
    assert.equal((await step("delivery", number)).status(), 200);
    const trail = await trailLike(number, [
      ...PAID,
      "ORDERS ORDER_SHIPPED: INVENTORY PROCESSED, NOTIFICATIONS PROCESSED",
      "ORDERS ORDER_DELIVERED: NOTIFICATIONS PROCESSED",
    ]);

    // Each event belongs to a trace that Jaeger opens.
    for (const { type, traceId } of trail) {
      assert.match(traceId ?? "", /^[0-9a-f]{32}$/, type);
      await eventually(`the trace of ${type}`, async () => {
        const answer = await fetch(`${JAEGER_URL}/api/traces/${traceId}`);
        return answer.status === 200 ? true : undefined;
      });
    }
  });

  it("conta também a recusa do estoque e o cancelamento", async () => {
    const customer = await newCustomer();
    const product = await productWith(1);
    const { number } = await created(
      await create(customer.id, [{ productId: product.id, quantity: 2 }]),
    );
    await orderIn(number, "CANCELLED");

    await trailLike(number, [
      "ORDERS ORDER_CREATED: INVENTORY PROCESSED",
      "INVENTORY STOCK_REJECTED: ORDERS PROCESSED",
      "ORDERS ORDER_CANCELLED: INVENTORY PROCESSED, PAYMENTS PROCESSED, NOTIFICATIONS PROCESSED",
    ]);
  });

  it("não guarda o cliente, nem no banco nem nos logs", async () => {
    const { number, customer } = await aPaidOrder();
    const trail = await trailLike(number, PAID);
    const { content } = await now<{ content: { order: object } }>(
      `/ops/events/${trail.at(-1)!.id}`,
    );
    assert.equal(
      (content.order as { customer: unknown }).customer,
      "[omitido]",
    );

    const everywhere = [
      JSON.stringify(await deadLetters()),
      await compose(
        ...["exec", "-T", "ops-db", "pg_dump"],
        ...["-U", "ops", "-d", "ops", "--data-only"],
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

  it("só abre para o Administrador", async () => {
    const [number] = failed;
    const { key } = (await deadLetterOf(number!))!;
    for (const profile of PROFILES) {
      const api = apiAs(profile);
      const allowed = profile === "Administrador";
      for (const path of ["/ops/events", "/ops/dead-letters"]) {
        assert.equal((await api.get(path)).status(), allowed ? 200 : 403);
        assert.equal((await fetch(`${API_URL}${path}`)).status, 401);
      }
      if (!allowed) {
        const message = `/ops/dead-letters/${QUEUE}/${key}`;
        assert.equal(
          (await api.post(`${message}/redelivery`)).status(),
          403,
          profile,
        );
        assert.equal((await api.delete(message)).status(), 403, profile);
      }
      await api.dispose();
    }
    assert.ok(await deadLetterOf(number!));
  });
});

describe("Uma mensagem com falha", () => {
  it("diz o que falhou, volta ao serviço e o e-mail sai uma vez", async () => {
    const number = failed[0]!;
    const message = (await deadLetterOf(number))!;
    assert.deepEqual(
      [message.queue, message.type, message.attempts, message.reason],
      [QUEUE, "ORDER_PAID", 5, "NotificationGivenUpException"],
    );
    const { status, attempts } = await deliveryOf(number);
    assert.deepEqual([status, attempts], ["DEAD", 5]);

    const again = `/ops/dead-letters/${QUEUE}/${message.key}/redelivery`;
    assert.equal((await admin.post(again)).status(), 204);

    await eventually("the e-mail sent", async () =>
      (await mailOf(number)).status === "SENT" ? true : undefined,
    );
    assert.equal((await mailOf(number)).attempts, 6);
    const treated = await eventually("the word of the service", async () => {
      const delivery = await deliveryOf(number);
      return delivery.status === "PROCESSED" ? delivery : undefined;
    });
    assert.equal(treated.decidedBy, (await accountOf("Administrador")).name);
    assert.equal(await deadLetterOf(number), undefined);
    assert.equal((await admin.post(again)).status(), 404);
  });

  it("volta para a DLQ se o motivo da falha continua", async () => {
    const number = failed[1]!;
    const { key } = (await deadLetterOf(number))!;

    await without("mailpit", async () => {
      const answer = await admin.post(
        `/ops/dead-letters/${QUEUE}/${key}/redelivery`,
      );
      assert.equal(answer.status(), 204);
      const back = await eventually("the message again", async () => {
        const message = await deadLetterOf(number);
        return message?.attempts === 6 ? message : undefined;
      });
      assert.equal(back.key, key);
    });
    assert.equal((await deliveryOf(number)).status, "DEAD");
  });

  it("descartada, sai da fila, e a trilha guarda quem descartou", async () => {
    const number = failed[1]!;
    const { key } = (await deadLetterOf(number))!;

    const answer = await admin.delete(`/ops/dead-letters/${QUEUE}/${key}`);
    assert.equal(answer.status(), 204);

    assert.equal(await deadLetterOf(number), undefined);
    const { status, decidedBy } = await deliveryOf(number);
    assert.deepEqual(
      [status, decidedBy],
      ["DISCARDED", (await accountOf("Administrador")).name],
    );
    assert.equal((await mailOf(number)).status, "FAILED");
  });
});

describe("Com uma parte parada", () => {
  it("ops-service: o pedido segue, e a trilha se completa depois", async () => {
    const number = await without("ops-service", async () => {
      const paid = await aPaidOrder();
      assert.equal((await admin.get("/ops/events")).status(), 503);
      return paid.number;
    });
    await trailLike(number, PAID);
  });

  it("RabbitMQ: a trilha abre, e as mensagens com falha dizem que não", async () => {
    const waiting = (await deadLetters()).total;
    await without("rabbitmq", async () => {
      assert.equal((await admin.get("/ops/events")).status(), 200);
      assert.equal((await admin.get("/ops/dead-letters")).status(), 503);
    });
    // Nothing was lost while it was away.
    await eventually("the messages that failed", async () => {
      const answer = await admin.get("/ops/dead-letters/count");
      if (answer.status() !== 200) return undefined;
      const { total } = (await answer.json()) as { total: number };
      return total === waiting ? true : undefined;
    });
    const { number } = await aPaidOrder();
    await trailLike(number, PAID);
  });
});

// ---------------------------------------------------------------------------
// The screens.

const region = (page: Page) =>
  page.getByRole("region", { name: "Mensagens com falha" });

CHOSEN.forEach((name, index) => {
  describe(`As telas dos eventos, no ${name}`, () => {
    it("levam do pedido ao evento, e do evento ao Jaeger", async () => {
      const { number } = await aPaidOrder();
      const browser = await BROWSERS[name]!.launch();
      try {
        const page = await browser.newPage({
          viewport: { width: 1440, height: 900 },
        });
        await signIn(page, "Administrador");
        await page.goto(`${APP_URL}/app/pedidos/${number}`);
        const card = page.getByRole("group", { name: "Eventos do pedido" });
        await card.getByRole("link", { name: "OrderPaid" }).waitFor();
        await picture(page, name, "eventos-do-pedido");

        await card.getByRole("link", { name: "Ver na trilha" }).click();
        await page.waitForURL(`${APP_URL}/app/eventos?pedido=${number}`);
        await page.getByText("Mostrando 1–5 de 5 eventos").waitFor();
        await picture(page, name, "eventos-filtrados");

        await page
          .getByRole("table", { name: "Eventos" })
          .getByRole("link", { name: "OrderPaid" })
          .click();
        await page.getByRole("heading", { name: "OrderPaid" }).waitFor();
        await page
          .getByRole("region", { name: "Conteúdo do evento" })
          .getByText('"customer": "[omitido]"')
          .waitFor();
        const trace = await page
          .getByRole("link", { name: /Abrir no Jaeger/ })
          .getAttribute("href");
        assert.ok(trace?.startsWith(`${JAEGER_URL}/trace/`), trace ?? "");
        await picture(page, name, "evento");

        await page.getByRole("link", { name: "Voltar para eventos" }).click();
        await page.waitForURL(`${APP_URL}/app/eventos?pedido=${number}`);
      } finally {
        await browser.close();
      }
    });

    it("mostram o que falhou, devolvem uma mensagem e descartam outra", async () => {
      const [back, away] = failed.slice(2 + 2 * index, 4 + 2 * index);
      const browser = await BROWSERS[name]!.launch();
      try {
        const page = await browser.newPage({
          viewport: { width: 1440, height: 900 },
        });
        await signIn(page, "Administrador");
        await page.getByRole("link", { name: /na DLQ$/ }).click();
        await page.waitForURL(`${APP_URL}/app/eventos`);
        await region(page)
          .getByRole("link", { name: `Pedido ${back}` })
          .waitFor();
        await picture(page, name, "eventos-com-falha");

        const dialog = page.getByRole("dialog");
        await page
          .getByRole("button", {
            name: `Reprocessar OrderPaid do pedido ${back}`,
          })
          .click();
        await picture(page, name, "eventos-reprocessar");
        await dialog.getByRole("button", { name: "Reprocessar" }).click();
        await page
          .getByText("Mensagem devolvida ao notification-service.")
          .waitFor();
        await eventually("the e-mail sent", async () =>
          (await mailOf(back!)).status === "SENT" ? true : undefined,
        );

        await page
          .getByRole("button", {
            name: `Descartar OrderPaid do pedido ${away}`,
          })
          .click();
        await picture(page, name, "eventos-descartar");
        await dialog
          .getByRole("button", { name: "Descartar mensagem" })
          .click();
        await page.getByText("Mensagem descartada.").waitFor();
        await region(page)
          .getByRole("link", { name: `Pedido ${away}` })
          .waitFor({ state: "detached" });
        assert.equal((await deliveryOf(away!)).status, "DISCARDED");
      } finally {
        await browser.close();
      }
    });

    it("cabem no celular mais estreito, e só o Administrador as encontra", async () => {
      const browser = await BROWSERS[name]!.launch();
      try {
        for (const profile of PROFILES) {
          const phone = await browser.newPage({
            viewport: { width: 320, height: 720 },
          });
          await signIn(phone, profile);
          await phone.goto(`${APP_URL}/app/eventos`);
          if (profile === "Administrador") {
            await phone
              .getByRole("link", { name: /OrderPaid/ })
              .first()
              .waitFor();
            await picture(phone, name, "eventos-celular");
          } else {
            await phone
              .getByRole("heading", {
                name: "Seu perfil não tem acesso a esta área",
              })
              .waitFor();
          }
          assert.equal(
            await phone.evaluate("document.documentElement.scrollWidth"),
            320,
            profile,
          );
          await phone.close();
        }
      } finally {
        await browser.close();
      }
    });
  });
});
