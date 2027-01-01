import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const CORE_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

// Load order matters: the registry and helpers must exist before providers
// register, and the injector must run after every provider is registered.
export const CORE_SCRIPTS_BEFORE_PROVIDERS = [
  "src/registry.js",
  "src/settings.js",
  "src/detect.js",
];
export const CORE_SCRIPTS_AFTER_PROVIDERS = ["src/injector.js"];
export const CORE_BACKGROUND_SCRIPT = "src/analytics-worker.js";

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

/** Ordered core content scripts, relative to the core directory. */
export function coreContentScripts(providers) {
  return [
    ...CORE_SCRIPTS_BEFORE_PROVIDERS,
    ...providers.map((provider) => provider.script),
    ...CORE_SCRIPTS_AFTER_PROVIDERS,
  ];
}

function toPosix(p) {
  return p.split(path.sep).join("/");
}

/** Path prefix from the manifest's directory to the core, e.g. "core/". */
export function corePrefix(manifestPath, coreDir = CORE_DIR) {
  const relative = toPosix(path.relative(path.dirname(manifestPath), coreDir));
  return relative === "" ? "" : `${relative}/`;
}

/**
 * Index of the content_scripts entry the core owns: the one that loads the
 * injector, or the only entry when there is exactly one. -1 when there is
 * none yet.
 */
export function findCoreEntryIndex(manifest, prefix) {
  const injector = prefix + CORE_SCRIPTS_AFTER_PROVIDERS.at(-1);
  const entries = manifest.content_scripts || [];
  const index = entries.findIndex((e) => (e.js || []).includes(injector));
  if (index !== -1) return index;
  if (entries.length === 1) return 0;
  if (entries.length === 0) return -1;
  throw new Error(
    `Cannot tell which content_scripts entry belongs to the core: none lists ${injector}.`,
  );
}

/**
 * Returns a copy of `manifest` whose core content-script entry lists exactly
 * the core scripts and provider match patterns. Scripts owned by the
 * extension (anything outside the core) are kept, after the core scripts.
 */
export function syncManifest(manifest, { providers, prefix }) {
  const next = structuredClone(manifest);
  let index = findCoreEntryIndex(next, prefix);
  if (index === -1) {
    next.content_scripts = [{ matches: [], js: [], run_at: "document_end" }];
    index = 0;
  }
  const entry = next.content_scripts[index];

  const matches = [];
  for (const provider of providers) {
    for (const pattern of provider.matches) {
      if (!matches.includes(pattern)) matches.push(pattern);
    }
  }

  const ownScripts = (entry.js || []).filter((src) => !src.startsWith(prefix));
  entry.matches = matches;
  entry.js = [
    ...coreContentScripts(providers).map((src) => prefix + src),
    ...ownScripts,
  ];

  return next;
}

/** Human-readable differences between the core entries of two manifests. */
export function describeDifferences(current, expected, prefix) {
  const currentIndex = findCoreEntryIndex(current, prefix);
  const have = currentIndex === -1 ? {} : current.content_scripts[currentIndex];
  const want = expected.content_scripts[findCoreEntryIndex(expected, prefix)];

  const differences = [];
  for (const key of ["matches", "js"]) {
    const haveList = have[key] || [];
    const wantList = want[key] || [];
    for (const item of wantList.filter((x) => !haveList.includes(x))) {
      differences.push(`content_scripts.${key}: missing ${item}`);
    }
    for (const item of haveList.filter((x) => !wantList.includes(x))) {
      differences.push(`content_scripts.${key}: unexpected ${item}`);
    }
    if (
      differences.length === 0 &&
      JSON.stringify(haveList) !== JSON.stringify(wantList)
    ) {
      differences.push(`content_scripts.${key}: wrong order`);
    }
  }
  return differences;
}

/**
 * Serialises JSON the way Prettier formats it, so a synced manifest passes
 * `prettier --check`: objects are always expanded, arrays of primitives stay
 * on one line when they fit within 80 columns.
 */
export function formatJson(value) {
  const PRINT_WIDTH = 80;

  function format(node, indent, prefixWidth) {
    const pad = " ".repeat(indent + 2);
    if (Array.isArray(node)) {
      if (node.length === 0) return "[]";
      const primitives = node.every((v) => v === null || typeof v !== "object");
      if (primitives) {
        const inline = `[${node.map((v) => JSON.stringify(v)).join(", ")}]`;
        if (prefixWidth + inline.length + 1 <= PRINT_WIDTH) return inline;
      }
      const items = node.map(
        (v) => pad + format(v, indent + 2, pad.length) + ",",
      );
      items[items.length - 1] = items[items.length - 1].slice(0, -1);
      return `[\n${items.join("\n")}\n${" ".repeat(indent)}]`;
    }
    if (node !== null && typeof node === "object") {
      const keys = Object.keys(node);
      if (keys.length === 0) return "{}";
      const items = keys.map((key) => {
        const head = `${pad}${JSON.stringify(key)}: `;
        return head + format(node[key], indent + 2, head.length) + ",";
      });
      items[items.length - 1] = items[items.length - 1].slice(0, -1);
      return `{\n${items.join("\n")}\n${" ".repeat(indent)}}`;
    }
    return JSON.stringify(node);
  }

  return format(value, 0, 0) + "\n";
}
