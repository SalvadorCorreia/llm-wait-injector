import { createEnv } from "./env.js";

export const FAKE_URL = "https://fake.example/chat";

/**
 * Boots the real injector against a controllable fake provider and payload.
 * Flip `env.state.generating` and call `env.touch()` to simulate the host page
 * changing, then advance `env.clock`.
 */
export async function bootInjector({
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
