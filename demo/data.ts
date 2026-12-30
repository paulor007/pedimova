/*
 * Fills a platform that has just been made with the month of scenario.ts
 * (ADR 0039). It runs in the container "data" of compose.demo.yaml, called by
 * demo/recreate.sh, and does each thing through the API with the account of
 * who would do it: what the rules refuse to a person is refused to it too.
 *
 * Everything happens now, in the order of the scenario. What comes out, a line
 * for each thing done, says when it should have happened, and recreate.sh
 * writes those dates in the databases.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

import {
  ADJUSTMENTS,
  CUSTOMERS,
  DEACTIVATED,
  FREE_TODAY,
  ORDERS,
  PRODUCTS,
  type DemoOrder,
} from "./scenario.ts";

const API = "http://gateway:8080/api";
const REALM = "http://keycloak:8080/realms/pedimova";
const APP = `https://${process.env.PEDIMOVA_DOMAIN}`;

/** What the door writes in each request: without it, the way in is HTTPS. */
const FROM_THE_DOOR = {
  "X-Forwarded-Proto": "https",
  "X-Forwarded-Host": new URL(APP).host,
  "X-Forwarded-Port": "443",
};

/* The calendar ----------------------------------------------------------- */

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Midnight of today in Brasília, where there is no daylight saving time. */
const TODAY = Date.parse(
  `${new Date(Date.now() - 3 * 60 * MINUTE).toISOString().slice(0, 10)}T00:00:00-03:00`,
);

function moment(daysAgo: number, at: string): number {
  const [hours, minutes] = at.split(":").map(Number);
  return TODAY - daysAgo * DAY + (hours * 60 + minutes) * MINUTE;
}

/** What happened to an order, and when; the same order is always the same. */
type Times = Record<
  "created" | "answered" | "paid" | "picking" | "shipped" | "delivered",
  number
> & { gaveUp: number };

function timesOf({ at, method }: DemoOrder, daysAgo: number, index: number) {
  const created = moment(daysAgo, at) + ((index * 13) % 60) * 1000;
  // The warehouse works on it in the afternoon, or the morning after.
  const picking =
    Number(at.slice(0, 2)) < 12
      ? moment(daysAgo, "14:05") + ((index * 7) % 45) * MINUTE
      : moment(daysAgo - 1, "08:20") + ((index * 7) % 45) * MINUTE;
  const pickingDay = Math.floor((TODAY + DAY - 1 - picking) / DAY);
  const times: Times = {
    created,
    answered: created + 1_000,
    paid: created + (method === "CARD" ? 3_000 : (3 + (index % 6)) * MINUTE),
    picking,
    shipped: moment(pickingDay - 1, "15:30") + ((index * 11) % 50) * MINUTE,
    delivered: moment(pickingDay - 3, "10:10") + ((index * 17) % 90) * MINUTE,
    gaveUp: moment(daysAgo - 1, "10:40") + ((index * 5) % 30) * MINUTE,
  };
  return times;
}

/* What comes out --------------------------------------------------------- */

const lines: string[] = [];

function happened(
  what: "order" | "movement" | "record",
  id: string | number,
  step: string,
  at: number,
) {
  lines.push([what, id, step, new Date(at).toISOString()].join("\t"));
}

/* The people ------------------------------------------------------------- */

const base64url = (bytes: Buffer) => bytes.toString("base64url");

