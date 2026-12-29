/*
 * The lab, from end to end (RF30 and RF31): two sessions at once, with orders
 * of nobody's lab around them. A fault turned on in one of them reaches the
 * orders created in it and nothing else (RN27 and RN28), everything comes back
 * when it is turned off (RN30), there are five places (RN31), and the simulator
 * of the provider. The stack runs apart, as the README tells:
 *
 *   E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:laboratorio
 *
 * Nothing is stopped here: the faults are of the lab. E2E_COMPOSE_PROJECT is
 * asked for as in the other tests, so that it never runs on the data of the
 * development. E2E_BROWSERS chooses the browsers of the screens (all three, if
 * not said), and E2E_SCREENSHOTS is a folder for the pictures.
 */
import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import type { Browser, Page } from "playwright";

import { API_URL, APP_URL, PROFILES, apiAs, signIn } from "./auth.ts";
import {
  APPROVED,
  BROWSERS,
  CHOSEN,
  admin,
  attendant,
  balanceOf,
  confirmOrder,
  create,
  created,
  fillOrder,
  newCustomer,
  now,
  openedOrder,
  orderIn,
  picture,
  productWith,
  tokenOf,
  typeOf,
  type Order,
} from "./orders.ts";
import { eventually } from "./stack.ts";

type Session = {
  code: string;
  startedBy: string;
  endsAt: string;
  faults: { fault: string; until: string }[];
};
type Lab = {
  session: Session | null;
  inUse: number;
  places: number;
  nextPlaceAt: string | null;
};
type Circuit = {
  origin: string;
  session: string | null;
  state: string | null;
};
type Payment = {
  id: string;
  status: string;
  labSession: string | null;
  charge: { expiresAt: string | null } | null;
  confirmations: { outcome: string }[];
};
type DeadLetter = {
  key: string;
  orderNumber: number;
  labSession: string | null;
  reserved: boolean;
};

/** What the browser of a session has: the key, that nobody else sees. */
type Own = Readonly<{ key: string; code: string }>;

const mine = ({ key }: Own) => ({ headers: { "X-Lab-Session": key } });

const opened: Own[] = [];

const start = () => admin.post("/ops/lab/sessions");

async function aSession(): Promise<Own> {
  const answer = await start();
  assert.equal(answer.status(), 201, await answer.text());
  const { key, session } = (await answer.json()) as {
    key: string;
    session: Session;
  };
  const own = { key, code: session.code };
  opened.push(own);
  return own;
}

const end = (own: Own) => admin.delete("/ops/lab/session", mine(own));

// Whatever happens to a test, its places are free for the next run. The calls
// of the others may be over by now: these are its own.
after(async () => {
  const last = apiAs("Administrador");
  for (const own of opened) await last.delete("/ops/lab/session", mine(own));
  await last.dispose();
});

const labOf = async (options?: { headers: Record<string, string> }) =>
  (await (await admin.get("/ops/lab", options)).json()) as Lab;

async function turn(own: Own, fault: string, on: boolean): Promise<Session> {
  const path = `/ops/lab/session/faults/${fault}`;
  const answer = await (on
    ? admin.put(path, mine(own))
    : admin.delete(path, mine(own)));
  assert.equal(answer.status(), 200, await answer.text());
  return (await answer.json()) as Session;
}

/** An order of one unit of a product with five: by card with a token. */
async function anOrder(own: Own | null, cardToken?: string) {
  const customer = await newCustomer();
  const product = await productWith(5);
  const items = [{ productId: product.id, quantity: 1 }];
  const { number } = await created(
    await create(customer.id, items, {
      as: admin,
      cardToken,
      labKey: own?.key,
    }),
  );
  return { number, product };
}

const byCard = async (own: Own | null) => anOrder(own, await tokenOf(APPROVED));

const statusOf = async (number: number) =>
  (await now<Order>(`/orders/${number}`)).status;

const paymentOf = (number: number, status: string) =>
  eventually(`${status}, order ${number}`, async () => {
    const answer = await admin.get(`/payments/orders/${number}`);
    if (answer.status() !== 200) return undefined;
    const payment = (await answer.json()) as Payment;
    return payment.status === status ? payment : undefined;
  });

/** The circuit to the provider: of a session, or the one of everybody. */
async function circuitOf(own: Own | null): Promise<string | null> {
  const { circuits } = await now<{ circuits: Circuit[] }>("/ops/monitoring");
  const found = circuits.find(
    ({ origin, session }) =>
      origin === "PAYMENTS" && session === (own?.code ?? null),
  );
  // A session has none before its first call.
  return found ? found.state : "CLOSED";
}

