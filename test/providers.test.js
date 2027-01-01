import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createEnv, ROOT } from "./helpers/env.js";
import { loadProviders } from "../scripts/lib/manifest.mjs";

const providers = loadProviders();

let env;
afterEach(() => env?.close());

/** Converts a WebExtension match pattern into an equivalent RegExp. */
function matchPatternToRegExp(pattern) {
  const [, scheme, host, rest] = pattern.match(
    /^(\*|https?):\/\/([^/]+)(\/.*)$/,
  );
  const escape = (s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  const schemeRe = scheme === "*" ? "https?" : scheme;
  const hostRe = host.startsWith("*.")
    ? `(?:[^/]+\\.)?${escape(host.slice(2))}`
    : escape(host);
  const pathRe = rest.split("*").map(escape).join(".*");
  return new RegExp(`^${schemeRe}://${hostRe}${pathRe}$`);
}

function readFixture(id, state) {
  return readFileSync(
    path.join(ROOT, "test/fixtures", id, `${state}.html`),
    "utf8",
  );
}

function loadProvider(entry, html) {
  env = createEnv({
    url: entry.chatUrl,
    html: `<!DOCTYPE html><html><head></head><body>${html}</body></html>`,
  });
  env.load("src/detect.js", "src/registry.js", entry.script);
  return env.window.LLMRegistry.providers;
}

describe("providers.json", () => {
  it("lists every provider script exactly once", () => {
    const files = readdirSync(path.join(ROOT, "src/providers"))
      .map((file) => `src/providers/${file}`)
      .sort();
    const listed = providers.map((p) => p.script).sort();

    expect(listed).toEqual(files);
  });

  it("uses unique ids and names", () => {
    const ids = providers.map((p) => p.id);
    const names = providers.map((p) => p.name);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(names).size).toBe(names.length);
  });

  it("names each script after the provider id", () => {
    for (const provider of providers) {
      expect(provider.script).toBe(`src/providers/${provider.id}.js`);
    }
  });
});

describe.each(providers.map((p) => [p.name, p]))(
  "%s provider",
  (_name, entry) => {
    it("registers exactly one provider with the listed name", () => {
      const registered = loadProvider(entry, "");
      expect(registered).toHaveLength(1);
      expect(registered[0].name).toBe(entry.name);
    });

    it("is active on its chat URL, which its match patterns cover", () => {
      const [provider] = loadProvider(entry, "");
      expect(env.window.LLMRegistry.getActiveProvider()).toBe(provider);
      expect(
        entry.matches.some((pattern) =>
          matchPatternToRegExp(pattern).test(entry.chatUrl),
        ),
      ).toBe(true);
    });

    it("has idle and generating fixtures", () => {
      for (const state of ["idle", "generating"]) {
        expect(
          existsSync(
            path.join(ROOT, "test/fixtures", entry.id, `${state}.html`),
          ),
        ).toBe(true);
      }
    });

    it("is not generating on the idle fixture", () => {
      const [provider] = loadProvider(entry, readFixture(entry.id, "idle"));
      expect(provider.isGenerating()).toBe(false);
    });

    it("is generating on the generating fixture", () => {
      const [provider] = loadProvider(
        entry,
        readFixture(entry.id, "generating"),
      );
      expect(provider.isGenerating()).toBe(true);
    });

    it("passes its health check on the idle fixture", (context) => {
      const [provider] = loadProvider(entry, readFixture(entry.id, "idle"));
      if (!provider.isHealthy) context.skip();
      expect(provider.isHealthy()).toBe(true);
    });

    it("returns theme colours as strings", () => {
      const [provider] = loadProvider(entry, "");
      const theme = provider.getThemeColors();
      expect(typeof theme.background).toBe("string");
      expect(typeof theme.text).toBe("string");
    });
  },
);

describe("urlMatch", () => {
  it.each(providers.map((p) => [p.name, p]))(
    "keeps %s active when its URL mentions another provider's site",
    (_name, entry) => {
      env = createEnv({ url: entry.chatUrl });
      env.load(
        "src/detect.js",
        "src/registry.js",
        ...providers.map((p) => p.script),
      );
      const { providers: registered } = env.window.LLMRegistry;

      for (const other of providers) {
        const { host, pathname } = new URL(other.chatUrl);
        const url = `${entry.chatUrl}?q=${host}${pathname}`;
        const active = registered.filter((p) => p.urlMatch.test(url));
        expect(active.map((p) => p.name)).toEqual([entry.name]);
      }
    },
  );
});