/** The login page of Keycloak, filled in as a browser would. */
async function tokenOf(username: string, password: string): Promise<string> {
  const verifier = base64url(randomBytes(32));
  const cookies = new Map<string, string>();
  const send = async (address: string, init: RequestInit = {}) => {
    const answer = await fetch(address.replace(APP, new URL(REALM).origin), {
      ...init,
      redirect: "manual",
      headers: {
        Cookie: [...cookies].map((pair) => pair.join("=")).join("; "),
        ...FROM_THE_DOOR,
      },
    });
    for (const line of answer.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const at = pair.indexOf("=");
      cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
    return answer;
  };

  const redirect_uri = `${APP}/entrar/retorno`;
  const page = await send(
    `${REALM}/protocol/openid-connect/auth?${new URLSearchParams({
      client_id: "pedimova-web",
      redirect_uri,
      response_type: "code",
      scope: "openid",
      code_challenge: base64url(createHash("sha256").update(verifier).digest()),
      code_challenge_method: "S256",
    })}`,
  );
  const form = /id="kc-form-login"[^>]+action="([^"]+)"/.exec(
    await page.text(),
  );
  if (!form) throw new Error("Keycloak did not show the login page");
  const entered = await send(form[1].replaceAll("&amp;", "&"), {
    method: "POST",
    body: new URLSearchParams({ username, password }),
  });
  const code = new URL(entered.headers.get("Location") ?? APP).searchParams.get(
    "code",
  );
  if (!code) throw new Error(`${username} could not enter`);
  const tokens = await send(`${REALM}/protocol/openid-connect/token`, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: "pedimova-web",
      code,
      redirect_uri,
      code_verifier: verifier,
    }),
  });
  return ((await tokens.json()) as { access_token: string }).access_token;
}

type Answer<Body> = { body: Body; etag: string | null };

class Refused extends Error {
  readonly status: number;

  constructor(status: number, what: string) {
    super(what);
    this.status = status;
  }
}

