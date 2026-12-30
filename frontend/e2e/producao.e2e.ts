/*
 * The platform as compose.production.yaml brings it up (ADR 0037): one door,
 * with HTTPS, secrets that are nowhere but in their files, and nothing of
 * development that still works. What the platform does is in the other
 * end-to-end tests; here, one order goes from the record to the delivery.
 * production/README.md tells how to bring the stack up and run this:
 *
 *   npm run e2e:producao
 *
 * It creates records, stops the frontend and makes Keycloak anew: it is for a
 * stack that exists to be tested, never for the one people use.
 */
import "./localhost.ts";

import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { get as httpsGet } from "node:https";
import { connect } from "node:net";
import { describe, it } from "node:test";

import { chromium, type Page } from "playwright";

import {
  API_URL,
  APP_URL,
  AUTH_URL,
  PROFILES,
  SECRETS,
  accountOf,
  login,
  signIn,
  tokensOf,
} from "./auth.ts";
import {
  APPROVED,
  aPaidOrder,
  admin,
  attendant,
  create,
  created,
  newCustomer,
  now,
  orderIn,
  picture,
  productData,
  productWith,
  RUN,
  step,
  tokenOf,
} from "./orders.ts";
import { PROJECT, compose, containers, eventually, run } from "./stack.ts";

assert.ok(SECRETS, "E2E_SECRETS is the folder of the secrets of this stack");
assert.ok(APP_URL.startsWith("https://"), "E2E_APP_URL is the public address");
const DOMAIN = new URL(APP_URL).host;
const ROOT = new URL("../../", import.meta.url);

const secretNames = await readdir(SECRETS);
const secret = (name: string) => readFile(`${SECRETS}/${name}`, "utf8");

/** What docker inspect tells of each container, by the name of its service. */
type Inspected = {
  Config: { Env: string[]; Labels: Record<string, string>; User: string };
  HostConfig: {
    RestartPolicy: { Name: string };
    ReadonlyRootfs: boolean;
    CapDrop: string[] | null;
    SecurityOpt: string[] | null;
    Memory: number;
    LogConfig: { Config: Record<string, string> };
  };
};

const containerOf = (service: string) => `${PROJECT}-${service}-1`;

async function inspected(): Promise<Map<string, Inspected>> {
  const names = (await containers()).map(({ Service }) => containerOf(Service));
  const { stdout } = await run("docker", ["inspect", ...names], {
    maxBuffer: 64 * 1024 * 1024,
  });
  return new Map(
    (JSON.parse(stdout) as Inspected[]).map((container) => [
      container.Config.Labels["com.docker.compose.service"],
      container,
    ]),
  );
}

/** Runs a command in the container of a service; the answer, and whether it worked. */
async function inside(service: string, ...command: string[]) {
  try {
    const { stdout, stderr } = await run("docker", [
      ...["exec", containerOf(service)],
      ...command,
    ]);
    return { worked: true, said: stdout + stderr };
  } catch (failure) {
    const { stdout, stderr } = failure as { stdout: string; stderr: string };
    return { worked: false, said: stdout + stderr };
  }
}

/** The first line of the answer to a call made inside the network. */
async function callFrom(
  service: string,
  address: string,
  headers: Record<string, string>,
  body = "",
) {
  const { host, hostname, port, pathname } = new URL(address);
  const lines = Object.entries({
    Host: host,
    Connection: "close",
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(body),
    ...headers,
  }).map(([name, value]) => `${name}: ${value}\r\n`);
  const { said } = await inside(
    service,
    ...["bash", "-c"],
    `exec 3<>/dev/tcp/${hostname}/${port}; printf '%s' "$0" >&3; head -1 <&3`,
    `${body ? "POST" : "GET"} ${pathname} HTTP/1.1\r\n${lines.join("")}\r\n${body}`,
  );
  return said.trim();
}

