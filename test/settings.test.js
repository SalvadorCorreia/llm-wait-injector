import { afterEach, describe, expect, it } from "vitest";
import { createEnv } from "./helpers/env.js";

let env;
afterEach(() => env?.close());

describe("LLMSettings", () => {
  it("fills in defaults when storage is empty", async () => {
    env = createEnv();
    env.load("src/settings.js");

    await expect(env.window.LLMSettings.getConfig()).resolves.toEqual({
      globalEnabled: true,
      disabledProviders: [],
      totalWaitTimeMs: 0,
    });
  });

  it("reports a provider as disabled when globally disabled", async () => {
    env = createEnv({ storage: { globalEnabled: false } });
    env.load("src/settings.js");

    await expect(
      env.window.LLMSettings.isProviderEnabled("Claude"),
    ).resolves.toBe(false);
  });

  it("reports a provider as disabled when listed in disabledProviders", async () => {
    env = createEnv({ storage: { disabledProviders: ["Claude"] } });
    env.load("src/settings.js");
    const { LLMSettings } = env.window;

    await expect(LLMSettings.isProviderEnabled("Claude")).resolves.toBe(false);
    await expect(LLMSettings.isProviderEnabled("Gemini")).resolves.toBe(true);
  });

  it("does not pass callbacks to the extension API", async () => {
    env = createEnv();
    const calls = [];
    const originalGet = env.window.chrome.storage.local.get;
    env.window.chrome.storage.local.get = (...args) => {
      calls.push(args.length);
      return originalGet(...args);
    };
    env.load("src/settings.js");

    await env.window.LLMSettings.getConfig();
    expect(calls).toEqual([1]);
  });
});