const circuitLike = (own: Own, state: string) =>
  eventually(
    `the circuit of ${own.code} ${state}`,
    async () => ((await circuitOf(own)) === state ? true : undefined),
    120,
  );

const deadLetterOf = async (number: number, own?: Own) => {
  const answer = await admin.get("/ops/dead-letters", own && mine(own));
  const { messages } = (await answer.json()) as { messages: DeadLetter[] };
  return messages.find(({ orderNumber }) => orderNumber === number);
};

const mailLike = (number: number, status: string) =>
  eventually(`the e-mail of ${number} ${status}`, async () => {
    const mails = await now<{ status: string }[]>(
      `/notifications/orders/${number}`,
    );
    return mails[0]?.status === status ? true : undefined;
  });

const ANOTHER = "urn:pedimova:problem:another-lab-session";
const NOT_OPEN = "urn:pedimova:problem:lab-session-not-open";
const FULL = "urn:pedimova:problem:lab-full";

describe("A sessão de laboratório", () => {
  it("só o Administrador abre", async () => {
    for (const profile of PROFILES.filter((p) => p !== "Administrador")) {
      const api = apiAs(profile);
      assert.equal((await api.get("/ops/lab")).status(), 403, profile);
      assert.equal((await api.post("/ops/lab/sessions")).status(), 403);
      await api.dispose();
    }
    assert.equal((await fetch(`${API_URL}/ops/lab`)).status, 401);
  });

  // RN26: the code is for everybody to see, and opens nothing.
  it("é de um navegador só, e o código dela não abre nada", async () => {
    const one = await aSession();
    const other = await aSession();
    assert.notEqual(one.code, other.code);
    assert.equal((await labOf(mine(one))).session?.code, one.code);
    assert.equal((await labOf(mine(other))).session?.code, other.code);
    assert.equal((await labOf()).session, null);

    for (const headers of [
      { "X-Lab-Session": one.code },
      { baggage: `pedimova.lab=${one.code}` },
      { "X-Lab-Session": other.key, baggage: `pedimova.lab=${one.code}` },
    ] as Record<string, string>[]) {
      const seen = await labOf({ headers });
      assert.notEqual(seen.session?.code, one.code, JSON.stringify(headers));
      await admin.put("/ops/lab/session/faults/PROVIDER_DOWN", { headers });
    }
    assert.deepEqual((await labOf(mine(one))).session?.faults, []);

    // Nor does an order get into the session of someone else.
    const customer = await newCustomer();
    const product = await productWith(5);
    const answer = await admin.post("/orders", {
      headers: {
        "Idempotency-Key": crypto.randomUUID(),
        "X-Lab-Session": one.code,
        baggage: `pedimova.lab=${one.code}`,
      },
      data: {
        customerId: customer.id,
        items: [{ productId: product.id, quantity: 1 }],
        paymentMethod: "PIX",
      },
    });
    const { labSession } = (await answer.json()) as {
      labSession: string | null;
    };
    assert.equal(labSession, null);
    await end(one);
    await end(other);
  });

  it("divide cinco vagas, e quem sai deixa a dele (RN31)", async () => {
    const all: Own[] = [];
    for (let free = await placesLeft(); free > 0; free--) {
      all.push(await aSession());
    }
    const refused = await start();
    assert.equal(refused.status(), 409);
    assert.equal(await typeOf(refused), FULL);
    const { inUse, places, nextPlaceAt } = await labOf();
    assert.deepEqual([inUse, places], [5, 5]);
    assert.ok(Date.parse(nextPlaceAt!) > Date.now());

    // Several at once, and one place: only one of them gets it.
    await end(all.pop()!);
    const answers = await Promise.all([start(), start(), start(), start()]);
    const got = answers.filter((answer) => answer.status() === 201);
    for (const answer of got) {
      const { key, session } = (await answer.json()) as {
        key: string;
        session: Session;
      };
      all.push({ key, code: session.code });
    }
    opened.push(...all);
    assert.equal(got.length, 1);
    for (const own of all) await end(own);
  });

  it("encerrada, desliga o que ligou e não muda mais nada", async () => {
    const own = await aSession();
    await turn(own, "PROVIDER_DOWN", true);
    const { number } = await byCard(own);
    await eventually("the first failure", async () => {
      const payment = await now<{ attempts?: unknown[] }>(
        `/payments/orders/${number}`,
      );
      return payment.attempts?.length ? true : undefined;
    });

    assert.equal((await end(own)).status(), 204);

    assert.equal((await labOf(mine(own))).session, null);
    const late = await admin.put(
      "/ops/lab/session/faults/MAIL_FAILING",
      mine(own),
    );
    assert.equal(late.status(), 409);
    assert.equal(await typeOf(late), NOT_OPEN);
    // Its order goes on by itself, with the mark of where it came from.
    const paid = await orderIn(number, "PAID");
    assert.equal((paid as Order & { labSession: string }).labSession, own.code);
  });
});

