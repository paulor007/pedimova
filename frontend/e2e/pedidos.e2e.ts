/*
 * The orders from end to end: their creation with the customer and the
 * products confirmed by the masterdata service (RN17), the key that makes one
 * order out of a repeated request (RN12), what each profile may do, and what
 * happens while the masterdata service is stopped. Nothing here is simulated;
 * the stack runs apart, as the README tells:
 *
 *   E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:pedidos
 *
 * E2E_COMPOSE_PROJECT is the name of the Compose project that is up: the test
 * stops some of its containers for a moment, and never runs without the name
 * of one.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, it } from "node:test";

import type { APIResponse } from "playwright";

import {
  API_URL,
  APP_URL,
  AUTH_URL,
  PROFILES,
  accountOf,
  apiAs,
  tokensOf,
  type Profile,
} from "./auth.ts";
import { without } from "./stack.ts";

/** A part of every SKU and name of this run, so runs never meet. */
const RUN = Date.now().toString(36).toUpperCase().slice(-6);

const admin = apiAs("Administrador");
const attendant = apiAs("Atendente");
after(() => Promise.all([admin.dispose(), attendant.dispose()]));

type Product = { id: string; sku: string; version: number; inUse: boolean };
type Customer = { id: string; document: string; version: number };
type Order = {
  id: string;
  number: number;
  status: string;
  totalCents: number;
  itemCount: number;
  customer: { id: string; name: string };
  items: { sku: string; quantity: number; unitPriceCents: number }[];
  history: { status: string; accountName: string | null }[];
};
type Item = { productId: string; quantity: number };

let count = 0;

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

const productData = (sku: string, priceCents: number) => ({
  sku,
  name: `Garrafa ${sku}`,
  description: "",
  category: "KITCHEN",
  priceCents,
  minimumStock: 0,
});

async function newProduct(priceCents = 8990): Promise<Product> {
  count += 1;
  const data = productData(`PED-${RUN}-${count}`, priceCents);
  const answer = await admin.post("/products", { data });
  assert.equal(answer.status(), 201);
  return (await answer.json()) as Product;
}

async function newCustomer(): Promise<Customer> {
  count += 1;
  const answer = await admin.post("/customers", {
    data: {
      kind: "PERSON",
      name: `Pessoa ${RUN} ${count}`,
      document: newCpf(),
      email: `pessoa${count}@exemplo.com.br`,
      phone: "31987654321",
      address: {
        postalCode: "30140071",
        street: "Rua da Bahia",
        number: "10",
        complement: null,
        district: "Centro",
        city: "Belo Horizonte",
        state: "MG",
      },
    },
  });
  assert.equal(answer.status(), 201);
  return (await answer.json()) as Customer;
}

function create(
  customerId: string,
  items: readonly Item[],
  { key = randomUUID(), as = attendant, paymentMethod = "PIX" } = {},
): Promise<APIResponse> {
  return as.post("/orders", {
    headers: { "Idempotency-Key": key },
    data: { customerId, items, paymentMethod },
  });
}

async function created(answer: APIResponse): Promise<Order> {
  assert.equal(answer.status(), 201, await answer.text());
  return (await answer.json()) as Order;
}

async function typeOf(answer: APIResponse) {
  return ((await answer.json()) as { type?: string }).type;
}

async function ordersOf(customerId: string): Promise<Order[]> {
  const answer = await admin.get(`/orders?customerId=${customerId}`);
  assert.equal(answer.status(), 200);
  return ((await answer.json()) as { items: Order[] }).items;
}

/** The record as the masterdata service has it now. */
async function now<Record>(path: string): Promise<Record> {
  return (await (await admin.get(path)).json()) as Record;
}

