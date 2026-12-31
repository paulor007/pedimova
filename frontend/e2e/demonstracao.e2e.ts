/*
 * The public demonstration (ADR 0039): what compose.demo.yaml puts over the
 * production, and what demo/recreate.sh leaves there every morning. The stack
 * was made by that script, and this makes it anew once more:
 *
 *   npm run e2e:demonstracao
 *
 * It deletes every datum of the stack: it is for one that exists to be tested.
 */
import "./localhost.ts";

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { describe, it } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { chromium, type Page } from "playwright";

import {
  ADJUSTMENTS,
  CUSTOMERS,
  FREE_TODAY,
  ORDERS,
  PRODUCTS,
} from "../../demo/scenario.ts";
import {
  API_URL,
  APP_URL,
  AUTH_URL,
  PROFILES,
  accountOf,
  chooseProfile,
  login,
  tokensOf,
} from "./auth.ts";
import {
  APPROVED,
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
import { PROJECT, compose, eventually, run } from "./stack.ts";

const ROOT = new URL("../../", import.meta.url);
const DAY = 24 * 60 * 60 * 1000;

/**
 * Waits as long as the limits take to forget these many requests: a visitor has
 * twenty a second (demo/limits.conf), and a test asks faster than any person.
 */
const paceOf = (requests: number) => delay((requests * 1000) / 20);

/** Runs demo/recreate.sh, and says how it ended and what it told. */
function recreate(settings: Record<string, string> = {}) {
  const script = spawn("bash", ["demo/recreate.sh"], {
    cwd: ROOT,
    env: { ...process.env, ...settings },
  });
  let said = "";
  for (const output of [script.stdout, script.stderr]) {
    output.on("data", (piece: Buffer) => (said += piece.toString()));
  }
  return new Promise<{ code: number | null; said: string }>((resolve) => {
    script.on("close", (code) => resolve({ code, said }));
  });
}

async function inTheBrowser(action: (page: Page) => Promise<void>) {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
      locale: "pt-BR",
      viewport: { width: 1280, height: 900 },
    });
    await action(await context.newPage());
  } finally {
    await browser.close();
  }
}

/** Everything of a list of the API, page after page. */
async function all<Item>(path: string): Promise<Item[]> {
  const items: Item[] = [];
  for (let page = 1; ; page += 1) {
    const mark = path.includes("?") ? "&" : "?";
    const found = await now<{ items: Item[]; pageCount: number }>(
      `${path}${mark}page=${page}`,
    );
    items.push(...found.items);
    if (page >= found.pageCount) return items;
  }
}

type Order = { number: number; status: string; createdAt: string };

describe("Quem visita", () => {
  it("vê o usuário e a senha de cada perfil, e entra com um botão", async () => {
    for (const profile of PROFILES) {
      await inTheBrowser(async (page) => {
        const { username, password } = await accountOf(profile);
        await page.goto(`${APP_URL}/entrar`);
        await page.getByText("Não digite dados reais, nem os seus").waitFor();
        const card = page.getByRole("article", { name: profile });
        await card.getByText(username, { exact: true }).waitFor();
        await card.getByText(password, { exact: true }).waitFor();
        if (profile === "Administrador") {
          await picture(page, "demonstracao", "acesso");
        }

        await chooseProfile(page, profile);
        await page.waitForURL((url) => url.href.startsWith(AUTH_URL));
        // Of the four accounts, the one of the profile that was chosen.
        const fill = page.getByRole("button", { name: /^Preencher com/ });
        assert.equal(await fill.count(), 1, profile);
        await picture(page, "demonstracao", `entrada-${profile}`);
        await fill.click();
        assert.equal(await page.locator("#username").inputValue(), username);
        await page.locator("#kc-login").click();
        await page.waitForURL(/\/app$/);
        const badge = page.getByText("Não use dados reais");
        await badge.filter({ visible: true }).first().waitFor();
      });
    }
  });

  it("não tranca a conta dos outros com senhas erradas", async () => {
    const { username, password } = await accountOf("Atendente");
    for (let attempt = 1; attempt <= 8; attempt += 1) {
      const answer = await login(username, `errada-${attempt}`);
      assert.ok("refused" in answer);
    }
    assert.ok("tokens" in (await login(username, password)));
  });

  it("cadastra um cliente sem escrever dados de ninguém", async () => {
    await inTheBrowser(async (page) => {
      await enter(page, "Atendente");
      await page.goto(`${APP_URL}/app/clientes/novo`);
      await page.getByText("Não digite dados reais").waitFor();
      await page
        .getByRole("button", { name: "Preencher com dados fictícios" })
        .click();
      await picture(page, "demonstracao", "cliente-ficticio");
      await page.getByRole("button", { name: "Salvar cliente" }).click();
      await page.getByText(/^Cliente .+ cadastrado\.$/).waitFor();
    });
  });

  it("é contido quando pede demais, sem fechar a porta a ninguém", async () => {
    const statuses = async (many: number, ask: () => Promise<Response>) =>
      Promise.all(
        Array.from({ length: many }, async () => (await ask()).status),
      );
    const api = await statuses(300, () => fetch(`${API_URL}/orders`));
    assert.ok(api.includes(429), "The API answered 300 calls at once");
    assert.ok(api.includes(401), "The API answered none");
    const enter = await statuses(60, () =>
      fetch(`${AUTH_URL}/login-actions/authenticate`, { method: "POST" }),
    );
    assert.ok(enter.includes(429), "The login took 60 passwords at once");
    // The screens are not counted, and what was held back is let in again.
    const screens = await statuses(200, () => fetch(`${APP_URL}/entrar`));
    assert.deepEqual([...new Set(screens)], [200]);
    await eventually("the login again", async () => {
      const { username, password } = await accountOf("Atendente");
      const answer = await login(username, password).catch(() => undefined);
      return answer && "tokens" in answer ? answer : undefined;
    });
    // Twenty passwords at once, two more each second (demo/limits.conf): the
    // next tests come from this same visitor, and find it at rest.
    await delay(10_000);
  });
});

