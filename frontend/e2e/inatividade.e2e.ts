/*
 * The end of the session after 30 minutes without interaction (ADR 0015),
 * from end to end: the screens and the Keycloak of the stack, with the clock
 * of the browser moved by the test. clock.fastForward jumps ahead and fires
 * each timer that came due only once, at the end, as when the lid of a
 * notebook closes and opens again; nothing waits 30 real minutes.
 *
 *   E2E_APP_URL=http://localhost:5173 npm run e2e:inatividade
 *
 * Only the screens and the Keycloak are needed: these tests do not call the
 * API. E2E_BROWSERS picks the browsers (all three by default) and
 * E2E_SCREENSHOTS, a folder, keeps a picture of the warning and of the end.
 *
 * The clock moves only in the browser. The Keycloak keeps the real time, so
 * its own limit of 30 minutes never comes in these tests: whatever ends the
 * session here is the count of the screens.
 */
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { after, before, describe, it } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import {
  chromium,
  firefox,
  webkit,
  type Browser,
  type BrowserContext,
  type BrowserType,
  type Page,
  type Route,
} from "playwright";

import { APP_URL, AUTH_URL, signIn } from "./auth.ts";

const SCREENSHOTS = process.env.E2E_SCREENSHOTS;
const BROWSERS: Record<string, BrowserType> = { chromium, firefox, webkit };
const CHOSEN = (process.env.E2E_BROWSERS ?? "chromium,firefox,webkit").split(
  ",",
);

const WARNING = "Sua sessão vai terminar";
const ENDED =
  "Sua sessão terminou depois de 30 minutos sem uso. Entre de novo para continuar.";

async function picture(page: Page, name: string) {
  if (!SCREENSHOTS) return;
  await mkdir(SCREENSHOTS, { recursive: true });
  await page.screenshot({
    path: `${SCREENSHOTS}/${name}.png`,
    animations: "disabled",
  });
}

function warningOf(page: Page) {
  return page.getByRole("dialog", { name: WARNING });
}

function questionOf(page: Page) {
  return page.getByRole("dialog", { name: "Sair sem salvar as alterações?" });
}

/**
 * The calls of the page, and of its hidden frames, that ask the Keycloak
 * for tokens: a renewal, or a session restored after a reload.
 */
function tokenCallsOf(page: Page): string[] {
  const calls: string[] = [];
  page.on("request", (request) => {
    const { origin, pathname } = new URL(request.url());
    const endpoint = `${origin}${pathname}`;
    if (
      endpoint === `${AUTH_URL}/protocol/openid-connect/auth` ||
      endpoint === `${AUTH_URL}/protocol/openid-connect/token`
    ) {
      calls.push(`${request.method()} ${pathname}`);
    }
  });
  return calls;
}

/**
 * Asks the Keycloak, with the cookies of the context, whether its session is
 * still open, without showing any page: prompt=none answers a code when it
 * is, and login_required when it is not. The answer never reaches the
 * screens; the test only reads the address the Keycloak sends back to.
 */
