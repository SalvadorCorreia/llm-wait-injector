import { afterEach, describe, expect, it } from "vitest";
import { createEnv } from "./helpers/env.js";

let env;
afterEach(() => env?.close());

function boot(url = "https://a.example/chat", { detect = true } = {}) {
  env = createEnv({ url });
  if (detect) env.load("src/detect.js");
  env.load("src/registry.js");
  return env.window.LLMRegistry;
}

describe("LLMRegistry.getActiveProvider", () => {
  it("returns the first provider whose urlMatch matches the page URL", () => {
    const registry = boot("https://b.example/chat");

    registry.register({ name: "A", urlMatch: /a\.example/, generating: "#x" });
    registry.register({ name: "B", urlMatch: /b\.example/, generating: "#x" });

    expect(registry.getActiveProvider().name).toBe("B");
  });

  it("returns undefined when no provider matches", () => {
    const registry = boot("https://nothing.example/");
    registry.register({ name: "A", urlMatch: /a\.example/, generating: "#x" });

    expect(registry.getActiveProvider()).toBeUndefined();
  });

  it("is not confused by global RegExp state", () => {
    const registry = boot("https://a.example/chat");
    registry.register({ name: "A", urlMatch: /a\.example/g, generating: "#x" });

    expect(registry.getActiveProvider()?.name).toBe("A");
    expect(registry.getActiveProvider()?.name).toBe("A");
  });
});

describe("LLMRegistry.register", () => {
  it("derives isGenerating from generating signals", () => {
    const registry = boot();
    const provider = registry.register({
      name: "A",
      urlMatch: /a\.example/,
      generating: [{ selector: "#stop" }],
    });

    expect(provider.isGenerating()).toBe(false);
    env.document.body.innerHTML = `<button id="stop">Stop</button>`;
    expect(provider.isGenerating()).toBe(true);
    expect(provider.findGeneratingMatch().element.id).toBe("stop");
  });

  it("derives isHealthy from health signals", () => {
    const registry = boot();
    const provider = registry.register({
      name: "A",
      urlMatch: /a\.example/,
      generating: "#stop",
      health: "#composer",
    });

    expect(provider.isHealthy()).toBe(false);
    env.document.body.innerHTML = `<textarea id="composer"></textarea>`;
    expect(provider.isHealthy()).toBe(true);
  });

  it("keeps supporting a legacy isGenerating function", () => {
    const registry = boot();
    const provider = registry.register({
      name: "A",
      urlMatch: /a\.example/,
      isGenerating: () => true,
    });

    expect(provider.isGenerating()).toBe(true);
    expect(provider.isHealthy).toBeUndefined();
  });

  it("defaults getContainer to document.body", () => {
    const registry = boot();
    const provider = registry.register({
      name: "A",
      urlMatch: /a\.example/,
      generating: "#stop",
    });

    expect(provider.getContainer()).toBe(env.document.body);
  });

  it.each([
    ["a missing name", { urlMatch: /a/, generating: "#x" }],
    ["a string urlMatch", { name: "A", urlMatch: "a", generating: "#x" }],
    ["no detection at all", { name: "A", urlMatch: /a/ }],
    [
      "both detection styles",
      { name: "A", urlMatch: /a/, generating: "#x", isGenerating: () => true },
    ],
    ["an invalid signal", { name: "A", urlMatch: /a/, generating: [] }],
  ])("rejects %s", (_label, definition) => {
    const registry = boot();
    expect(() => registry.register(definition)).toThrow(env.window.TypeError);
    expect(registry.providers).toHaveLength(0);
  });

  it("rejects duplicate provider names", () => {
    const registry = boot();
    registry.register({ name: "A", urlMatch: /a/, generating: "#x" });

    expect(() =>
      registry.register({ name: "A", urlMatch: /b/, generating: "#y" }),
    ).toThrow(/already registered/);
  });

  it("explains a missing detect.js", () => {
    const registry = boot(undefined, { detect: false });

    expect(() =>
      registry.register({ name: "A", urlMatch: /a/, generating: "#x" }),
    ).toThrow(/detect\.js must be loaded/);
  });
});