describe("A criação de um pedido", () => {
  it("copia o preço do dia e marca o cliente e os produtos como usados", async () => {
    const customer = await newCustomer();
    const bottle = await newProduct(8990);
    const glass = await newProduct(1250);

    const answer = await create(customer.id, [
      { productId: bottle.id, quantity: 2 },
      { productId: glass.id, quantity: 6 },
    ]);
    const order = await created(answer);

    assert.equal(
      answer.headers()["location"],
      `${API_URL}/orders/${order.number}`,
    );
    assert.deepEqual([order.itemCount, order.totalCents], [8, 25480]);
    assert.equal(
      order.history[0]?.accountName,
      (await accountOf("Atendente")).name,
    );

    // RN03: another price from now on does not touch the order.
    const changed = await admin.put(`/products/${bottle.id}`, {
      headers: {
        "If-Match": `"${(await now<Product>(`/products/${bottle.id}`)).version}"`,
      },
      data: productData(bottle.sku, 9990),
    });
    assert.equal(changed.status(), 200);
    const later = await now<Order>(`/orders/${order.number}`);
    assert.equal(later.items[0]?.unitPriceCents, 8990);
    assert.equal(later.totalCents, 25480);

    // RN17: none of them can be deleted any more.
    for (const [path, confirmation] of [
      [`/customers/${customer.id}`, customer.document],
      [`/products/${bottle.id}`, bottle.sku],
      [`/products/${glass.id}`, glass.sku],
    ] as const) {
      const record = await now<Product>(path);
      assert.equal(record.inUse, true, path);
      const deleted = await admin.delete(path, {
        headers: {
          "If-Match": `"${record.version}"`,
          "Deletion-Confirmation": confirmation,
        },
      });
      assert.equal(deleted.status(), 409, path);
    }
  });

  it("acontece uma vez, mesmo pedida várias vezes juntas", async () => {
    const customer = await newCustomer();
    const product = await newProduct();
    const key = randomUUID();
    const items = [{ productId: product.id, quantity: 1 }];

    const answers = await Promise.all(
      Array.from({ length: 6 }, () => create(customer.id, items, { key })),
    );
    const numbers = await Promise.all(
      answers.map(async (answer) => (await created(answer)).number),
    );
    const other = await create(
      customer.id,
      [{ productId: product.id, quantity: 2 }],
      { key },
    );

    assert.equal(new Set(numbers).size, 1);
    assert.equal(other.status(), 422);
    assert.equal(
      await typeOf(other),
      "urn:pedimova:problem:idempotency-key-reused",
    );
    assert.equal((await ordersOf(customer.id)).length, 1);
  });

  it("recusa o que está inativo, sem marcar nem gravar nada", async () => {
    const customer = await newCustomer();
    const active = await newProduct();
    const inactive = await newProduct();
    await admin.delete(`/products/${inactive.id}/active`);
    const items = [
      { productId: active.id, quantity: 1 },
      { productId: inactive.id, quantity: 1 },
    ];

    const refused = await create(customer.id, items);
    assert.equal(refused.status(), 422);
    assert.deepEqual(
      ((await refused.json()) as { productIds: string[] }).productIds,
      [inactive.id],
    );
    assert.equal(
      (await now<Product>(`/products/${active.id}`)).inUse,
      false,
      "the active one was not marked either",
    );

    await admin.delete(`/customers/${customer.id}/active`);
    const noCustomer = await create(customer.id, items.slice(0, 1));
    assert.equal(noCustomer.status(), 422);
    assert.equal(
      await typeOf(noCustomer),
      "urn:pedimova:problem:customer-unavailable",
    );
    assert.deepEqual(await ordersOf(customer.id), []);
  });

  it("segue a matriz de perfis", async () => {
    const customer = await newCustomer();
    const product = await newProduct();
    const items = [{ productId: product.id, quantity: 1 }];
    const expected: Record<Profile, readonly number[]> = {
      Administrador: [201, 200, 200],
      Atendente: [201, 200, 200],
      Estoquista: [403, 200, 200],
      Financeiro: [403, 200, 200],
    };
    const { number } = await created(await create(customer.id, items));

    for (const profile of PROFILES) {
      const api = apiAs(profile);
      const answers = [
        await create(customer.id, items, { as: api }),
        await api.get("/orders"),
        await api.get(`/orders/${number}`),
      ];
      assert.deepEqual(
        answers.map((answer) => answer.status()),
        expected[profile],
        profile,
      );
      // The e-mail the order keeps is for no screen: the stock clerk reads
      // the orders and not the customers.
      assert.doesNotMatch(await answers[2]!.text(), /exemplo\.com\.br/);
      await api.dispose();
    }
  });
});

describe("Com o serviço de cadastros parado", () => {
  it("não grava o pedido, responde a tempo e aceita a mesma chave depois", async () => {
    const customer = await newCustomer();
    const product = await newProduct();
    const items = [{ productId: product.id, quantity: 1 }];
    const key = randomUUID();

    await without("masterdata-service", async () => {
      const start = Date.now();
      const refused = await create(customer.id, items, { key });
      assert.equal(refused.status(), 503);
      assert.equal(
        await typeOf(refused),
        "urn:pedimova:problem:masterdata-unavailable",
      );
      assert.ok(Date.now() - start < 10_000, "before the gateway gives up");

      // The circuit opens, and from then on the answer comes at once.
      await create(customer.id, items, { key });
      const open = Date.now();
      assert.equal((await create(customer.id, items, { key })).status(), 503);
      assert.ok(Date.now() - open < 1000, "without calling anyone");

      // What is already there can still be read.
      assert.deepEqual(await ordersOf(customer.id), []);
    });

    // The circuit tries again by itself, ten seconds after it opened.
    const deadline = Date.now() + 30_000;
    let answer = await create(customer.id, items, { key });
    while (answer.status() === 503 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      answer = await create(customer.id, items, { key });
    }
    await created(answer);
    assert.equal((await ordersOf(customer.id)).length, 1);
  });
});

// The secret of the client is in the realm file, only for development: even
// with it, the way of the screens does not reach this route, and each service
// has only its own.
it("A confirmação dos cadastros é por uma rota que o gateway não abre", async () => {
  for (const client of ["order-service", "inventory-service"]) {
    const answer = await fetch(`${AUTH_URL}/protocol/openid-connect/token`, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: client,
        client_secret: client,
      }),
    });
    assert.equal(answer.status, 200);
    const service = (await answer.json()) as { access_token: string };
    const person = await tokensOf("Administrador");
    for (const token of [service.access_token, person.access_token]) {
      for (const base of [API_URL, `${APP_URL}/api`]) {
        const url = `${base}/internal/order-records`;
        const refused = await fetch(url, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
        assert.equal(refused.status, 404, url);
      }
    }
  }
});
