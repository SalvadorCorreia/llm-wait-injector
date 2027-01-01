// No-op payload for the end-to-end test build. It renders nothing visible and
// counts mounts on <html> so the canary can spot flicker (several mounts for
// one response).
window.LLMPayload = {
  mount: function (container) {
    const root = document.documentElement;
    const mounts = Number(root.getAttribute("data-llm-wait-e2e-mounts") || 0);
    root.setAttribute("data-llm-wait-e2e-mounts", String(mounts + 1));
    container.setAttribute("data-llm-wait-e2e-payload", "");
  },
  unmount: function () {},
};