async function providerSession(
  context: BrowserContext,
): Promise<"open" | "ended"> {
  const verifier = randomBytes(32).toString("base64url");
  const authorize = new URL(`${AUTH_URL}/protocol/openid-connect/auth`);
  authorize.search = new URLSearchParams({
    client_id: "pedimova-web",
    redirect_uri: `${APP_URL}/entrar/retorno`,
    response_type: "code",
    scope: "openid",
    prompt: "none",
    state: randomBytes(12).toString("base64url"),
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();

  const probe = await context.newPage();
  try {
    await probe.route(`${APP_URL}/entrar/retorno**`, (route) =>
      route.fulfill({ status: 204 }),
    );
    const answered = probe.waitForRequest((request) =>
      request.url().startsWith(`${APP_URL}/entrar/retorno`),
    );
    await probe.goto(authorize.href);
    const answer = new URL((await answered).url()).searchParams;

    if (answer.has("code")) {
      return "open";
    }
    assert.equal(answer.get("error"), "login_required", answer.toString());
    return "ended";
  } finally {
    await probe.close();
  }
}

/**
 * Answers every call of the screens to the API with 503, so that these
 * tests need no API, and keeps the Authorization header of each one: none
 * means the call went without the session.
 */
async function apiCallsOf(context: BrowserContext): Promise<string[]> {
  const calls: string[] = [];
  await context.route(`${APP_URL}/api/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    const header = route.request().headers()["authorization"];
    calls.push(
      `${pathname} ${header === undefined ? "sem token" : "com token"}`,
    );
    return route.fulfill({
      status: 503,
      contentType: "application/problem+json",
      body: JSON.stringify({ title: "Indisponível", status: 503 }),
    });
  });
  return calls;
}

/**
 * Holds every request to an address until the test lets them go: the
 * identity provider that takes its time to answer.
 */
async function held(context: BrowserContext, url: string | RegExp) {
  const waiting: Route[] = [];
  let arrived: () => void = () => {};
  const first = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  await context.route(url, (route) => {
    waiting.push(route);
    arrived();
  });
  return {
    arrived: first,
    async release(how: "continue" | "abort") {
      await context.unroute(url);
      for (const route of waiting.splice(0)) {
        await (how === "continue" ? route.continue() : route.abort());
      }
    },
  };
}

// ---------------------------------------------------------------------------

for (const browserName of CHOSEN) {
  const type = BROWSERS[browserName];
  if (!type) {
    throw new Error(`E2E_BROWSERS has an unknown browser: ${browserName}`);
  }

  describe(`Inatividade em ${browserName}`, () => {
    let browser: Browser;

    before(async () => {
      browser = await type.launch();
    });

    after(async () => {
      await browser?.close();
    });

    /** A browser of its own, with the clock in the hands of the test. */
    async function newContext() {
      const context = await browser.newContext({
        locale: "pt-BR",
        timezoneId: "America/Sao_Paulo",
        viewport: { width: 1280, height: 900 },
      });
      await context.clock.install();
      return context;
    }

    /** Two tabs of the same browser, signed in, on two screens. */
    async function twoTabs(context: BrowserContext) {
      const first = await context.newPage();
      await signIn(first, "Atendente");
      await first.goto(`${APP_URL}/app/produtos`);
      await first
        .getByRole("heading", { level: 1, name: "Produtos" })
        .waitFor();

      // The second tab restores the session that the Keycloak keeps.
      const second = await context.newPage();
      await second.goto(`${APP_URL}/app/clientes`);
      await second
        .getByRole("heading", { level: 1, name: "Clientes" })
        .waitFor();

      return { first, second };
    }

    it("uma aba em uso mantém a sessão das outras", async () => {
      const context = await newContext();
      try {
        const { first, second } = await twoTabs(context);
        const calls = tokenCallsOf(first);

        await context.clock.fastForward("20:00");
        await second.mouse.move(200, 300);
        await second.mouse.move(240, 320);
        // 40 minutes since the first tab was used; 20 since the second was.
        await context.clock.fastForward("20:00");

        assert.equal(await warningOf(first).count(), 0);
        assert.equal(await warningOf(second).count(), 0);
        assert.match(first.url(), /\/app\/produtos$/);
        assert.match(second.url(), /\/app\/clientes$/);
        // Renewed in the background while the person uses the platform.
        assert.ok(
          calls.includes("POST /realms/pedimova/protocol/openid-connect/token"),
          calls.join(),
        );
      } finally {
        await context.close();
      }
    });

    it("avisa aos 28 minutos em todas as abas, e continuar numa fecha o aviso nas outras", async () => {
      const context = await newContext();
      try {
        const { first, second } = await twoTabs(context);

        await context.clock.fastForward("27:00");
        assert.equal(await warningOf(first).count(), 0);

        await context.clock.fastForward("01:30");
        for (const page of [first, second]) {
          await warningOf(page).waitFor();
          assert.match(await warningOf(page).innerText(), /Faltam [01]:\d\d\./);
        }
        await picture(first, `${browserName}-aviso-de-inatividade`);

        // Moving the pointer does not count while the warning shows.
        await first.mouse.move(100, 100);
        await warningOf(first).waitFor();

        await second
          .getByRole("button", { name: "Continuar conectado" })
          .click();
        await warningOf(first).waitFor({ state: "detached" });
        await warningOf(second).waitFor({ state: "detached" });

        // Counted again from the choice to stay.
        await context.clock.fastForward("27:00");
        assert.equal(await warningOf(first).count(), 0);
        assert.match(first.url(), /\/app\/produtos$/);
      } finally {
        await context.close();
      }
    });

    it("termina aos 30 minutos em todas as abas, também no Keycloak", async () => {
      const context = await newContext();
      try {
        const { first, second } = await twoTabs(context);
        assert.equal(await providerSession(context), "open");

        await context.clock.fastForward("30:01");

        // Each tab goes to the access page, which returns to its screen.
        await first.waitForURL(/\/entrar\?.*sessao=inativa/);
        await second.waitForURL(/\/entrar\?.*sessao=inativa/);
        assert.equal(
          new URL(first.url()).searchParams.get("destino"),
          "/app/produtos",
        );
        assert.equal(
          new URL(second.url()).searchParams.get("destino"),
          "/app/clientes",
        );
        await first.getByText(ENDED).waitFor();
        await second.getByText(ENDED).waitFor();
        await picture(first, `${browserName}-fim-por-inatividade`);

        assert.equal(await providerSession(context), "ended");
      } finally {
        await context.close();
      }
    });

    it("depois de acordar além do limite, termina sem renovar", async () => {
      const context = await newContext();
      try {
        const page = await context.newPage();
        await signIn(page, "Financeiro");
        const calls = tokenCallsOf(page);

        // The lid closes for 40 minutes; on opening, every timer fires.
        await context.clock.fastForward("40:00");
        await page.waitForURL(/\/entrar\?.*sessao=inativa/);
        await page.getByText(ENDED).waitFor();

        assert.deepEqual(calls, []);
        assert.equal(await providerSession(context), "ended");
      } finally {
        await context.close();
      }
    });

    // One tab ends the session in the Keycloak and the other only its own,
    // each by its own way out: neither may stop to ask about the form.
    it("termina mesmo com alterações não salvas, com a pergunta aberta ou não", async () => {
      const context = await newContext();
      try {
        const asking = await context.newPage();
        await signIn(asking, "Administrador");
        const typing = await context.newPage();
        for (const page of [asking, typing]) {
          await page.goto(`${APP_URL}/app/produtos/novo`);
          await page
            .getByRole("textbox", { name: "Nome", exact: true })
            .fill("Produto pela metade");
        }
        await asking
          .getByRole("navigation", { name: "Menu principal" })
          .getByRole("link", { name: "Clientes" })
          .click();
        await questionOf(asking).waitFor();

        await context.clock.fastForward("30:01");

        for (const page of [asking, typing]) {
          await page.waitForURL(/\/entrar\?.*sessao=inativa/);
          await page.getByText(ENDED).waitFor();
          assert.equal(await questionOf(page).count(), 0);
          assert.equal(await page.getByRole("textbox").count(), 0);
          assert.equal(
            new URL(page.url()).searchParams.get("destino"),
            "/app/produtos/novo",
          );
        }
        assert.equal(await providerSession(context), "ended");
      } finally {
        await context.close();
      }
    });

    it("sai na hora pelo aviso, mesmo com alterações não salvas", async () => {
      const context = await newContext();
      try {
        const page = await context.newPage();
        await signIn(page, "Administrador");
        await page.goto(`${APP_URL}/app/produtos/novo`);
        await page
          .getByRole("textbox", { name: "Nome", exact: true })
          .fill("Produto pela metade");

        await context.clock.fastForward("28:30");
        await warningOf(page)
          .getByRole("button", { name: "Sair agora" })
          .click();

        await page.waitForURL(`${APP_URL}/`);
        assert.equal(await providerSession(context), "ended");
      } finally {
        await context.close();
      }
    });

    // The Keycloak does not answer at the moment of the end, and keeps its
    // session until its own limit: the screens still do not restore it.
    it("não restaura a sessão que o Keycloak guardou por não responder", async () => {
      const context = await newContext();
      try {
        const page = await context.newPage();
        await signIn(page, "Estoquista");

        const discovery = "**/.well-known/openid-configuration";
        await context.route(discovery, (route) => route.abort());
        await context.clock.fastForward("30:01");
        await page.waitForURL(/\/entrar\?.*sessao=inativa/);
        await context.unroute(discovery);
        assert.equal(await providerSession(context), "open");

        for (const path of ["/app", "/app/produtos"]) {
          const tab = await context.newPage();
          const calls = tokenCallsOf(tab);
          await tab.goto(`${APP_URL}${path}`);
          await tab.waitForURL(/\/entrar\?.*sessao=inativa/);
          await tab.getByText(ENDED).waitFor();
          assert.equal(new URL(tab.url()).searchParams.get("destino"), path);
          assert.deepEqual(calls, []);
        }
      } finally {
        await context.close();
      }
    });

    // The end is on its way while the provider takes its time to answer,
    // and the token of the tab is still valid: no call carries it.
    it("não entrega o token depois do limite, enquanto o fim está a caminho", async () => {
      const context = await newContext();
      try {
        const calls = await apiCallsOf(context);
        const page = await context.newPage();
        await signIn(page, "Atendente");
        await page.goto(`${APP_URL}/app/produtos`);
        const retry = page.getByRole("button", { name: "Tentar de novo" });
        await retry.waitFor();

        // Renewed at 28:40: the token is valid until about 30:40.
        const renewed = page.waitForResponse(
          (response) =>
            response.url().endsWith("/protocol/openid-connect/token") &&
            (response.request().postData() ?? "").includes("refresh_token"),
        );
        await context.clock.fastForward("28:40");
        await renewed;

        const discovery = await held(
          context,
          "**/.well-known/openid-configuration",
        );
        await context.clock.fastForward("01:25");
        await discovery.arrived;

        calls.length = 0;
        const called = page.waitForRequest((request) =>
          request.url().startsWith(`${APP_URL}/api/products`),
        );
        await retry.click();
        await called;
        assert.deepEqual(calls, ["/api/products sem token"]);

        await discovery.release("abort");
        await page.waitForURL(/\/entrar\?.*sessao=inativa/);
      } finally {
        await context.close();
      }
    });

    // A screen opened with an expired token waits for the renewal, and the
    // limit passes meanwhile: the renewal ends, and nothing opens.
    it("não abre a tela com uma renovação que termina depois do limite", async () => {
      const context = await newContext();
      try {
        const calls = await apiCallsOf(context);
        const page = await context.newPage();
        await signIn(page, "Atendente");
        // The four parts of the panel, read on the way in; from here on, it
        // also asks again by itself, and none of its calls may go.
        await page
          .getByRole("button", { name: "Tentar de novo" })
          .nth(3)
          .waitFor();
        calls.length = 0;

        const renewal = await held(
          context,
          /\/protocol\/openid-connect\/token$/,
        );
        await context.clock.fastForward("05:00");
        await renewal.arrived;
        // The token has expired; the screen asks for the renewal on its way.
        await page.getByRole("link", { name: "Clientes" }).first().click();

        const discovery = await held(
          context,
          "**/.well-known/openid-configuration",
        );
        // 30 minutes after the click, the last interaction.
        await context.clock.fastForward("30:30");
        await discovery.arrived;
        await renewal.release("continue");

        await page.waitForURL(
          (url) =>
            url.pathname === "/entrar" || url.pathname === "/app/clientes",
        );
        assert.equal(new URL(page.url()).pathname, "/entrar");
        await page.getByText(ENDED).waitFor();
        assert.deepEqual(
          calls.filter((call) => call.includes("com token")),
          [],
        );

        await discovery.release("abort");
      } finally {
        await context.close();
      }
    });

    // A reload seconds before the limit, with the provider taking its time:
    // when it answers, the limit has passed, and asking for the session
    // would renew it in the provider.
    it(
      "não pede a sessão ao Keycloak quando o limite passa antes de ele responder",
      { timeout: 60_000 },
      async () => {
        const context = await newContext();
        try {
          await apiCallsOf(context);
          const page = await context.newPage();
          await signIn(page, "Atendente");
          await context.clock.fastForward("29:56");

          const discovery = await held(
            context,
            "**/.well-known/openid-configuration",
          );
          const calls = tokenCallsOf(page);
          await page.goto(`${APP_URL}/app/produtos`, { waitUntil: "commit" });
          // The page checked the limit, still ahead, and waits.
          await discovery.arrived;
          calls.length = 0;
          await context.clock.fastForward(4_500);
          await discovery.release("continue");

          await page.waitForURL(/\/entrar\?.*sessao=inativa/);
          await page.getByText(ENDED).waitFor();
          assert.deepEqual(calls, []);
        } finally {
          await context.close();
        }
      },
    );

    // The Keycloak answers the renewals in time, but the answers reach the
    // tabs after the end. The tab that did not go to the Keycloak keeps its
    // page: a token kept there would open the area again, with the account
    // of before, once another one enters in a third tab.
    it(
      "não reabre a conta anterior com uma renovação que chega depois do fim",
      { timeout: 60_000 },
      async () => {
        const context = await newContext();
        try {
          await apiCallsOf(context);
          const first = await context.newPage();
          await signIn(first, "Atendente");
          const second = await context.newPage();
          await second.goto(`${APP_URL}/app`);
          const tabs = [first, second];
          for (const tab of tabs) {
            await tab.getByRole("link", { name: "Clientes" }).first().click();
            await tab.waitForURL(/\/app\/clientes$/);
            await tab.evaluate(() => Reflect.set(globalThis, "samePage", true));
          }

          const token = /\/protocol\/openid-connect\/token$/;
          const late: (() => Promise<void>)[] = [];
          await context.route(token, async (route) => {
            const response = await route.fetch();
            late.push(() => route.fulfill({ response }));
          });
          await context.clock.fastForward("29:58");
          while (late.length < tabs.length) {
            await delay(50);
          }
          await context.clock.fastForward(2_500);
          const ended = tabs.map((tab) =>
            tab.waitForURL(/\/entrar\?.*sessao=inativa/),
          );
          await Promise.race(ended);
          for (const arrive of late) {
            // The tab that went to the Keycloak no longer waits for it.
            await arrive().catch(() => {});
          }
          await context.unroute(token);
          await Promise.all(ended);

          const third = await context.newPage();
          await signIn(third, "Administrador");

          const stayed: Page[] = [];
          for (const tab of tabs) {
            if (await tab.evaluate(() => Reflect.has(globalThis, "samePage"))) {
              stayed.push(tab);
            }
          }
          assert.equal(stayed.length, 1, "one tab goes to the Keycloak");
          const [tab] = stayed as [Page];
          // Back to the panel, without loading the page again.
          await tab.goBack({ waitUntil: "commit" });
          const opened = await Promise.race([
            tab
              .waitForURL(
                (url) =>
                  url.pathname === "/entrar" &&
                  url.searchParams.get("destino") === "/app",
              )
              .then(
                () => "página de acesso",
                () => "nada",
              ),
            tab
              .getByRole("heading", { level: 1, name: "Painel" })
              .waitFor()
              .then(
                () => "área interna",
                () => "nada",
              ),
          ]);
          assert.equal(opened, "página de acesso");
        } finally {
          await context.close();
        }
      },
    );
  });
}
