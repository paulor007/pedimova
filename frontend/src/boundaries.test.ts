import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

// The project's own eslint.config.js, as `npm run lint` reads it.
const eslint = new ESLint();

/** What the layer rule says about one import written in that file. */
async function boundaryProblems(file: string, line: string) {
  const [result] = await eslint.lintText(line, { filePath: file });
  return result.messages
    .filter((message) => message.ruleId === "no-restricted-imports")
    .map((message) => message.message);
}

describe("the layers of src", () => {
  it.each([
    ["src/pages/app/OrdersPage.tsx", "../../demo/scenario"],
    ["src/pages/app/OrdersPage.tsx", "../../storage/platformStore"],
    ["src/pages/app/OrdersPage.tsx", "../../services/demoOrderService"],
    ["src/session/demoSession.ts", "../storage/recordStorage"],
    ["src/lib/money.ts", "../domain/order"],
    ["src/domain/order.ts", "../components/ui/Button"],
    ["src/domain/order.ts", "../services/platformServices"],
    ["src/demo/generator.ts", "../storage/platformStore"],
    ["src/storage/platformStore.ts", "../services/platformServices"],
    ["src/services/demoOrderService.ts", "../demo/scenario"],
  ])("keep %s away from %s", async (file, path) => {
    const problems = await boundaryProblems(file, `import "${path}";`);

    expect(problems).toHaveLength(1);
  });

  it.each([
    ["src/pages/app/OrdersPage.tsx", "../../services/platformServices"],
    ["src/pages/app/OrdersPage.tsx", "../../domain/orderStatus"],
    ["src/session/demoSession.ts", "../domain/userProfile"],
    ["src/domain/orderRules.ts", "../lib/dates"],
    ["src/storage/platformStore.ts", "../demo/generator"],
    ["src/services/demoOrderService.ts", "../storage/platformStore"],
    // Tests use the scenario of the demonstration as data.
    ["src/domain/invariants.test.ts", "../demo/scenario"],
  ])("let %s import %s", async (file, path) => {
    expect(await boundaryProblems(file, `import "${path}";`)).toEqual([]);
  });
});
