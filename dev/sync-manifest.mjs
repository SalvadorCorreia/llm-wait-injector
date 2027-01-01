#!/usr/bin/env node
// Writes the core's scripts and the supported sites, both read from
// src/providers/, into an extension's manifest.json.
//
//   node core/dev/sync-manifest.mjs            # update ./manifest.json
//   node core/dev/sync-manifest.mjs --check    # exit 1 if it is out of date
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

export const CORE_DIR = fileURLToPath(new URL("..", import.meta.url));

/** Every provider in src/providers/, plus its `id` and `script` path. */
export function loadProviders() {
  return readdirSync(path.join(CORE_DIR, "src/providers"))
    .sort()
    .map((file) => {
      const script = `src/providers/${file}`;
      const source = readFileSync(path.join(CORE_DIR, script), "utf8");
      let definition;
      const register = (provider) => (definition = provider);
      new Function("window", source)({ LLMRegistry: { register } });
      if (!definition) throw new Error(`${script} registers no provider.`);
      return { id: path.basename(file, ".js"), script, ...definition };
    });
}

/** The core's content scripts, in the order they must load. */
export function coreContentScripts(providers) {
  return [
    "src/registry.js",
    "src/settings.js",
    "src/detect.js",
    ...providers.map((provider) => provider.script),
    "src/injector.js",
  ];
}

/**
 * Returns a copy of `manifest` with the core's content_scripts entry updated.
 * `prefix` is the path from the manifest to the core, such as "core/". The
 * extension's own scripts in that entry are kept, after the core's.
 */
export function syncManifest(manifest, providers, prefix) {
  const next = structuredClone(manifest);
  const entry = next.content_scripts?.find((candidate) =>
    candidate.js?.includes(`${prefix}src/injector.js`),
  );
  if (!entry) {
    throw new Error(`No content_scripts entry loads ${prefix}src/injector.js.`);
  }
  const own = entry.js.filter((script) => !script.startsWith(prefix));
  entry.matches = [...new Set(providers.flatMap((p) => p.matches))];
  entry.js = [
    ...coreContentScripts(providers).map((script) => prefix + script),
    ...own,
  ];
  return next;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--check")) {
    console.error("Usage: sync-manifest.mjs [--check]");
    process.exit(2);
  }
  const prefix = path.relative(".", CORE_DIR).split(path.sep).join("/") + "/";
  const current = JSON.parse(readFileSync("manifest.json", "utf8"));
  const synced = syncManifest(current, loadProviders(), prefix);

  if (args[0] !== "--check") {
    writeFileSync("manifest.json", JSON.stringify(synced, null, 2) + "\n");
  } else if (!isDeepStrictEqual(current, synced)) {
    console.error("manifest.json is out of date: run npm run sync-manifest.");
    process.exit(1);
  }
}
