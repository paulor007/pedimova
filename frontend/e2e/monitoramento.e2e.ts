/*
 * The monitoring of the platform, from end to end (RF29): every program, each
 * circuit breaker and each queue as they really are, what it says while a part
 * is stopped, who may see it (RF02) and the screen. The stack runs apart, as
 * the README tells:
 *
 *   E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:monitoramento
 *
 * E2E_COMPOSE_PROJECT is the name of the Compose project that is up: the test
 * stops some of its containers for a moment, and never runs without the name
 * of one. E2E_BROWSERS chooses the browsers of the screens (all three, if not
 * said), and E2E_SCREENSHOTS is a folder for the pictures.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { API_URL, APP_URL, PROFILES, apiAs, signIn } from "./auth.ts";
import {
  APPROVED,
  BROWSERS,
  CHOSEN,
  aPaidOrder,
  admin,
  create,
  created,
  newCustomer,
  now,
  orderIn,
  picture,
  productWith,
  tokenOf,
} from "./orders.ts";
import { eventually, without } from "./stack.ts";

type Health = {
  programs: {
    program: string;
    status: string;
    answerMs: number | null;
    calls: { count: number; errorRate: number; p95Ms: number | null } | null;
  }[];
  circuits: {
    origin: string;
    destination: string;
    state: string | null;
    calls: number;
    failures: number;
  }[];
  queues:
    | {
        queue: string;
        ready: number;
        processing: number;
        retrying: number;
        dead: number;
        readers: number;
      }[]
    | null;
};

const PROGRAMS = [
  "GATEWAY",
  "MASTERDATA",
  "INVENTORY",
  "ORDERS",
  "PAYMENTS",
  "PAYMENT_PROVIDER",
  "NOTIFICATIONS",
  "OPS",
];

const health = () => now<Health>("/ops/monitoring");

/** The health of the platform once it is like this. */
const healthLike = (
  what: string,
  accept: (found: Health) => boolean,
  seconds = 60,
) =>
  eventually(
    what,
    async () => {
      const found = await health();
      return accept(found) ? found : undefined;
    },
    seconds,
  );

const downIn = ({ programs }: Health) =>
  programs.filter((p) => p.status === "DOWN").map((p) => p.program);

const circuitOf = ({ circuits }: Health, origin: string) =>
  circuits.find((circuit) => circuit.origin === origin)!;

const queueOf = ({ queues }: Health, name: string) =>
  queues?.find(({ queue }) => queue === name);

describe("O monitoramento da plataforma", () => {
  it("diz que cada parte está de pé, com as medidas dela", async () => {
    await aPaidOrder();

    // The metrics take up to fifteen seconds to leave a program, and the queues
    // the same to be read.
    const found = await healthLike(
      "the calls of the gateway and the queues",
      ({ programs, queues }) =>
        queues !== null &&
        queues.every(({ readers }) => readers === 1) &&
        (programs[0]!.calls?.count ?? 0) > 0,
      120,
    );

    assert.deepEqual(
      found.programs.map(({ program }) => program),
      PROGRAMS,
    );
    assert.deepEqual(downIn(found), []);
    assert.ok(found.programs.every(({ answerMs }) => answerMs !== null));
    const { errorRate, p95Ms } = found.programs[0]!.calls!;
    assert.ok(errorRate >= 0 && errorRate <= 1);
    assert.ok(p95Ms !== null && p95Ms > 0);
    assert.deepEqual(
      found.queues!.map(({ queue }) => queue),
      [
        "inventory.products",
        "inventory.orders",
        "orders.stock",
        "orders.payments",
        "payments.orders",
        "notifications.orders",
        "ops.events",
      ],
    );
  });

  it("mostra as chamadas que cada circuito julga", async () => {
    const before = circuitOf(await health(), "PAYMENTS");
    await aPaidOrder();
    const after = circuitOf(await health(), "PAYMENTS");

    assert.equal(after.destination, "PAYMENT_PROVIDER");
    assert.ok(after.calls > before.calls || after.calls === 10);
    assert.equal(circuitOf(await health(), "ORDERS").destination, "MASTERDATA");
  });

  it("só abre para o Administrador", async () => {
    for (const profile of PROFILES) {
      const api = apiAs(profile);
      assert.equal(
        (await api.get("/ops/monitoring")).status(),
        profile === "Administrador" ? 200 : 403,
        profile,
      );
      await api.dispose();
    }
    assert.equal((await fetch(`${API_URL}/ops/monitoring`)).status, 401);
  });

  // The ops service reads it inside the network of the containers; from
  // outside there is no way to it, not even for the Administrador.
  it("não abre a saúde interna dos serviços pelo gateway", async () => {
    for (const path of [
      "/actuator/health/circuits",
      "/payments/actuator/health/circuits",
      "/ops/actuator/health/circuits",
    ]) {
      const status = (await admin.get(path)).status();
      assert.ok([403, 404].includes(status), `${path}: ${status}`);
    }
  });
});

