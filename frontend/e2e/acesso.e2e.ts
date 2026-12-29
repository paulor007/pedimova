/*
 * Access from end to end: the login page of the Keycloak of the stack, the
 * four profiles, the session in the browser and the API of the masterdata
 * service refusing what each token may not do. Nothing is simulated; the
 * stack runs apart, as the README tells:
 *
 *   npm run e2e:acesso
 *
 * E2E_BROWSERS picks the browsers (all three by default) and E2E_SCREENSHOTS,
 * a folder, keeps a picture of each step. Three proofs need more of the
 * stack, and are skipped without it:
 *
 * - E2E_KEYCLOAK_ADMIN_PASSWORD, the password of the console account of
 *   the Keycloak (keycloak/README.md), whose user is E2E_KEYCLOAK_ADMIN_USER
 *   (admin by default): the lock after wrong passwords, and a session the
 *   provider ends while the screens are open;
 * - E2E_KEYCLOAK_CONTAINER, the name of the container of the Keycloak,
 *   which the test stops and starts again: the screens without it.
 *
 * Run it against a stack of its own: those proofs change the realm for a
 * moment, and create and remove an account of their own.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { after, before, describe, it } from "node:test";
import { promisify } from "node:util";

import {
  chromium,
  firefox,
  webkit,
  type Browser,
  type BrowserType,
  type Page,
} from "playwright";

import {
  accountOf,
  API_URL,
  chooseProfile,
  APP_URL,
  AUTH_URL,
  claimsOf,
  fillLogin,
  login,
  PROFILES,
  signIn,
  tokensOf,
  type Profile,
} from "./auth.ts";

const SCREENSHOTS = process.env.E2E_SCREENSHOTS;
const BROWSERS: Record<string, BrowserType> = { chromium, firefox, webkit };
const CHOSEN = (process.env.E2E_BROWSERS ?? "chromium,firefox,webkit").split(
  ",",
);
const ADMIN_USER = process.env.E2E_KEYCLOAK_ADMIN_USER ?? "admin";
const ADMIN_PASSWORD = process.env.E2E_KEYCLOAK_ADMIN_PASSWORD;
const CONTAINER = process.env.E2E_KEYCLOAK_CONTAINER;

const SLUG: Record<Profile, string> = {
  Administrador: "administrador",
  Atendente: "atendente",
  Estoquista: "estoquista",
  Financeiro: "financeiro",
};

const WRONG = "Usuário ou senha incorretos.";

async function picture(page: Page, name: string) {
  if (!SCREENSHOTS) return;
  await mkdir(SCREENSHOTS, { recursive: true });
  // Animations end first: the login page rises in on arrival.
  await page.screenshot({
    path: `${SCREENSHOTS}/${name}.png`,
    fullPage: true,
    animations: "disabled",
  });
}

/** The API, with a token or none, as any program could call it. */
async function callApi(
  method: string,
  path: string,
  token?: string,
  body?: unknown,
) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const type = response.headers.get("Content-Type") ?? "";
  return {
    status: response.status,
    type,
    challenge: response.headers.get("WWW-Authenticate"),
    body: (type.includes("json") ? await response.json() : null) as {
      status?: number;
    } | null,
  };
}

/** The access tokens the screens of the page send to the API. */
function tokensSentBy(page: Page): string[] {
  const sent: string[] = [];
  page.on("request", (request) => {
    const header = request.headers()["authorization"];
    if (request.url().includes("/api/") && header?.startsWith("Bearer ")) {
      sent.push(header.slice("Bearer ".length));
    }
  });
  return sent;
}

// ---------------------------------------------------------------------------
// The administration of the Keycloak, for the proofs that need it.

const KEYCLOAK = AUTH_URL.replace(/\/realms\/[^/]+$/, "");
const REALM = AUTH_URL.slice(AUTH_URL.lastIndexOf("/") + 1);

