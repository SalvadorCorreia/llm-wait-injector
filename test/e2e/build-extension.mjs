#!/usr/bin/env node
// Builds a throwaway extension from the core for the end-to-end canary: the
// real core scripts and providers, plus a debug flag and a no-op payload.
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CORE_BACKGROUND_SCRIPT,
  CORE_DIR,
  coreContentScripts,
  formatJson,
  loadProviders,
} from "../../dev/lib/manifest.mjs";

export const DEFAULT_BUILD_DIR = path.join(CORE_DIR, ".e2e-build");

export function buildExtension(outDir = DEFAULT_BUILD_DIR) {
  const providers = loadProviders();

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  cpSync(path.join(CORE_DIR, "src"), path.join(outDir, "src"), {
    recursive: true,
  });
  cpSync(
    path.join(CORE_DIR, "test/e2e/extension"),
    path.join(outDir, "test/e2e/extension"),
    { recursive: true },
  );

  const matches = [...new Set(providers.flatMap((p) => p.matches))];
  const manifest = {
    manifest_version: 3,
    name: "llm-wait-injector e2e canary",
    version: "0.0.0",
    description: "Test build of llm-wait-injector. Do not distribute.",
    permissions: ["storage"],
    background: {
      service_worker: CORE_BACKGROUND_SCRIPT,
    },
    content_scripts: [
      {
        matches,
        js: [
          "test/e2e/extension/debug.js",
          ...coreContentScripts(providers),
          "test/e2e/extension/payload.js",
        ],
        run_at: "document_end",
      },
    ],
  };
  writeFileSync(path.join(outDir, "manifest.json"), formatJson(manifest));
  return outDir;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(`Built ${buildExtension(process.argv[2])}`);
}
