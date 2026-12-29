/*
 * What the tests of the orders and of the payments share: the records of a
 * run, the calls that create and change an order, and the steps on its
 * screens. Everything is fictitious and new in each run.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { after } from "node:test";

import {
  chromium,
  firefox,
  webkit,
  type APIResponse,
  type BrowserType,
  type Page,
} from "playwright";

import { APP_URL, apiAs, type Api } from "./auth.ts";
import { eventually } from "./stack.ts";

/** A part of every SKU and name of this run, so runs never meet. */
export const RUN = Date.now().toString(36).toUpperCase().slice(-6);

export const admin = apiAs("Administrador");
export const attendant = apiAs("Atendente");
export const clerk = apiAs("Estoquista");
after(() => Promise.all([admin, attendant, clerk].map((api) => api.dispose())));

const SCREENSHOTS = process.env.E2E_SCREENSHOTS;
export const BROWSERS: Record<string, BrowserType> = {
  chromium,
  firefox,
  webkit,
};
export const CHOSEN = (
  process.env.E2E_BROWSERS ?? "chromium,firefox,webkit"
).split(",");

export type Product = {
  id: string;
  sku: string;
  version: number;
  inUse: boolean;
};
export type Customer = {
  id: string;
  name: string;
  document: string;
  version: number;
};
export type Order = {
  id: string;
  number: number;
  status: string;
  totalCents: number;
  itemCount: number;
  customer: { id: string; name: string };
  items: { sku: string; quantity: number; unitPriceCents: number }[];
  cancellationReason: string | null;
  trackingCode: string | null;
  refund: { late: boolean } | null;
  history: {
    status: string;
    accountName: string | null;
    area: string | null;
    note: string | null;
  }[];
};
export type Balance = { physical: number; reserved: number; available: number };
export type Movement = {
  kind: string;
  quantity: number;
  availableAfter: number;
  orderNumber: number | null;
};
export type Item = { productId: string; quantity: number };

let count = 0;

/** A valid CPF no other run has (fictitious data). */
export function newCpf(): string {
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

export const productData = (sku: string, priceCents: number) => ({
  sku,
  name: `Garrafa ${sku}`,
  description: "",
  category: "KITCHEN",
  priceCents,
  minimumStock: 0,
});

export async function newProduct(priceCents = 8990): Promise<Product> {
  count += 1;
  const data = productData(`PED-${RUN}-${count}`, priceCents);
  const answer = await admin.post("/products", { data });
  assert.equal(answer.status(), 201);
  return (await answer.json()) as Product;
}

export async function newCustomer(): Promise<Customer> {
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

/** The test card the simulated provider approves. */
export const APPROVED = "4111111111111111";

/** What the provider gives for a card, before the order that it pays. */
export async function tokenOf(number: string): Promise<string> {
  const answer = await attendant.post("/card-tokens", {
    data: { number, expiry: "12/30", holder: "ANA DE TESTE" },
  });
  assert.equal(answer.status(), 201, await answer.text());
  return ((await answer.json()) as { token: string }).token;
}

/**
 * Paid by PIX, unless there is a card; and of nobody's lab, unless there is the
 * key of a session, which only counts from the Administrador.
 */
export function create(
  customerId: string,
  items: readonly Item[],
  {
    key = randomUUID(),
    as = attendant,
    cardToken,
    labKey,
  }: { key?: string; as?: Api; cardToken?: string; labKey?: string } = {},
): Promise<APIResponse> {
  return as.post("/orders", {
    headers: {
      "Idempotency-Key": key,
      ...(labKey !== undefined && { "X-Lab-Session": labKey }),
    },
    data: {
      customerId,
      items,
      ...(cardToken === undefined
        ? { paymentMethod: "PIX" }
        : { paymentMethod: "CARD", cardToken }),
    },
  });
}

export async function created(answer: APIResponse): Promise<Order> {
  assert.equal(answer.status(), 201, await answer.text());
  return (await answer.json()) as Order;
}

export async function typeOf(answer: APIResponse) {
  return ((await answer.json()) as { type?: string }).type;
}

export async function ordersOf(customerId: string): Promise<Order[]> {
  const answer = await admin.get(`/orders?customerId=${customerId}`);
  assert.equal(answer.status(), 200);
  return ((await answer.json()) as { items: Order[] }).items;
}

/** The record as the masterdata service has it now. */
export async function now<Record>(path: string): Promise<Record> {
  return (await (await admin.get(path)).json()) as Record;
}

/** The balance of the product, once the stock knows it. */
export function balanceOf(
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

export async function productWith(units: number): Promise<Product> {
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

/** The order once it is in the situation. */
export function orderIn(number: number, status: string): Promise<Order> {
  return eventually(`order ${number} ${status}`, async () => {
    const order = await now<Order>(`/orders/${number}`);
    return order.status === status ? order : undefined;
  });
}

/** An order of two units of a product with five, already paid. */
export async function aPaidOrder() {
  const customer = await newCustomer();
  const product = await productWith(5);
  const { number } = await created(
    await create(customer.id, [{ productId: product.id, quantity: 2 }], {
      cardToken: await tokenOf(APPROVED),
    }),
  );
  return { customer, product, number, order: await orderIn(number, "PAID") };
}

/** A step of a paid order to the customer, over the version read now. */
export async function step(
  name: "picking" | "shipment" | "delivery",
  number: number,
  {
    as = clerk,
    version,
    trackingCode,
  }: { as?: Api; version?: string; trackingCode?: string } = {},
) {
  const read = await as.get(`/orders/${number}`);
  return as.post(`/orders/${number}/${name}`, {
    headers: { "If-Match": version ?? read.headers()["etag"]! },
    ...(name === "shipment" && { data: { trackingCode } }),
  });
}

/** The order once it leaves the situation in which it waits for the stock. */
export function answered(number: number): Promise<Order> {
  return eventually(`the answer of the stock to ${number}`, async () => {
    const order = await now<Order>(`/orders/${number}`);
    return order.status === "PENDING" ? undefined : order;
  });
}

export async function cancel(number: number, version?: string, as = attendant) {
  const read = await as.get(`/orders/${number}`);
  return as.post(`/orders/${number}/cancellation`, {
    headers: { "If-Match": version ?? read.headers()["etag"]! },
    data: { reason: "O cliente desistiu" },
  });
}

export async function movementsOf(productId: string) {
  const answer = await clerk.get(`/stock/movements?productId=${productId}`);
  return ((await answer.json()) as { items: Movement[] }).items.map(
    (m) => `${m.kind} ${m.quantity} ${m.availableAfter} ${m.orderNumber}`,
  );
}

export async function picture(page: Page, browser: string, name: string) {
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
export async function pick(page: Page, field: string, text: string) {
  await page.getByRole("combobox", { name: field }).fill(text);
  await page.getByRole("option", { name: text }).click();
}

/** Fills in a new order, up to the button that confirms it. */
export async function fillOrder(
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
export async function openedOrder(page: Page): Promise<number> {
  await page.waitForURL(/\/app\/pedidos\/\d+$/);
  return Number(page.url().split("/").at(-1));
}

export const confirmOrder = (page: Page) =>
  page.getByRole("button", { name: "Confirmar pedido" }).click();
// Inside the main part: the lists of the menu have their names from another
// element, and the Firefox of Playwright crashes on reading a list after that.
export const history = (page: Page) =>
  page.getByRole("main").getByRole("list", { name: "Linha do tempo" });
