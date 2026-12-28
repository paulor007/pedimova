/*
 * The stock from end to end: the news of the products through RabbitMQ, the
 * adjustments with the use registered in the masterdata service (RN17), what
 * each one does while another is stopped, and the screens. Nothing here is
 * simulated; the stack runs apart, as the README tells:
 *
 *   E2E_COMPOSE_PROJECT=pedimova-e2e npm run e2e:estoque
 *
 * E2E_COMPOSE_PROJECT is the name of the Compose project that is up: the
 * test stops some of its containers for a moment, and never runs without
 * the name of one. E2E_BROWSERS picks the browsers of the screens (all three
 * by default) and E2E_SCREENSHOTS, a folder, keeps a picture of each step.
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
import { compose, without } from "./stack.ts";

const SCREENSHOTS = process.env.E2E_SCREENSHOTS;
const BROWSERS: Record<string, BrowserType> = { chromium, firefox, webkit };
const CHOSEN = (process.env.E2E_BROWSERS ?? "chromium,firefox,webkit").split(
  ",",
);

/** A part of every SKU of this run, so runs never meet. */
const RUN = Date.now().toString(36).toUpperCase().slice(-6);

const admin = apiAs("Administrador");
const clerk = apiAs("Estoquista");
after(() => Promise.all([admin.dispose(), clerk.dispose()]));

type Product = { id: string; sku: string; version: number; inUse: boolean };
type Balance = {
  name: string;
  active: boolean;
  physical: number;
  reserved: number;
  available: number;
  minimum: number;
  alert: string;
};
type Movement = {
  id: string;
  quantity: number;
  availableAfter: number;
  accountName: string;
};

let count = 0;

const productData = (sku: string, name: string, minimumStock: number) => ({
  sku,
  name,
  description: "",
  category: "KITCHEN",
  priceCents: 8990,
  minimumStock,
});

async function newProduct(name = "Garrafa", minimumStock = 5) {
  count += 1;
  const sku = `EST-${RUN}-${count}`;
  const answer = await admin.post("/products", {
    data: productData(sku, `${name} ${sku}`, minimumStock),
  });
  assert.equal(answer.status(), 201);
  return (await answer.json()) as Product;
}

async function productNow(id: string): Promise<Product> {
  return (await (await admin.get(`/products/${id}`)).json()) as Product;
}