async function enter(page: Page, profile: (typeof PROFILES)[number]) {
  await page.goto(`${APP_URL}/entrar`);
  await chooseProfile(page, profile);
  await page.waitForURL((url) => url.href.startsWith(AUTH_URL));
  await page.getByRole("button", { name: /^Preencher com/ }).click();
  await page.locator("#kc-login").click();
  await page.waitForURL(/\/app$/);
}

describe("O que apoia a operação", () => {
  it("abre os rastros de um pedido e as métricas, sem outra conta", async () => {
    const customer = await newCustomer();
    const product = await productWith(3);
    const { number } = await created(
      await create(customer.id, [{ productId: product.id, quantity: 1 }], {
        cardToken: await tokenOf(APPROVED),
      }),
    );
    await orderIn(number, "PAID");

    await inTheBrowser(async (page) => {
      await enter(page, "Administrador");
      await page.goto(`${APP_URL}/app/pedidos/${number}`);
      const link = page.locator('a[href^="/rastros/"]').first();
      await link.waitFor();
      const traces = `${APP_URL}${await link.getAttribute("href")}`;
      // Jaeger has them a few seconds after.
      await eventually("the traces of the order", async () => {
        await page.goto(traces);
        const found = page.getByText(/^\d+ traces?/i).first();
        await found.waitFor({ timeout: 5000 }).catch(() => undefined);
        return (await found.count()) > 0 || undefined;
      });
      await picture(page, "demonstracao", "rastros");

      await page.goto(`${APP_URL}/app/monitoramento`);
      const panel = page.locator('a[href^="/metricas/"]').first();
      await panel.waitFor();
      await page.goto(`${APP_URL}${await panel.getAttribute("href")}`);
      await page.locator("canvas").first().waitFor({ timeout: 30_000 });
      assert.equal(await page.getByText(/^(No data|Sem dados)$/).count(), 0);
      await picture(page, "demonstracao", "metricas");
    });
  });

  it("deixa olhar, e nada mais", async () => {
    const answers = async (method: string, path: string) =>
      (
        await fetch(APP_URL + path, {
          method,
          redirect: "manual",
          ...(method !== "GET" && {
            headers: { "Content-Type": "application/json" },
            body: "{}",
          }),
        })
      ).status;
    for (const [method, path] of [
      ["POST", "/rastros/api/v3/traces"],
      ["DELETE", "/rastros/api/v3/traces/1"],
      ["GET", "/rastros/api/v3x"],
      ["GET", "/rastros/debug/pprof/"],
      ["POST", "/metricas/api/dashboards/db"],
      ["PUT", "/metricas/api/org/preferences"],
      ["POST", "/metricas/login"],
      ["GET", "/metricas/login"],
      ["GET", "/metricas/metrics"],
      ["GET", "/metricas/api/admin/settings"],
      ["GET", "/metricas/api/datasources/proxy/uid/prometheus/api/v1/query"],
      [
        "GET",
        "/metricas/api/datasources/uid/prometheus/resources/api/v1/query",
      ],
    ] as const) {
      assert.equal(await answers(method, path), 404, `${method} ${path}`);
    }
    // The e-mails of the customers stay where they were.
    const mailpit = await fetch(`${APP_URL}/api/v1/messages`);
    assert.notEqual(mailpit.status, 200);
  });

  it("não mostra em rastro nenhum quem é o cliente, nem a chave do laboratório", async () => {
    const opening = await admin.post("/ops/lab/sessions");
    assert.equal(opening.status(), 201, await opening.text());
    const { key } = (await opening.json()) as { key: string };
    const customer = await newCustomer();
    const product = await productWith(3);
    const { number } = await created(
      await create(customer.id, [{ productId: product.id, quantity: 1 }], {
        as: admin,
        cardToken: await tokenOf(APPROVED),
        labKey: key,
      }),
    );
    await orderIn(number, "PAID");
    await admin.delete("/ops/lab/session", {
      headers: { "X-Lab-Session": key },
    });

    const services = (await (
      await fetch(`${APP_URL}/rastros/api/v3/services`)
    ).json()) as { services: string[] };
    assert.ok(services.services.includes("order-service"));
    const since = new Date(Date.now() - DAY).toISOString();
    const until = new Date(Date.now() + DAY).toISOString();
    let told = "";
    for (const service of services.services) {
      const query = new URLSearchParams({
        "query.service_name": service,
        "query.start_time_min": since,
        "query.start_time_max": until,
        "query.num_traces": "500",
      });
      const answer = await fetch(`${APP_URL}/rastros/api/v3/traces?${query}`);
      assert.equal(answer.status, 200, service);
      told += await answer.text();
    }
    assert.ok(told.includes(String(number)), "The order is in no trace");
    const { access_token } = await tokensOf("Administrador");
    for (const secret of [
      key,
      customer.name,
      customer.document,
      access_token,
      ...CUSTOMERS.flatMap(({ name, document, email }) => [
        name,
        document,
        email,
      ]),
    ]) {
      assert.equal(told.includes(secret), false, "Something of somebody");
    }
  });
});