describe("Com uma parte parada", () => {
  it("diz qual serviço caiu, e quantas mensagens o esperam", async () => {
    await without("notification-service", async () => {
      const { number } = await aPaidOrder();
      assert.deepEqual(downIn(await health()), ["NOTIFICATIONS"]);

      const waiting = await healthLike(
        "the message that waits",
        (found) => (queueOf(found, "notifications.orders")?.ready ?? 0) > 0,
      );
      assert.equal(queueOf(waiting, "notifications.orders")!.readers, 0);
      assert.equal(
        (await now<{ status: string }>(`/orders/${number}`)).status,
        "PAID",
      );
    });

    const back = await healthLike("the queue empty again", (found) => {
      const queue = queueOf(found, "notifications.orders");
      return queue?.ready === 0 && queue.readers === 1;
    });
    assert.deepEqual(downIn(back), []);
  });

  it("mostra o circuito que abre, testa a volta e fecha", async () => {
    const customer = await newCustomer();
    const product = await productWith(5);
    // The provider gives the tokens: they come before it stops.
    const tokens: string[] = [];
    for (let order = 0; order < 3; order++) {
      tokens.push(await tokenOf(APPROVED));
    }

    const numbers = await without("payment-provider", async () => {
      const orders = [];
      for (const cardToken of tokens) {
        const items = [{ productId: product.id, quantity: 1 }];
        const answer = await create(customer.id, items, { cardToken });
        orders.push((await created(answer)).number);
      }
      const open = await healthLike(
        "the circuit open",
        (found) => circuitOf(found, "PAYMENTS").state === "OPEN",
      );
      assert.deepEqual(downIn(open), ["PAYMENT_PROVIDER"]);
      const { calls, failures } = circuitOf(open, "PAYMENTS");
      assert.ok(failures >= calls / 2 && failures > 0, `${failures}/${calls}`);
      // The other circuit has nothing to do with it.
      assert.equal(circuitOf(open, "ORDERS").state, "CLOSED");
      await healthLike(
        "the circuit trying again",
        (found) => circuitOf(found, "PAYMENTS").state === "HALF_OPEN",
      );
      return orders;
    });

    await healthLike(
      "the circuit closed",
      (found) => circuitOf(found, "PAYMENTS").state === "CLOSED",
      120,
    );
    for (const number of numbers) {
      await eventually(
        `order ${number} paid`,
        async () =>
          (await now<{ status: string }>(`/orders/${number}`)).status === "PAID"
            ? true
            : undefined,
        120,
      );
    }
  });

  it("sem as medidas, ainda diz quem está de pé", async () => {
    await without("prometheus", async () => {
      const found = await health();
      assert.deepEqual(downIn(found), []);
      assert.ok(found.programs.every(({ calls }) => calls === null));
      assert.equal(found.queues, null);
      assert.equal(circuitOf(found, "ORDERS").state, "CLOSED");
    });
  });

  it("sem o RabbitMQ, não diz que as filas estão vazias", async () => {
    await without("rabbitmq", async () => {
      const found = await healthLike(
        "the queues unknown",
        ({ queues }) => queues === null,
      );
      assert.deepEqual(downIn(found), []);
    });
    const { number } = await aPaidOrder();
    await orderIn(number, "PAID");
  });
});

// ---------------------------------------------------------------------------
// The screen.

for (const name of CHOSEN) {
  describe(`A tela de monitoramento, no ${name}`, () => {
    it("mostra a plataforma, e muda sozinha quando um serviço cai e volta", async () => {
      const browser = await BROWSERS[name]!.launch();
      try {
        const page = await browser.newPage({
          viewport: { width: 1440, height: 900 },
        });
        await signIn(page, "Administrador");
        await page
          .getByRole("navigation")
          .getByRole("link", { name: "Monitoramento" })
          .click();
        await page.waitForURL(`${APP_URL}/app/monitoramento`);
        await page.getByText("Todos os serviços estão no ar.").waitFor();
        await page
          .getByRole("heading", { name: "notifications.orders" })
          .waitFor({ timeout: 60_000 });
        await picture(page, name, "monitoramento");

        await without("inventory-service", async () => {
          await page
            .getByText("Fora do ar: inventory-service.")
            .waitFor({ timeout: 30_000 });
          await picture(page, name, "monitoramento-fora-do-ar");
        });
        await page
          .getByText("Todos os serviços estão no ar.")
          .waitFor({ timeout: 30_000 });
      } finally {
        await browser.close();
      }
    });

    it("cabe no celular mais estreito, e só o Administrador a encontra", async () => {
      const browser = await BROWSERS[name]!.launch();
      try {
        for (const profile of PROFILES) {
          const phone = await browser.newPage({
            viewport: { width: 320, height: 720 },
          });
          await signIn(phone, profile);
          await phone.goto(`${APP_URL}/app/monitoramento`);
          if (profile === "Administrador") {
            await phone.getByRole("heading", { name: "Serviços" }).waitFor();
            await picture(phone, name, "monitoramento-celular");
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
}