describe("matchPatternToRegExp", () => {
  it.each([
    ["*://*.meta.ai/*", "https://www.meta.ai/", true],
    ["*://*.meta.ai/*", "https://meta.ai/", true],
    ["*://*.meta.ai/*", "https://evilmeta.ai/", false],
    ["*://chatgpt.com/*", "http://chatgpt.com/c/1", true],
    ["*://chatgpt.com/*", "https://chatgpt.com.evil/", false],
    [
      "*://notebook.google.com/notebook/*",
      "https://notebook.google.com/",
      false,
    ],
  ])("%s on %s is %s", (pattern, url, expected) => {
    expect(matchPatternToRegExp(pattern).test(url)).toBe(expected);
  });
});

describe("Microsoft Copilot URLs", () => {
  it.each([
    ["https://copilot.microsoft.com/chats/1", true],
    ["https://copilot.com/", true],
    ["https://notcopilot.com/", false],
    ["https://copilot.com.evil.example/", false],
  ])("%s is matched: %s", (url, expected) => {
    env = createEnv({ url });
    env.load(
      "src/detect.js",
      "src/registry.js",
      "src/providers/microsoft-copilot.js",
    );
    expect(Boolean(env.window.LLMRegistry.getActiveProvider())).toBe(expected);
  });
});

describe("Gemini in other languages", () => {
  const gemini = providers.find((p) => p.id === "gemini");
  // Label seen live with the pt-PT interface.
  const portuguese = readFixture("gemini", "generating").replace(
    'aria-label="Stop response"',
    'aria-label="Parar resposta"',
  );

  it("is generating when the stop button's label is translated", () => {
    expect(portuguese).toContain("Parar resposta");
    const [provider] = loadProvider(gemini, portuguese);
    expect(provider.isGenerating()).toBe(true);
  });

  it("is idle once the button is the send button again", () => {
    const idle = portuguese
      .replace('ng-star-inserted stop"', 'ng-star-inserted submit"')
      .replace("Parar resposta", "Enviar mensagem");
    expect(idle).toContain('ng-star-inserted submit"');
    const [provider] = loadProvider(gemini, idle);
    expect(provider.isGenerating()).toBe(false);
  });
});

describe("dev/prompt_template.md", () => {
  it("quotes the current Claude provider as its reference", () => {
    const template = readFileSync(
      path.join(ROOT, "dev/prompt_template.md"),
      "utf8",
    );
    const quoted = template.match(
      /### `src\/providers\/claude\.js`\n\n```javascript\n([\s\S]*?)\n```/,
    );
    expect(quoted).not.toBeNull();
    expect(quoted[1]).toBe(
      readFileSync(
        path.join(ROOT, "src/providers/claude.js"),
        "utf8",
      ).trimEnd(),
    );
  });

  it("quotes Claude's current providers.json entry", () => {
    const template = readFileSync(
      path.join(ROOT, "dev/prompt_template.md"),
      "utf8",
    );
    const quoted = template.match(
      /### `providers\.json` entry for Claude\n\n```json\n([\s\S]*?)\n```/,
    );
    const entry = providers.find((p) => p.id === "claude");
    expect(JSON.parse(quoted[1])).toEqual(entry);
  });
});

describe(".github/ISSUE_TEMPLATE/provider-broken.yml", () => {
  it("offers exactly the providers in providers.json", () => {
    const form = readFileSync(
      path.join(ROOT, ".github/ISSUE_TEMPLATE/provider-broken.yml"),
      "utf8",
    );
    const block = form.match(
      /id: provider\n[\s\S]*?options:\n((?:\s+- .*\n)+)/,
    );
    expect(block).not.toBeNull();
    const options = block[1]
      .trim()
      .split("\n")
      .map((line) => line.replace(/^\s*- /, "").trim());

    expect(options).toEqual(providers.map((p) => p.name).sort());
  });
});
