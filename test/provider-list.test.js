import { afterEach, describe, expect, it } from "vitest";
import { createEnv } from "./helpers/env.js";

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
  it("runs the provider scripts listed in the manifest, in order", async () => {
    boot();
    env.window.chrome.runtime.getManifest = () => ({
      content_scripts: [
        { css: ["a.css"] },
        {
          js: [
            "core/src/registry.js",
            "core/src/providers/claude.js",
            "core/src/providers/gemini.js",
            "payload/index.js",
          ],
        },
      ],
    });
    env.window.chrome.runtime.getURL = (path) =>
      `chrome-extension://abc/${path}`;
    // jsdom does not load scripts here: run them when they are inserted.
    env.document.head.append = (script) => {
      env.load(script.src.replace("chrome-extension://abc/core/", ""));
      script.onload();
    };

    const loaded = await env.window.LLMProviderList.loadProviders();
    expect(loaded.map((p) => p.name)).toEqual(["Claude", "Gemini"]);
  });
});
