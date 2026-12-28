/*
 * The orders from end to end: their creation with the customer and the
 * products confirmed by the masterdata service (RN17), the key that makes one
 * order out of a repeated request (RN12), what each profile may do, the units
 * the stock holds for an order or gives back (RN07, RN25), its trace through the
 * services, what happens while one of them is stopped, and the screens, where
 * the order changes in front of the person (RF17). Nothing here is simulated;
 * the stack runs apart, as the README tells:
 *
 *   E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:pedidos
 *
 * E2E_COMPOSE_PROJECT is the name of the Compose project that is up: the test
 * stops some of its containers for a moment, and never runs without the name
 * of one. E2E_BROWSERS chooses the browsers of the screens (all three, if
 * not said), and E2E_SCREENSHOTS is a folder for a picture of each step.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { after, describe, it } from "node:test";

import {
  chromium,
  firefox,
  webkit,
  type APIResponse,
  type BrowserType,
  type Page,
} from "playwright";

import {
  API_URL,
  APP_URL,
  AUTH_URL,
  PROFILES,
  accountOf,
  apiAs,
  signIn,
  tokensOf,
  type Profile,
} from "./auth.ts";
import { eventually, without } from "./stack.ts";

/** A part of every SKU and name of this run, so runs never meet. */
const RUN = Date.now().toString(36).toUpperCase().slice(-6);

const admin = apiAs("Administrador");
const attendant = apiAs("Atendente");
const clerk = apiAs("Estoquista");
after(() => Promise.all([admin, attendant, clerk].map((api) => api.dispose())));

const JAEGER_URL = "http://localhost:16686";

const SCREENSHOTS = process.env.E2E_SCREENSHOTS;
const BROWSERS: Record<string, BrowserType> = { chromium, firefox, webkit };
const CHOSEN = (process.env.E2E_BROWSERS ?? "chromium,firefox,webkit").split(
  ",",
);

