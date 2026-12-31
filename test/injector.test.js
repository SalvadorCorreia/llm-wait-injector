import { afterEach, describe, expect, it } from "vitest";
import { bootInjector } from "./helpers/injector.js";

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

    await env.setGenerating(false, 0);
    expect(env.extension.messages).toEqual([
      { type: "WAIT_DONE", durationMs: 5000 },
    ]);
  });

  it("reports a running wait when the page is hidden for good", async () => {
    env = await bootInjector();
    await env.setGenerating(true, 3000);

    env.window.dispatchEvent(new env.window.Event("pagehide"));

    expect(env.extension.messages).toEqual([
      { type: "WAIT_DONE", durationMs: 3000 },
    ]);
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

  it("unmounts when an SPA navigation leaves the chat page", async () => {
    env = await bootInjector();
    await env.setGenerating(true, 1000);

    env.window.history.pushState({}, "", "/settings");
    await env.clock.tickAsync(0);

    expect(env.root()).toBeNull();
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
