/*
 * The platform as one command brings it up (compose.yaml): what answers on
 * this computer and what does not, the way of a call from the screens to the
 * service, a service that stops, the metrics of all of them, and no personal
 * data in any log. The screens themselves are in the other end-to-end tests.
 * The stack runs apart, as the README tells:
 *
 *   E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:plataforma
 *
 * E2E_COMPOSE_PROJECT is the name of the Compose project that is up. The
 * test creates records and stops the masterdata service for a moment: it
 * needs a stack of its own, and never runs without the name of one.
 */
import assert from "node:assert/strict";
import { connect } from "node:net";
import { describe, it } from "node:test";

import { chromium } from "playwright";

import { API_URL, APP_URL, apiAs, signIn, tokensOf } from "./auth.ts";
import { PROJECT, compose, containers, eventually, run } from "./stack.ts";

const METRICS_URL = process.env.E2E_METRICS_URL ?? "http://127.0.0.1:9090";
const GRAFANA_URL = process.env.E2E_GRAFANA_URL ?? "http://127.0.0.1:3000";

/** Whether something on this computer answers on the port. */
function answersOn(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: "127.0.0.1", port });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

/** A valid CPF no other run has (fictitious data). */
function newCpf(): string {
  const digits = Array.from({ length: 9 }, () =>
    Math.floor(Math.random() * 10),
  );
  for (const start of [10, 11]) {
    const sum = digits.reduce(
      (total, digit, i) => total + digit * (start - i),
      0,
    );
    const remainder = sum % 11;
    digits.push(remainder < 2 ? 0 : 11 - remainder);
  }
  return digits.join("");
}

function customer(document: string, mark: string) {
  return {
    kind: "PERSON",
    name: `Pessoa ${mark}`,
    document,
    email: `${mark}@exemplo.com.br`,
    phone: "31987654321",
    address: {
      postalCode: "30140071",
      street: `Rua ${mark}`,
      number: "10",
      complement: null,
      district: "Centro",
      city: "Belo Horizonte",
      state: "MG",
    },
  };
}

type Panel = {
  title: string;
  targets: { refId: string; expr: string }[];
};

/** What Prometheus answers to a question about the metrics. */
async function metrics(query: string) {
  const answer = await fetch(
    `${METRICS_URL}/api/v1/query?query=${encodeURIComponent(query)}`,
  );
  assert.equal(answer.status, 200, query);
  const { data } = (await answer.json()) as {
    data: { result: { metric: Record<string, string> }[] };
  };
  return data.result;
}

