import { afterEach, describe, expect, it } from "vitest";
import { createEnv, readSource } from "./helpers/env.js";

let env;
afterEach(() => env?.close());

const providers = [{ name: "Claude" }, { name: "Gemini" }];

function boot(storage = {}) {
  env = createEnv({
    url: "chrome-extension://abc/menu/menu.html",
    html: `<!DOCTYPE html><html><body><div id="list"></div></body></html>`,
    storage,
  });
  env.load("src/ui/provider-list.js");
  return env.document.getElementById("list");
}

const toggles = () => [...env.document.querySelectorAll(".provider-toggle")];
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("LLMProviderList.render", () => {
  it("renders one checked toggle per enabled provider", async () => {
    const list = boot({ disabledProviders: ["Gemini"] });
    await env.window.LLMProviderList.render(list, { providers });

    expect(toggles().map((t) => [t.value, t.checked])).toEqual([
      ["Claude", true],
      ["Gemini", false],
    ]);
    expect(list.querySelectorAll("label.toggle-row span")[0].textContent).toBe(
      "Claude",
    );
  });

  it("stores unchecked providers in disabledProviders", async () => {
    const list = boot();
    await env.window.LLMProviderList.render(list, { providers });

    toggles()[0].click();
    await flush();
    expect(env.extension.store.disabledProviders).toEqual(["Claude"]);

    toggles()[0].click();
    await flush();
    expect(env.extension.store.disabledProviders).toEqual([]);
  });

  it("does not lose a toggle when two change at once", async () => {
    const list = boot();
    await env.window.LLMProviderList.render(list, { providers });

    toggles()[0].click();
    toggles()[1].click();
    await flush();

    expect(env.extension.store.disabledProviders).toEqual(["Claude", "Gemini"]);
  });

  it("re-rendering replaces the previous toggles", async () => {
    const list = boot();
    await env.window.LLMProviderList.render(list, { providers });
    await env.window.LLMProviderList.render(list, { providers });

    expect(toggles()).toHaveLength(2);
  });

  it("treats provider names as text, not HTML", async () => {
    const list = boot();
    await env.window.LLMProviderList.render(list, {
      providers: [{ name: "<img src=x onerror=alert(1)>" }],
    });

    expect(list.querySelector("img")).toBeNull();
  });
});

describe("LLMProviderList.loadProviders", () => {
  it("fetches providers.json relative to the script's location", async () => {
    env = createEnv({ url: "chrome-extension://abc/menu/menu.html" });
    const requested = [];
    env.window.fetch = async (url) => {
      requested.push(url);
      return { ok: true, json: async () => ({ providers }) };
    };
    // Simulate <script src="../core/src/ui/provider-list.js">.
    const script = env.document.createElement("script");
    script.src = "chrome-extension://abc/core/src/ui/provider-list.js";
    Object.defineProperty(env.document, "currentScript", {
      configurable: true,
      get: () => script,
    });
    env.window.eval(readSource("src/ui/provider-list.js"));

    await expect(env.window.LLMProviderList.loadProviders()).resolves.toEqual(
      providers,
    );
    expect(requested).toEqual(["chrome-extension://abc/core/providers.json"]);
  });
});
