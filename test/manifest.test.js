import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import * as prettier from "prettier";
import { afterEach, describe, expect, it } from "vitest";
import {
  CORE_DIR,
  coreContentScripts,
  corePrefix,
  describeDifferences,
  formatJson,
  loadProviders,
  syncManifest,
} from "../scripts/lib/manifest.mjs";

const providers = [
  { id: "a", script: "src/providers/a.js", matches: ["*://a.example/*"] },
  {
    id: "b",
    script: "src/providers/b.js",
    matches: ["*://b.example/*", "*://a.example/*"],
  },
];

const baseManifest = () => ({
  manifest_version: 3,
  name: "test",
  permissions: ["storage"],
  content_scripts: [
    {
      matches: ["*://old.example/*"],
      css: ["payload/style.css"],
      js: ["core/src/registry.js", "core/src/injector.js", "payload/index.js"],
      run_at: "document_end",
    },
  ],
});

describe("syncManifest", () => {
  it("lists the core scripts in load order before the extension's own", () => {
    const synced = syncManifest(baseManifest(), { providers, prefix: "core/" });

    expect(synced.content_scripts[0].js).toEqual([
      "core/src/registry.js",
      "core/src/settings.js",
      "core/src/detect.js",
      "core/src/providers/a.js",
      "core/src/providers/b.js",
      "core/src/injector.js",
      "payload/index.js",
    ]);
  });

  it("replaces match patterns with the providers' patterns, deduplicated", () => {
    const synced = syncManifest(baseManifest(), { providers, prefix: "core/" });

    expect(synced.content_scripts[0].matches).toEqual([
      "*://a.example/*",
      "*://b.example/*",
    ]);
  });

  it("keeps everything else in the manifest untouched", () => {
    const manifest = baseManifest();
    const synced = syncManifest(manifest, { providers, prefix: "core/" });

    expect(synced.content_scripts[0].css).toEqual(["payload/style.css"]);
    expect(synced.content_scripts[0].run_at).toBe("document_end");
    expect(synced.permissions).toEqual(["storage"]);
    expect(manifest.content_scripts[0].matches).toEqual(["*://old.example/*"]);
  });

  it("picks the entry that loads the injector when there are several", () => {
    const manifest = baseManifest();
    manifest.content_scripts.unshift({
      matches: ["*://other.example/*"],
      js: ["other.js"],
    });

    const synced = syncManifest(manifest, { providers, prefix: "core/" });

    expect(synced.content_scripts[0].js).toEqual(["other.js"]);
    expect(synced.content_scripts[1].js).toContain("core/src/detect.js");
  });

  it("refuses to guess between several entries without the injector", () => {
    const manifest = baseManifest();
    manifest.content_scripts[0].js = ["payload/index.js"];
    manifest.content_scripts.push({ matches: [], js: ["other.js"] });

    expect(() =>
      syncManifest(manifest, { providers, prefix: "core/" }),
    ).toThrow(/Cannot tell which content_scripts entry/);
  });
});

describe("describeDifferences", () => {
  it("is empty for a synced manifest", () => {
    const synced = syncManifest(baseManifest(), { providers, prefix: "core/" });
    expect(describeDifferences(synced, synced, "core/")).toEqual([]);
  });

  it("names missing and unexpected entries", () => {
    const current = baseManifest();
    const expected = syncManifest(current, { providers, prefix: "core/" });

    const differences = describeDifferences(current, expected, "core/");
    expect(differences).toContain(
      "content_scripts.js: missing core/src/detect.js",
    );
    expect(differences).toContain(
      "content_scripts.matches: unexpected *://old.example/*",
    );
  });

  it("reports ordering problems", () => {
    const expected = syncManifest(baseManifest(), {
      providers,
      prefix: "core/",
    });
    const current = structuredClone(expected);
    current.content_scripts[0].js.reverse();

    expect(describeDifferences(current, expected, "core/")).toEqual([
      "content_scripts.js: wrong order",
    ]);
  });
});

describe("corePrefix", () => {
  it("is the path from the manifest's folder to the core", () => {
    expect(corePrefix("/ext/manifest.json", "/ext/core")).toBe("core/");
    expect(corePrefix("/ext/manifest.json", "/ext/vendor/core")).toBe(
      "vendor/core/",
    );
    expect(corePrefix("/core/manifest.json", "/core")).toBe("");
  });
});

describe("formatJson", () => {
  it("produces exactly what Prettier would", async () => {
    const synced = syncManifest(baseManifest(), {
      providers: loadProviders(),
      prefix: "core/",
    });
    synced.background = {
      service_worker: "core/src/analytics-worker.js",
      scripts: ["core/src/analytics-worker.js"],
    };
    synced.icons = { 16: "icons/a.png" };
    synced.empty = {};
    synced.emptyList = [];

    const ours = formatJson(synced);
    const theirs = await prettier.format(ours, { parser: "json" });

    expect(ours).toBe(theirs);
  });
});

describe("sync-manifest CLI", () => {
  let dir;
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

  function run(...args) {
    try {
      return {
        code: 0,
        output: execFileSync(
          process.execPath,
          [path.join(CORE_DIR, "scripts/sync-manifest.mjs"), ...args],
          { encoding: "utf8", stdio: "pipe" },
        ),
      };
    } catch (error) {
      return { code: error.status, output: error.stderr };
    }
  }

  it("fails --check on an outdated manifest, then fixes it", () => {
    dir = mkdtempSync(path.join(tmpdir(), "sync-manifest-"));
    const manifestPath = path.join(dir, "manifest.json");
    const prefix = corePrefix(manifestPath);
    const manifest = baseManifest();
    manifest.content_scripts[0].js = [
      `${prefix}src/registry.js`,
      `${prefix}src/injector.js`,
      "payload/index.js",
    ];
    writeFileSync(manifestPath, JSON.stringify(manifest));

    const before = run("--check", manifestPath);
    expect(before.code).toBe(1);
    expect(before.output).toMatch(/out of sync/);

    expect(run(manifestPath).code).toBe(0);
    expect(run("--check", manifestPath).code).toBe(0);

    // The temp manifest reaches the core through a relative prefix.
    const written = JSON.parse(readFileSync(manifestPath, "utf8"));
    expect(written.content_scripts[0].js).toEqual([
      ...coreContentScripts(loadProviders()).map((src) => prefix + src),
      "payload/index.js",
    ]);
  });

  it("rejects unknown options", () => {
    expect(run("--fix").code).toBe(2);
  });
});