describe("Todo dia", () => {
  it("a recriação só mexe na demonstração", async () => {
    const before = await now<{ total: number }>("/customers");
    const { code, said } = await recreate({
      COMPOSE_FILE: "compose.production.yaml",
    });
    assert.equal(code, 1, said);
    assert.match(said, /Nothing was changed/);
    assert.equal(
      (await now<{ total: number }>("/customers")).total,
      before.total,
    );
  });

  it("tudo volta ao começo, e a porta continua a mesma", async () => {
    const customer = await newCustomer();
    const { username, password } = await accountOf("Financeiro");
    const old = await login(username, password);
    assert.ok("tokens" in old);
    const door = async () => {
      const { stdout: container } = await run("docker", [
        ...["inspect", "-f", "{{.Id}} {{.State.StartedAt}}"],
        `${PROJECT}-door-1`,
      ]);
      const authority = await compose(
        ...["exec", "-T", "door", "cat"],
        "/data/caddy/pki/authorities/local/root.crt",
      );
      return container + authority;
    };
    const before = await door();

    const making = recreate();
    // Whoever comes meanwhile is told to wait, in the screens and in the login.
    for (const address of [`${APP_URL}/app`, `${AUTH_URL}/login-actions/x`]) {
      const closed = await eventually(`${address} closed`, async () => {
        const answer = await fetch(address);
        return answer.status === 503 ? answer : undefined;
      });
      assert.equal(closed.headers.get("retry-after"), "120");
      assert.match(await closed.text(), /A plataforma já volta/);
    }
    const { code, said } = await making;
    assert.equal(code, 0, said);

    assert.equal(await door(), before);
    const people = await all<{ name: string }>("/customers");
    assert.equal(people.length, CUSTOMERS.length);
    assert.ok(people.every(({ name }) => name !== customer.name));
    // An access of before does not open what was made after.
    const late = await fetch(`${API_URL}/orders`, {
      headers: { Authorization: `Bearer ${old.tokens.access_token}` },
    });
    assert.equal(late.status, 401);
  });

  it("começa com um mês de operação, com as datas de cada coisa", async () => {
    const SITUATION: Record<string, string> = {
      DECLINED: "CANCELLED",
      NO_STOCK: "CANCELLED",
      GAVE_UP: "CANCELLED",
    };
    const orders = (await all<Order>("/orders")).toSorted(
      (one, other) => one.number - other.number,
    );
    assert.deepEqual(
      orders.map(({ status }) => status),
      ORDERS.map(({ outcome }) => SITUATION[outcome] ?? outcome),
    );

    const midnight = (() => {
      const [day] = new Date(Date.now() - 3 * 60 * 60 * 1000)
        .toISOString()
        .split("T");
      return Date.parse(`${day}T00:00:00-03:00`);
    })();
    let last = 0;
    for (const [index, { number, createdAt }] of orders.entries()) {
      const { daysAgo, at } = ORDERS[index];
      const made = Date.parse(createdAt);
      assert.ok(made > last, `${number} is before the one before it`);
      last = made;
      if (daysAgo !== null) {
        const day = midnight - daysAgo * DAY;
        assert.ok(made >= day && made < day + DAY, `${number} is of ${at}`);
      }

      // The history, the payment, the trail and the e-mails agree with it.
      const { history, updatedAt } = await now<{
        history: { at: string }[];
        updatedAt: string;
      }>(`/orders/${number}`);
      assert.ok(Date.parse(updatedAt) <= Date.now(), `${number} is to come`);
      const hours = history.map((entry) => Date.parse(entry.at));
      assert.deepEqual(
        hours,
        hours.toSorted((one, other) => one - other),
      );
      if (daysAgo !== null) {
        assert.equal(hours[0], made, `${number} starts at another hour`);
      }
      const near = (moment: string) =>
        Date.parse(moment) >= made - 1000 &&
        Date.parse(moment) <= Date.parse(updatedAt) + 60_000;
      const { items: events } = await now<{ items: { occurredAt: string }[] }>(
        `/ops/events?orderNumber=${number}`,
      );
      assert.ok(events.length >= 2, `${number} has no trail`);
      for (const event of events) {
        assert.ok(near(event.occurredAt), `${number}: ${event.occurredAt}`);
      }
      const emails = await now<{ createdAt: string }[]>(
        `/notifications/orders/${number}`,
      );
      for (const { createdAt: sent } of emails) {
        assert.ok(near(sent), `${number}: e-mail of ${sent}`);
      }
      if (ORDERS[index].outcome !== "NO_STOCK") {
        const payment = await now<{ createdAt: string; updatedAt: string }>(
          `/payments/orders/${number}`,
        );
        assert.ok(near(payment.createdAt), `${number}: ${payment.createdAt}`);
        assert.ok(near(payment.updatedAt), `${number}: ${payment.updatedAt}`);
      }
      await paceOf(4);
    }
  });

  it("começa com o estoque certo, e nada por entregar", async () => {
    const products = await all<{ id: string; sku: string }>("/products");
    assert.equal(products.length, PRODUCTS.length);
    for (const { id, sku } of products) {
      const { available } = await now<{ available: number }>(
        `/stock/balances/${id}`,
      );
      assert.equal(available, FREE_TODAY[sku] ?? 0, sku);
      const { createdAt } = await now<{ createdAt: string }>(`/products/${id}`);
      assert.ok(Date.now() - Date.parse(createdAt) > 30 * DAY, sku);
      await paceOf(2);
    }
    const movements = await all<{ at: string; kind: string }>(
      "/stock/movements",
    );
    const adjusted = movements.filter(({ kind }) => kind === "ADJUSTMENT");
    assert.equal(adjusted.length, PRODUCTS.length + ADJUSTMENTS.length);
    const today = movements.filter(
      ({ at }) => Date.now() - Date.parse(at) < 60 * 60 * 1000,
    );
    // Of what is made as it runs: two reservations.
    assert.equal(today.length, 2);

    for (const status of ["WAITING", "RETRYING", "DEAD"]) {
      const { total } = await now<{ total: number }>(
        `/ops/events?status=${status}`,
      );
      assert.equal(total, 0, status);
    }
  });

  it("mostra o mês no painel de cada perfil", async () => {
    for (const profile of PROFILES) {
      await inTheBrowser(async (page) => {
        await enter(page, profile);
        await page.goto(`${APP_URL}/app?periodo=30dias`);
        await page.getByRole("heading", { level: 1 }).waitFor();
        await page.waitForLoadState("networkidle");
        // Whoever went down the page of the profiles still starts at the top.
        assert.equal(await page.evaluate<number>("scrollY"), 0, profile);
        await picture(page, "demonstracao", `painel-${profile}`);
      });
    }
  });
});
