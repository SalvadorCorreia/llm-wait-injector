import { afterEach, describe, expect, it } from "vitest";
import { createEnv } from "./env.js";

const FAKE_URL = "https://fake.example/chat";

/**
 * Boots the real injector against a controllable fake provider and payload.
 * Flip `env.state.generating` and call `env.touch()` to simulate the host page
 * changing, then advance `env.clock`.
 */
async function bootInjector({
  storage = {},
  url = FAKE_URL,
  provider = "",
  payload = "",
  before = "",
  withDetect = false,
} = {}) {
  const env = createEnv({ url, storage, fakeTimers: true });
  if (withDetect) env.load("src/detect.js");
  env.load("src/registry.js", "src/settings.js");
  if (before) env.window.eval(before);
  env.window.eval(`
    window.__state = { generating: false, container: document.body };
    window.LLMRegistry.register({
      name: "Fake",
      matches: ["*://fake.example/chat*"],
      isGenerating: () => window.__state.generating,
      getContainer: () => window.__state.container,
      getThemeColors: () => ({ background: "#000", text: "#fff" }),
      ${provider}
    });
    window.LLMPayload = {
      mounts: 0,
      unmounts: 0,
      mount(container, theme) {
        this.mounts++;
        const marker = document.createElement("span");
        marker.className = "fake-payload";
        container.appendChild(marker);
      },
      unmount() {
        this.unmounts++;
      },
      ${payload}
    };
  `);
  env.load("src/injector.js");
  await env.clock.tickAsync(0);

  env.state = env.window.__state;
  env.payload = env.window.LLMPayload;
  env.root = () => env.document.getElementById("llm-wait-injector-root");
  env.messageTypes = () => env.extension.messages.map((m) => m.type);
  env.touch = () => {
    env.document.body.appendChild(env.document.createElement("i"));
  };
  env.setGenerating = async (value, waitMs = 0) => {
    env.state.generating = value;
    env.touch();
    await env.clock.tickAsync(waitMs);
  };
  return env;
}

let env;
afterEach(() => env?.close());

