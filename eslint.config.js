import js from "@eslint/js";
import globals from "globals";

export default [
  {
    ignores: ["node_modules/", "coverage/", ".e2e-build/", "e2e/artifacts/"],
  },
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
    // Tooling, tests and end-to-end harness: Node ES modules.
    files: ["**/*.mjs", "test/**/*.js", "e2e/**/*.js", "*.config.js"],
    languageOptions: {
      sourceType: "module",
      globals: {
        ...globals.node,
      },
    },
  },
];