function person(username: string, password: string) {
  let token = "";
  let until = 0;
  return async function call<Body>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<Answer<Body>> {
    // An access token lives two minutes.
    if (Date.now() > until) {
      token = await tokenOf(username, password);
      until = Date.now() + 90_000;
    }
    const answer = await fetch(API + path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...FROM_THE_DOOR,
        ...(body !== undefined && { "Content-Type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await answer.text();
    if (!answer.ok) {
      throw new Refused(
        answer.status,
        `${method} ${path}: ${answer.status} ${text}`,
      );
    }
    return {
      body: (text ? JSON.parse(text) : undefined) as Body,
      etag: answer.headers.get("ETag"),
    };
  };
}

const password = (await readFile("/run/secrets/password", "utf8")).trim();
const marina = person("admin", password);
const rafael = person("atendente", password);
const joana = person("estoquista", password);
const carlos = person("financeiro", password);

/** Asks until the answer is the one expected: the events take a moment. */
async function until<T>(what: string, ask: () => Promise<T | undefined>) {
  const limit = Date.now() + 60_000;
  for (;;) {
    const answer = await ask().catch((failure: unknown) => {
      // What is not there yet; anything else is a real problem.
      if (failure instanceof Refused && failure.status === 404) return;
      throw failure;
    });
    if (answer !== undefined) return answer;
    if (Date.now() > limit) throw new Error(`Not in a minute: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/* The records ------------------------------------------------------------ */

const registered = moment(40, "09:00");
const products = new Map<string, string>();
for (const [index, product] of PRODUCTS.entries()) {
  const { body } = await marina<{ id: string }>("POST", "/products", product);
  products.set(product.sku, body.id);
  happened("record", body.id, "created", registered + index * 3 * MINUTE);
}

const customers: { id: string; name: string }[] = [];
for (const [index, customer] of CUSTOMERS.entries()) {
  const { body } = await marina<{ id: string; name: string }>(
    "POST",
    "/customers",
    customer,
  );
  customers.push(body);
  happened(
    "record",
    body.id,
    "created",
    registered + (60 + index * 4) * MINUTE,
  );
}

const productId = (sku: string) => {
  const id = products.get(sku);
  if (!id) throw new Error(`There is no product ${sku}`);
  return id;
};
const customerId = (name: string) => {
  const found = customers.find((customer) => customer.name.startsWith(name));
  if (!found) throw new Error(`There is no customer ${name}`);
  return found.id;
};

/* The month -------------------------------------------------------------- */

type Order = { number: number; status: string };
type Step = { at: number; run: () => Promise<void> };
const steps: Step[] = [];

function adjust(
  at: number,
  sku: string,
  {
    type,
    direction,
    quantity,
    reason,
  }: Pick<
    (typeof ADJUSTMENTS)[number],
    "type" | "direction" | "quantity" | "reason"
  >,
) {
  steps.push({
    at,
    run: async () => {
      const { body } = await joana<{ id: string }>(
        "POST",
        "/stock/adjustments",
        { productId: productId(sku), type, direction, quantity, reason },
        { "Idempotency-Key": randomUUID() },
      );
      happened("movement", body.id, "", at);
    },
  });
}

// The first entry of each product is what is free today and what has left
// since: the screens add up, and nobody works it out by hand.
const KEEPS_THE_UNITS = new Set(["DECLINED", "NO_STOCK", "GAVE_UP"]);
for (const [index, { sku }] of PRODUCTS.entries()) {
  const left = ORDERS.filter(({ outcome }) => !KEEPS_THE_UNITS.has(outcome))
    .flatMap((order) => order.lines)
    .filter(([ordered]) => ordered === sku)
    .reduce((sum, [, quantity]) => sum + quantity, 0);
  const adjusted = ADJUSTMENTS.filter((other) => other.sku === sku).reduce(
    (sum, { direction, quantity }) =>
      sum + (direction === "IN" ? quantity : -quantity),
    0,
  );
  adjust(moment(30, "08:00") + index * 2 * MINUTE, sku, {
    type: "ENTRY",
    direction: "IN",
    quantity: (FREE_TODAY[sku] ?? 0) + left - adjusted,
    reason: "Estoque inicial",
  });
}
for (const adjustment of ADJUSTMENTS) {
  adjust(moment(adjustment.daysAgo, adjustment.at), adjustment.sku, adjustment);
}

const { product: gone, customer: away } = DEACTIVATED;
steps.push(
  {
    at: moment(gone.daysAgo, gone.at),
    run: async () => {
      await marina("DELETE", `/products/${productId(gone.sku)}/active`);
      happened(
        "record",
        productId(gone.sku),
        "deactivated",
        moment(gone.daysAgo, gone.at),
      );
    },
  },
  {
    at: moment(away.daysAgo, away.at),
    run: async () => {
      await marina("DELETE", `/customers/${customerId(away.name)}/active`);
      happened(
        "record",
        customerId(away.name),
        "deactivated",
        moment(away.daysAgo, away.at),
      );
    },
  },
);

/** The numbers published for tests, which the simulated provider knows. */
const CARD = { approved: "4111111111111111", declined: "4000000000000002" };

/** The order once it is in the situation. */
const orderIn = (number: number, status: string) =>
  until(`order ${number} ${status}`, async () => {
    const answer = await marina<Order>("GET", `/orders/${number}`);
    return answer.body.status === status ? answer : undefined;
  });

/** The units of a cancelled order go back a moment after it: not before that. */
const unitsBack = (number: number, { lines: [[sku]] }: DemoOrder) =>
  until(`the units of ${number}`, async () => {
    const { body } = await joana<{
      items: { kind: string; orderNumber: number | null }[];
    }>("GET", `/stock/movements?productId=${productId(sku)}`);
    return body.items.find(
      ({ kind, orderNumber }) => kind === "RELEASE" && orderNumber === number,
    );
  });

for (const [index, order] of ORDERS.entries()) {
  const { daysAgo, outcome, method } = order;
  const times = daysAgo === null ? null : timesOf(order, daysAgo, index);
  // After everything that has a date, in the order of the list.
  const at = (when: keyof Times) => times?.[when] ?? Date.now() + index * 1000;
  let number = 0;

  const did = (status: string, when: keyof Times) => {
    if (times) happened("order", number, status, times[when]);
  };
  const then = (when: keyof Times, run: () => Promise<void>) =>
    steps.push({ at: at(when), run });

  then("created", async () => {
    const card =
      method === "CARD"
        ? await rafael<{ token: string }>("POST", "/card-tokens", {
            number: outcome === "DECLINED" ? CARD.declined : CARD.approved,
            expiry: "12/30",
            holder: "CLIENTE DE EXEMPLO",
          })
        : undefined;
    const { body } = await rafael<Order>(
      "POST",
      "/orders",
      {
        customerId: customerId(order.customer),
        items: order.lines.map(([sku, quantity]) => ({
          productId: productId(sku),
          quantity,
        })),
        paymentMethod: method,
        ...(card && { cardToken: card.body.token }),
      },
      { "Idempotency-Key": randomUUID() },
    );
    number = body.number;
    did("PENDING", "created");
    if (outcome === "NO_STOCK") {
      await orderIn(number, "CANCELLED");
      did("CANCELLED", "answered");
      return;
    }
    did("AWAITING_PAYMENT", "answered");
    if (outcome === "DECLINED") {
      await orderIn(number, "CANCELLED");
      await unitsBack(number, order);
      did("CANCELLED", "paid");
    } else if (method === "CARD") {
      await orderIn(number, "PAID");
      did("PAID", "paid");
    } else {
      await orderIn(number, "AWAITING_PAYMENT");
    }
  });
  if (["DECLINED", "NO_STOCK", "AWAITING_PAYMENT"].includes(outcome)) continue;

  if (method === "PIX") {
    then("paid", async () => {
      const charge = await until(`the PIX of ${number}`, async () => {
        const { body } = await marina<{ id: string; status: string }>(
          "GET",
          `/payments/orders/${number}`,
        );
        return body.status === "AWAITING_PAYMENT" ? body : undefined;
      });
      await marina("POST", `/payments/${charge.id}/simulated-payment`);
      await orderIn(number, "PAID");
      did("PAID", "paid");
    });
  }

  if (outcome === "GAVE_UP") {
    then("gaveUp", async () => {
      const { etag } = await orderIn(number, "PAID");
      await carlos(
        "POST",
        `/orders/${number}/cancellation`,
        { reason: "O cliente desistiu da compra" },
        { "If-Match": etag ?? "" },
      );
      await until(`the refund of ${number}`, async () => {
        const { body } = await marina<{ refund: object | null }>(
          "GET",
          `/orders/${number}`,
        );
        return body.refund ?? undefined;
      });
      await unitsBack(number, order);
      did("CANCELLED", "gaveUp");
    });
    continue;
  }

  const walk = [
    ["picking", "PAID", "PICKING"],
    ["shipped", "PICKING", "SHIPPED"],
    ["delivered", "SHIPPED", "DELIVERED"],
  ] as const;
  const PATH = {
    picking: "picking",
    shipped: "shipment",
    delivered: "delivery",
  };
  for (const [when, before, after] of walk) {
    if (outcome === before) break;
    then(when, async () => {
      const { etag } = await orderIn(number, before);
      await joana(
        "POST",
        `/orders/${number}/${PATH[when]}`,
        // One in three goes with the van of the house, and has no code.
        when === "shipped"
          ? {
              trackingCode: index % 3 ? `PD${48_392_000 + index * 37}BR` : null,
            }
          : undefined,
        { "If-Match": etag ?? "" },
      );
      did(after, when);
    });
  }
}

steps.sort((one, other) => one.at - other.at);
for (const [sku, id] of products) {
  await until(`the balance of ${sku}`, () =>
    joana("GET", `/stock/balances/${id}`),
  );
}
for (const step of steps) await step.run();

/* Nothing on its way: every event told, and every e-mail sent. */
await until("the end of the events", async () => {
  for (const status of ["WAITING", "RETRYING"]) {
    const { body } = await marina<{ total: number }>(
      "GET",
      `/ops/events?status=${status}`,
    );
    if (body.total > 0) return undefined;
  }
  return true;
});

process.stdout.write(`${lines.join("\n")}\n`);
console.error(
  `${PRODUCTS.length} products, ${CUSTOMERS.length} customers and ${ORDERS.length} orders`,
);