const placesLeft = async () => {
  const { inUse, places } = await labOf();
  return places - inUse;
};

describe("Uma falha ligada numa sessão", () => {
  it("provedor fora do ar: os outros são pagos, e os dela depois", async () => {
    const [one, other] = [await aSession(), await aSession()];
    const { faults } = await turn(one, "PROVIDER_DOWN", true);
    assert.deepEqual(
      faults.map(({ fault }) => fault),
      ["PROVIDER_DOWN"],
    );
    const left = Date.parse(faults[0]!.until) - Date.now();
    assert.ok(left > 9 * 60_000 && left <= 10 * 60_000, `${left} ms (RN29)`);
    assert.deepEqual((await labOf(mine(other))).session?.faults, []);

    const waiting = await Promise.all([byCard(one), byCard(one), byCard(one)]);
    const [ofTheOther, common] = await Promise.all([
      byCard(other),
      byCard(null),
    ]);
    await orderIn(ofTheOther.number, "PAID");
    await orderIn(common.number, "PAID");
    await circuitLike(one, "OPEN");

    // RN28: with that one open, the others still let everything through.
    assert.equal(await circuitOf(other), "CLOSED");
    assert.equal(await circuitOf(null), "CLOSED");
    await orderIn((await byCard(null)).number, "PAID");
    await orderIn((await byCard(other)).number, "PAID");
    for (const { number } of waiting) {
      assert.equal(await statusOf(number), "AWAITING_PAYMENT");
    }

    await turn(one, "PROVIDER_DOWN", false);
    for (const { number } of waiting) {
      await eventually(
        `order ${number} paid`,
        async () => ((await statusOf(number)) === "PAID" ? true : undefined),
        120,
      );
    }
    await circuitLike(one, "CLOSED");
    await end(one);
    await end(other);
  });

  // The calls of the session wait five seconds each, and nobody waits for them.
  it("provedor lento: quem espera é só quem ligou", async () => {
    const own = await aSession();
    await turn(own, "PROVIDER_SLOW", true);
    const slow = await Promise.all([byCard(own), byCard(own), byCard(own)]);

    const common = await byCard(null);
    const since = Date.now();
    await orderIn(common.number, "PAID");
    const took = Date.now() - since;
    assert.ok(took < 10_000, `${took} ms`);
    assert.equal(await circuitOf(null), "CLOSED");

    await end(own);
    // Two minutes: a charge may be waiting for its next attempt.
    for (const { number } of slow) {
      await eventually(
        `order ${number} paid`,
        async () => ((await statusOf(number)) === "PAID" ? true : undefined),
        120,
      );
    }
  });

  it("todos os cartões recusados: o mesmo cartão paga os outros", async () => {
    const [one, other] = [await aSession(), await aSession()];
    await turn(one, "CARDS_REFUSED", true);

    const [refused, ofTheOther, common] = await Promise.all([
      byCard(one),
      byCard(other),
      byCard(null),
    ]);

    const order = await orderIn(refused.number, "CANCELLED");
    assert.equal(order.cancellationReason, "PAYMENT_DECLINED");
    await balanceOf(refused.product.id, ({ available }) => available === 5);
    await orderIn(ofTheOther.number, "PAID");
    await orderIn(common.number, "PAID");
    await end(one);
    await end(other);
  });

  it("e-mail falhando: a mensagem é da sessão, e só ela decide (RN30)", async () => {
    const [one, other] = [await aSession(), await aSession()];
    await turn(one, "MAIL_FAILING", true);
    const [failing, common] = await Promise.all([byCard(one), byCard(null)]);

    await orderIn(failing.number, "PAID");
    await mailLike(common.number, "SENT");
    const message = await eventually(
      "the message in the queue",
      () => deadLetterOf(failing.number, one),
      150,
    );
    assert.deepEqual([message.labSession, message.reserved], [one.code, false]);
    assert.equal((await deadLetterOf(failing.number))?.reserved, true);

    const path = `/ops/dead-letters/notifications.orders/${message.key}`;
    for (const options of [undefined, mine(other)]) {
      const answer = await admin.delete(path, options);
      assert.equal(answer.status(), 403);
      assert.equal(await typeOf(answer), ANOTHER);
      assert.equal(
        (await admin.post(`${path}/redelivery`, options)).status(),
        403,
      );
    }

    // All of them off at once, and what failed is decided by who made it.
    const restored = await admin.delete("/ops/lab/session/faults", mine(one));
    assert.deepEqual(((await restored.json()) as Session).faults, []);
    assert.equal(
      (await admin.post(`${path}/redelivery`, mine(one))).status(),
      204,
    );
    await mailLike(failing.number, "SENT");
    await end(one);
    await end(other);
  });
});

