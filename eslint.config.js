import js from "@eslint/js";
import globals from "globals";

export default [
  js.configs.recommended,
  {
    // Extension code: classic scripts that share globals through `window`.
    files: ["src/**/*.js"],
    languageOptions: {
      sourceType: "script",
      globals: {
        ...globals.browser,
        ...globals.webextensions,
      },
    },
    rules: {
      "no-unused-vars": ["error", { caughtErrors: "none" }],
    },
  },
  {
    // Tooling and tests: Node ES modules.
    files: ["**/*.mjs", "test/**/*.js", "*.config.js"],
    languageOptions: {
      sourceType: "module",
      globals: {
        ...globals.node,
      },
    },
  },
  {
    // Functions passed to page.evaluate() run in the page.
    files: ["test/e2e.mjs"],
    languageOptions: {
      globals: {
        ...globals.browser,
      },
    },
  },
];
