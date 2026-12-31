import { afterEach, describe, expect, it } from "vitest";
import { createEnv } from "./helpers/env.js";

let env;
afterEach(() => env?.close());

function boot(storage = { totalWaitTimeMs: 0 }) {
  env = createEnv({ storage });
  env.load("src/analytics-worker.js");
}

async function deliver(message, sender) {
  env.extension.deliver(message, sender);
  // Let the chained storage write settle.
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("analytics worker", () => {
  it("adds reported wait durations to the stored total", async () => {
    boot({ totalWaitTimeMs: 1000 });

    await deliver({ type: "WAIT_DONE", durationMs: 2500 });

    expect(env.extension.store.totalWaitTimeMs).toBe(3500);
  });

  it("does not lose updates when several waits end at once", async () => {
    boot();

    for (const durationMs of [100, 200, 300, 400]) {
      env.extension.deliver({ type: "WAIT_DONE", durationMs });
    }
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(env.extension.store.totalWaitTimeMs).toBe(1000);
  });

  it.each([
    ["a negative duration", { type: "WAIT_DONE", durationMs: -5 }],
    ["a non-numeric duration", { type: "WAIT_DONE", durationMs: "5" }],
    ["an infinite duration", { type: "WAIT_DONE", durationMs: Infinity }],
    ["an unknown message type", { type: "OTHER", durationMs: 5 }],
  ])("ignores %s", async (_label, message) => {
    boot();
    await deliver(message);

    expect(env.extension.store.totalWaitTimeMs).toBe(0);
  });

  it("ignores messages that do not come from a tab", async () => {
    boot();
    await deliver({ type: "WAIT_DONE", durationMs: 50 }, {});

    expect(env.extension.store.totalWaitTimeMs).toBe(0);
  });

  it("caps a single wait at one hour", async () => {
    boot();
    await deliver({ type: "WAIT_DONE", durationMs: 10 * 60 * 60 * 1000 });

    expect(env.extension.store.totalWaitTimeMs).toBe(60 * 60 * 1000);
  });
});