/** Asks until the answer is the one expected: news take a moment to arrive. */
async function eventually<T>(
  what: string,
  ask: () => Promise<T | undefined>,
  seconds = 60,
): Promise<T> {
  const deadline = Date.now() + seconds * 1000;
  for (;;) {
    const answer = await ask();
    if (answer !== undefined) return answer;
    assert.ok(Date.now() < deadline, `${what}: not in ${seconds} s`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

function balanceWhen(
  id: string,
  what: string,
  accept: (balance: Balance) => boolean = () => true,
): Promise<Balance> {
  return eventually(what, async () => {
    const answer = await clerk.get(`/stock/balances/${id}`);
    if (answer.status() !== 200) return undefined;
    const balance = (await answer.json()) as Balance;
    return accept(balance) ? balance : undefined;
  });
}

/** A product the stock already knows. */
async function productInStock(name?: string, minimumStock?: number) {
  const product = await newProduct(name, minimumStock);
  await balanceWhen(product.id, `${product.sku} in the stock`);
  return product;
}

function adjust(
  productId: string,
  type: "ENTRY" | "LOSS" | "COUNT_CORRECTION",
  direction: "IN" | "OUT",
  quantity: number,
  { key = randomUUID(), as = clerk, reason = "Teste do estoque" } = {},
): Promise<APIResponse> {
  return as.post("/stock/adjustments", {
    headers: { "Idempotency-Key": key },
    data: { productId, type, direction, quantity, reason },
  });
}

async function typeOf(answer: APIResponse) {
  return ((await answer.json()) as { type?: string }).type;
}

async function movementsOf(id: string): Promise<Movement[]> {
  const answer = await clerk.get(`/stock/movements?productId=${id}`);
  assert.equal(answer.status(), 200);
  return ((await answer.json()) as { items: Movement[] }).items;
}

describe("Os produtos no estoque", () => {
  it("chegam sozinhos, com saldo zero, e acompanham o cadastro", async () => {
    const product = await newProduct("Garrafa", 5);

    const first = await balanceWhen(product.id, "the new product");
    assert.deepEqual(
      [first.physical, first.reserved, first.available, first.minimum],
      [0, 0, 0, 5],
    );
    assert.equal(first.alert, "OUT_OF_STOCK");

    const changed = await admin.put(`/products/${product.id}`, {
      headers: { "If-Match": `"${product.version}"` },
      data: productData(product.sku, "Garrafa com outro nome", 8),
    });
    assert.equal(changed.status(), 200);
    assert.equal(
      (await admin.delete(`/products/${product.id}/active`)).status(),
      204,
    );
    const last = await balanceWhen(
      product.id,
      "the change of the product",
      (balance) => !balance.active,
    );
    assert.deepEqual([last.name, last.minimum], ["Garrafa com outro nome", 8]);
  });

  it("nunca usados, somem quando são excluídos", async () => {
    const product = await productInStock();

    const deleted = await admin.delete(`/products/${product.id}`, {
      headers: {
        "If-Match": `"${product.version}"`,
        "Deletion-Confirmation": product.sku,
      },
    });

    assert.equal(deleted.status(), 204);
    await eventually("the deletion in the stock", async () =>
      (await clerk.get(`/stock/balances/${product.id}`)).status() === 404
        ? true
        : undefined,
    );
  });
});

describe("O ajuste do estoque", () => {
  it("muda o saldo, com o nome de quem fez, e marca o uso no cadastro", async () => {
    const product = await productInStock();
    assert.equal(product.inUse, false);

    assert.equal((await adjust(product.id, "ENTRY", "IN", 10)).status(), 201);
    assert.equal((await adjust(product.id, "LOSS", "OUT", 3)).status(), 201);
    const count = await adjust(product.id, "COUNT_CORRECTION", "OUT", 1);
    assert.equal(count.status(), 201);

    const { name } = await accountOf("Estoquista");
    assert.deepEqual(
      (await movementsOf(product.id)).map((m) => [
        m.quantity,
        m.availableAfter,
        m.accountName,
      ]),
      [
        [1, 6, name],
        [3, 7, name],
        [10, 10, name],
      ],
    );

    // RN17: from the first movement on, the product can only be deactivated.
    const used = await productNow(product.id);
    assert.equal(used.inUse, true);
    const deleted = await admin.delete(`/products/${product.id}`, {
      headers: {
        "If-Match": `"${used.version}"`,
        "Deletion-Confirmation": product.sku,
      },
    });
    assert.equal(deleted.status(), 409);
    assert.equal(await typeOf(deleted), "urn:pedimova:problem:record-in-use");
  });

  it("nunca deixa o disponível abaixo de zero, nem com saídas juntas", async () => {
    const product = await productInStock();
    const refused = await adjust(product.id, "LOSS", "OUT", 1);
    assert.equal(refused.status(), 409);
    assert.equal(
      await typeOf(refused),
      "urn:pedimova:problem:insufficient-stock",
    );
    // A refusal already certain leaves the product as never used.
    assert.equal((await productNow(product.id)).inUse, false);

    await adjust(product.id, "ENTRY", "IN", 5);
    const together = await Promise.all(
      Array.from({ length: 8 }, () => adjust(product.id, "LOSS", "OUT", 1)),
    );

    assert.deepEqual(
      together.map((answer) => answer.status()).sort(),
      [201, 201, 201, 201, 201, 409, 409, 409],
    );
    const balance = await balanceWhen(product.id, "the balance");
    assert.equal(balance.physical, 0);
  });

  it("não se repete quando o pedido se repete", async () => {
    const product = await productInStock();
    const key = randomUUID();

    const answers = await Promise.all(
      Array.from({ length: 4 }, () =>
        adjust(product.id, "ENTRY", "IN", 5, { key }),
      ),
    );
    const ids = await Promise.all(
      answers.map(async (answer) => ((await answer.json()) as Movement).id),
    );
    const other = await adjust(product.id, "ENTRY", "IN", 6, { key });

    assert.deepEqual(
      answers.map((answer) => answer.status()),
      [201, 201, 201, 201],
    );
    assert.equal(new Set(ids).size, 1);
    assert.equal(other.status(), 422);
    assert.equal((await balanceWhen(product.id, "the balance")).physical, 5);
  });

  it("segue a matriz de perfis", async () => {
    const product = await productInStock();
    await adjust(product.id, "ENTRY", "IN", 1);
    const expected: Record<Profile, readonly number[]> = {
      Administrador: [200, 200, 201],
      Atendente: [200, 200, 403],
      Estoquista: [200, 200, 201],
      Financeiro: [200, 403, 403],
    };

    for (const profile of PROFILES) {
      const api = apiAs(profile);
      const answers = [
        await api.get(`/stock/balances?productId=${product.id}`),
        await api.get(`/stock/movements?productId=${product.id}`),
        await adjust(product.id, "ENTRY", "IN", 1, { as: api }),
      ];
      assert.deepEqual(
        answers.map((answer) => answer.status()),
        expected[profile],
        profile,
      );
      await api.dispose();
    }
  });

  // The secret of the client is in the realm file, only for development:
  // even with it, the way of the screens does not reach this route.
  it("registra o uso por uma rota que o gateway não abre", async () => {
    const product = await newProduct();
    const service = await fetch(`${AUTH_URL}/protocol/openid-connect/token`, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: "inventory-service",
        client_secret: "inventory-service",
      }),
    });
    assert.equal(service.status, 200);
    const tokens = [
      ((await service.json()) as { access_token: string }).access_token,
      (await tokensOf("Administrador")).access_token,
    ];

    for (const token of tokens) {
      for (const base of [API_URL, `${APP_URL}/api`]) {
        const answer = await fetch(
          `${base}/internal/products/${product.id}/use`,
          { method: "PUT", headers: { Authorization: `Bearer ${token}` } },
        );
        assert.equal(answer.status, 404);
      }
    }
    assert.equal((await productNow(product.id)).inUse, false);
  });
});