describe("O simulador da sessão (RF31)", () => {
  it("paga, recusa, repete a confirmação e deixa vencer", async () => {
    const [one, other] = [await aSession(), await aSession()];
    const [paid, refused, left, common] = await Promise.all([
      anOrder(one),
      anOrder(one),
      anOrder(one),
      anOrder(null),
    ]);
    const toPay = async ({ number }: { number: number }) =>
      paymentOf(number, "AWAITING_PAYMENT");
    const expiring = await toPay(left);
    const time = Date.parse(expiring.charge!.expiresAt!) - Date.now();
    assert.ok(time > 60_000 && time <= 2 * 60_000, `${time} ms`);
    assert.equal(expiring.labSession, one.code);

    const act = (payment: Payment, name: string, own?: Own) =>
      admin.post(`/payments/${payment.id}/${name}`, own && mine(own));

    // Nobody else touches it, and only what is of the lab is played with.
    const toRefuse = await toPay(refused);
    for (const own of [undefined, other]) {
      for (const name of ["simulated-payment", "simulated-refusal"]) {
        const answer = await act(toRefuse, name, own);
        assert.equal(answer.status(), 403);
        assert.equal(await typeOf(answer), ANOTHER);
      }
    }
    const ofNobody = await toPay(common);
    assert.equal((await act(ofNobody, "simulated-refusal", one)).status(), 403);

    assert.equal((await act(toRefuse, "simulated-refusal", one)).status(), 202);
    const cancelled = await orderIn(refused.number, "CANCELLED");
    assert.equal(cancelled.cancellationReason, "PAYMENT_DECLINED");

    const payment = await toPay(paid);
    assert.equal((await act(payment, "simulated-payment", one)).status(), 202);
    await orderIn(paid.number, "PAID");
    assert.equal(
      (await act(payment, "simulated-confirmation", one)).status(),
      202,
    );
    await eventually("the repeated confirmation", async () => {
      const { confirmations } = await paymentOf(paid.number, "APPROVED");
      return confirmations.map(({ outcome }) => outcome).join() ===
        "PROCESSED,DUPLICATE_IGNORED"
        ? true
        : undefined;
    });

    const expired = await eventually(
      "the two minutes of the PIX",
      async () => {
        const order = await now<Order>(`/orders/${left.number}`);
        return order.status === "CANCELLED" ? order : undefined;
      },
      180,
    );
    assert.equal(expired.cancellationReason, "PAYMENT_EXPIRED");
    await balanceOf(left.product.id, ({ available }) => available === 5);
    // The one of nobody's lab still has its fifteen.
    assert.equal(await statusOf(common.number), "AWAITING_PAYMENT");
    await act(ofNobody, "simulated-payment");
    await orderIn(common.number, "PAID");
    await end(one);
    await end(other);
  });
});

it("Os pedidos do laboratório ficam fora dos números da loja", async () => {
  const own = await aSession();
  const { number } = await anOrder(own);
  const numbersOf = async (query: string) =>
    (
      (await (await attendant.get(`/orders?size=50&${query}`)).json()) as {
        items: Order[];
      }
    ).items.map((order) => order.number);

  assert.ok((await numbersOf("lab=true")).includes(number));
  assert.ok((await numbersOf(`labSession=${own.code}`)).includes(number));
  assert.ok((await numbersOf("")).includes(number));
  assert.equal((await numbersOf("lab=false")).includes(number), false);
  await end(own);
});

// ---------------------------------------------------------------------------
// The screens: two browsers at once, each one with its session.

async function enter(browser: Browser, width = 1440): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
  });
  const page = await context.newPage();
  await signIn(page, "Administrador");
  return page;
}

/** Starts a session on the screen, whose short code it shows. */
async function startOn(page: Page): Promise<Own> {
  await page.goto(`${APP_URL}/app/laboratorio`);
  await page.getByRole("button", { name: "Iniciar sessão" }).click();
  const heading = page.getByRole("heading", { name: /^Sessão lab-/ });
  await heading.waitFor();
  const own = {
    key: await page.evaluate<string>(
      'localStorage.getItem("pedimova.laboratorio")',
    ),
    code: (await heading.innerText()).replace("Sessão ", ""),
  };
  opened.push(own);
  return own;
}