/** A call to the address, written exactly so: fetch would tidy up the path. */
function asWritten(path: string): Promise<number> {
  const to = {
    host: "127.0.0.1",
    servername: DOMAIN,
    headers: { host: DOMAIN },
  };
  return new Promise((resolve, reject) => {
    httpsGet({ ...to, path }, (answer) => {
      answer.resume();
      resolve(answer.statusCode ?? 0);
    }).on("error", reject);
  });
}

describe("A produção", () => {
  it("tem tudo o que o desenvolvimento tem, e uma porta só para fora", async () => {
    const up = await containers();
    const { stdout } = await run(
      "docker",
      ["compose", "-f", "compose.yaml", "config", "--services"],
      { cwd: ROOT, env: { ...process.env, COMPOSE_FILE: "" } },
    );
    assert.deepEqual(
      up.map(({ Service }) => Service).sort(),
      [...stdout.trim().split("\n"), "door", "keycloak-db"].sort(),
    );
    for (const { Service, Health, Publishers } of up) {
      assert.equal(Health, "healthy", Service);
      const open = (Publishers ?? []).filter((port) => port.PublishedPort > 0);
      if (Service === "door") {
        assert.deepEqual(
          [...new Set(open.map((port) => port.PublishedPort))].sort(),
          [443, 80],
        );
      } else {
        // The pages of support answer only on the server itself.
        for (const { URL: address } of open) {
          assert.equal(address, "127.0.0.1", Service);
          assert.ok(
            ["grafana", "jaeger", "mailpit"].includes(Service),
            Service,
          );
        }
      }
    }
  });

  it("volta sozinha, tem limites, e pode pouco além do seu trabalho", async () => {
    const keepsItsFiles = [/-db$/, /^rabbitmq$/, /^keycloak$/];
    for (const [service, { Config, HostConfig }] of await inspected()) {
      assert.equal(HostConfig.RestartPolicy.Name, "unless-stopped", service);
      assert.ok(HostConfig.Memory > 0, `${service} has no limit of memory`);
      assert.equal(HostConfig.LogConfig.Config["max-size"], "10m", service);
      assert.ok(
        HostConfig.SecurityOpt?.includes("no-new-privileges:true"),
        service,
      );
      if (!keepsItsFiles.some((name) => name.test(service))) {
        assert.ok(HostConfig.ReadonlyRootfs, `${service} writes to its files`);
        assert.deepEqual(HostConfig.CapDrop, ["ALL"], service);
      }
      if (/-service$|^gateway$|^payment-provider$/.test(service)) {
        assert.equal(Config.User, "10001:10001", service);
      }
    }
  });

  it("não deixa o que está dentro chegar à Internet", async () => {
    const reach = (from: string) =>
      inside(
        from,
        ...["bash", "-c", "timeout 4 bash -c 'exec 3<>/dev/tcp/1.1.1.1/443'"],
      );
    for (const from of ["gateway", "order-service", "keycloak", "order-db"]) {
      assert.equal((await reach(from)).worked, false, from);
    }
  });
});