describe("Com uma parte parada", () => {
  it("sem o cadastros, nenhum produto novo recebe movimentação", async () => {
    const unused = await productInStock();
    const used = await productInStock();
    await adjust(used.id, "ENTRY", "IN", 2);

    await without("masterdata-service", async () => {
      const refused = await adjust(unused.id, "ENTRY", "IN", 5);
      assert.equal(refused.status(), 503);
      assert.equal(
        await typeOf(refused),
        "urn:pedimova:problem:use-not-registered",
      );
      assert.deepEqual(await movementsOf(unused.id), []);
      // One already registered needs nothing from it.
      assert.equal((await adjust(used.id, "LOSS", "OUT", 1)).status(), 201);
    });

    assert.equal((await productNow(unused.id)).inUse, false);
    assert.equal((await adjust(unused.id, "ENTRY", "IN", 5)).status(), 201);
  });

  it("sem o RabbitMQ, o cadastro salva e a notícia chega depois", async () => {
    const known = await productInStock();

    const product = await without("rabbitmq", async () => {
      const saved = await newProduct();
      const answer = await clerk.get(`/stock/balances/${saved.id}`);
      assert.equal(answer.status(), 404);

      // Deleted, but the stock has not heard of it: the masterdata service
      // is who knows, and nothing is written.
      const deleted = await admin.delete(`/products/${known.id}`, {
        headers: {
          "If-Match": `"${known.version}"`,
          "Deletion-Confirmation": known.sku,
        },
      });
      assert.equal(deleted.status(), 204);
      assert.equal((await adjust(known.id, "ENTRY", "IN", 1)).status(), 404);
      assert.deepEqual(await movementsOf(known.id), []);
      return saved;
    });

    await balanceWhen(product.id, "the product saved without RabbitMQ");
    await eventually("the deletion made without RabbitMQ", async () =>
      (await clerk.get(`/stock/balances/${known.id}`)).status() === 404
        ? true
        : undefined,
    );
  });

  it("sem o banco do estoque, nenhuma notícia se perde", async () => {
    const products = await without("inventory-db", async () => {
      const saved = [await newProduct(), await newProduct()];
      // Long enough for the news to arrive, and fail, at least once.
      await new Promise((resolve) => setTimeout(resolve, 5_000));
      return saved;
    });

    for (const product of products) {
      await balanceWhen(product.id, `${product.sku}, saved without the stock`);
    }
    const dead = await compose(
      ...["exec", "-T", "rabbitmq", "rabbitmqctl", "-q", "-p", "pedimova"],
      ...["list_queues", "name", "messages", "--formatter", "json"],
    );
    const queues = JSON.parse(dead.slice(dead.indexOf("["))) as {
      name: string;
      messages: number;
    }[];
    assert.deepEqual(
      queues.find((queue) => queue.name === "inventory.products.dlq")?.messages,
      0,
    );
  });

  it("sem o estoque, a lista de produtos continua", async () => {
    const product = await productInStock();
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await signIn(page, "Atendente");
      const row = page.getByRole("row", { name: product.sku });

      await without("inventory-service", async () => {
        await page.goto(`${APP_URL}/app/produtos?busca=${product.sku}`);
        await row.getByText("indisponível agora").waitFor();
        await page.goto(`${APP_URL}/app/estoque`);
        await page
          .getByText("Não foi possível carregar o estoque agora.")
          .waitFor();
      });

      await page.goto(`${APP_URL}/app/produtos?busca=${product.sku}`);
      await row.getByRole("cell", { name: "0", exact: true }).waitFor();
    } finally {
      await browser.close();
    }
  });

  it("não escreve nenhum token nos registros", async () => {
    for (const service of ["inventory-service", "masterdata-service"]) {
      const log = await compose("logs", "--no-log-prefix", service);
      assert.ok(log.length > 0, `${service} has no log`);
      assert.doesNotMatch(log, /eyJ[\w-]{10,}\.|Bearer /, service);
    }
  });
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

for (const name of CHOSEN) {
  describe(`As telas de estoque, no ${name}`, () => {
    it("levam do produto à entrada, e contam o que aconteceu", async () => {
      const product = await productInStock("Cafeteira", 8);
      const browser = await BROWSERS[name].launch();
      try {
        const page = await browser.newPage({
          viewport: { width: 1440, height: 900 },
        });
        await signIn(page, "Estoquista");
        await page.goto(`${APP_URL}/app/produtos/${product.id}`);
        await page
          .getByRole("link", { name: "Registrar entrada de estoque" })
          .click();

        const dialog = page.getByRole("dialog", {
          name: `Ajustar o estoque de ${product.sku}?`,
        });
        await dialog.waitFor();
        await dialog.getByRole("textbox", { name: "Quantidade" }).fill("5");
        await picture(page, name, "estoque-ajuste");
        // Without a reason nothing goes (RN09).
        await dialog.getByRole("button", { name: "Ajustar estoque" }).click();
        await dialog.getByText("Informe o motivo do ajuste.").waitFor();
        await dialog
          .getByRole("textbox", { name: "Motivo" })
          .fill("Compra de dezembro");
        await dialog.getByRole("button", { name: "Ajustar estoque" }).click();
        await page
          .getByText(
            `Estoque ajustado: ${product.sku} com 5 unidades disponíveis.`,
          )
          .waitFor();

        await page
          .getByRole("searchbox", { name: "Buscar produto" })
          .fill(product.sku);
        await page.getByRole("checkbox", { name: "Abaixo do mínimo" }).check();
        const row = page.getByRole("row", { name: product.sku });
        await row.getByText("Abaixo do mínimo").waitFor();
        await picture(page, name, "estoque-saldos");

        await row
          .getByRole("button", { name: `Ajustar estoque de ${product.sku}` })
          .click();
        await dialog
          .getByRole("combobox", { name: "Tipo de ajuste" })
          .selectOption({ label: "Saída por perda" });
        await dialog.getByRole("textbox", { name: "Quantidade" }).fill("6");
        await dialog.getByRole("textbox", { name: "Motivo" }).fill("Quebra");
        await dialog.getByRole("button", { name: "Ajustar estoque" }).click();
        await dialog.getByText("Só há 5 unidades disponíveis.").waitFor();
        await dialog.getByRole("textbox", { name: "Quantidade" }).fill("2");
        await dialog.getByRole("button", { name: "Ajustar estoque" }).click();
        await dialog.waitFor({ state: "hidden" });

        await row
          .getByRole("link", { name: `Histórico de ${product.sku}` })
          .click();
        const history = page.getByRole("table", { name: "Movimentações" });
        await history.getByText("Quebra").waitFor();
        const lines = await history.getByRole("row").allInnerTexts();
        const { name: person } = await accountOf("Estoquista");
        assert.equal(lines.length, 3);
        assert.match(lines[1], /Ajuste: Saída por perda[\s\S]*−2[\s\S]*3/);
        assert.match(lines[2], /Ajuste: Entrada[\s\S]*\+5[\s\S]*5/);
        assert.ok(lines.slice(1).every((line) => line.includes(person)));
        await picture(page, name, "estoque-movimentacoes");

        // The product was used, and says so to who could delete it.
        assert.equal((await productNow(product.id)).inUse, true);
      } finally {
        await browser.close();
      }
    });

    it("mostram a cada perfil o que é dele, também no celular", async () => {
      const product = await productInStock("Jarra", 2);
      await adjust(product.id, "ENTRY", "IN", 3);
      const browser = await BROWSERS[name].launch();
      try {
        const phone = await browser.newPage({
          viewport: { width: 390, height: 844 },
        });
        await signIn(phone, "Atendente");
        await phone.goto(`${APP_URL}/app/estoque?busca=${product.sku}`);
        const cards = phone.getByRole("list", { name: "Saldos" });
        await cards.getByText(product.sku, { exact: true }).waitFor();
        assert.equal(
          await phone.getByRole("button", { name: /^Ajustar/ }).count(),
          0,
        );
        assert.equal(
          await phone.evaluate("document.documentElement.scrollWidth"),
          390,
        );
        await picture(phone, name, "estoque-celular");
        await phone.close();

        const page = await browser.newPage();
        await signIn(page, "Financeiro");
        await page.goto(`${APP_URL}/app/produtos?busca=${product.sku}`);
        await page
          .getByRole("row", { name: product.sku })
          .getByRole("cell", { name: "3", exact: true })
          .waitFor();
        await page.goto(`${APP_URL}/app/estoque`);
        await page.getByText("Seu perfil não tem acesso a esta área").waitFor();
      } finally {
        await browser.close();
      }
    });
  });
}