describe("A plataforma com um comando", () => {
  it("está pronta por inteiro, e só responde neste computador", async () => {
    const all = await containers();
    assert.deepEqual(all.map((c) => `${c.Service} ${c.Health}`).sort(), [
      "frontend healthy",
      "gateway healthy",
      "grafana healthy",
      "inventory-db healthy",
      "inventory-service healthy",
      "jaeger healthy",
      "keycloak healthy",
      "mailpit healthy",
      "masterdata-db healthy",
      "masterdata-service healthy",
      "notification-db healthy",
      "notification-service healthy",
      "ops-db healthy",
      "ops-service healthy",
      "order-db healthy",
      "order-service healthy",
      "payment-db healthy",
      "payment-provider healthy",
      "payment-provider-db healthy",
      "payment-service healthy",
      "prometheus healthy",
      "rabbitmq healthy",
    ]);

    const published = all.flatMap((c) =>
      (c.Publishers ?? [])
        .filter((p) => p.PublishedPort > 0)
        .map((p) => `${c.Service} ${p.URL}:${p.PublishedPort}`),
    );
    assert.deepEqual(published.sort(), [
      "frontend 127.0.0.1:5173",
      "gateway 127.0.0.1:8080",
      "grafana 127.0.0.1:3000",
      "inventory-db 127.0.0.1:5434",
      "jaeger 127.0.0.1:16686",
      "jaeger 127.0.0.1:4318",
      "keycloak 127.0.0.1:8180",
      "mailpit 127.0.0.1:1025",
      "mailpit 127.0.0.1:8025",
      "masterdata-db 127.0.0.1:5433",
      "notification-db 127.0.0.1:5438",
      "ops-db 127.0.0.1:5439",
      "order-db 127.0.0.1:5435",
      "payment-db 127.0.0.1:5436",
      "payment-provider 127.0.0.1:8085",
      "payment-provider-db 127.0.0.1:5437",
      "prometheus 127.0.0.1:9090",
      "rabbitmq 127.0.0.1:5672",
    ]);
    assert.equal(await answersOn(8080), true);
    assert.equal(await answersOn(8081), false);
    assert.equal(await answersOn(8082), false);
    assert.equal(await answersOn(8083), false);
    assert.equal(await answersOn(8084), false);
    assert.equal(await answersOn(8086), false);
    assert.equal(await answersOn(8087), false);
  });

  it("não roda o que é nosso como administrador do contêiner", async () => {
    for (const service of [
      "frontend",
      "gateway",
      "masterdata-service",
      "inventory-service",
      "order-service",
      "payment-service",
      "payment-provider",
      "notification-service",
      "ops-service",
    ]) {
      const uid = await compose("exec", "-T", service, "id", "-u");
      assert.notEqual(uid.trim(), "0", service);
    }
  });

  it("serve as telas em qualquer endereço, sem guardar a página", async () => {
    for (const path of ["/", "/app/produtos", "/entrar"]) {
      const page = await fetch(`${APP_URL}${path}`);
      assert.equal(page.status, 200, path);
      assert.match(await page.text(), /<div id="root">/);
      assert.equal(page.headers.get("Cache-Control"), "no-cache");
      assert.equal(page.headers.get("X-Content-Type-Options"), "nosniff");
      assert.equal(
        page.headers.get("Content-Security-Policy"),
        "frame-ancestors 'self'",
      );
      assert.equal(page.headers.get("Server"), "nginx");
    }

    // A file that is not there is missing, and not the page with 200.
    assert.equal((await fetch(`${APP_URL}/assets/nada.js`)).status, 404);
  });

  it("adianta o que a página vai pedir, e comprime o que é grande", async () => {
    const page = await (await fetch(`${APP_URL}/`)).text();
    const early = [
      ...page.matchAll(
        /<link rel="(modulepreload|preload)"[^>]*href="([^"]+)"/g,
      ),
    ];
    assert.ok(
      early.some(([, , file]) => /\/start-/.test(file)),
      page,
    );
    assert.ok(
      early.some(([, , file]) => file.endsWith(".woff2")),
      page,
    );
    // The internal area is not for the public page.
    assert.doesNotMatch(page, /\/screens-/);

    for (const [, kind, file] of early) {
      const got = await fetch(`${APP_URL}${file}`);
      assert.equal(got.status, 200, file);
      if (kind === "modulepreload") {
        assert.equal(got.headers.get("Content-Encoding"), "gzip", file);
        assert.match(got.headers.get("Vary") ?? "", /Accept-Encoding/);
      }
    }
  });

  it("não comprime as respostas da API, que levam a versão no ETag", async () => {
    const api = apiAs("Administrador");
    const created = await api.post("/customers", {
      data: customer(newCpf(), `etag${Date.now()}`),
    });
    assert.equal(created.status(), 201);
    const { id } = (await created.json()) as { id: string };
    await api.dispose();

    // As a browser asks: through the server of the screens, accepting gzip.
    const { access_token } = await tokensOf("Administrador");
    const read = await fetch(`${APP_URL}/api/customers/${id}`, {
      headers: { Authorization: `Bearer ${access_token}` },
    });
    assert.equal(read.status, 200);
    assert.equal(read.headers.get("Content-Encoding"), null);
    assert.match(read.headers.get("ETag") ?? "", /^"\d+"$/);
  });

  it("só deixa passar uma chamada com token, e a leva ao serviço", async () => {
    for (const base of [`${APP_URL}/api`, API_URL]) {
      for (const path of [
        "/products",
        "/stock/balances",
        "/orders",
        "/payments",
        "/notifications/orders/1",
        "/ops/events",
      ]) {
        const refused = await fetch(`${base}${path}`);
        assert.equal(refused.status, 401);
        assert.match(
          refused.headers.get("Content-Type") ?? "",
          /^application\/problem\+json/,
        );
      }
    }

    const api = apiAs("Administrador");
    assert.equal((await api.get("/products")).status(), 200);
    assert.equal((await api.get("/stock/balances")).status(), 200);
    assert.equal((await api.get("/orders")).status(), 200);
    assert.equal((await api.get("/payments")).status(), 200);
    const mails = await api.get("/notifications/orders/1");
    assert.equal(mails.status(), 200);
    assert.equal((await api.get("/ops/events")).status(), 200);
    await api.dispose();
  });

  it("dá o endereço de um cadastro novo como a pessoa o alcança", async () => {
    const api = apiAs("Administrador");
    const created = await api.post("/customers", {
      data: customer(newCpf(), `local${Date.now()}`),
      headers: { "X-Forwarded-Host": "evil.example" },
    });
    assert.equal(created.status(), 201);
    const { id } = (await created.json()) as { id: string };
    const location = created.headers()["location"];
    assert.equal(location, `${API_URL}/customers/${id}`);
    assert.equal((await api.get(location.slice(API_URL.length))).status(), 200);
    await api.dispose();
  });

  it("não abre o que não é rota da API, nem para quem entrou", async () => {
    const { access_token } = await tokensOf("Administrador");
    const headers = { Authorization: `Bearer ${access_token}` };
    for (const base of [`${APP_URL}/api`, API_URL]) {
      // Among them, what the payment provider calls and what only it does.
      for (const path of [
        "/actuator/health",
        "/v3/api-docs",
        "/shipments",
        "/webhooks/provider",
        "/simulation/charges/1/payment",
      ]) {
        const url = `${base}${path}`;
        assert.equal((await fetch(url)).status, 401, url);
        assert.equal((await fetch(url, { headers })).status, 404, url);
      }
    }
  });

  it("diz que o serviço parou, e volta sem reiniciar o resto", async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    try {
      await signIn(page, "Administrador");
      await compose("stop", "masterdata-service");

      // Without a token, the gateway refuses the call by itself.
      const refused = await fetch(`${APP_URL}/api/products`);
      assert.equal(refused.status, 401);
      const { access_token } = await tokensOf("Administrador");
      const answer = await fetch(`${APP_URL}/api/products`, {
        headers: { Authorization: `Bearer ${access_token}` },
      });
      assert.equal(answer.status, 503);
      assert.match(await answer.text(), /not available/);

      // The menu and the card of the first page: both lead there.
      await page.getByRole("link", { name: "Produtos" }).first().click();
      const again = page.getByRole("button", { name: "Tentar de novo" });
      await again.waitFor();
      const gateway = (await containers()).find((c) => c.Service === "gateway");
      assert.equal(gateway?.Health, "healthy");

      await compose("up", "-d", "--no-build", "--wait", "masterdata-service");
      await again.click();
      await again.waitFor({ state: "detached" });
      // The list is back, with products or still without any.
      await page
        .getByRole("table")
        .or(page.getByText("Nenhum produto cadastrado ainda").first())
        .first()
        .waitFor();
    } finally {
      await compose("up", "-d", "--no-build", "--wait", "masterdata-service");
      await browser.close();
    }
  });

  // An update of the gateway makes a new container, and here another one
  // takes its old address in the network: nginx has to look for it again.
  it("acha o gateway recriado, mesmo em outro endereço", async () => {
    await compose("rm", "--stop", "--force", "gateway");
    const inTheOldAddress = (
      await run("docker", [
        ...["compose", "-p", PROJECT, "run", "--detach", "--no-deps"],
        ...["--entrypoint", "sleep", "masterdata-db", "120"],
      ])
    ).stdout.trim();
    try {
      await compose("up", "-d", "--no-build", "--wait", "gateway");
      const answer = await fetch(`${APP_URL}/api/products`);
      assert.equal(answer.status, 401);
    } finally {
      await run("docker", ["rm", "--force", inTheOldAddress]);
      await compose("up", "-d", "--no-build", "--wait", "gateway");
    }
  });

  it("leva as métricas de todos ao Grafana, sem ninguém dentro delas", async () => {
    const document = newCpf();
    const mark = `medida${Date.now()}`;
    const api = apiAs("Administrador");
    const created = await api.post("/customers", {
      data: customer(document, mark),
    });
    const { id } = (await created.json()) as { id: string };
    await api.get(`/customers?search=${document}`);
    await api.get(`/customers/${id}`);
    // A message for the stock, so that there is one to count.
    const product = await api.post("/products", {
      data: {
        sku: `MED-${Date.now()}`,
        name: "Produto medido",
        description: "",
        category: "KITCHEN",
        priceCents: 1990,
        minimumStock: 0,
      },
    });
    assert.equal(product.status(), 201);

    // Each program sends its own, every 15 seconds.
    const all = [
      "gateway",
      "inventory-service",
      "masterdata-service",
      "notification-service",
      "ops-service",
      "order-service",
      "payment-provider",
      "payment-service",
    ];
    const jobs = async (metric: string) =>
      (await metrics(`count by (job) (${metric})`))
        .map(({ metric: labels }) => labels.job)
        .sort();
    await eventually("the metrics of every program", async () =>
      (await jobs("jvm_threads_live")).join() === all.join() ? all : undefined,
    );
    await eventually("the reading of the customer in the metrics", async () => {
      const read = await metrics(
        'http_server_requests_seconds_count{job="masterdata-service",uri="/customers/{id}",method="GET",status="200"}',
      );
      return read.length > 0 ? read : undefined;
    });
    const series = await (
      await fetch(`${METRICS_URL}/api/v1/series?match[]={__name__=~".%2B"}`)
    ).text();
    assert.match(series, /customers\/\{id\}/);
    for (const personal of [document, mark, id]) {
      assert.ok(!series.includes(personal), "the metrics tell the person");
    }

    // The page of Grafana, for who only looks: each of its charts answers.
    const dashboard = await fetch(`${GRAFANA_URL}/api/dashboards/uid/pedimova`);
    assert.equal(dashboard.status, 200);
    const { panels } = (
      (await dashboard.json()) as { dashboard: { panels: Panel[] } }
    ).dashboard;
    assert.ok(panels.length > 10);
    for (const { title, targets } of panels) {
      const query = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          from: "now-15m",
          to: "now",
          queries: targets.map((target) => ({
            ...target,
            datasource: { uid: "prometheus" },
            intervalMs: 15000,
            maxDataPoints: 100,
          })),
        }),
      };
      // What is counted by the second needs two readings to show something, and
      // a route only has a pace when it is called again after the first one.
      await eventually(`something in "${title}"`, async () => {
        const answer = await fetch(`${GRAFANA_URL}/api/ds/query`, query);
        assert.equal(answer.status, 200, title);
        const { results } = (await answer.json()) as {
          results: Record<string, { frames: { data: { values: [] } }[] }>;
        };
        if (
          Object.values(results).every(({ frames }) =>
            frames.some(({ data }) => data.values.length > 0),
          )
        ) {
          return results;
        }
        assert.equal((await api.get(`/customers/${id}`)).status(), 200);
        return undefined;
      });
    }
    await api.dispose();
    const administration = await fetch(`${GRAFANA_URL}/api/admin/settings`);
    assert.equal(administration.status, 403);
  });

  // The refusal of a repeated document is an error of the database, with the
  // whole row in its detail: the case that would put a person in the logs.
  it("não deixa dados pessoais em nenhum log", async () => {
    const document = newCpf();
    const mark = `sigilo${Date.now()}`;
    const api = apiAs("Administrador");
    const data = customer(document, mark);
    assert.equal((await api.post("/customers", { data })).status(), 201);
    assert.equal((await api.post("/customers", { data })).status(), 409);
    const found = await api.get(`/customers?search=${document}`);
    assert.equal(((await found.json()) as { total: number }).total, 1);
    await api.dispose();
    // The same search on the way of the screens, through nginx.
    await fetch(`${APP_URL}/api/customers?search=${document}`);
    // A statement typed by hand, with the values inside it.
    await assert.rejects(
      compose(
        ...["exec", "-T", "masterdata-db", "psql", "-U", "masterdata"],
        ...["-v", "ON_ERROR_STOP=1", "-c"],
        `INSERT INTO customer (kind, name, document, email, phone, postal_code, street, number, district, city, state) VALUES ('PERSON', 'Pessoa ${mark}', '${document}', '${mark}@exemplo.com.br', '31987654321', '30140071', 'Rua ${mark}', '10', 'Centro', 'Belo Horizonte', 'MG')`,
      ),
    );

    for (const { Service } of await containers()) {
      const log = await compose("logs", "--no-log-prefix", Service);
      assert.ok(log.length > 0, `${Service} has no log`);
      assert.ok(!log.includes(document), `${Service} logs the document`);
      assert.ok(!log.includes(mark), `${Service} logs the person`);
    }

    // The logs still tell what happened, or this test would prove nothing.
    const database = await compose("logs", "masterdata-db");
    assert.ok(database.split("customer_document_unique").length > 2);
    assert.match(
      await compose("logs", "frontend"),
      /GET \/api\/customers 401 /,
    );
  });
});
