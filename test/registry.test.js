import { afterEach, describe, expect, it } from "vitest";
import { createEnv } from "./helpers/env.js";

let env;
afterEach(() => env?.close());

describe("LLMRegistry", () => {
  it("returns the first provider whose urlMatch matches the page URL", () => {
    env = createEnv({ url: "https://b.example/chat" });
    env.load("src/registry.js");
    const { LLMRegistry } = env.window;

    LLMRegistry.register({ name: "A", urlMatch: /a\.example/ });
    LLMRegistry.register({ name: "B", urlMatch: /b\.example/ });

    expect(LLMRegistry.getActiveProvider().name).toBe("B");
  });

  it("returns undefined when no provider matches", () => {
    env = createEnv({ url: "https://nothing.example/" });
    env.load("src/registry.js");

    expect(env.window.LLMRegistry.getActiveProvider()).toBeUndefined();
  });
});
