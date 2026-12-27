/*
 * Products and customers from end to end: the screens in Chromium, Firefox
 * and WebKit, over the API of the masterdata service and its PostgreSQL,
 * entering through the Keycloak of the stack with the accounts of each
 * profile. Nothing here is simulated, except the clipboard where a test
 * cannot read it; the stack runs apart, as the README tells:
 *
 *   E2E_APP_URL=http://localhost:5173 E2E_API_URL=http://127.0.0.1:8081 npm run e2e
 *
 * E2E_BROWSERS picks the browsers (all three by default) and
 * E2E_SCREENSHOTS, a folder, keeps a picture of each step. With
 * E2E_DB_CONTAINER, the name of the container of the PostgreSQL, a test marks
 * records as used, as orders and stock will once they exist (RN17), and reads
 * the history of deletions, which no route shows. Every run makes
 * records of its own, with SKUs and documents no other run has: it needs a
 * database of its own, never one with data that matters.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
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

import { APP_URL, apiAs, signIn, type Api } from "./auth.ts";

const SCREENSHOTS = process.env.E2E_SCREENSHOTS;
const BROWSERS: Record<string, BrowserType> = { chromium, firefox, webkit };
const CHOSEN = (process.env.E2E_BROWSERS ?? "chromium,firefox,webkit").split(
  ",",
);

const DB_CONTAINER = process.env.E2E_DB_CONTAINER;

/** A part of every SKU and name of this run, so runs never meet. */
const RUN = Date.now().toString(36).toUpperCase().slice(-6);

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

// ---------------------------------------------------------------------------
// Documents with valid check digits, made for this run (fictitious data).

function checkDigit(characters: string, weights: readonly number[]): number {
  const sum = weights.reduce(
    (total, weight, index) =>
      total + (characters.charCodeAt(index) - 48) * weight,
    0,
  );
  const remainder = sum % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}

function randomDigits(length: number): string {
  let digits = "";
  while (digits.length < length) {
    digits += String(Math.floor(Math.random() * 10));
  }
  return /^(\d)\1+$/.test(digits) ? randomDigits(length) : digits;
}