describe("injector lifecycle", () => {
  it("mounts the payload while generating and unmounts afterwards", async () => {
    env = await bootInjector();

    await env.setGenerating(true, 1000);
    expect(env.root()).not.toBeNull();
    expect(env.payload.mounts).toBe(1);

    await env.setGenerating(false, 1000);
    expect(env.root()).toBeNull();
    expect(env.payload.unmounts).toBe(1);
  });

  it("reports the duration of each wait once it ends", async () => {
    env = await bootInjector();

    await env.setGenerating(true, 5000);
    expect(env.extension.messages).toEqual([]);

    await env.setGenerating(false, 1000);
    expect(env.extension.messages).toEqual([
      { type: "WAIT_DONE", durationMs: 5000 },
    ]);
  });

  it("reports a running wait when the page is hidden for good", async () => {
    env = await bootInjector();
    await env.setGenerating(true, 3050);

    env.window.dispatchEvent(new env.window.Event("pagehide"));

    // Generation is first noticed by the coalesced check 50ms in.
    expect(env.extension.messages).toEqual([
      { type: "WAIT_DONE", durationMs: 3000 },
    ]);
  });

  it("treats a truthy isGenerating() result as generating", async () => {
    env = await bootInjector({
      provider: `isGenerating: () =>
        window.__state.generating ? document.body : null,`,
    });

    await env.setGenerating(true, 1000);
    expect(env.root()).not.toBeNull();
  });

  it("does not report a wait when the container is missing", async () => {
    env = await bootInjector();
    env.state.container = null;

    await env.setGenerating(true, 1000);

    expect(env.root()).toBeNull();
    expect(env.messageTypes()).toEqual([]);
  });

  it("does not report a wait when the payload throws on mount", async () => {
    env = await bootInjector({
      payload: `mount() { throw new Error("boom"); },`,
    });
    const errors = [];
    env.window.console.error = (...args) => errors.push(args);

    await env.setGenerating(true, 1000);

    expect(env.root()).toBeNull();
    expect(env.messageTypes()).toEqual([]);
    expect(errors.length).toBe(1);
  });

  it("retries a failed mount on the next generation", async () => {
    env = await bootInjector({
      payload: `failNext: true,
        mount(container) {
          this.mounts++;
          if (this.failNext) {
            this.failNext = false;
            throw new Error("boom");
          }
        },`,
    });
    env.window.console.error = () => {};

    await env.setGenerating(true, 1000);
    expect(env.root()).toBeNull();

    await env.setGenerating(false, 1000);
    await env.setGenerating(true, 1000);
    expect(env.root()).not.toBeNull();
    expect(env.payload.mounts).toBe(2);
  });

  it("does not mount on pages the provider does not match", async () => {
    env = await bootInjector({ url: "https://fake.example/settings" });

    await env.setGenerating(true, 1000);
    expect(env.root()).toBeNull();
  });

  it("does not mount for a disabled provider", async () => {
    env = await bootInjector({ storage: { disabledProviders: ["Fake"] } });

    await env.setGenerating(true, 1000);
    expect(env.root()).toBeNull();
  });

  it("unmounts when the provider is disabled mid-generation", async () => {
    env = await bootInjector();
    await env.setGenerating(true, 1000);
    expect(env.root()).not.toBeNull();

    await env.window.chrome.storage.local.set({ disabledProviders: ["Fake"] });
    await env.clock.tickAsync(0);

    expect(env.root()).toBeNull();
  });

  it("notices an SPA navigation on the next DOM change", async () => {
    env = await bootInjector();
    await env.setGenerating(true, 1000);

    env.window.history.pushState({}, "", "/settings");
    env.touch();
    await env.clock.tickAsync(60);

    expect(env.root()).toBeNull();
  });

  it("notices an SPA navigation through polling when the DOM is quiet", async () => {
    env = await bootInjector();
    await env.setGenerating(true, 1000);

    env.window.history.pushState({}, "", "/settings");
    await env.clock.tickAsync(1000);

    expect(env.root()).toBeNull();
  });

  it("keeps a running wait across navigations within the provider", async () => {
    env = await bootInjector();
    await env.setGenerating(true, 50);

    // The site moves from the new-chat page to the conversation's own URL
    // as the response starts streaming.
    env.window.history.pushState({}, "", "/chat/123");
    env.touch();
    await env.clock.tickAsync(2000);
    expect(env.root()).not.toBeNull();

    await env.setGenerating(false, 2000);
    expect(env.payload.mounts).toBe(1);
    expect(env.extension.messages).toEqual([
      { type: "WAIT_DONE", durationMs: 2050 },
    ]);
  });

  it("re-detects the provider after navigating back to a chat", async () => {
    env = await bootInjector({ url: "https://fake.example/settings" });
    env.state.generating = true;

    env.window.history.pushState({}, "", "/chat");
    await env.clock.tickAsync(1500);

    expect(env.root()).not.toBeNull();
  });
});

describe("injector change detection", () => {
  it("coalesces a burst of DOM mutations into a single check", async () => {
    env = await bootInjector({
      provider: `isGenerating: () => {
        window.__checks = (window.__checks || 0) + 1;
        return false;
      },`,
    });
    env.window.__checks = 0;

    for (let i = 0; i < 100; i++) env.touch();
    await env.clock.tickAsync(60);

    expect(env.window.__checks).toBe(1);
  });

  it("ignores attribute changes no signal can depend on", async () => {
    env = await bootInjector({
      provider: `isGenerating: () => {
        window.__checks = (window.__checks || 0) + 1;
        return false;
      },`,
    });
    env.window.__checks = 0;

    env.document.body.setAttribute("data-scroll-position", "120");
    await env.clock.tickAsync(60);
    expect(env.window.__checks).toBe(0);

    env.document.body.setAttribute("aria-label", "Stop");
    await env.clock.tickAsync(60);
    expect(env.window.__checks).toBe(1);
  });
});

describe("injector navigation races", () => {
  it("ignores a settings read that finishes after the URL changed", async () => {
    env = await bootInjector({
      before: `
        const get = chrome.storage.local.get;
        chrome.storage.local.get = (keys) =>
          new Promise((resolve) => setTimeout(() => resolve(get(keys)), 200));
      `,
      url: "https://fake.example/chat",
    });
    env.state.generating = true;

    // Leave the chat page while the first settings read is still pending.
    env.window.history.pushState({}, "", "/settings");
    env.touch();
    await env.clock.tickAsync(2000);

    expect(env.root()).toBeNull();
  });
});