describe("Os segredos", () => {
  it("são outros em cada lugar em que o código tem um de desenvolvimento", async () => {
    const config = JSON.parse(await compose("config", "--format", "json")) as {
      services: Record<
        string,
        { secrets?: { source: string; target?: string }[] }
      >;
    };
    /** The secrets of a file of properties, each with its value. */
    const secretsOf = async (service: string, file: string) => {
      const path = `backend/${service}/src/main/resources/${file}`;
      const text = await readFile(new URL(path, ROOT), "utf8").catch(() => "");
      return new Map(
        text
          .split(/\r?\n/)
          .map((line) =>
            /^([\w.-]*(?:password|secret|api-key))=(.*)$/.exec(line),
          )
          .filter((line) => line !== null)
          .map(([, name, value]) => [name!, value!] as const),
      );
    };
    let found = 0;
    for (const [service, { secrets }] of Object.entries(config.services)) {
      const known = [
        ...(await secretsOf(service, "application.properties")).keys(),
      ];
      if (known.length === 0) continue;
      // Without its file, a secret has no value, and not the one of the code.
      assert.deepEqual(
        await secretsOf(service, "application-production.properties"),
        new Map(known.map((name) => [name, ""])),
        service,
      );
      assert.deepEqual(
        (secrets ?? []).map(({ target }) => target).sort(),
        known.sort(),
        service,
      );
      found += known.length;
    }
    assert.equal(found, 19);

    // One of each, and none short enough to guess.
    const values = await Promise.all(secretNames.map(secret));
    assert.equal(new Set(values).size, secretNames.length);
    for (const value of values) assert.match(value, /^[0-9a-f]{24,}$/);
  });

  it("não aparecem no que o Docker conta nem em nenhum log", async () => {
    const values = await Promise.all(
      secretNames.map(async (name) => [name, await secret(name)] as const),
    );
    for (const { Service } of await containers()) {
      const name = containerOf(Service);
      const { stdout: about } = await run("docker", ["inspect", name], {
        maxBuffer: 64 * 1024 * 1024,
      });
      const { stdout, stderr } = await run("docker", ["logs", name], {
        maxBuffer: 256 * 1024 * 1024,
      });
      for (const [which, value] of values) {
        assert.equal(about.includes(value), false, `${which} in ${Service}`);
        assert.equal(
          (stdout + stderr).includes(value),
          false,
          `${which} in the log of ${Service}`,
        );
      }
    }
  });

  it("de desenvolvimento não abrem nada", async () => {
    for (const profile of PROFILES) {
      const { username, password } = await accountOf(profile, "");
      assert.notEqual(password, (await accountOf(profile)).password);
      const attempt = await login(username, password);
      assert.ok("refused" in attempt, `${username} entered`);
    }

    for (const client of ["inventory-service", "order-service"]) {
      const ask = async (value: string) =>
        (
          await fetch(`${AUTH_URL}/protocol/openid-connect/token`, {
            method: "POST",
            body: new URLSearchParams({
              grant_type: "client_credentials",
              client_id: client,
              client_secret: value,
            }),
          })
        ).status;
      assert.equal(await ask(client), 401, client);
      assert.equal(await ask(await secret(`${client}-client-secret`)), 200);
    }

    for (const account of [
      ...["masterdata", "inventory", "orders"],
      ...["payments", "notifications", "ops"],
    ]) {
      const enters = async (password: string) =>
        (
          await inside(
            "rabbitmq",
            ...["rabbitmqctl", "authenticate_user", account, password],
          )
        ).worked;
      assert.equal(await enters(account), false, account);
      assert.equal(
        await enters(await secret(`rabbitmq-${account}-password`)),
        true,
        account,
      );
    }

    for (const [database, account] of [
      ["masterdata-db", "masterdata"],
      ["inventory-db", "inventory"],
      ["order-db", "orders"],
      ["payment-db", "payments"],
      ["payment-provider-db", "provider"],
      ["notification-db", "notifications"],
      ["ops-db", "ops"],
      ["keycloak-db", "keycloak"],
    ]) {
      // By the network, as a service does: from inside, PostgreSQL asks nothing.
      const enters = async (password: string) =>
        (
          await inside(
            database,
            ...["env", `PGPASSWORD=${password}`, "psql", "-h", database],
            ...["-U", account, "-d", account, "-c", "select 1"],
          )
        ).worked;
      assert.equal(await enters(account), false, database);
      assert.equal(await enters(await secret(`${database}-password`)), true);
    }

    // The key of the provider, and the signature of what it tells.
    const charge = (key: string) =>
      callFrom(
        "payment-service",
        "http://payment-provider:8085/charges/00000000-0000-0000-0000-000000000000",
        { Authorization: `Bearer ${key}` },
      );
    assert.match(await charge("payments-development-key"), / 401/);
    assert.match(await charge(await secret("provider-api-key")), / 404/);

    const confirm = (key: string) => {
      const body = "not a confirmation";
      const id = `msg_${RUN}`;
      const at = String(Math.floor(Date.now() / 1000));
      const signature = createHmac("sha256", key)
        .update(`${id}.${at}.${body}`)
        .digest("base64");
      return callFrom(
        "payment-provider",
        "http://payment-service:8084/webhooks/provider",
        {
          "webhook-id": id,
          "webhook-timestamp": at,
          "webhook-signature": `v1,${signature}`,
        },
        body,
      );
    };
    assert.match(await confirm("webhook-development-secret"), / 401/);
    assert.match(
      await confirm(await secret("provider-webhook-secret")),
      / 400/,
    );
  });
});

