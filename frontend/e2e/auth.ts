/*
 * Entering through the Keycloak of the stack, for the end-to-end tests: the
 * login page in the browser, and the same flow (authorization code with
 * PKCE S256) from Node for the calls the tests make to the API themselves.
 * The accounts are the demonstration accounts of the realm file, read from
 * it; nothing here works against another realm. In production the passwords
 * are other ones: E2E_SECRETS is the folder that has them.
 */
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";

import { request, type APIRequestContext, type Page } from "playwright";

export const APP_URL = process.env.E2E_APP_URL ?? "http://localhost:5173";
/** The API as the gateway opens it, with /api at the end */
export const API_URL = process.env.E2E_API_URL ?? "http://127.0.0.1:8080/api";
/** The realm, as the screens see it */
export const AUTH_URL =
  process.env.E2E_AUTH_URL ?? "http://localhost:8180/realms/pedimova";
const REALM_FILE =
  process.env.E2E_REALM_FILE ??
  new URL("../../keycloak/realm/pedimova-realm.json", import.meta.url);

export type Profile =
  "Administrador" | "Atendente" | "Estoquista" | "Financeiro";

export const PROFILES: readonly Profile[] = [
  "Administrador",
  "Atendente",
  "Estoquista",
  "Financeiro",
];

const ROLE_OF: Record<Profile, string> = {
  Administrador: "ADMIN",
  Atendente: "ATTENDANT",
  Estoquista: "STOCK_CLERK",
  Financeiro: "FINANCE",
};

export type Account = Readonly<{
  username: string;
  password: string;
  name: string;
  role: string;
}>;

type RealmUser = {
  username: string;
  firstName?: string;
  lastName?: string;
  realmRoles?: string[];
  credentials?: { type: string; value: string }[];
};

/** The folder of production/secrets.sh, for a stack of compose.production.yaml */
export const SECRETS = process.env.E2E_SECRETS;

/** What the realm file has for development, in ${NAME:value}. */
const forDevelopment = (value: string) =>
  /^\$\{\w+:(.+)\}$/.exec(value)?.[1] ?? value;

let realmUsers: Promise<RealmUser[]> | null = null;

/**
 * The demonstration account of a profile, from the realm file, with the
 * password of the stack under test unless it is asked for the one of
 * development.
 */