type Product = { id: string; sku: string; version: number; inUse: boolean };
type Customer = {
  id: string;
  name: string;
  document: string;
  version: number;
};
type Order = {
  id: string;
  number: number;
  status: string;
  totalCents: number;
  itemCount: number;
  customer: { id: string; name: string };
  items: { sku: string; quantity: number; unitPriceCents: number }[];
  cancellationReason: string | null;
  history: {
    status: string;
    accountName: string | null;
    area: string | null;
    note: string | null;
  }[];
};
type Balance = { physical: number; reserved: number; available: number };
type Movement = {
  kind: string;
  quantity: number;
  availableAfter: number;
  orderNumber: number | null;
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

/** The balance of the product, once the stock knows it. */
function balanceOf(
  productId: string,
  accept: (balance: Balance) => boolean = () => true,
): Promise<Balance> {
  return eventually(`the balance of ${productId}`, async () => {
    const answer = await clerk.get(`/stock/balances/${productId}`);
    if (answer.status() !== 200) return undefined;
    const balance = (await answer.json()) as Balance;
    return accept(balance) ? balance : undefined;
  });
}

async function productWith(units: number): Promise<Product> {
  const product = await newProduct();
  await balanceOf(product.id);
  const answer = await clerk.post("/stock/adjustments", {
    headers: { "Idempotency-Key": randomUUID() },
    data: {
      productId: product.id,
      type: "ENTRY",
      direction: "IN",
      quantity: units,
      reason: "Teste dos pedidos",
    },
  });
  assert.equal(answer.status(), 201, await answer.text());
  return product;
}

/** The order once it leaves the situation in which it waits for the stock. */
function answered(number: number): Promise<Order> {
  return eventually(`the answer of the stock to ${number}`, async () => {
    const order = await now<Order>(`/orders/${number}`);
    return order.status === "PENDING" ? undefined : order;
  });
}

async function cancel(number: number, version?: string, as = attendant) {
  const read = await as.get(`/orders/${number}`);
  return as.post(`/orders/${number}/cancellation`, {
    headers: { "If-Match": version ?? read.headers()["etag"]! },
    data: { reason: "O cliente desistiu" },
  });
}

async function movementsOf(productId: string) {
  const answer = await clerk.get(`/stock/movements?productId=${productId}`);
  return ((await answer.json()) as { items: Movement[] }).items.map(
    (m) => `${m.kind} ${m.quantity} ${m.availableAfter} ${m.orderNumber}`,
  );
}

describe("A reserva do estoque", () => {
  it("separa as unidades de todos os itens, e o pedido espera o pagamento", async () => {
    const customer = await newCustomer();
    const [bottle, glass] = [await productWith(10), await productWith(5)];

    const { number } = await created(
      await create(customer.id, [
        { productId: bottle.id, quantity: 3 },
        { productId: glass.id, quantity: 5 },
      ]),
    );
    const order = await answered(number);

    assert.equal(order.status, "AWAITING_PAYMENT");
    assert.deepEqual(
      order.history.map((change) => [change.status, change.area]),
      [
        ["PENDING", null],
        ["AWAITING_PAYMENT", "INVENTORY"],
      ],
    );
    // RN08: the units are still in the warehouse, and no longer for sale.
    const { physical, reserved, available } = await balanceOf(bottle.id);
    assert.deepEqual([physical, reserved, available], [10, 3, 7]);
    assert.equal((await balanceOf(glass.id)).available, 0);
    assert.deepEqual(await movementsOf(bottle.id), [
      `RESERVATION 3 7 ${number}`,
      "ADJUSTMENT 10 10 null",
    ]);
  });

  it("não separa nenhuma quando falta uma, e cancela o pedido", async () => {
    const customer = await newCustomer();
    const [enough, short] = [await productWith(10), await productWith(1)];

    const { number } = await created(
      await create(customer.id, [
        { productId: enough.id, quantity: 2 },
        { productId: short.id, quantity: 2 },
      ]),
    );
    const order = await answered(number);

    assert.deepEqual(
      [order.status, order.cancellationReason, order.history.at(-1)?.area],
      ["CANCELLED", "INSUFFICIENT_STOCK", "INVENTORY"],
    );
    assert.equal((await balanceOf(enough.id)).available, 10);
    assert.equal((await balanceOf(short.id)).available, 1);
  });

  it("entrega as últimas unidades a um pedido só", async () => {
    const customer = await newCustomer();
    const product = await productWith(2);
    const items = [{ productId: product.id, quantity: 2 }];

    const numbers = await Promise.all(
      Array.from({ length: 4 }, async () => {
        return (await created(await create(customer.id, items))).number;
      }),
    );
    const statuses = (await Promise.all(numbers.map(answered))).map(
      (order) => order.status,
    );

    assert.deepEqual(statuses.sort(), [
      "AWAITING_PAYMENT",
      "CANCELLED",
      "CANCELLED",
      "CANCELLED",
    ]);
    const { physical, reserved, available } = await balanceOf(product.id);
    assert.deepEqual([physical, reserved, available], [2, 2, 0]);
  });

  it("volta uma vez quando uma pessoa cancela", async () => {
    const customer = await newCustomer();
    const product = await productWith(4);
    const items = [{ productId: product.id, quantity: 4 }];
    const { number } = await created(await create(customer.id, items));
    await answered(number);

    assert.equal((await cancel(number, undefined, clerk)).status(), 403);
    assert.equal((await cancel(number, '"0"')).status(), 412);
    const cancelled = await cancel(number);
    assert.equal(cancelled.status(), 200, await cancelled.text());
    const order = (await cancelled.json()) as Order;
    assert.equal(order.cancellationReason, "USER_REQUEST");
    assert.deepEqual(
      [order.history.at(-1)?.accountName, order.history.at(-1)?.note],
      [(await accountOf("Atendente")).name, "O cliente desistiu"],
    );
    const again = await cancel(number);
    assert.equal(again.status(), 409);
    assert.equal(
      await typeOf(again),
      "urn:pedimova:problem:transition-not-allowed",
    );

    await balanceOf(product.id, ({ available }) => available === 4);
    assert.deepEqual(await movementsOf(product.id), [
      `RELEASE 4 4 ${number}`,
      `RESERVATION 4 0 ${number}`,
      "ADJUSTMENT 4 4 null",
    ]);
  });
});

describe("Com uma parte parada, o pedido espera por ela", () => {
  for (const service of ["inventory-service", "rabbitmq"]) {
    it(`${service}: o pedido é aceito, e segue quando ele volta`, async () => {
      const customer = await newCustomer();
      const product = await productWith(5);
      const items = [{ productId: product.id, quantity: 2 }];

      const [kept, given] = await without(service, async () => {
        const first = await created(await create(customer.id, items));
        const second = await created(await create(customer.id, items));
        // RN25: the stock hears of this one already cancelled.
        assert.equal((await cancel(second.number)).status(), 200);
        await new Promise((resolve) => setTimeout(resolve, 2000));
        const { status } = await now<Order>(`/orders/${first.number}`);
        assert.equal(status, "PENDING");
        return [first.number, second.number] as const;
      });

      assert.equal((await answered(kept)).status, "AWAITING_PAYMENT");
      assert.equal((await answered(given)).status, "CANCELLED");
      const balance = await balanceOf(product.id, (b) => b.reserved === 2);
      assert.equal(balance.available, 3);
    });
  }
});

/** What Jaeger answers a search with: the spans, by the service they are of. */
type Spans = {
  resourceSpans: {
    resource: {
      attributes: { key: string; value: { stringValue?: string } }[];
    };
    scopeSpans: { spans: { traceId: string }[] }[];
  }[];
};

/** What Jaeger has of a service from a moment on, by its own API. */
async function spansOf(
  service: string,
  since: number,
  attributes: object = {},
): Promise<Spans["resourceSpans"]> {
  const query = new URLSearchParams({
    "query.service_name": service,
    "query.attributes": JSON.stringify(attributes),
    "query.start_time_min": new Date(since).toISOString(),
    "query.start_time_max": new Date(Date.now() + 60_000).toISOString(),
    "query.search_depth": "200",
  });
  const answer = await fetch(`${JAEGER_URL}/api/v3/traces?${query}`);
  // Nothing found is a 404 of this API.
  if (answer.status === 404) return [];
  assert.equal(answer.status, 200);
  return ((await answer.json()) as { result: Spans }).result.resourceSpans;
}

const servicesOf = (spans: Spans["resourceSpans"]) =>
  [
    ...new Set(
      spans.map(
        ({ resource }) =>
          resource.attributes.find(({ key }) => key === "service.name")!.value
            .stringValue!,
      ),
    ),
  ].sort();

const tracesOf = (spans: Spans["resourceSpans"]) =>
  new Set(
    spans.flatMap(({ scopeSpans }) =>
      scopeSpans.flatMap((scope) => scope.spans.map((s) => s.traceId)),
    ),
  );

describe("O rastreamento", () => {
  it("mostra um pedido passando por todos os serviços, sem dados do cliente", async () => {
    // Only what this test does: the one of the platform asks the gateway for
    // /api/actuator, which is a call like any other, and refused.
    const since = Date.now();
    const customer = await newCustomer();
    const product = await productWith(3);
    const search = `/customers?search=${customer.document}`;
    assert.equal((await admin.get(search)).status(), 200);
    const { number } = await created(
      await create(customer.id, [{ productId: product.id, quantity: 1 }]),
    );
    await answered(number);

    const everyone = [
      "gateway",
      "inventory-service",
      "masterdata-service",
      "order-service",
    ];
    const spans = await eventually("the trace of the order", async () => {
      const found = await spansOf("order-service", since, {
        "pedimova.order.number": String(number),
      });
      return servicesOf(found).length >= everyone.length ? found : undefined;
    });

    assert.deepEqual(servicesOf(spans), everyone);
    assert.equal(tracesOf(spans).size, 1, "one trace, from the screen on");
    const everything = JSON.stringify(
      await Promise.all(everyone.map((service) => spansOf(service, since))),
    );
    assert.match(everything, /\/customers/);
    for (const secret of [
      customer.document,
      "exemplo.com.br",
      `Pessoa ${RUN}`,
      "Bearer ",
      "/actuator/",
    ]) {
      assert.equal(everything.includes(secret), false, secret);
    }
  });

  it("faz falta só a quem quer ver: sem o Jaeger, o pedido segue", async () => {
    const customer = await newCustomer();
    const product = await productWith(1);

    await without("jaeger", async () => {
      const { number } = await created(
        await create(customer.id, [{ productId: product.id, quantity: 1 }]),
      );
      assert.equal((await answered(number)).status, "AWAITING_PAYMENT");
    });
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

// ---------------------------------------------------------------------------
// The screens.

async function picture(page: Page, browser: string, name: string) {
  if (!SCREENSHOTS) return;
  await mkdir(SCREENSHOTS, { recursive: true });
  await page.screenshot({
    path: `${SCREENSHOTS}/${browser}-${name}.png`,
    fullPage: true,
    // The end of each animation, not the middle of it.
    animations: "disabled",
  });
}

/** Finds a record in a search of the form, and picks it. */
async function pick(page: Page, field: string, text: string) {
  await page.getByRole("combobox", { name: field }).fill(text);
  await page.getByRole("option", { name: text }).click();
}

/** Fills in a new order, up to the button that confirms it. */
async function fillOrder(
  page: Page,
  customer: Customer,
  product: Product,
  units: number,
) {
  await page.goto(`${APP_URL}/app/pedidos/novo`);
  await pick(page, "Buscar cliente", customer.name);
  await page.getByText("Rua da Bahia, 10").waitFor();
  await pick(page, "Incluir produto", product.sku);
  await page
    .getByRole("textbox", { name: `Quantidade de Garrafa ${product.sku}` })
    .fill(String(units));
}

/** The number of the order the screen opened. */
async function openedOrder(page: Page): Promise<number> {
  await page.waitForURL(/\/app\/pedidos\/\d+$/);
  return Number(page.url().split("/").at(-1));
}

const confirmOrder = (page: Page) =>
  page.getByRole("button", { name: "Confirmar pedido" }).click();
// Inside the main part: the lists of the menu have their names from another
// element, and the Firefox of Playwright crashes on reading a list after that.
const history = (page: Page) =>
  page.getByRole("main").getByRole("list", { name: "Linha do tempo" });

for (const name of CHOSEN) {
  describe(`As telas de pedidos, no ${name}`, () => {
    it("levam do pedido à reserva e ao cancelamento, sem recarregar", async () => {
      const customer = await newCustomer();
      const product = await productWith(5);
      const { name: person } = await accountOf("Atendente");
      const browser = await BROWSERS[name].launch();
      try {
        const page = await browser.newPage({
          viewport: { width: 1440, height: 900 },
        });
        await signIn(page, "Atendente");
        await page.goto(`${APP_URL}/app/pedidos/novo`);
        await confirmOrder(page);
        await page.getByText("Escolha o cliente do pedido.").waitFor();

        await fillOrder(page, customer, product, 3);
        await page.getByText("5 disponíveis").waitFor();
        await page
          .getByRole("group", { name: "Resumo do pedido" })
          .getByText("269,70")
          .waitFor();
        await picture(page, name, "pedido-novo");
        // Whatever this page keeps in memory goes away with a reload.
        await page.evaluate("window.semRecarga = true");
        await confirmOrder(page);

        const number = await openedOrder(page);
        await history(page).getByText("Aguardando pagamento").waitFor();
        const steps = await history(page).getByRole("listitem").allInnerTexts();
        assert.equal(steps.length, 2);
        assert.match(steps[0]!, new RegExp(`Pendente[\\s\\S]*${person}`));
        assert.match(
          steps[1]!,
          /Estoque \(automático\)[\s\S]*Estoque reservado/,
        );
        assert.equal(await page.evaluate("window.semRecarga"), true);
        await picture(page, name, "pedido-aguardando-pagamento");

        // RN23: this page still has the order as it was before.
        const cancelButton = page.getByRole("button", {
          name: "Cancelar pedido",
        });
        const dialog = page.getByRole("dialog", {
          name: `Cancelar o pedido ${number}?`,
        });
        await cancelButton.click();
        await dialog.getByRole("button", { name: "Cancelar pedido" }).click();
        await dialog.getByText("Escreva o motivo do cancelamento.").waitFor();
        await dialog
          .getByRole("textbox", { name: "Motivo" })
          .fill("O cliente mudou de ideia");
        await picture(page, name, "pedido-cancelar");
        await dialog.getByRole("button", { name: "Cancelar pedido" }).click();
        await history(page).getByText("O cliente mudou de ideia").waitFor();
        assert.equal(await cancelButton.count(), 0);
        await picture(page, name, "pedido-cancelado");
        await balanceOf(product.id, ({ available }) => available === 5);
      } finally {
        await browser.close();
      }
    });

    it("avisam do que falta, e mostram o pedido cancelado pelo estoque", async () => {
      const customer = await newCustomer();
      const product = await productWith(2);
      const browser = await BROWSERS[name].launch();
      try {
        const page = await browser.newPage();
        await signIn(page, "Administrador");
        await fillOrder(page, customer, product, 3);
        await page.getByText("Há 2 unidades disponíveis agora.").waitFor();
        await picture(page, name, "pedido-acima-do-disponivel");
        await confirmOrder(page);

        const number = await openedOrder(page);
        await page
          .getByText("Estoque insuficiente: nenhum item foi separado.")
          .waitFor();
        await picture(page, name, "pedido-sem-estoque");
        const link = page.getByRole("link", { name: /Abrir no Jaeger/ });
        const traces = new URL((await link.getAttribute("href"))!);
        assert.equal(traces.origin, JAEGER_URL);
        assert.equal(
          traces.searchParams.get("tags"),
          `{"pedimova.order.number":"${number}"}`,
        );
      } finally {
        await browser.close();
      }
    });

    it("dizem que o pedido mudou antes, em vez de mudar por cima", async () => {
      const customer = await newCustomer();
      const product = await productWith(5);
      const { number } = await created(
        await create(customer.id, [{ productId: product.id, quantity: 1 }]),
      );
      await answered(number);
      const browser = await BROWSERS[name].launch();
      try {
        const page = await browser.newPage();
        await signIn(page, "Atendente");
        await page.goto(`${APP_URL}/app/pedidos/${number}`);
        await page.getByRole("button", { name: "Cancelar pedido" }).click();
        const dialog = page.getByRole("dialog");
        await dialog
          .getByRole("textbox", { name: "Motivo" })
          .fill("Pedido repetido");
        assert.equal((await cancel(number)).status(), 200);
        await dialog.getByRole("button", { name: "Cancelar pedido" }).click();

        await page
          .getByRole("alert")
          .getByText("A situação deste pedido mudou.")
          .waitFor();
        await history(page).getByText("O cliente desistiu").waitFor();
        await dialog.waitFor({ state: "hidden" });
      } finally {
        await browser.close();
      }
    });

    it("acham os pedidos, do cliente e do estoque também", async () => {
      const customer = await newCustomer();
      const product = await productWith(9);
      const items = [{ productId: product.id, quantity: 1 }];
      const [first, second] = [
        await created(await create(customer.id, items)),
        await created(await create(customer.id, items)),
      ];
      await answered(first.number);
      await answered(second.number);
      assert.equal((await cancel(first.number)).status(), 200);
      const browser = await BROWSERS[name].launch();
      try {
        const page = await browser.newPage({
          viewport: { width: 1440, height: 900 },
        });
        await signIn(page, "Atendente");
        await page.goto(`${APP_URL}/app/clientes/${customer.id}`);
        await page
          .getByRole("link", { name: `Pedido ${second.number}` })
          .waitFor();
        await page
          .getByRole("link", { name: "Ver na lista de pedidos" })
          .click();

        const table = page.getByRole("table", { name: "Pedidos" });
        await page.getByText("Mostrando 1–2 de 2 pedidos").waitFor();
        await page.getByText(`Pedidos de ${customer.name}`).waitFor();
        await page.getByRole("checkbox", { name: "Cancelado" }).check();
        await page.getByText("Mostrando 1–1 de 1 pedido").waitFor();
        await picture(page, name, "pedidos-lista");
        await table.getByRole("link", { name: String(first.number) }).click();
        await page
          .getByRole("heading", { name: `Pedido ${first.number}` })
          .waitFor();
        // The way back keeps the filters.
        await page.getByRole("link", { name: "Voltar para pedidos" }).click();
        await page.getByText("Mostrando 1–1 de 1 pedido").waitFor();

        await page.goto(
          `${APP_URL}/app/estoque?aba=movimentacoes&produto=${product.id}`,
        );
        const movements = page.getByRole("table", { name: "Movimentações" });
        await movements.getByText("Liberação").waitFor();
        await picture(page, name, "pedidos-movimentacoes");
        await movements
          .getByRole("link", { name: `Pedido ${second.number}` })
          .click();
        await page
          .getByRole("heading", { name: `Pedido ${second.number}` })
          .waitFor();
      } finally {
        await browser.close();
      }
    });

    it("cabem no celular, em três passos, e mostram a cada perfil o que é dele", async () => {
      const customer = await newCustomer();
      const product = await productWith(4);
      const browser = await BROWSERS[name].launch();
      try {
        const phone = await browser.newPage({
          viewport: { width: 390, height: 844 },
        });
        const fits = async (screen: string) => {
          assert.equal(
            await phone.evaluate("document.documentElement.scrollWidth"),
            390,
            screen,
          );
          await picture(phone, name, `pedidos-celular-${screen}`);
        };
        const next = phone.getByRole("button", { name: "Continuar" });
        await signIn(phone, "Atendente");
        await phone.goto(`${APP_URL}/app/pedidos/novo`);
        await pick(phone, "Buscar cliente", customer.name);
        await fits("cliente");
        await next.click();
        await phone.getByText("Passo 2 de 3: Itens").waitFor();
        await pick(phone, "Incluir produto", product.sku);
        await phone.getByText("4 disponíveis").waitFor();
        await fits("itens");
        await next.click();
        await phone.getByRole("radio", { name: "Cartão" }).check();
        await fits("pagamento");
        await confirmOrder(phone);
        const number = await openedOrder(phone);
        await history(phone).getByText("Aguardando pagamento").waitFor();
        await fits("detalhe");
        await phone.goto(`${APP_URL}/app/pedidos?busca=${number}`);
        await phone
          .getByRole("list", { name: "Pedidos" })
          .getByRole("link", { name: `Pedido ${number}` })
          .waitFor();
        await fits("lista");
        await phone.close();

        for (const profile of ["Estoquista", "Financeiro"] as const) {
          const page = await browser.newPage();
          await signIn(page, profile);
          await page.goto(`${APP_URL}/app/pedidos/${number}`);
          await history(page).getByText("Aguardando pagamento").waitFor();
          assert.equal(
            await page.getByRole("button", { name: "Cancelar pedido" }).count(),
            0,
          );
          await page.goto(`${APP_URL}/app/pedidos/novo`);
          await page
            .getByText("Seu perfil não tem acesso a esta área")
            .waitFor();
          await page.close();
        }
      } finally {
        await browser.close();
      }
    });
  });
}

it("A tela segue sozinha quando o estoque volta, e não cria sem os cadastros", async () => {
  const customer = await newCustomer();
  const product = await productWith(5);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await signIn(page, "Atendente");
    await fillOrder(page, customer, product, 1);
    await without("inventory-service", async () => {
      await confirmOrder(page);
      await openedOrder(page);
      await page.getByText("Atualizado agora").waitFor();
    });
    await history(page)
      .getByText("Aguardando pagamento")
      .waitFor({ timeout: 60_000 });

    await fillOrder(page, customer, product, 1);
    const alert = page.getByRole("alert").getByText("nada foi criado");
    await without("masterdata-service", async () => {
      await confirmOrder(page);
      await alert.waitFor();
    });
    assert.equal((await ordersOf(customer.id)).length, 1);
    // The circuit closes some seconds after the service is back.
    await eventually("the second order", async () => {
      await confirmOrder(page);
      await Promise.race([
        page.waitForURL(/\/app\/pedidos\/\d+$/),
        alert.waitFor(),
      ]);
      return /\d+$/.test(page.url()) ? true : undefined;
    });
    assert.equal((await ordersOf(customer.id)).length, 2);
  } finally {
    await browser.close();
  }
});
