import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import FakeTimers from "@sinonjs/fake-timers";

export const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

export function readSource(relativePath) {
  return readFileSync(path.join(ROOT, relativePath), "utf8");
}

/**
 * Minimal in-memory stand-in for the promise-based WebExtension API surface
 * the core uses (storage.local, storage.onChanged, runtime.sendMessage).
 */
export function createExtensionApi(initialStorage = {}) {
  const store = structuredClone(initialStorage);
  const changeListeners = [];
  const messageListeners = [];
  const messages = [];

  const pick = (keys) => {
    if (keys === null || keys === undefined) return structuredClone(store);
    if (typeof keys === "string") keys = [keys];
    if (Array.isArray(keys)) {
      return Object.fromEntries(
        keys.filter((k) => k in store).map((k) => [k, store[k]]),
      );
    }
    return Object.fromEntries(
      Object.entries(keys).map(([k, fallback]) => [
        k,
        k in store ? structuredClone(store[k]) : fallback,
      ]),
    );
  };

  const api = {
    storage: {
      local: {
        get: async (keys) => pick(keys),
        set: async (items) => {
          const changes = {};
          for (const [key, value] of Object.entries(items)) {
            changes[key] = { oldValue: store[key], newValue: value };
            store[key] = structuredClone(value);
          }
          changeListeners.forEach((listener) => listener(changes, "local"));
        },
      },
      onChanged: {
        addListener: (listener) => changeListeners.push(listener),
      },
    },
    runtime: {
      sendMessage: async (message) => {
        messages.push(message);
        for (const listener of messageListeners) {
          listener(message, { tab: { id: 1 } });
        }
      },
      onMessage: {
        addListener: (listener) => messageListeners.push(listener),
      },
    },
  };

  /** Delivers a message to background listeners with an explicit sender. */
  const deliver = (message, sender = { tab: { id: 1 } }) => {
    for (const listener of messageListeners) listener(message, sender);
  };

  return { api, store, messages, deliver };
}

/**
 * Creates an isolated jsdom window with the extension API stubbed in, and
 * optionally fake timers installed on that window.
 */
export function createEnv({
  url = "https://example.com/",
  html = "<!DOCTYPE html><html><head></head><body></body></html>",
  storage = {},
  fakeTimers = false,
} = {}) {
  const dom = new JSDOM(html, { url, runScripts: "outside-only" });
  const { window } = dom;
  const extension = createExtensionApi(storage);
  window.chrome = extension.api;

  const clock = fakeTimers
    ? FakeTimers.withGlobal(window).install({
        toFake: [
          "setTimeout",
          "clearTimeout",
          "setInterval",
          "clearInterval",
          "Date",
          "performance",
        ],
      })
    : null;

  return {
    dom,
    window,
    document: window.document,
    extension,
    clock,
    load(...relativePaths) {
      for (const relativePath of relativePaths) {
        window.eval(readSource(relativePath));
      }
    },
    close() {
      if (clock) clock.uninstall();
      window.close();
    },
  };
}