function newCpf(): string {
  const base = randomDigits(9);
  const first = checkDigit(base, [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = checkDigit(
    `${base}${first}`,
    [11, 10, 9, 8, 7, 6, 5, 4, 3, 2],
  );
  return `${base}${first}${second}`;
}

/** An alphanumeric CNPJ: letters among the first twelve characters. */
function newAlphanumericCnpj(): string {
  const base = `${randomDigits(2)}AB${randomDigits(4)}C${randomDigits(3)}`;
  const first = checkDigit(base, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = checkDigit(
    `${base}${first}`,
    [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  );
  return `${base}${first}${second}`;
}

function maskCpf(cpf: string): string {
  return `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`;
}

function maskCnpj(cnpj: string): string {
  return `${cnpj.slice(0, 2)}.${cnpj.slice(2, 5)}.${cnpj.slice(5, 8)}/${cnpj.slice(8, 12)}-${cnpj.slice(12)}`;
}

// ---------------------------------------------------------------------------
// Steps the tests share.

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

/**
 * Lets the test read what the page copies. Only Chromium shows its clipboard
 * to a test, when asked. In the other two a stand-in keeps the text: they
 * copy for real, but hide it, and WebKit for Windows may have no clipboard.
 */
async function openClipboard(page: Page, browser: string) {
  if (browser === "chromium") {
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);
    return;
  }

  await page.addInitScript({
    content: `{
      let text = "";
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (copied) => { text = copied; },
          readText: async () => text,
        },
      });
    }`,
  });
}

/** Waits for the accessible description of a field to hold the text. */
async function expectFieldMessage(
  page: Page,
  role: "textbox" | "combobox",
  name: string,
  text: string,
) {
  const field = page.getByRole(role, { name, exact: true });
  const deadline = Date.now() + 10_000;
  let description = "";
  while (Date.now() < deadline) {
    const ids = (await field.getAttribute("aria-describedby")) ?? "";
    const parts = await Promise.all(
      ids
        .split(" ")
        .filter((id) => id !== "")
        .map((id) => page.locator(`[id="${id}"]`).textContent()),
    );
    description = parts.join(" ");
    if (description.includes(text)) return;
    await page.waitForTimeout(100);
  }
  assert.fail(`${name} says "${description}", not "${text}"`);
}

function textbox(page: Page, name: string) {
  return page.getByRole("textbox", { name, exact: true });
}

/** Runs SQL in the database of the masterdata service, and answers the text. */
async function sql(statement: string): Promise<string> {
  const { stdout } = await promisify(execFile)("docker", [
    ...["exec", DB_CONTAINER as string],
    ...["psql", "-U", "masterdata", "-d", "masterdata"],
    ...["-v", "ON_ERROR_STOP=1", "-qtA", "-c", statement],
  ]);
  return stdout.trim();
}

async function readProduct(api: Api, id: string) {
  const answer = await api.get(`/products/${id}`);
  assert.equal(answer.status(), 200);
  return answer.json();
}

// ---------------------------------------------------------------------------

for (const browserName of CHOSEN) {
  const type = BROWSERS[browserName];
  if (!type) {
    throw new Error(`E2E_BROWSERS has an unknown browser: ${browserName}`);
  }
  const tag = `${RUN}${browserName.slice(0, 1).toUpperCase()}`;

  describe(`Pedimova em ${browserName}`, () => {
    let browser: Browser;
    let api: Api;

    before(async () => {
      browser = await type.launch();
      api = apiAs("Administrador");
    });

    after(async () => {
      await api?.dispose();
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

    it("cadastra, encontra, altera, desativa e reativa um produto", async () => {
      const page = await newPage();
      const sku = `E2E-${tag}-1`;
      await signIn(page, "Administrador");

      await page.goto(`${APP_URL}/app/produtos/novo`);
      await textbox(page, "SKU").fill(sku.toLowerCase());
      await textbox(page, "Nome").fill(`Caderno universitário ${tag}`);
      await page.getByRole("combobox", { name: "Categoria" }).selectOption({
        label: "Escritório",
      });
      await textbox(page, "Preço").fill("2590");
      await textbox(page, "Estoque mínimo").fill("12");
      await picture(page, browserName, "produto-novo");
      await page.getByRole("button", { name: "Salvar produto" }).click();

      await page.getByText(`Produto ${sku} cadastrado.`).waitFor();
      await page.waitForURL(new RegExp(`/app/produtos/${UUID}$`));
      const id = page.url().split("/").at(-1) as string;

      // What the API keeps is what the form showed.
      const saved = await readProduct(api, id);
      assert.equal(saved.sku, sku);
      assert.equal(saved.priceCents, 2590);
      assert.equal(saved.minimumStock, 12);
      assert.equal(saved.version, 0);

      // The record survives a new page.
      await page.reload();
      assert.equal(await textbox(page, "Preço").inputValue(), "R$ 25,90");
      await textbox(page, "Nome").fill(
        `Caderno universitário 200 folhas ${tag}`,
      );
      await page.getByRole("button", { name: "Salvar produto" }).click();
      await page.getByText(`Produto ${sku} salvo.`).waitFor();
      assert.equal((await readProduct(api, id)).version, 1);

      await page.goto(`${APP_URL}/app/produtos`);
      await page
        .getByRole("searchbox", { name: "Buscar produto" })
        .fill(sku.toLowerCase());
      await page.waitForURL(/busca=/);
      const row = page
        .getByRole("table", { name: "Produtos" })
        .getByRole("row", { name: new RegExp(sku) });
      await row.waitFor();
      await picture(page, browserName, "produto-busca");
      await row.getByRole("link").click();
      await page.waitForURL(new RegExp(`/app/produtos/${id}$`));

      await page.getByRole("button", { name: "Desativar produto" }).click();
      const dialog = page.getByRole("dialog", {
        name: `Desativar o produto ${sku}?`,
      });
      await dialog.waitFor();
      await picture(page, browserName, "produto-desativar");
      await dialog.getByRole("button", { name: "Desativar produto" }).click();
      await page.getByText("Produto desativado.").waitFor();
      await page.getByRole("button", { name: "Ativar produto" }).waitFor();
      assert.equal((await readProduct(api, id)).active, false);

      await page.reload();
      await page.getByRole("button", { name: "Ativar produto" }).click();
      await page.getByText("Produto ativado.").waitFor();
      assert.equal((await readProduct(api, id)).active, true);
      await page.context().close();
    });

    it("aponta um SKU que outro produto já tem, e os campos fora da regra", async () => {
      const page = await newPage();
      const sku = `E2E-${tag}-2`;
      const created = await api.post("/products", {
        data: {
          sku,
          name: `Pasta sanfonada ${tag}`,
          description: "",
          category: "OFFICE",
          priceCents: 1990,
          minimumStock: 5,
        },
      });
      assert.equal(created.status(), 201);
      await signIn(page, "Administrador");

      await page.goto(`${APP_URL}/app/produtos/novo`);
      await page.getByRole("button", { name: "Salvar produto" }).click();
      await expectFieldMessage(page, "textbox", "SKU", "Informe o SKU.");
      await textbox(page, "SKU").fill(sku);
      await textbox(page, "Nome").fill("Outra pasta");
      await page.getByRole("combobox", { name: "Categoria" }).selectOption({
        label: "Escritório",
      });
      await page.getByRole("button", { name: "Salvar produto" }).click();

      await expectFieldMessage(
        page,
        "textbox",
        "SKU",
        "Já existe um produto com este SKU.",
      );
      await picture(page, browserName, "produto-sku-repetido");
      await page.context().close();
    });

    it("mostra a versão atual quando outra aba salvou antes, sem sobrescrever", async () => {
      const created = await api.post("/products", {
        data: {
          sku: `E2E-${tag}-3`,
          name: `Garrafa térmica ${tag}`,
          description: "",
          category: "KITCHEN",
          priceCents: 8990,
          minimumStock: 5,
        },
      });
      const { id } = await created.json();
      const first = await newPage();
      await signIn(first, "Administrador");
      const second = await first.context().newPage();

      await first.goto(`${APP_URL}/app/produtos/${id}`);
      await second.goto(`${APP_URL}/app/produtos/${id}`);
      await textbox(first, "Preço").waitFor();
      await textbox(second, "Preço").waitFor();

      await textbox(first, "Preço").fill("9490");
      await first.getByRole("button", { name: "Salvar produto" }).click();
      await first.getByText(/Produto .* salvo\./).waitFor();

      await textbox(second, "Nome").fill(`Garrafa térmica inox ${tag}`);
      await second.getByRole("button", { name: "Salvar produto" }).click();
      const alert = second.getByRole("alert").filter({
        hasText: "Este produto mudou depois que você o abriu",
      });
      await alert.waitFor();
      assert.match(await alert.innerText(), /Mudaram: Preço\./);
      await picture(second, browserName, "produto-conflito");
      // Nothing was saved over the other change.
      assert.equal((await readProduct(api, id)).name, `Garrafa térmica ${tag}`);

      await second
        .getByRole("button", { name: "Manter minhas alterações" })
        .click();
      assert.equal(await textbox(second, "Preço").inputValue(), "R$ 94,90");
      await second.getByRole("button", { name: "Salvar produto" }).click();
      await second.getByText(/Produto .* salvo\./).waitFor();

      const saved = await readProduct(api, id);
      assert.equal(saved.name, `Garrafa térmica inox ${tag}`);
      assert.equal(saved.priceCents, 9490);
      assert.equal(saved.version, 2);
      await first.context().close();
    });

    it("filtra, ordena e pagina os produtos na API", async () => {
      const prefix = `PG${tag}`;
      for (let n = 1; n <= 21; n++) {
        const answer = await api.post("/products", {
          data: {
            sku: `${prefix}-${String(n).padStart(2, "0")}`,
            name: `Esponja ${prefix} ${n}`,
            description: "",
            category: n % 2 === 0 ? "CLEANING" : "KITCHEN",
            priceCents: 100 * n,
            minimumStock: 0,
          },
        });
        assert.equal(answer.status(), 201);
      }
      const page = await newPage();
      await signIn(page, "Estoquista");

      await page.goto(`${APP_URL}/app/produtos?busca=${prefix}`);
      await page.getByText("Mostrando 1–20 de 21 produtos").waitFor();
      await page.getByRole("button", { name: /próxima/i }).click();
      await page.getByText("Mostrando 21–21 de 21 produtos").waitFor();
      await picture(page, browserName, "produtos-pagina-2");

      await page
        .getByRole("combobox", { name: "Categoria" })
        .selectOption({ label: "Limpeza" });
      await page.getByText("Mostrando 1–10 de 10 produtos").waitFor();
      await page.getByRole("button", { name: "Preço" }).click();
      await page.getByRole("button", { name: "Preço" }).click();
      await page.waitForURL(/sentido=desc/);
      const firstRow = page
        .getByRole("table", { name: "Produtos" })
        .getByRole("row")
        .nth(1);
      await firstRow.filter({ hasText: `${prefix}-20` }).waitFor();
      assert.match(page.url(), /categoria=CLEANING/);
      // Who only views products has no form.
      assert.equal(
        await page.getByRole("link", { name: "Novo produto" }).count(),
        0,
      );
      await page.context().close();
    });

    it("cadastra uma pessoa física e uma jurídica, e aponta o documento repetido", async () => {
      const page = await newPage();
      const cpf = newCpf();
      const cnpj = newAlphanumericCnpj();
      await signIn(page, "Atendente");

      await page.goto(`${APP_URL}/app/clientes/novo`);
      await textbox(page, "Nome").fill(`Pessoa de teste ${tag}`);
      await textbox(page, "CPF").fill(
        cpf.slice(0, 10) + ((Number(cpf[10]) + 1) % 10),
      );
      await textbox(page, "E-mail").click();
      await expectFieldMessage(
        page,
        "textbox",
        "CPF",
        "CPF inválido. Confira os 11 dígitos.",
      );
      await textbox(page, "CPF").fill(cpf);
      assert.equal(await textbox(page, "CPF").inputValue(), maskCpf(cpf));
      await textbox(page, "E-mail").fill(
        `pessoa.${tag.toLowerCase()}@exemplo.com.br`,
      );
      await textbox(page, "Telefone").fill("31987654321");
      await textbox(page, "CEP").fill("30140071");
      await textbox(page, "Rua").fill("Rua dos Exemplos");
      await textbox(page, "Número").fill("120");
      await textbox(page, "Bairro").fill("Centro");
      await textbox(page, "Cidade").fill("Belo Horizonte");
      await page.getByRole("combobox", { name: "UF" }).selectOption("MG");
      await picture(page, browserName, "cliente-novo");
      await page.getByRole("button", { name: "Salvar cliente" }).click();
      await page
        .getByText(`Cliente Pessoa de teste ${tag} cadastrado.`)
        .waitFor();
      await page.waitForURL(new RegExp(`/app/clientes/${UUID}$`));
      const personId = page.url().split("/").at(-1) as string;
      const person = await (await api.get(`/customers/${personId}`)).json();
      assert.equal(person.document, cpf);
      assert.equal(person.phone, "31987654321");
      assert.equal(person.address.postalCode, "30140071");
      assert.equal(person.address.complement, null);
      // The Atendente edits the customer, but does not change its situation.
      await page.getByRole("button", { name: "Salvar cliente" }).waitFor();
      assert.equal(
        await page
          .getByRole("button", { name: /^(Ativar|Desativar) cliente$/ })
          .count(),
        0,
      );

      // The same CPF again.
      await page.goto(`${APP_URL}/app/clientes/novo`);
      await textbox(page, "Nome").fill("Outra pessoa");
      await textbox(page, "CPF").fill(cpf);
      await textbox(page, "E-mail").fill("outra@exemplo.com.br");
      await textbox(page, "Telefone").fill("3133334444");
      await textbox(page, "CEP").fill("30140071");
      await textbox(page, "Rua").fill("Rua dos Exemplos");
      await textbox(page, "Número").fill("S/N");
      await textbox(page, "Bairro").fill("Centro");
      await textbox(page, "Cidade").fill("Belo Horizonte");
      await page.getByRole("combobox", { name: "UF" }).selectOption("MG");
      await page.getByRole("button", { name: "Salvar cliente" }).click();
      await expectFieldMessage(
        page,
        "textbox",
        "CPF",
        "Já existe um cliente com este CPF.",
      );
      await picture(page, browserName, "cliente-cpf-repetido");

      // A company, with an alphanumeric CNPJ typed in small letters.
      await page
        .getByRole("combobox", { name: "Tipo de cliente" })
        .selectOption({ label: "Pessoa jurídica" });
      await textbox(page, "Razão social").fill(`Papelaria Modelo ${tag} Ltda`);
      await textbox(page, "CNPJ").fill(cnpj.toLowerCase());
      assert.equal(await textbox(page, "CNPJ").inputValue(), maskCnpj(cnpj));
      await page.getByRole("button", { name: "Salvar cliente" }).click();
      await page
        .getByText(`Cliente Papelaria Modelo ${tag} Ltda cadastrado.`)
        .waitFor();

      // Found by the document with its punctuation, and by the name.
      await page.goto(`${APP_URL}/app/clientes`);
      await page
        .getByRole("searchbox", { name: "Buscar cliente" })
        .fill(maskCpf(cpf));
      await page
        .getByRole("table", { name: "Clientes" })
        .getByRole("row", { name: new RegExp(`Pessoa de teste ${tag}`) })
        .waitFor();
      await picture(page, browserName, "cliente-busca-cpf");
      await page.context().close();
    });

    it("desativa e reativa um cliente, que o Financeiro só vê", async () => {
      async function createCustomer(name: string) {
        const answer = await api.post("/customers", {
          data: {
            kind: "PERSON",
            name,
            document: newCpf(),
            email: `situacao.${tag.toLowerCase()}@exemplo.com.br`,
            phone: "31987654321",
            address: {
              postalCode: "30140071",
              street: "Rua dos Exemplos",
              number: "10",
              complement: null,
              district: "Centro",
              city: "Belo Horizonte",
              state: "MG",
            },
          },
        });
        assert.equal(answer.status(), 201);
        return ((await answer.json()) as { id: string }).id;
      }
      const id = await createCustomer(`Cliente situação ${tag}`);
      // Found by the search, but active: the filter leaves it out.
      await createCustomer(`Cliente situação ${tag} ativo`);
      // Inactive, but another name: the search leaves it out.
      const other = await createCustomer(`Outro cliente inativo ${tag}`);
      assert.equal(
        (await api.delete(`/customers/${other}/active`)).status(),
        204,
      );
      const page = await newPage();
      await signIn(page, "Administrador");

      await page.goto(`${APP_URL}/app/clientes/${id}`);
      await page.getByRole("button", { name: "Desativar cliente" }).click();
      const dialog = page.getByRole("dialog", {
        name: `Desativar o cliente Cliente situação ${tag}?`,
      });
      await dialog.getByRole("button", { name: "Desativar cliente" }).click();
      await page.getByText("Cliente desativado.").waitFor();

      const search = encodeURIComponent(`situação ${tag}`);
      await page.goto(
        `${APP_URL}/app/clientes?situacao=inativo&busca=${search}`,
      );
      const table = page.getByRole("table", { name: "Clientes" });
      await table
        .getByRole("row", {
          name: new RegExp(`Cliente situação ${tag} .*Inativo`),
        })
        .waitFor();
      assert.equal(
        await table
          .getByRole("row", {
            name: new RegExp(`Cliente situação ${tag} ativo`),
          })
          .count(),
        0,
      );
      assert.equal(
        await table
          .getByRole("row", {
            name: new RegExp(`Outro cliente inativo ${tag}`),
          })
          .count(),
        0,
      );
      assert.equal(await table.getByRole("row").count(), 2);
      await picture(page, browserName, "clientes-inativos");
      await page.goto(`${APP_URL}/app/clientes/${id}`);
      await page.getByRole("button", { name: "Ativar cliente" }).click();
      await page.getByText("Cliente ativado.").waitFor();
      await page.context().close();

      const viewer = await newPage();
      await signIn(viewer, "Financeiro");
      await viewer.goto(`${APP_URL}/app/clientes/${id}`);
      await viewer
        .getByRole("heading", { name: `Cliente situação ${tag}` })
        .waitFor();
      assert.equal(await viewer.getByRole("textbox").count(), 0);
      await viewer.goto(`${APP_URL}/app/clientes/novo`);
      await viewer.getByText("Seu perfil não tem acesso a esta área").waitFor();
      await viewer.context().close();
    });

    it("traz as outras ações num menu ao lado da situação, só para quem a muda", async () => {
      const sku = `E2E-${tag}-7`;
      const created = await api.post("/products", {
        data: {
          sku,
          name: `Jarra de vidro ${tag}`,
          description: "",
          category: "KITCHEN",
          priceCents: 3990,
          minimumStock: 3,
        },
      });
      assert.equal(created.status(), 201);
      const { id } = await created.json();
      const page = await newPage();
      await openClipboard(page, browserName);
      const copied = () => page.evaluate("navigator.clipboard.readText()");
      await signIn(page, "Administrador");
      await page.goto(`${APP_URL}/app/produtos/${id}`);
      const more = page.getByRole("button", { name: "Mais ações do produto" });
      const menu = page.getByRole("menu");
      const option = (name: string) => menu.getByRole("menuitem", { name });
      await more.click();
      await menu.waitFor();
      assert.deepEqual(await menu.getByRole("menuitem").allTextContents(), [
        "Copiar SKU",
        "Copiar link do produto",
        "Excluir definitivamente",
      ]);
      await picture(page, browserName, "menu-de-acoes");
      await option("Copiar SKU").click();
      await page.getByText("SKU copiado.").waitFor();
      assert.equal(await copied(), sku);
      assert.equal(await menu.count(), 0);

      // By the keyboard, from the button to the action and back to it.
      await more.focus();
      await page.keyboard.press("ArrowUp");
      await option("Copiar link do produto").waitFor();
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("Enter");
      await page.getByText("Link copiado.").waitFor();
      assert.equal(await copied(), `${APP_URL}/app/produtos/${id}`);
      assert.equal(
        await page.evaluate(
          "document.activeElement?.getAttribute('aria-label')",
        ),
        "Mais ações do produto",
      );
      await page.keyboard.press("ArrowDown");
      await menu.waitFor();
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "detached" });

      // The main action is still there, and nothing was changed.
      await page.getByRole("button", { name: "Desativar produto" }).waitFor();
      assert.equal((await readProduct(api, id)).active, true);
      await page.context().close();

      // The Atendente sees the product and edits customers, without the menu.
      const viewer = await newPage();
      await signIn(viewer, "Atendente");
      await viewer.goto(`${APP_URL}/app/produtos/${id}`);
      await viewer
        .getByRole("heading", { name: `Jarra de vidro ${tag}` })
        .waitFor();
      assert.equal(
        await viewer.getByRole("button", { name: /^Mais ações/ }).count(),
        0,
      );
      await viewer.goto(`${APP_URL}/app/clientes`);
      await viewer
        .getByRole("table", { name: "Clientes" })
        .getByRole("link")
        .first()
        .click();
      await viewer.getByRole("button", { name: "Salvar cliente" }).waitFor();
      assert.equal(
        await viewer.getByRole("button", { name: /^Mais ações/ }).count(),
        0,
      );
      await viewer.context().close();
    });

    it("exclui um produto nunca usado e volta para a lista como estava", async () => {
      const sku = `E2E-${tag}-8`;
      const data = {
        sku,
        name: `Cadastro por engano ${tag}`,
        description: "",
        category: "KITCHEN",
        priceCents: 990,
        minimumStock: 0,
      };
      const created = await api.post("/products", { data });
      assert.equal(created.status(), 201);
      const { id, inUse } = await created.json();
      assert.equal(inUse, false);
      const page = await newPage();
      await signIn(page, "Administrador");
      const search = `?busca=${sku.toLowerCase()}`;
      const nothingFound = page.getByText(
        "Mude a busca, a categoria ou a situação escolhida.",
      );
      await page.goto(`${APP_URL}/app/produtos${search}`);
      await page
        .getByRole("table", { name: "Produtos" })
        .getByRole("link", { name: new RegExp(tag) })
        .click();

      const more = page.getByRole("button", { name: "Mais ações do produto" });
      const dialog = page.getByRole("dialog");
      const code = dialog.getByRole("textbox");
      const confirm = dialog.getByRole("button", {
        name: "Excluir definitivamente",
      });
      await more.click();
      await page
        .getByRole("menuitem", { name: "Excluir definitivamente" })
        .click();
      await dialog
        .getByRole("heading", {
          name: `Excluir definitivamente o produto ${sku}?`,
        })
        .waitFor();
      // The SKU of another product, and Enter: the window waits.
      await code.fill(`E2E-${tag}-7`);
      assert.equal(await confirm.isDisabled(), true);
      await page.keyboard.press("Enter");
      assert.equal(await dialog.isVisible(), true);
      assert.equal((await readProduct(api, id)).version, 0);
      await code.fill(sku.toLowerCase());
      await picture(page, browserName, "produto-excluir");
      await confirm.click();

      await page.getByText(`Produto ${sku} excluído.`).waitFor();
      await page.waitForURL(`${APP_URL}/app/produtos${search}`);
      await nothingFound.waitFor();
      await picture(page, browserName, "produto-excluido");
      assert.equal((await api.get(`/products/${id}`)).status(), 404);
      // Back does not open what is gone: the list took its place.
      await page.goBack();
      await nothingFound.waitFor();
      assert.ok(page.url().endsWith(`/app/produtos${search}`), page.url());

      // The SKU is free again, for another record.
      const again = await api.post("/products", { data });
      assert.equal(again.status(), 201);
      assert.notEqual((await again.json()).id, id);
      await page.context().close();
    });

    it("exclui um cliente só pelo Administrador e com o CPF certo", async () => {
      const document = newCpf();
      const name = `Cliente por engano ${tag}`;
      const created = await api.post("/customers", {
        data: {
          kind: "PERSON",
          name,
          document,
          email: `engano.${tag.toLowerCase()}@exemplo.com.br`,
          phone: "31987654321",
          address: {
            postalCode: "30140071",
            street: "Rua dos Exemplos",
            number: "10",
            complement: null,
            district: "Centro",
            city: "Belo Horizonte",
            state: "MG",
          },
        },
      });
      assert.equal(created.status(), 201);
      const { id } = await created.json();
      const path = `/customers/${id}`;
      const deletion = (confirmation: string, version = 0) => ({
        headers: {
          "If-Match": `"${version}"`,
          "Deletion-Confirmation": confirmation,
        },
      });

      // The Atendente edits the customer, and neither the screen nor the API
      // lets them delete it.
      const attendant = apiAs("Atendente");
      assert.equal(
        (await attendant.delete(path, deletion(document))).status(),
        403,
      );
      await attendant.dispose();
      const viewer = await newPage();
      await signIn(viewer, "Atendente");
      await viewer.goto(`${APP_URL}/app/clientes/${id}`);
      await viewer.getByRole("button", { name: "Salvar cliente" }).waitFor();
      assert.equal(await viewer.getByText(/exclu/i).count(), 0);
      await viewer.context().close();

      // The API checks the confirmation by itself, and does not teach it.
      const wrong = await api.delete(path, deletion(newCpf()));
      assert.equal(wrong.status(), 422);
      assert.doesNotMatch(await wrong.text(), new RegExp(document));
      assert.equal(
        (await api.delete(path, { headers: { "If-Match": '"0"' } })).status(),
        400,
      );
      assert.equal(
        (await api.delete(path, deletion(document, 9))).status(),
        412,
      );
      assert.equal((await api.get(path)).status(), 200);

      const page = await newPage();
      await signIn(page, "Administrador");
      await page.goto(`${APP_URL}/app/clientes/${id}`);
      await page.getByRole("button", { name: "Mais ações do cliente" }).click();
      await page
        .getByRole("menuitem", { name: "Excluir definitivamente" })
        .click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("textbox").fill(maskCpf(document));
      await picture(page, browserName, "cliente-excluir");
      await page.keyboard.press("Enter");

      await page.getByText(`Cliente ${name} excluído.`).waitFor();
      await page.waitForURL(`${APP_URL}/app/clientes`);
      assert.equal((await api.get(path)).status(), 404);
      await page.context().close();
    });

    it("não exclui o que outra pessoa mudou com a janela aberta", async () => {
      const sku = `E2E-${tag}-9`;
      const data = {
        sku,
        name: `Bandeja ${tag}`,
        description: "",
        category: "KITCHEN",
        priceCents: 2990,
        minimumStock: 0,
      };
      const created = await api.post("/products", { data });
      assert.equal(created.status(), 201);
      const { id } = await created.json();
      const page = await newPage();
      await signIn(page, "Administrador");
      await page.goto(`${APP_URL}/app/produtos/${id}`);
      await page.getByRole("button", { name: "Mais ações do produto" }).click();
      await page
        .getByRole("menuitem", { name: "Excluir definitivamente" })
        .click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("textbox").fill(sku);

      const changed = await api.put(`/products/${id}`, {
        headers: { "If-Match": '"0"' },
        data: { ...data, name: `Bandeja grande ${tag}` },
      });
      assert.equal(changed.status(), 200);
      await page.keyboard.press("Enter");

      await page
        .getByRole("alert")
        .filter({
          hasText:
            "Este produto mudou depois que você o abriu, e nada foi excluído.",
        })
        .waitFor();
      await page
        .getByRole("heading", { name: `Bandeja grande ${tag}` })
        .waitFor();
      assert.equal(await dialog.count(), 0);
      assert.equal((await readProduct(api, id)).version, 1);
      await page.context().close();
    });

    it(
      "não exclui o que já foi usado, e registra o que excluiu",
      { skip: DB_CONTAINER ? false : "needs E2E_DB_CONTAINER" },
      async () => {
        const create = async (number: number) => {
          const created = await api.post("/products", {
            data: {
              sku: `E2E-${tag}-${number}`,
              name: `Copo medidor ${number} ${tag}`,
              description: "",
              category: "KITCHEN",
              priceCents: 1290,
              minimumStock: 0,
            },
          });
          assert.equal(created.status(), 201);
          return ((await created.json()) as { id: string }).id;
        };
        const [used, neverUsed] = [await create(10), await create(11)];
        const deletion = (number: number, version: number) => ({
          headers: {
            "If-Match": `"${version}"`,
            "Deletion-Confirmation": `E2E-${tag}-${number}`,
          },
        });
        // Opened before the first use: the screen still offers the deletion.
        const page = await newPage();
        await signIn(page, "Administrador");
        await page.goto(`${APP_URL}/app/produtos/${used}`);
        await page
          .getByRole("button", { name: "Mais ações do produto" })
          .click();
        await page
          .getByRole("menuitem", { name: "Excluir definitivamente" })
          .click();
        const dialog = page.getByRole("dialog");
        await dialog.getByRole("textbox").fill(`E2E-${tag}-10`);

        await sql(
          `UPDATE product SET in_use_since = now(), version = version + 1 WHERE id = '${used}'`,
        );
        await page.keyboard.press("Enter");

        await page
          .getByRole("alert")
          .filter({
            hasText:
              "Este produto já foi usado em pedidos ou no estoque e não pode ser excluído.",
          })
          .waitFor();
        await page
          .getByText(
            "Já foi usado em pedidos ou no estoque: pode ser desativado, mas não excluído.",
          )
          .waitFor();
        assert.equal(await dialog.count(), 0);
        await picture(page, browserName, "produto-em-uso");
        await page
          .getByRole("button", { name: "Mais ações do produto" })
          .click();
        const menu = page.getByRole("menu");
        await menu.waitFor();
        assert.deepEqual(await menu.getByRole("menuitem").allTextContents(), [
          "Copiar SKU",
          "Copiar link do produto",
        ]);
        await page.context().close();

        // The API refuses it whatever the version, and so does the database.
        const refused = await api.delete(`/products/${used}`, deletion(10, 1));
        assert.equal(refused.status(), 409);
        assert.equal(
          (await refused.json()).type,
          "urn:pedimova:problem:record-in-use",
        );
        await assert.rejects(
          sql(`DELETE FROM product WHERE id = '${used}'`),
          /a product in use cannot be deleted/,
        );
        assert.equal((await readProduct(api, used)).inUse, true);

        // What goes away leaves who and when, once.
        assert.equal(
          (
            await api.delete(`/products/${neverUsed}`, deletion(11, 0))
          ).status(),
          204,
        );
        assert.equal(
          await sql(
            `SELECT kind, sku, account_id IS NOT NULL, account_name IS NOT NULL
             FROM deletion_record WHERE record_id IN ('${used}', '${neverUsed}')`,
          ),
          `PRODUCT|E2E-${tag}-11|t|t`,
        );
      },
    );

    it("volta para a lista com os filtros, mesmo depois de recarregar", async () => {
      const sku = `E2E-${tag}-4`;
      const created = await api.post("/products", {
        data: {
          sku,
          name: `Bandeja ${tag}`,
          description: "",
          category: "KITCHEN",
          priceCents: 4590,
          minimumStock: 2,
        },
      });
      assert.equal(created.status(), 201);
      const { id } = await created.json();
      const page = await newPage();
      await signIn(page, "Administrador");
      const list = `${APP_URL}/app/produtos?busca=${sku}&categoria=KITCHEN&situacao=ativo`;

      await page.goto(list);
      await page
        .getByRole("table", { name: "Produtos" })
        .getByRole("link", { name: sku })
        .click();
      await page.waitForURL(new RegExp(`/app/produtos/${id}$`));
      await page.reload();
      await page.getByRole("link", { name: "Voltar para produtos" }).click();
      await page.waitForURL(list);
      await page.getByText("Mostrando 1–1 de 1 produto").waitFor();

      // A new product, saved, keeps the same way back.
      await page.getByRole("link", { name: "Novo produto" }).click();
      await textbox(page, "SKU").fill(`E2E-${tag}-5`);
      await textbox(page, "Nome").fill(`Bandeja grande ${tag}`);
      await page.getByRole("combobox", { name: "Categoria" }).selectOption({
        label: "Cozinha",
      });
      await textbox(page, "Preço").fill("6590");
      await textbox(page, "Estoque mínimo").fill("1");
      await page.getByRole("button", { name: "Salvar produto" }).click();
      await page.waitForURL(new RegExp(`/app/produtos/${UUID}$`));
      await page.getByRole("link", { name: "Voltar para produtos" }).click();
      await page.waitForURL(list);
      await page.context().close();
    });

    it("pergunta antes de sair de um cadastro com alterações não salvas", async () => {
      const name = `Copo de vidro ${tag}`;
      const created = await api.post("/products", {
        data: {
          sku: `E2E-${tag}-6`,
          name,
          description: "",
          category: "KITCHEN",
          priceCents: 1290,
          minimumStock: 0,
        },
      });
      const { id } = await created.json();
      const page = await newPage();
      await signIn(page, "Administrador");
      await page.goto(`${APP_URL}/app/produtos`);
      await page.goto(`${APP_URL}/app/produtos/${id}`);
      const question = page.getByRole("dialog", {
        name: "Sair sem salvar as alterações?",
      });
      const menu = page.getByRole("navigation", { name: "Menu principal" });
      await textbox(page, "Nome").fill(`${name} mudado`);

      // By the menu: the person stays, with everything typed.
      await menu.getByRole("link", { name: "Clientes" }).click();
      await question.waitFor();
      await picture(page, browserName, "sair-sem-salvar");
      await question
        .getByRole("button", { name: "Continuar editando" })
        .click();
      await question.waitFor({ state: "hidden" });
      assert.equal(await textbox(page, "Nome").inputValue(), `${name} mudado`);

      // By Sair: the session goes on until the person confirms.
      await page.getByRole("button", { name: "Sair", exact: true }).click();
      await question.waitFor();
      await page.keyboard.press("Escape");
      await question.waitFor({ state: "hidden" });

      // Confirmed: the person goes where they asked, and nothing was saved.
      await menu.getByRole("link", { name: "Clientes" }).click();
      await question.getByRole("button", { name: "Sair sem salvar" }).click();
      await page.waitForURL(/\/app\/clientes$/);
      assert.equal((await readProduct(api, id)).name, name);

      // By Back, from a form reached by the menu.
      await page.getByRole("link", { name: "Novo cliente" }).click();
      await textbox(page, "Nome").fill("Alguém");
      await page.evaluate("history.back()");
      await question.waitFor();
      await page.waitForURL(/\/app\/clientes\/novo$/);
      await question.getByRole("button", { name: "Sair sem salvar" }).click();
      await page.waitForURL(/\/app\/clientes$/);
      await page.context().close();
    });

    it("diz que não carregou quando a API não responde, e tenta de novo", async () => {
      const page = await newPage();
      await signIn(page, "Administrador");
      await page.route("**/api/**", (route) => route.abort());

      await page.goto(`${APP_URL}/app/produtos?situacao=ativo`);
      await page
        .getByText("Não foi possível carregar os produtos agora.")
        .waitFor();
      await picture(page, browserName, "api-indisponivel");

      await page.unroute("**/api/**");
      await page.getByRole("button", { name: "Tentar de novo" }).click();
      await page.getByRole("table", { name: "Produtos" }).waitFor();
      assert.match(page.url(), /situacao=ativo/);
      await page.context().close();
    });

    it("cabe na largura da tela, sem rolagem lateral", async () => {
      for (const width of [1024, 1280, 1440]) {
        const page = await newPage(width);
        await signIn(page, "Administrador");
        for (const list of ["clientes", "produtos"]) {
          await page.goto(`${APP_URL}/app/${list}`);
          await page.getByText(/^Mostrando /).waitFor();
          // A string, since this file has no types of the page (DOM).
          const overflow = await page.evaluate<number>(
            "document.documentElement.scrollWidth - document.documentElement.clientWidth",
          );
          assert.equal(overflow, 0, `${list} em ${width}px rola ${overflow}px`);
          // The main action stays on the screen.
          const action = page.getByRole("link", {
            name: list === "clientes" ? "Novo cliente" : "Novo produto",
          });
          const box = await action.boundingBox();
          assert.ok(box && box.x + box.width <= width, `${list} em ${width}px`);
        }
        await page.context().close();
      }
    });

    it("cabe num celular, da lista ao cadastro, sem rolagem lateral", async () => {
      const page = await newPage(390);
      await signIn(page, "Administrador");
      for (const [path, button] of [
        ["produtos", "Salvar produto"],
        ["clientes", "Salvar cliente"],
      ]) {
        await page.goto(`${APP_URL}/app/${path}`);
        await page.getByText(/^Mostrando /).waitFor();
        const first = page.locator(`main li a[href^="/app/${path}/"]`).first();
        const record = await first.getAttribute("href");
        for (const address of [
          `/app/${path}`,
          `/app/${path}/novo`,
          record ?? "",
        ]) {
          await page.goto(`${APP_URL}${address}`);
          await page
            .getByText(/^Mostrando /)
            .or(page.getByRole("button", { name: button }))
            .waitFor();
          const overflow = await page.evaluate<number>(
            "document.documentElement.scrollWidth - document.documentElement.clientWidth",
          );
          assert.equal(overflow, 0, `${address} rola ${overflow}px`);
        }
      }
      await page.context().close();
    });

    it("abre o menu de ações por inteiro num celular", async () => {
      const page = await newPage(390);
      await signIn(page, "Administrador");
      for (const [path, noun] of [
        ["produtos", "produto"],
        ["clientes", "cliente"],
      ]) {
        await page.goto(`${APP_URL}/app/${path}`);
        await page.locator(`main li a[href^="/app/${path}/"]`).first().click();
        const more = page.getByRole("button", {
          name: `Mais ações do ${noun}`,
        });
        await more.click();
        const menu = page.getByRole("menu");
        await menu.waitFor();
        const [box, button] = [
          await menu.boundingBox(),
          await more.boundingBox(),
        ];
        assert.ok(box && button);
        assert.ok(box.x >= 0 && box.x + box.width <= 390, `${noun}: ${box.x}`);
        assert.ok(box.y >= 0 && box.y + box.height <= 900, `${noun}: ${box.y}`);
        // Beside the button of the situation, in the same line.
        const main = await page
          .getByRole("button", { name: `Desativar ${noun}` })
          .or(page.getByRole("button", { name: `Ativar ${noun}`, exact: true }))
          .boundingBox();
        assert.ok(main);
        assert.ok(button.x - (main.x + main.width) <= 8);
        assert.ok(Math.abs(button.y - main.y) <= 8);
        await picture(page, browserName, `menu-${path}-celular`);
      }
      await page.context().close();
    });

    it("mostra a lista em cartões num celular", async () => {
      const page = await newPage(390);
      await signIn(page, "Atendente");
      await page.goto(`${APP_URL}/app/clientes`);
      await page.getByRole("list", { name: "Clientes" }).waitFor();
      assert.equal(
        await page.getByRole("table", { name: "Clientes" }).isVisible(),
        false,
      );
      await picture(page, browserName, "clientes-celular");
      await page.context().close();
    });
  });
}
