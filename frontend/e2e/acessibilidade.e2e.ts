/*
 * What the screens owe to who does not use a mouse or does not see them
 * (RNF08), on the screens as the stack serves them: each thing to touch is
 * large enough on a phone, the keyboard goes through a page with the focus in
 * sight, and the name of each page is said when it opens.
 *
 *   npm run e2e:acessibilidade
 *
 * E2E_BROWSERS chooses the browsers (all three, if not said). WebKit goes
 * with the Tab key only through what is typed in, as Safari does unless the
 * person asks for more, so there the keyboard is not tried.
 */
// The functions given to evaluate run in the page.
/// <reference lib="dom" />
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import type { Page } from "playwright";

import { APP_URL, signIn } from "./auth.ts";
import {
  BROWSERS,
  CHOSEN,
  admin,
  attendant,
  clerk,
  create,
  created,
  newCustomer,
  productWith,
} from "./orders.ts";

after(() =>
  Promise.all([admin.dispose(), attendant.dispose(), clerk.dispose()]),
);

/** The side of the smallest area to touch, in px; a border may round it. */
const TOUCH = 43.5;

/** What is on the page to touch, smaller than it should be. */
function tooSmall(page: Page): Promise<string[]> {
  return page.evaluate((least) => {
    const size = (length: string) => parseFloat(length) || 0;
    return [
      ...document.querySelectorAll<HTMLElement>(
        "a[href], button, select, input:not([type=hidden]), textarea",
      ),
    ]
      .filter((element) =>
        element.checkVisibility({ visibilityProperty: true }),
      )
      .filter((element) => {
        // A link inside a sentence has the height of its line.
        const text = element.closest("p, dd, li")?.textContent?.trim() ?? "";
        const own = element.textContent?.trim() ?? "";
        return !(element.matches("a") && text.length > own.length + 40);
      })
      .flatMap((element) => {
        const target = element.matches("[type=checkbox], [type=radio]")
          ? (element.closest("label") ?? element)
          : element;
        const box = target.getBoundingClientRect();
        // The area around a text belongs to what is pressed too.
        const around = getComputedStyle(target, "::after");
        const larger = around.position === "absolute";
        const width = Math.max(box.width, larger ? size(around.width) : 0);
        const height = Math.max(box.height, larger ? size(around.height) : 0);
        // What only the keyboard brings into sight is not touched.
        if (box.width < 2 || (width >= least && height >= least)) return [];
        const name = element.getAttribute("aria-label") ?? element.textContent;
        return [`${name?.trim()}: ${Math.round(width)}×${Math.round(height)}`];
      });
  }, TOUCH);
}

/** Goes through the page with a key, and tells where the focus was lost. */
async function lostFocus(page: Page, key: "Tab" | "Shift+Tab") {
  const lost: string[] = [];
  const seen = new Set<string>();
  for (let step = 0; step < 120; step++) {
    await page.keyboard.press(key);
    const stop = await page.evaluate(() => {
      const element = document.activeElement;
      if (element === null || element === document.body) return null;
      const marked = [null, "::after"].some((part) => {
        const style = getComputedStyle(element, part);
        return style.outlineStyle !== "none" && parseFloat(style.outlineWidth);
      });
      const box = element.getBoundingClientRect();
      const inSight = box.bottom > 0 && box.top < window.innerHeight;
      const all = [...document.querySelectorAll("*")];
      return {
        place: all.indexOf(element),
        name: element.getAttribute("aria-label") ?? element.textContent,
        good: Boolean(marked) && inSight,
      };
    });
    if (stop === null || seen.has(String(stop.place))) break;
    seen.add(String(stop.place));
    if (!stop.good) lost.push(`${key} ${stop.name?.trim().slice(0, 40)}`);
  }
  assert.ok(seen.size > 5, `the ${key} key goes through the page`);
  return lost;
}

let screens: string[] = [];
let order = 0;
before(async () => {
  const customer = await newCustomer();
  const product = await productWith(5);
  ({ number: order } = await created(
    await create(customer.id, [{ productId: product.id, quantity: 1 }]),
  ));
  screens = [
    "/app",
    "/app/pedidos",
    "/app/pedidos/novo",
    `/app/pedidos/${order}`,
    "/app/clientes",
    `/app/clientes/${customer.id}`,
    "/app/produtos",
    `/app/produtos/${product.id}`,
    "/app/estoque",
    "/app/estoque?aba=movimentacoes",
    "/app/pagamentos",
    "/app/eventos",
    "/app/monitoramento",
    "/app/laboratorio",
  ];
});

for (const name of CHOSEN) {
  describe(`${name}: acessibilidade`, () => {
    async function open(
      size: { width: number; height: number },
      touch = false,
    ) {
      const browser = await BROWSERS[name]!.launch();
      const context = await browser.newContext({
        viewport: size,
        hasTouch: touch,
        // So that the page does not go on moving while it is looked at.
        reducedMotion: "reduce",
      });
      return { browser, page: await context.newPage() };
    }

    async function settled(page: Page, path: string) {
      await page.goto(`${APP_URL}${path}`);
      await page.getByRole("heading", { level: 1 }).first().waitFor();
      await page.locator("[aria-busy=true]").first().waitFor({
        state: "detached",
      });
    }

    it("tudo o que se toca no celular tem 44 px", async () => {
      const { browser, page } = await open({ width: 360, height: 740 }, true);
      try {
        const small: string[] = [];
        for (const path of ["/", "/entrar"]) {
          await settled(page, path);
          small.push(
            ...(await tooSmall(page)).map((what) => `${path} ${what}`),
          );
        }
        await signIn(page, "Administrador");
        for (const path of screens) {
          await settled(page, path);
          small.push(
            ...(await tooSmall(page)).map((what) => `${path} ${what}`),
          );
        }
        assert.deepEqual(small, []);
      } finally {
        await browser.close();
      }
    });

    it(
      "o teclado percorre as telas com o foco à vista",
      { skip: name === "webkit" && "Tab goes only through the fields" },
      async () => {
        const { browser, page } = await open({ width: 1280, height: 800 });
        try {
          const lost: string[] = [];
          await signIn(page, "Administrador");
          for (const path of ["/", "/app/pedidos", "/app/estoque"]) {
            await settled(page, path);
            for (const key of ["Tab", "Shift+Tab"] as const) {
              lost.push(...(await lostFocus(page, key)));
            }
          }
          assert.deepEqual(lost, []);
        } finally {
          await browser.close();
        }
      },
    );

    it("o nome da página que abre é dito a quem não a vê", async () => {
      const { browser, page } = await open({ width: 1280, height: 800 });
      try {
        await signIn(page, "Administrador");
        await page.getByRole("link", { name: "Clientes" }).first().click();
        await page
          .locator("p[aria-live=polite]", { hasText: /^Clientes$/ })
          .waitFor({ state: "attached" });
      } finally {
        await browser.close();
      }
    });
  });
}
