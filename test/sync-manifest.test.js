import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  CORE_DIR,
  coreContentScripts,
  loadProviders,
  syncManifest,
} from "../dev/sync-manifest.mjs";

const providers = [
  { script: "src/providers/a.js", matches: ["*://a.example/*"] },
  {
    script: "src/providers/b.js",
    matches: ["*://b.example/*", "*://a.example/*"],
  },
];

const manifest = (prefix = "core/") => ({
  name: "test",
  content_scripts: [
    { matches: ["*://other.example/*"], js: ["other.js"] },
    {
      matches: ["*://old.example/*"],
      css: ["payload/style.css"],
      js: [`${prefix}src/injector.js`, "payload/index.js"],
    },
  ],
});

describe("syncManifest", () => {
  it("updates the core's entry and nothing else", () => {
    const original = manifest();
    const synced = syncManifest(original, providers, "core/");

    expect(synced).toEqual({
      name: "test",
      content_scripts: [
        original.content_scripts[0],
        {
          matches: ["*://a.example/*", "*://b.example/*"],
          css: ["payload/style.css"],
          js: [
            "core/src/registry.js",
            "core/src/settings.js",
            "core/src/detect.js",
            "core/src/providers/a.js",
            "core/src/providers/b.js",
            "core/src/injector.js",
            "payload/index.js",
          ],
        },
      ],
    });
    expect(original).toEqual(manifest());
  });

  it("refuses a manifest that does not load the injector", () => {
    expect(() => syncManifest({}, providers, "core/")).toThrow(
      /loads core\/src\/injector\.js/,
    );
  });
});

describe("the command", () => {
  let dir;
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

  const run = (...args) => {
    try {
      execFileSync(
        process.execPath,
        [path.join(CORE_DIR, "dev/sync-manifest.mjs"), ...args],
        { cwd: dir, stdio: "pipe" },
      );
      return 0;
    } catch (error) {
      return error.status;
    }
  };

  it("fails --check on an outdated manifest, then fixes it", () => {
    dir = mkdtempSync(path.join(tmpdir(), "sync-manifest-"));
    const file = path.join(dir, "manifest.json");
    const prefix = `${path.relative(dir, CORE_DIR)}/`;
    writeFileSync(file, JSON.stringify(manifest(prefix)));

    expect(run("--check")).toBe(1);
    expect(run()).toBe(0);
    expect(run("--check")).toBe(0);
    expect(run("--fix")).toBe(2);

    const { js } = JSON.parse(readFileSync(file, "utf8")).content_scripts[1];
    expect(js).toEqual([
      ...coreContentScripts(loadProviders()).map((script) => prefix + script),
      "payload/index.js",
    ]);
  });
});
