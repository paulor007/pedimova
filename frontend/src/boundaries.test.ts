import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

// The project's own eslint.config.js, as `npm run lint` reads it.
const eslint = new ESLint();

// One rule checks import declarations, the other import() expressions.
const LAYER_RULES = ["no-restricted-imports", "no-restricted-syntax"];

/** What the layer rules say about one line of code written in that file. */
async function boundaryProblems(file: string, line: string) {
  const [result] = await eslint.lintText(line, { filePath: file });
  return result.messages
    .filter((message) => LAYER_RULES.includes(message.ruleId ?? ""))
    .map((message) => message.message);
}

describe("the layers of src", () => {
  it.each([
    ["src/pages/app/OrdersPage.tsx", "../../demo/scenario"],
    ["src/pages/app/OrdersPage.tsx", "../../storage/platformStore"],
    ["src/pages/app/OrdersPage.tsx", "../../services/demoOrderService"],
    ["src/auth/session.ts", "../storage/recordStorage"],
    ["src/auth/authRoutes.ts", "../pages/AccessPage"],
    ["src/auth/oidcAuthClient.ts", "../services/httpClient"],
    ["src/lib/money.ts", "../domain/order"],
    ["src/domain/order.ts", "../components/ui/Button"],
    ["src/domain/order.ts", "../services/platformServices"],
    ["src/demo/generator.ts", "../storage/platformStore"],
    ["src/storage/platformStore.ts", "../services/platformServices"],
    ["src/services/demoOrderService.ts", "../demo/scenario"],
    ["src/pages/app/ProductsPage.tsx", "../../services/httpProductService"],
    ["src/pages/app/ProductsPage.tsx", "../../services/httpClient"],
    ["src/pages/app/ProductsPage.tsx", "../../services/masterdataApi"],
    ["src/pages/app/ProductsPage.tsx", "../../services/inventoryApi"],
    ["src/pages/app/ProductsPage.tsx", "../../services/fakeApi"],
    // The screens of products and customers live one folder deeper.
    [
      "src/pages/app/products/ProductPage.tsx",
      "../../../services/httpProductService",
    ],
    ["src/pages/app/products/ProductPage.tsx", "../../../services/httpClient"],
    [
      "src/pages/app/records/useRecordEditor.ts",
      "../../../services/masterdataApi",
    ],
    ["src/pages/app/records/useLoad.ts", "../../../demo/scenario"],
  ])("keep %s away from %s", async (file, path) => {
    const problems = await boundaryProblems(file, `import "${path}";`);

    expect(problems).toHaveLength(1);
  });

  it.each([
    ["src/pages/app/OrdersPage.tsx", "../../services/platformServices"],
    ["src/pages/app/OrdersPage.tsx", "../../domain/orderStatus"],
    ["src/auth/session.ts", "../domain/userProfile"],
    ["src/auth/authRoutes.ts", "../domain/permissions"],
    ["src/domain/orderRules.ts", "../lib/dates"],
    ["src/storage/platformStore.ts", "../demo/generator"],
    ["src/services/demoOrderService.ts", "../storage/platformStore"],
    ["src/pages/app/ProductsPage.tsx", "../../services/productService"],
    ["src/pages/app/ProductsPage.tsx", "../../services/servicesContext"],
    [
      "src/pages/app/products/ProductPage.tsx",
      "../../../services/productService",
    ],
    ["src/services/httpProductService.ts", "./masterdataApi"],
    // Tests use the scenario of the demonstration as data.
    ["src/domain/invariants.test.ts", "../demo/scenario"],
  ])("let %s import %s", async (file, path) => {
    expect(await boundaryProblems(file, `import "${path}";`)).toEqual([]);
  });

  // Lazy routes load their screens with import(): the same layers apply.
  it.each([
    ["src/router.ts", "./demo/scenario", 1],
    ["src/routes.ts", "./services/demoProductService", 1],
    ["src/router.ts", "./services/demoOrderService", 1],
    ["src/domain/order.ts", "../services/platformServices", 1],
    ["src/router.ts", "./pages/app/OrdersPage", 0],
    ["src/router.ts", "./services/platformServices", 0],
  ])("check import() in %s of %s", async (file, path, count) => {
    const line = `export const load = () => import("${path}");`;

    expect(await boundaryProblems(file, line)).toHaveLength(count);
  });

  // A path built while the code runs could reach any folder unseen.
  it.each([
    ["src/router.ts", "import(`./demo/${name}`)"],
    ["src/domain/order.ts", "import(name)"],
  ])("refuse in %s a path worked out: %s", async (file, call) => {
    const line = `export const load = (name: string) => ${call};`;

    expect(await boundaryProblems(file, line)).toEqual([
      "Write the path of import() in full, so the layers can check it.",
    ]);
  });
});