export async function accountOf(
  profile: Profile,
  secrets: string | undefined = SECRETS,
): Promise<Account> {
  realmUsers ??= readFile(REALM_FILE, "utf8").then(
    (text) => (JSON.parse(text) as { users: RealmUser[] }).users,
  );
  const role = ROLE_OF[profile];
  const user = (await realmUsers).find((candidate) =>
    candidate.realmRoles?.includes(role),
  );
  const password = user?.credentials?.find(
    (credential) => credential.type === "password",
  )?.value;
  assert.ok(user && password, `The realm file has no account for ${profile}`);
  return {
    username: user.username,
    password: secrets
      ? await readFile(`${secrets}/account-${user.username}-password`, "utf8")
      : forDevelopment(password),
    name: `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim(),
    role,
  };
}

/**
 * Fills the login page of Keycloak, sends it, and waits for the page that
 * answers. A refusal answers with a new login page that looks like the
 * last one, with the same message: without the wait, the next step could
 * read or fill the old page while the new one arrives.
 */
export async function fillLogin(
  page: Page,
  username: string,
  password: string,
) {
  await page.locator("#username").fill(username);
  await page.locator("#password").fill(password);
  const answered = page.waitForEvent(
    "framenavigated",
    (frame) => frame === page.mainFrame(),
  );
  await page.locator("#kc-login").click();
  await answered;
  await page.waitForLoadState("domcontentloaded");
}

/**
 * Presses "Entrar como" of a profile on the access page. A card moves up
 * 20 px as it comes into sight: the pointer goes there first, and the press
 * aims at the card already in place.
 */
export async function chooseProfile(page: Page, profile: Profile) {
  const button = page.getByRole("button", { name: `Entrar como ${profile}` });
  await button.hover();
  await button.click();
}

/**
 * Chooses the profile on the access page and enters with an account: the
 * account of the profile unless another is given.
 */
export async function signIn(
  page: Page,
  profile: Profile,
  options: { as?: Profile; returnTo?: RegExp } = {},
) {
  if (!page.url().startsWith(`${APP_URL}/entrar`)) {
    await page.goto(`${APP_URL}/entrar`);
  }
  await chooseProfile(page, profile);
  await page.waitForURL((url) => url.href.startsWith(AUTH_URL));
  const account = await accountOf(options.as ?? profile);
  await fillLogin(page, account.username, account.password);
  await page.waitForURL(options.returnTo ?? /\/app$/);
}

export type Tokens = Readonly<{
  access_token: string;
  id_token: string;
  refresh_token: string;
}>;

const base64url = (bytes: Buffer) => bytes.toString("base64url");

/** What the login page answered to a user and a password. */
export type LoginAttempt =
  Readonly<{ tokens: Tokens }> | Readonly<{ refused: string }>;

/**
 * Signs in from Node as a browser does: the login page of the realm, the
 * user and the password, then the code exchanged with the PKCE verifier
 * (S256) for the tokens of the client of the screens. A refusal answers the
 * text of the page that refused. What a test adds to the address of the login
 * page goes in "asking".
 */
export async function login(
  username: string,
  password: string,
  asking: Readonly<Record<string, string>> = {},
): Promise<LoginAttempt> {
  const verifier = base64url(randomBytes(32));
  const challenge = base64url(createHash("sha256").update(verifier).digest());
  const redirectUri = `${APP_URL}/entrar/retorno`;
  const cookies = new Map<string, string>();

  async function send(url: string, init: RequestInit = {}) {
    const response = await fetch(url, {
      ...init,
      redirect: "manual",
      headers: {
        ...(init.headers as Record<string, string>),
        Cookie: [...cookies]
          .map(([name, value]) => `${name}=${value}`)
          .join("; "),
      },
    });
    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const at = pair.indexOf("=");
      cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
    return response;
  }

  const authorize = new URL(`${AUTH_URL}/protocol/openid-connect/auth`);
  authorize.search = new URLSearchParams({
    client_id: "pedimova-web",
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid profile",
    state: base64url(randomBytes(12)),
    nonce: base64url(randomBytes(12)),
    code_challenge: challenge,
    code_challenge_method: "S256",
    ...asking,
  }).toString();

  const loginPage = await send(authorize.href);
  const html = await loginPage.text();
  const action = /<form[^>]+id="kc-form-login"[^>]+action="([^"]+)"/.exec(
    html,
  )?.[1];
  assert.ok(action, `No login form at ${authorize.href}`);

  const answer = await send(action.replaceAll("&amp;", "&"), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ username, password }).toString(),
  });
  const location = answer.headers.get("Location");
  if (location === null) {
    return { refused: await answer.text() };
  }
  const code = new URL(location, APP_URL).searchParams.get("code");
  assert.ok(code, `The login page sent ${username} to ${location}`);

  const token = await fetch(`${AUTH_URL}/protocol/openid-connect/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: "pedimova-web",
      code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    }).toString(),
  });
  assert.equal(token.status, 200, "The token endpoint refused the code");
  return { tokens: (await token.json()) as Tokens };
}

/** The tokens of the demonstration account of a profile. */
export async function tokensOf(profile: Profile): Promise<Tokens> {
  const account = await accountOf(profile);
  const attempt = await login(account.username, account.password);
  assert.ok("tokens" in attempt, `The login of ${profile} was refused`);
  return attempt.tokens;
}

/** The calls a test makes to the API itself. */
export type Api = Pick<APIRequestContext, "get" | "post" | "put" | "delete"> & {
  dispose(): Promise<void>;
};

/** Access tokens live two minutes; a new one comes before that. */
const TOKEN_AGE_MS = 90_000;

/**
 * The API, called with the access token of an account of the profile, as
 * the screens of that profile call it.
 */
export function apiAs(profile: Profile): Api {
  let context: APIRequestContext | null = null;
  let since = 0;

  async function current() {
    if (context === null || Date.now() - since > TOKEN_AGE_MS) {
      await context?.dispose();
      const { access_token } = await tokensOf(profile);
      context = await request.newContext({
        extraHTTPHeaders: { Authorization: `Bearer ${access_token}` },
      });
      since = Date.now();
    }
    return context;
  }

  // Joined by hand: as a base address, the /api of the gateway would be lost.
  return {
    get: async (path, options) =>
      (await current()).get(`${API_URL}${path}`, options),
    post: async (path, options) =>
      (await current()).post(`${API_URL}${path}`, options),
    put: async (path, options) =>
      (await current()).put(`${API_URL}${path}`, options),
    delete: async (path, options) =>
      (await current()).delete(`${API_URL}${path}`, options),
    dispose: async () => {
      await context?.dispose();
    },
  };
}

/** The claims of a JWT, without checking it: for the tests to read. */
export function claimsOf(jwt: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString());
}
