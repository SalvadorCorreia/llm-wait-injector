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

  it("does not report a wait when the container is missing", async () => {
    env = await bootInjector();
    env.state.container = null;

    await env.setGenerating(true, 1000);

    expect(env.root()).toBeNull();
    expect(env.messageTypes()).not.toContain("START_WAIT");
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