async function adminToken(): Promise<string> {
  const answer = await fetch(
    `${KEYCLOAK}/realms/master/protocol/openid-connect/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "password",
        client_id: "admin-cli",
        username: ADMIN_USER,
        password: ADMIN_PASSWORD ?? "",
      }).toString(),
    },
  );
  assert.equal(answer.status, 200, "The console account was refused");
  return ((await answer.json()) as { access_token: string }).access_token;
}

async function admin(method: string, path: string, body?: unknown) {
  const answer = await fetch(`${KEYCLOAK}/admin/realms/${REALM}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${await adminToken()}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.ok(answer.ok, `${method} ${path} answered ${answer.status}`);
  const text = await answer.text();
  return text === "" ? null : JSON.parse(text);
}

async function userId(username: string): Promise<string> {
  const [user] = await admin(
    "GET",
    `/users?exact=true&username=${encodeURIComponent(username)}`,
  );
  return user.id;
}

const docker = promisify(execFile);

async function keycloakAnswers(): Promise<boolean> {
  try {
    return (await fetch(`${AUTH_URL}/.well-known/openid-configuration`)).ok;
  } catch {
    return false;
  }
}

/**
 * A token whose signature does not match, refused as invalid: 401, as a
 * problem, with the Bearer challenge (ADR 0014).
 */
async function refusedAsInvalid(token: string) {
  const answer = await callApi("GET", "/products", token);
  assert.equal(answer.status, 401);
  assert.match(answer.type, /application\/problem\+json/);
  assert.match(answer.challenge ?? "", /^Bearer/);
  assert.equal(answer.body?.status, 401);
}

async function until(check: () => Promise<boolean>, seconds: number) {
  const deadline = Date.now() + seconds * 1000;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  assert.fail(`Not done in ${seconds} s`);
}

// ---------------------------------------------------------------------------

for (const browserName of CHOSEN) {
  const type = BROWSERS[browserName];
  if (!type) {
    throw new Error(`E2E_BROWSERS has an unknown browser: ${browserName}`);
  }

  describe(`Acesso em ${browserName}`, () => {
    let browser: Browser;

    before(async () => {
      browser = await type.launch();
    });

    after(async () => {
      await browser?.close();
    });

    async function newPage(width = 1280) {
      const context = await browser.newContext({
        locale: "pt-BR",
        timezoneId: "America/Sao_Paulo",
        viewport: { width, height: 900 },
      });
      return context.newPage();
    }

    it("mostra a página de entrada de cada perfil e entra nos quatro", async () => {
      for (const profile of PROFILES) {
        const page = await newPage();
        const account = await accountOf(profile);
        await page.goto(`${APP_URL}/entrar`);
        await chooseProfile(page, profile);
        await page.waitForURL((url) => url.href.startsWith(AUTH_URL));

        // The login page of the profile, in the theme of Pedimova.
        assert.equal(
          new URL(page.url()).searchParams.get("perfil"),
          SLUG[profile],
        );
        assert.equal(
          new URL(page.url()).searchParams.get("code_challenge_method"),
          "S256",
        );
        await page
          .getByRole("heading", { level: 1, name: `Entrar como ${profile}` })
          .waitFor();
        assert.equal(
          await page.locator("#kc-login").innerText(),
          `Acessar painel ${profile}`,
        );
        assert.equal(await page.getByLabel("Usuário").count(), 1);
        assert.equal(
          await page.getByLabel("Senha").getAttribute("type"),
          "password",
        );
        await picture(page, `${browserName}-entrada-${SLUG[profile]}`);

        await fillLogin(page, account.username, account.password);
        await page.waitForURL(/\/app$/);

        // The session is of the account, with its profile.
        const header = page.locator("header");
        await header
          .getByText(account.name)
          .filter({ visible: true })
          .waitFor();
        assert.ok((await header.innerText()).includes(profile));
        await picture(page, `${browserName}-painel-${SLUG[profile]}`);
        await page.context().close();
      }
    });

    it("recusa usuário ou senha errados", async () => {
      const page = await newPage();
      const account = await accountOf("Atendente");
      await page.goto(`${APP_URL}/entrar`);
      await chooseProfile(page, "Atendente");
      await page.waitForURL((url) => url.href.startsWith(AUTH_URL));

      await fillLogin(page, account.username, `${account.password}x`);
      await page.getByRole("alert").getByText(WRONG).waitFor();
      assert.ok(page.url().startsWith(KEYCLOAK));
      await picture(page, `${browserName}-entrada-senha-errada`);

      await fillLogin(
        page,
        `ninguem-${randomBytes(3).toString("hex")}`,
        "qualquer-coisa",
      );
      await page.getByRole("alert").getByText(WRONG).waitFor();
      assert.ok(page.url().startsWith(KEYCLOAK));

      // The right password still enters; the wrong ones did not open it.
      await fillLogin(page, account.username, account.password);
      await page.waitForURL(/\/app$/);
      await page.context().close();
    });

    it("não abre a área interna sem sessão, nem pelo endereço", async () => {
      const page = await newPage();

      for (const path of ["/app", "/app/clientes", "/app/produtos/novo"]) {
        await page.goto(`${APP_URL}${path}`);
        await page.waitForURL(/\/entrar\?/);
        assert.equal(new URL(page.url()).searchParams.get("destino"), path);
      }
      await page
        .getByText("Entre com um perfil para abrir a página que você pediu.")
        .waitFor();
      await page.context().close();
    });

    it("não entra num perfil que a conta não tem", async () => {
      const page = await newPage();
      await signIn(page, "Administrador", {
        as: "Estoquista",
        returnTo: /\/entrar\?acesso=negado/,
      });

      await page
        .getByRole("alert")
        .getByText(
          "A conta usada não tem o perfil Administrador. Entre com o usuário desse perfil.",
        )
        .waitFor();
      await picture(page, `${browserName}-perfil-negado`);

      // The session ended in the Keycloak too: nothing to restore.
      await page.goto(`${APP_URL}/app`);
      await page.waitForURL(/\/entrar\?destino=%2Fapp$/);
      await page.context().close();
    });

    it("esconde e recusa o que o perfil não pode, na tela e na API", async () => {
      const page = await newPage();
      const sent = tokensSentBy(page);
      await signIn(page, "Estoquista");

      await page.goto(`${APP_URL}/app/clientes`);
      await page.getByText("Seu perfil não tem acesso a esta área").waitFor();
      await page.goto(`${APP_URL}/app/produtos/novo`);
      await page.getByText("Seu perfil não tem acesso a esta área").waitFor();
      await picture(page, `${browserName}-tela-negada`);
      const listed = page.waitForResponse((response) =>
        response.url().includes("/api/products"),
      );
      await page.goto(`${APP_URL}/app/produtos`);
      await listed;

      // The token the screens sent: the profile of the account, for the
      // services behind the gateway, and nothing the profile may not do.
      const token = sent.at(-1);
      assert.ok(token, "The screens sent no token");
      const claims = claimsOf(token);
      assert.deepEqual([claims.aud].flat().sort(), [
        "pedimova-inventory",
        "pedimova-masterdata",
        "pedimova-notifications",
        "pedimova-ops",
        "pedimova-orders",
        "pedimova-payments",
      ]);
      assert.deepEqual((claims.realm_access as { roles: string[] }).roles, [
        "STOCK_CLERK",
      ]);
      assert.equal(claims.email, undefined);

      const customers = await callApi("GET", "/customers", token);
      assert.equal(customers.status, 403);
      assert.match(customers.type, /application\/problem\+json/);
      assert.equal(customers.challenge, 'Bearer error="insufficient_scope"');
      assert.equal((await callApi("POST", "/products", token, {})).status, 403);
      assert.equal((await callApi("GET", "/products", token)).status, 200);
      await page.context().close();
    });

    it("não dá privilégio a quem muda os dados do navegador", async () => {
      const page = await newPage();
      await signIn(page, "Estoquista");

      // No token where a script of the page could read it.
      const kept = await page.evaluate(() =>
        [localStorage, sessionStorage].flatMap((storage) =>
          Object.keys(storage).map((key) => storage.getItem(key) ?? ""),
        ),
      );
      assert.ok(kept.every((value) => !value.includes("eyJ")));
      assert.equal(await page.evaluate("document.cookie"), "");

      // The profile kept in the tab, changed to Administrador, and the old
      // demonstration session written by hand.
      await page.evaluate(() => {
        sessionStorage.setItem("pedimova:perfil-escolhido", "ADMIN");
        localStorage.setItem(
          "pedimova:demo-session",
          JSON.stringify({ version: 1, profile: "ADMIN" }),
        );
      });
      await page.goto(`${APP_URL}/app/produtos/novo`);
      await page.waitForURL(/\/entrar\?acesso=negado&perfil=ADMIN$/);
      await page
        .getByRole("alert")
        .getByText(/não tem o perfil Administrador/)
        .waitFor();
      await picture(page, `${browserName}-adulteracao-recusada`);
      await page.context().close();
    });

    it("mantém a sessão ao recarregar e sai pelo Keycloak", async () => {
      const page = await newPage();
      const account = await accountOf("Financeiro");
      await signIn(page, "Financeiro");

      await page.reload();
      await page
        .locator("header")
        .getByText(account.name)
        .filter({ visible: true })
        .waitFor();
      assert.match(page.url(), /\/app$/);

      await page.getByRole("button", { name: "Sair" }).click();
      await page.waitForURL(`${APP_URL}/`);
      await page.goto(`${APP_URL}/app`);
      await page.waitForURL(/\/entrar\?destino=%2Fapp$/);

      // Entering again asks for the password again.
      await chooseProfile(page, "Financeiro");
      await page.waitForURL((url) => url.href.startsWith(AUTH_URL));
      await page.getByLabel("Senha").waitFor();
      await page.context().close();
    });
  });
}

describe("A API do serviço de cadastros", () => {
  it("só aceita tokens do Keycloak, para este serviço e com o perfil certo", async () => {
    const tokens = Object.fromEntries(
      await Promise.all(
        PROFILES.map(
          async (profile) => [profile, await tokensOf(profile)] as const,
        ),
      ),
    ) as Record<Profile, Awaited<ReturnType<typeof tokensOf>>>;
    const access = (profile: Profile) => tokens[profile].access_token;

    // The matrix of the specification, with the real tokens of each account.
    const matrix: [string, string, Record<Profile, number>][] = [
      [
        "GET",
        "/products",
        {
          Administrador: 200,
          Atendente: 200,
          Estoquista: 200,
          Financeiro: 200,
        },
      ],
      [
        "POST",
        "/products",
        {
          Administrador: 400,
          Atendente: 403,
          Estoquista: 403,
          Financeiro: 403,
        },
      ],
      [
        "GET",
        "/customers",
        {
          Administrador: 200,
          Atendente: 200,
          Estoquista: 403,
          Financeiro: 200,
        },
      ],
      [
        "POST",
        "/customers",
        {
          Administrador: 400,
          Atendente: 400,
          Estoquista: 403,
          Financeiro: 403,
        },
      ],
      [
        "DELETE",
        "/customers/00000000-0000-0000-0000-000000000000/active",
        {
          Administrador: 404,
          Atendente: 403,
          Estoquista: 403,
          Financeiro: 403,
        },
      ],
    ];
    for (const [method, path, expected] of matrix) {
      for (const profile of PROFILES) {
        const body = method === "POST" ? {} : undefined;
        const answer = await callApi(method, path, access(profile), body);
        assert.equal(
          answer.status,
          expected[profile],
          `${method} ${path} as ${profile}`,
        );
      }
    }

    // Without a token, or with one that is not an access token of this
    // realm for this service.
    const payload = access("Estoquista").split(".");
    const promoted = Buffer.from(payload[1], "base64url")
      .toString()
      .replace('"STOCK_CLERK"', '"ADMIN"');
    const tampered = [
      payload[0],
      Buffer.from(promoted).toString("base64url"),
      payload[2],
    ].join(".");
    const refused: [string, string | undefined][] = [
      ["no token", undefined],
      ["a token changed after signing", tampered],
      ["the ID token, for the screens", tokens.Administrador.id_token],
      ["the refresh token", tokens.Administrador.refresh_token],
      ["not a token", "abc.def.ghi"],
    ];
    for (const [description, token] of refused) {
      const answer = await callApi("GET", "/customers", token);
      assert.equal(answer.status, 401, description);
      assert.match(answer.type, /application\/problem\+json/, description);
      assert.match(answer.challenge ?? "", /^Bearer/, description);
      assert.equal(answer.body?.status, 401, description);
    }
  });

  it("não aceita o token na URL nem em cookie", async () => {
    const { access_token } = await tokensOf("Administrador");

    const inQuery = await fetch(
      `${API_URL}/products?access_token=${access_token}`,
    );
    const inCookie = await fetch(`${API_URL}/products`, {
      headers: { Cookie: `access_token=${access_token}` },
    });

    assert.equal(inQuery.status, 401);
    assert.equal(inCookie.status, 401);
  });
});

describe("O Keycloak", () => {
  // With the right user and password, straight at the address of the tokens:
  // no login page, no PKCE. The clients are the one of the screens, those of
  // the services and those Keycloak creates in every realm.
  it("só recebe a senha na página de entrada", async () => {
    const account = await accountOf("Estoquista");
    for (const client of [
      "pedimova-web",
      "inventory-service",
      "order-service",
      "admin-cli",
      "account",
      "account-console",
      "broker",
      "realm-management",
      "security-admin-console",
    ]) {
      const answer = await fetch(`${AUTH_URL}/protocol/openid-connect/token`, {
        method: "POST",
        body: new URLSearchParams({
          grant_type: "password",
          client_id: client,
          username: account.username,
          password: account.password,
          scope: "openid",
        }),
      });
      const { error, access_token } = (await answer.json()) as {
        error?: string;
        access_token?: string;
      };

      assert.ok([400, 401].includes(answer.status), client);
      assert.match(error ?? "", /^(unauthorized|invalid)_client$/, client);
      assert.equal(access_token, undefined, client);
    }
  });

  it(
    "bloqueia a conta depois de senhas erradas seguidas",
    { skip: ADMIN_PASSWORD ? false : "needs E2E_KEYCLOAK_ADMIN_PASSWORD" },
    async () => {
      // An account of this test only, so the demonstration accounts stay
      // open; it is removed at the end.
      const username = `e2e-bloqueio-${randomBytes(3).toString("hex")}`;
      const password = randomBytes(12).toString("base64url");
      await admin("POST", "/users", {
        username,
        enabled: true,
        firstName: "Conta",
        lastName: "Temporária",
        email: `${username}@pedimova.test`,
        emailVerified: true,
        credentials: [{ type: "password", value: password, temporary: false }],
      });
      const id = await userId(username);
      try {
        assert.ok("tokens" in (await login(username, password)));
        const status = () =>
          admin("GET", `/attack-detection/brute-force/users/${id}`);

        // A person typing: more than a second between the attempts. (Two
        // wrong passwords within a second lock the account at once.)
        for (let attempt = 1; attempt <= 5; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 1_200));
          const answer = await login(username, `errada-${attempt}`);
          assert.ok("refused" in answer && answer.refused.includes(WRONG));
          if (attempt === 4) {
            assert.equal((await status()).disabled, false);
          }
        }

        // Locked after the fifth: the right password is refused too, with
        // the same message, so the page does not tell that the account
        // exists or is locked.
        const after5 = await status();
        assert.equal(after5.disabled, true, JSON.stringify(after5));
        assert.equal(after5.numFailures, 5, JSON.stringify(after5));
        const locked = await login(username, password);
        assert.ok("refused" in locked && locked.refused.includes(WRONG));
      } finally {
        await admin("DELETE", `/users/${id}`);
      }
    },
  );

  it(
    "renova a sessão e manda à entrada quando o Keycloak a encerra",
    { skip: ADMIN_PASSWORD ? false : "needs E2E_KEYCLOAK_ADMIN_PASSWORD" },
    async () => {
      const realm = await admin("GET", "");
      const lifespan = realm.accessTokenLifespan;
      // Access tokens of a minute for this test, so renewals come soon:
      // the screens renew them 30 s before they expire.
      await admin("PUT", "", { accessTokenLifespan: 60 });
      const browser = await chromium.launch();
      try {
        const page = await browser.newPage();
        const renewals: string[] = [];
        page.on("request", (request) => {
          if (
            request.url().endsWith("/protocol/openid-connect/token") &&
            (request.postData() ?? "").includes("grant_type=refresh_token")
          ) {
            renewals.push(request.url());
          }
        });
        await signIn(page, "Atendente");
        await page.goto(`${APP_URL}/app/clientes`);
        await page
          .getByRole("heading", { level: 1, name: "Clientes" })
          .waitFor();

        // The token is renewed in the background, and the screens go on.
        await until(async () => renewals.length >= 1, 60);
        await page.getByRole("link", { name: "Produtos" }).first().click();
        await page
          .getByRole("heading", { level: 1, name: "Produtos" })
          .waitFor();

        // The provider ends the sessions of the account: the next renewal
        // fails, and the screens go to the access page.
        const account = await accountOf("Atendente");
        await admin("POST", `/users/${await userId(account.username)}/logout`);
        await page.waitForURL(
          /\/entrar\?sessao=expirada&destino=%2Fapp%2Fprodutos/,
          {
            timeout: 75_000,
          },
        );
        await page.getByText("Sua sessão expirou. Entre de novo.").waitFor();
        await picture(page, "sessao-expirada");
      } finally {
        await browser.close();
        await admin("PUT", "", { accessTokenLifespan: lifespan });
      }
    },
  );

  it(
    "fora do ar não deixa entrar por outro caminho",
    { skip: CONTAINER ? false : "needs E2E_KEYCLOAK_CONTAINER" },
    async (t) => {
      const browser = await chromium.launch();
      const { access_token } = await tokensOf("Administrador");
      const forged = access_token.slice(0, -4) + "AAAA";
      // The baseline: with the keys at hand, the changed signature is seen.
      await refusedAsInvalid(forged);
      try {
        const page = await browser.newPage();
        await signIn(page, "Administrador");

        await docker("docker", ["stop", CONTAINER as string]);
        assert.equal(await keycloakAnswers(), false);

        // A new tab of the platform has no session to restore.
        await page.goto(`${APP_URL}/app/produtos`);
        await page.waitForURL(/\/entrar\?destino=/);
        await chooseProfile(page, "Administrador");
        await page
          .getByRole("alert")
          .getByText(/O serviço de acesso não respondeu/)
          .waitFor();
        await picture(page, "keycloak-fora-do-ar");

        // The API keeps refusing what it refused: no token, no entry.
        assert.equal((await callApi("GET", "/products")).status, 401);
        // The API keeps the keys for 5 minutes from when it read them (ADR
        // 0014), and this test cannot tell when that was. While it has them,
        // the changed signature is seen: 401. Once they expire, no token can
        // be checked, and the answer is 503. Both refuse the token; any other
        // answer would be a way in.
        const unchecked = await callApi("GET", "/products", forged);
        if (unchecked.status === 401) {
          t.diagnostic("Keycloak parado, chaves ainda guardadas pela API: 401");
          assert.match(unchecked.challenge ?? "", /^Bearer/);
        } else {
          assert.equal(unchecked.status, 503, "only 401 or 503 refuse it");
          t.diagnostic("Keycloak parado, chaves vencidas na API: 503");
        }
        assert.match(unchecked.type, /application\/problem\+json/);
        assert.equal(unchecked.body?.status, unchecked.status);
      } finally {
        await browser.close();
        await docker("docker", ["start", CONTAINER as string]);
        await until(keycloakAnswers, 120);
      }

      // Back up, the accounts enter again, and the API checks the tokens
      // again without a restart.
      const again = await tokensOf("Administrador");
      assert.equal(
        (await callApi("GET", "/products", again.access_token)).status,
        200,
      );
      await refusedAsInvalid(forged);
    },
  );
});
