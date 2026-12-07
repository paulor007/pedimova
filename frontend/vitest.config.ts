import { playwright } from "@vitest/browser-playwright";
import { configDefaults, defineConfig, mergeConfig } from "vitest/config";

import viteConfig from "./vite.config.ts";

/*
 * Two projects, one suite. What needs a browser says so in its name: screens
 * end in .test.tsx and browser-only checks in .browser.test.ts. Everything
 * else runs in Node, which is faster and needs no browser installed.
 */
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      projects: [
        {
          extends: true,
          test: {
            name: "node",
            include: ["src/**/*.test.ts"],
            exclude: [...configDefaults.exclude, "src/**/*.browser.test.ts"],
            environment: "node",
          },
        },
        {
          extends: true,
          // Prepared before the first test: a library found in the middle of
          // a run makes Vite reload the page, and the test running fails.
          optimizeDeps: {
            include: [
              "lucide-react",
              "react",
              "react-dom/client",
              "react-router",
              "react/jsx-dev-runtime",
              "vitest-browser-react",
            ],
          },
          test: {
            name: "browser",
            include: ["src/**/*.test.tsx", "src/**/*.browser.test.ts"],
            browser: {
              enabled: true,
              provider: playwright(),
              headless: true,
              instances: [{ browser: "chromium" }],
            },
          },
        },
      ],
    },
  }),
);
