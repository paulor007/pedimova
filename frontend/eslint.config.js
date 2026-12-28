import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import { defineConfig, globalIgnores } from "eslint/config";

/** The folders of src that other folders import. */
const FOLDERS = [
  "lib",
  "domain",
  "demo",
  "storage",
  "services",
  "auth",
  "components",
  "layouts",
  "pages",
  "config",
  "assets",
];

/**
 * The layers under the screens, from the bottom up, each with the folders
 * it may import. The rules of the business never depend on how they are
 * shown, and each layer knows only the ones below it.
 */
const LAYERS = {
  lib: [],
  domain: ["lib"],
  demo: ["domain", "lib"],
  storage: ["demo", "domain", "lib"],
  services: ["storage", "domain", "lib"],
  // The session knows the profiles, not the screens nor the data.
  auth: ["domain", "lib"],
};

/** The rules that keep the files of a folder away from the folders listed. */
function importsNone(folders, message) {
  // The folder inside the path, as in "../../demo/scenario".
  const inPath = (folder, slash) => `(^|${slash})${folder}(${slash}|$)`;
  return {
    "no-restricted-imports": [
      "error",
      {
        patterns: folders.map((folder) => ({
          regex: inPath(folder, "/"),
          message,
        })),
      },
    ],
    // no-restricted-imports does not look at import(), which lazy routes use.
    // The selector's regex cannot hold a "/", so \x2F stands for it.
    "no-restricted-syntax": [
      "error",
      ...folders.map((folder) => ({
        selector: `ImportExpression[source.value=/${inPath(
          folder.replaceAll("/", "\\x2F"),
          "\\x2F",
        )}/]`,
        message,
      })),
      // A path worked out while the code runs cannot be checked at all.
      {
        selector: "ImportExpression[source.type!='Literal']",
        message:
          "Write the path of import() in full, so the layers can check it.",
      },
    ],
  };
}

export default defineConfig([
  globalIgnores(["dist"]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },
  // Screens, layouts and the session reach the data only through the
  // contracts of the services: the demonstration or the API behind them can
  // change without a screen changing.
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: importsNone(
      [
        "demo",
        "storage",
        "services/demo\\w*",
        "services/http\\w*",
        "services/masterdataApi",
        "services/inventoryApi",
        "services/fakeApi",
      ],
      "Screens get their data from the contracts in src/services, through useServices.",
    ),
  },
  ...Object.entries(LAYERS).map(([layer, allowed]) => ({
    files: [`src/${layer}/**/*.{ts,tsx}`],
    rules: importsNone(
      FOLDERS.filter((f) => f !== layer && !allowed.includes(f)),
      allowed.length === 0
        ? `src/${layer} imports no other folder of src.`
        : `src/${layer} imports only from ${allowed.map((f) => `src/${f}`).join(", ")}.`,
    ),
  })),
  // Tests may use the scenario of the demonstration as data, wherever they are.
  {
    files: ["src/**/*.test.{ts,tsx}"],
    rules: { "no-restricted-imports": "off", "no-restricted-syntax": "off" },
  },
]);