describe("A porta de entrada", () => {
  it("leva HTTP para HTTPS, e diz ao navegador que fique nele", async () => {
    const answer = await new Promise<{ status?: number; to?: string }>(
      (resolve, reject) => {
        httpRequest(
          { host: "127.0.0.1", path: "/entrar", headers: { host: DOMAIN } },
          (response) => {
            response.resume();
            resolve({
              status: response.statusCode,
              to: response.headers.location,
            });
          },
        )
          .on("error", reject)
          .end();
      },
    );
    assert.deepEqual(answer, { status: 308, to: `${APP_URL}/entrar` });

    for (const address of [APP_URL, `${API_URL}/orders`, `${AUTH_URL}/x`]) {
      const { headers } = await fetch(address);
      assert.equal(
        headers.get("strict-transport-security"),
        "max-age=31536000; includeSubDomains",
        address,
      );
      assert.equal(headers.get("server"), null);
      assert.equal(headers.get("via"), null);
    }
  });

  it("leva quem escreve www. ao endereço sem ele", async () => {
    const { status, headers } = await fetch(
      `https://www.${DOMAIN}/app/pedidos?busca=1`,
      { redirect: "manual" },
    );
    assert.equal(status, 301);
    assert.equal(headers.get("location"), `${APP_URL}/app/pedidos?busca=1`);
    assert.equal(headers.get("server"), null);
  });

  it("não tem caminho para o que é de dentro", async () => {
    for (const path of [
      "/realms/master",
      "/realms/master/protocol/openid-connect/auth",
      "/realms/pedimova",
      "/realms/pedimova/account",
      "/realms/pedimova/clients-registrations/default",
      "/realms/pedimova/login-actions/..;/..;/master",
      "/realms/pedimova/login-actions/..;/..;/..;/admin/",
      "/realms/pedimova/login-actions/%2e%2e%3b/%2e%2e%3b/master",
      "/realms/pedimova/protocol/openid-connect/%252e%252e/account",
      "//realms/master",
      "/resources/..\\..\\admin",
    ]) {
      assert.equal(await asWritten(path), 404, path);
    }
    // These are the page of the screens, which has no such address, and not
    // what Keycloak and the services have there.
    for (const path of [
      "/admin/",
      "/admin/master/console/",
      "/metrics",
      "/health/ready",
      "/actuator/health",
      "/webhooks/provider",
      "/realms/pedimova/login-actions/../../../admin/",
      "/resources/%2e%2e/admin/",
    ]) {
      const page = await fetch(APP_URL + path);
      assert.match(await page.text(), /<div id="root">/, path);
    }
    const { access_token } = await tokensOf("Administrador");
    for (const path of [
      "/actuator/health",
      "/internal/order-records",
      "/lab/faults/none",
      "/webhooks/provider",
    ]) {
      const answer = await fetch(API_URL + path, {
        headers: { Authorization: `Bearer ${access_token}` },
      });
      assert.equal(answer.status, 404, path);
    }
  });

  it("não deixa uma pessoa mudar a conta que é de todos", async () => {
    const { username, password } = await accountOf("Atendente");
    // Each of these is a page of Keycloak, before the way back to the screens.
    for (const kc_action of [
      "UPDATE_PASSWORD",
      "UPDATE_PROFILE",
      "CONFIGURE_TOTP",
      "webauthn-register",
      "delete_credential",
      "delete_account",
    ]) {
      const entered = await login(username, password, { kc_action });
      assert.ok("tokens" in entered, kc_action);
    }
  });

  it("não acredita em quem diz que veio de outro endereço", async () => {
    const sku = `PED-${RUN}-P`;
    const { access_token } = await tokensOf("Administrador");
    const answer = await fetch(`${API_URL}/products`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${access_token}`,
        "Content-Type": "application/json",
        "X-Forwarded-Host": "outro.example.com",
        "X-Forwarded-Proto": "http",
        "X-Forwarded-Prefix": "/outro",
        Forwarded: "host=outro.example.com;proto=http",
      },
      body: JSON.stringify(productData(sku, 1000)),
    });
    assert.equal(answer.status, 201, await answer.clone().text());
    const { id } = (await answer.json()) as { id: string };
    assert.equal(answer.headers.get("location"), `${API_URL}/products/${id}`);

    const settings = (await (
      await fetch(`${AUTH_URL}/.well-known/openid-configuration`, {
        headers: { "X-Forwarded-Host": "outro.example.com" },
      })
    ).json()) as { issuer: string; authorization_endpoint: string };
    assert.equal(settings.issuer, AUTH_URL);
    assert.ok(settings.authorization_endpoint.startsWith(AUTH_URL));
  });
});

/** The screens, as any person opens them: the certificate is of tests. */
async function inTheBrowser(action: (page: Page) => Promise<void>) {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
      locale: "pt-BR",
    });
    await action(await context.newPage());
  } finally {
    await browser.close();
  }
}

describe("As telas", () => {
  it("recebem os quatro perfis, sem sair do endereço público", async () => {
    for (const profile of PROFILES) {
      await inTheBrowser(async (page) => {
        const outside = new Set<string>();
        const errors: string[] = [];
        page.on("request", (request) => {
          const { protocol, origin } = new URL(request.url());
          if (
            protocol !== "data:" &&
            protocol !== "blob:" &&
            origin !== APP_URL
          )
            outside.add(origin);
        });
        page.on("console", (message) => {
          if (message.type() === "error") errors.push(message.text());
        });

        await signIn(page, profile);
        await page.getByRole("heading", { level: 1 }).waitFor();
        // The session is renewed in a frame, and not with the password again.
        await page.reload();
        await page.getByRole("heading", { level: 1 }).waitFor();
        assert.match(page.url(), /\/app$/);

        assert.deepEqual([...outside], [], profile);
        assert.deepEqual(errors, [], profile);
        await picture(page, "producao", `painel-${profile}`);
      });
    }
  });

  it("mostram o monitoramento sem apontar para as páginas de apoio", async () => {
    await inTheBrowser(async (page) => {
      await signIn(page, "Administrador");
      await page.goto(`${APP_URL}/app/monitoramento`);
      await page.getByText("gateway").first().waitFor();
      assert.equal(await page.locator('a[href*="localhost:"]').count(), 0);
      assert.equal(await page.getByText("Abrir no").count(), 0);
      await picture(page, "producao", "monitoramento");
    });
  });
});

describe("Um pedido", () => {
  it("vai do cadastro à entrega, por todos os serviços", async () => {
    const { number } = await aPaidOrder();
    for (const [name, status] of [
      ["picking", "PICKING"],
      ["shipment", "SHIPPED"],
      ["delivery", "DELIVERED"],
    ] as const) {
      assert.equal((await step(name, number)).status(), 200, name);
      await orderIn(number, status);
    }

    // The e-mails got to the box of tests, and the trail knows of the order.
    await eventually("the e-mails of the order", async () => {
      const emails = await now<{ status: string }[]>(
        `/notifications/orders/${number}`,
      );
      return emails.length === 3 &&
        emails.every(({ status }) => status === "SENT")
        ? emails
        : undefined;
    });
    await eventually("the trail of the order", async () => {
      const { items } = await now<{ items: unknown[] }>(
        `/ops/events?orderNumber=${number}`,
      );
      return items.length >= 6 ? items : undefined;
    });
  });

  it("espera pelo PIX, que o provedor confirma com a assinatura de produção", async () => {
    const customer = await newCustomer();
    const product = await productWith(3);
    const { number } = await created(
      await create(customer.id, [{ productId: product.id, quantity: 1 }]),
    );
    const { id } = await eventually(`the charge of ${number}`, async () => {
      const answer = await admin.get(`/payments/orders/${number}`);
      if (answer.status() !== 200) return undefined;
      const payment = (await answer.json()) as { id: string; status: string };
      return payment.status === "AWAITING_PAYMENT" ? payment : undefined;
    });
    const paid = await admin.post(`/payments/${id}/simulated-payment`);
    assert.equal(paid.status(), 202, await paid.text());
    await orderIn(number, "PAID");
  });
});

describe("O laboratório", () => {
  it("chega aos programas de dentro, e só atinge a sessão dele", async () => {
    const opening = await admin.post("/ops/lab/sessions");
    assert.equal(opening.status(), 201, await opening.text());
    const { key } = (await opening.json()) as { key: string };
    const mine = { headers: { "X-Lab-Session": key } };
    try {
      const fault = "/ops/lab/session/faults/CARDS_REFUSED";
      assert.equal((await admin.put(fault, mine)).status(), 200);
      const customer = await newCustomer();
      const product = await productWith(5);
      const pays = async (labKey?: string) =>
        created(
          await create(customer.id, [{ productId: product.id, quantity: 1 }], {
            as: admin,
            cardToken: await tokenOf(APPROVED),
            labKey,
          }),
        );
      const [refused, paid] = [await pays(key), await pays()];
      await orderIn(refused.number, "CANCELLED");
      await orderIn(paid.number, "PAID");
    } finally {
      await admin.delete("/ops/lab/session", mine);
    }
  });
});

describe("Sem uma parte", () => {
  it("a busca de um cliente não vai para log nenhum, nem quando falha", async () => {
    const mark = `Sigilo${RUN}`;
    const search = `/customers?search=${mark}`;
    assert.equal((await attendant.get(search)).status(), 200);
    await compose("stop", "frontend");
    try {
      // The door says so by itself, with a page that asks to wait.
      const closed = await fetch(API_URL + search);
      assert.equal(closed.status, 503);
      assert.match(await closed.text(), /A plataforma já volta/);
    } finally {
      await compose("up", "-d", "--no-build", "--wait", "frontend");
    }
    for (const { Service } of await containers()) {
      const { stdout, stderr } = await run(
        "docker",
        ["logs", containerOf(Service)],
        { maxBuffer: 256 * 1024 * 1024 },
      );
      assert.equal((stdout + stderr).includes(mark), false, Service);
    }
  });

  it("um Keycloak novo mantém as contas e as chaves", async () => {
    const { access_token } = await tokensOf("Atendente");
    await compose(
      ...["up", "-d", "--no-build", "--no-deps", "--force-recreate"],
      ...["--wait", "keycloak"],
    );
    // The token of before is still good: the keys are in the database.
    const answer = await fetch(`${API_URL}/orders`, {
      headers: { Authorization: `Bearer ${access_token}` },
    });
    assert.equal(answer.status, 200);
    await tokensOf("Atendente");
  });

  it("as portas de dentro continuam fechadas neste computador", async () => {
    // Nothing of this stack answers on the ports of development.
    const { stdout } = await run("docker", [
      ...["ps", "--filter", `label=com.docker.compose.project=${PROJECT}`],
      ...["--format", "{{.Ports}}"],
    ]);
    assert.doesNotMatch(stdout, /0\.0\.0\.0:(?!80->|443->)/);
    const closed = await new Promise<boolean>((resolve) => {
      const socket = connect({ host: "127.0.0.1", port: 2019 });
      socket.once("connect", () => {
        socket.destroy();
        resolve(false);
      });
      socket.once("error", () => resolve(true));
    });
    assert.ok(closed, "The door takes orders on 2019");
  });
});

describe("As contas", () => {
  // Only the public demonstration does otherwise (compose.demo.yaml). It is the
  // last test: the account stays locked for a while.
  it("não têm a senha à vista, e se trancam depois de muitas erradas", async () => {
    const { username, password } = await accountOf("Financeiro");
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const answer = await login(username, `errada-${attempt}`);
      assert.ok("refused" in answer);
      assert.doesNotMatch(answer.refused, /data-senha/);
    }
    assert.ok("refused" in (await login(username, password)));
  });
});