async function endOn(page: Page) {
  await page.goto(`${APP_URL}/app/laboratorio`);
  await page.getByRole("button", { name: "Encerrar sessão" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Encerrar sessão" })
    .click();
  await page.getByRole("button", { name: "Iniciar sessão" }).waitFor();
}

/** A PIX order made on the screens, with the session of that browser. */
async function orderOn(page: Page): Promise<number> {
  const customer = await newCustomer();
  const product = await productWith(5);
  await fillOrder(page, customer, product, 1);
  await page.getByText("Pedido de teste do laboratório").waitFor();
  await confirmOrder(page);
  return openedOrder(page);
}

for (const name of CHOSEN) {
  describe(`A tela do laboratório, no ${name}`, () => {
    it("quebra só o que é da sessão, e tudo volta", async () => {
      const browser = await BROWSERS[name]!.launch();
      try {
        const one = await enter(browser);
        const other = await enter(browser);
        const { code } = await startOn(one);
        assert.notEqual((await startOn(other)).code, code);

        await one.getByRole("switch", { name: "Provedor fora do ar" }).click();
        await one.getByText(/Desliga sozinha em/).waitFor();
        await other.reload();
        const same = other.getByRole("switch", { name: "Provedor fora do ar" });
        await same.waitFor();
        assert.equal(await same.getAttribute("aria-checked"), "false");

        // On every other screen, the band says where the person is.
        const stuck = await orderOn(one);
        await one
          .getByRole("complementary", { name: "Sessão de laboratório" })
          .getByText(code)
          .waitFor();
        await one.getByText(`Da sessão de laboratório ${code}`).waitFor();
        const free = await orderOn(other);
        await paymentOf(free, "AWAITING_PAYMENT");

        await other.goto(`${APP_URL}/app/laboratorio`);
        await other
          .getByRole("button", { name: `Pagar o PIX do pedido ${free}` })
          .click();
        await other
          .getByRole("button", {
            name: `Reenviar confirmação do pedido ${free}`,
          })
          .waitFor({ timeout: 30_000 });
        assert.equal(await statusOf(stuck), "AWAITING_PAYMENT");
        await picture(other, name, "laboratorio-outra-sessao");

        await one.goto(`${APP_URL}/app/laboratorio`);
        await one
          .getByRole("region", { name: "Pedidos da sessão" })
          .getByText(`Pedido ${stuck}`)
          .waitFor();
        await picture(one, name, "laboratorio");
        await one.getByRole("button", { name: "Restaurar tudo" }).click();
        await one
          .getByRole("dialog")
          .getByRole("button", { name: "Restaurar tudo" })
          .click();
        // The charge comes out by itself, and the person pays it.
        await one
          .getByRole("button", { name: `Pagar o PIX do pedido ${stuck}` })
          .click({ timeout: 90_000 });
        await orderIn(stuck, "PAID");

        // The other one sees the order in the list, and cannot play with it.
        await other.goto(`${APP_URL}/app/pedidos?busca=${stuck}`);
        await other
          .getByRole("row", { name: new RegExp(`${stuck}.*Laboratório`) })
          .waitFor();
        await picture(other, name, "laboratorio-lista-de-pedidos");

        await endOn(one);
        await endOn(other);
      } finally {
        await browser.close();
      }
    });

    it("cabe no celular mais estreito, e só o Administrador a encontra", async () => {
      const browser = await BROWSERS[name]!.launch();
      try {
        const phone = await enter(browser, 320);
        const { number } = await anOrder(await startOn(phone));
        await paymentOf(number, "AWAITING_PAYMENT");
        await phone.goto(`${APP_URL}/app/pedidos/${number}`);
        await phone
          .getByRole("button", { name: "Pagar no simulador" })
          .waitFor();
        assert.equal(
          await phone.evaluate("document.documentElement.scrollWidth"),
          320,
        );
        await phone.goto(`${APP_URL}/app/laboratorio`);
        await phone
          .getByRole("list", { name: "Cobranças PIX da sessão" })
          .waitFor();
        await picture(phone, name, "laboratorio-celular");
        assert.equal(
          await phone.evaluate("document.documentElement.scrollWidth"),
          320,
        );
        await endOn(phone);

        for (const profile of PROFILES.filter((p) => p !== "Administrador")) {
          const page = await browser.newPage();
          await signIn(page, profile);
          await page.goto(`${APP_URL}/app/laboratorio`);
          await page
            .getByRole("heading", {
              name: "Seu perfil não tem acesso a esta área",
            })
            .waitFor();
          await page.close();
        }
      } finally {
        await browser.close();
      }
    });
  });
}
