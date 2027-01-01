import { afterEach, describe, expect, it } from "vitest";
import { loadProviders } from "../dev/sync-manifest.mjs";
import { createEnv } from "./helpers/env.js";

const providers = loadProviders();

let env;
afterEach(() => env?.close());

/** Loads `scripts` on `url` and returns the providers they registered. */
function load(url, html, ...scripts) {
  env = createEnv({ url, html: `<!DOCTYPE html><body>${html}</body>` });
  env.load("src/detect.js", "src/registry.js", ...scripts);
  return env.window.LLMRegistry;
}

describe.each(providers.map((p) => [p.name, p]))("%s", (_name, entry) => {
  const open = (html) => load(entry.test.url, html, entry.script).providers[0];

  it("tells its generating sample from its idle one", () => {
    expect(open(entry.test.idle).isGenerating()).toBe(false);
    expect(open(entry.test.generating).isGenerating()).toBe(true);
  });

  it("finds its prompt box and health signal in the idle sample", () => {
    const provider = open(entry.test.idle);
    expect(env.document.querySelector(entry.test.composer)).not.toBeNull();
    if (provider.isHealthy) expect(provider.isHealthy()).toBe(true);
  });

  it("returns theme colours as strings", () => {
    expect(open("").getThemeColors()).toEqual({
      background: expect.any(String),
      text: expect.any(String),
    });
  });

  it("is the only active provider, whatever its URL mentions", () => {
    for (const other of providers) {
      const url = `${entry.test.url}?q=${other.test.url}`;
      const registry = load(url, "", ...providers.map((p) => p.script));
      const active = registry.providers.filter((p) => p.matchesUrl(url));
      expect(active.map((p) => p.name)).toEqual([entry.name]);
      env.close();
    }
  });
});

describe("Gemini in other languages", () => {
  const gemini = providers.find((p) => p.id === "gemini");

  it("is generating when the stop button's label is translated", () => {
    // Label seen live with the pt-PT interface.
    const html = gemini.test.generating.replace(
      "Stop response",
      "Parar resposta",
    );
    expect(html).toContain("Parar resposta");
    const registry = load(gemini.test.url, html, gemini.script);
    expect(registry.providers[0].isGenerating()).toBe(true);
  });
});