describe("injector debouncing", () => {
  it("waits for generation to hold before mounting", async () => {
    env = await bootInjector();

    await env.setGenerating(true, 150);
    expect(env.root()).toBeNull();

    await env.clock.tickAsync(100);
    expect(env.root()).not.toBeNull();
  });

  it("ignores a generating blip shorter than the mount delay", async () => {
    env = await bootInjector();

    await env.setGenerating(true, 100);
    await env.setGenerating(false, 2000);

    expect(env.payload.mounts).toBe(0);
    expect(env.extension.messages).toEqual([]);
  });

  it("keeps the payload through a short idle gap and counts one wait", async () => {
    env = await bootInjector();

    await env.setGenerating(true, 2000);
    await env.setGenerating(false, 300); // e.g. between two tool calls
    expect(env.root()).not.toBeNull();
    await env.setGenerating(true, 2000);
    await env.setGenerating(false, 2000);

    expect(env.payload.mounts).toBe(1);
    expect(env.payload.unmounts).toBe(1);
    expect(env.extension.messages).toHaveLength(1);
  });

  it("logs a throwing provider once instead of on every check", async () => {
    env = await bootInjector({
      provider: `isGenerating: () => { throw new Error("selector broke"); },`,
      before: `
        window.__errors = [];
        console.error = (...args) => window.__errors.push(args);
      `,
    });
    const errors = env.window.__errors;

    for (let i = 0; i < 20; i++) {
      env.touch();
      await env.clock.tickAsync(100);
    }

    expect(errors).toHaveLength(1);
    expect(env.root()).toBeNull();
  });
});

describe("injector self-healing", () => {
  it("remounts when the host page removes the payload root", async () => {
    env = await bootInjector();
    await env.setGenerating(true, 1000);

    env.root().remove();
    await env.clock.tickAsync(100);

    expect(env.root()).not.toBeNull();
    expect(env.payload.mounts).toBe(2);
    expect(env.extension.messages).toEqual([]);

    await env.setGenerating(false, 1000);
    expect(env.extension.messages).toEqual([
      { type: "WAIT_DONE", durationMs: 1100 },
    ]);
  });
});

describe("injector debug mode", () => {
  const attrs = (env) =>
    Object.fromEntries(
      [...env.document.documentElement.attributes]
        .filter((a) => a.name.startsWith("data-llm-wait-"))
        .map((a) => [a.name.replace("data-llm-wait-", ""), a.value]),
    );

  const signalProvider = `
    isGenerating: undefined,
    generating: [{ selector: "#stop" }],
    health: [{ selector: "#composer" }],
  `;

  it("publishes nothing unless debug mode is enabled", async () => {
    env = await bootInjector();
    await env.setGenerating(true, 1000);

    expect(attrs(env)).toEqual({});
  });

  it("publishes the detection state when debug mode is enabled", async () => {
    env = await bootInjector({
      before: `window.LLMWaitDebug = true;`,
      provider: signalProvider,
      withDetect: true,
    });
    env.document.body.innerHTML = `<textarea id="composer"></textarea>`;
    await env.clock.tickAsync(100);

    expect(attrs(env)).toEqual({
      provider: "Fake",
      enabled: "true",
      raw: "idle",
      state: "idle",
      health: "ok",
    });

    env.document.body.insertAdjacentHTML("beforeend", `<b id="stop">x</b>`);
    await env.clock.tickAsync(1000);

    expect(attrs(env)).toMatchObject({
      raw: "generating",
      state: "mounted",
      signal: "#stop",
    });
  });

  it("clears the attributes when leaving the provider's pages", async () => {
    env = await bootInjector({ before: `window.LLMWaitDebug = true;` });
    await env.clock.tickAsync(100);
    expect(attrs(env).provider).toBe("Fake");

    env.window.history.pushState({}, "", "/settings");
    await env.clock.tickAsync(1000);

    expect(attrs(env)).toEqual({});
  });
});
