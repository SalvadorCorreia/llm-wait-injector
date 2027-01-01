/*
  Provider on/off toggles for an extension's popup or options page.

    <div id="provider-list"></div>
    <script src="../core/src/ui/provider-list.js"></script>
    <script>
      window.LLMProviderList.render(document.getElementById("provider-list"));
    </script>

  Each provider becomes:
    <label class="toggle-row">
      <span>Name</span><input type="checkbox" class="provider-toggle">
    </label>
  Unchecking a box adds the provider's name to `disabledProviders` in
  storage.local, which the injector reads.
*/
(function initProviderList() {
  const extAPI = typeof browser !== "undefined" ? browser : chrome;

  // Resolved while this script runs: providers.json sits two levels up.
  const PROVIDERS_URL = document.currentScript
    ? new URL("../../providers.json", document.currentScript.src).href
    : null;

  async function loadProviders() {
    if (!PROVIDERS_URL) throw new Error("Cannot locate providers.json.");
    const response = await fetch(PROVIDERS_URL);
    if (!response.ok) {
      throw new Error(`Loading providers.json failed (${response.status}).`);
    }
    return (await response.json()).providers;
  }

  // Writes are chained so quickly toggling two providers cannot make one
  // read-modify-write overwrite the other.
  let pendingWrite = Promise.resolve();

  function setEnabled(name, enabled) {
    pendingWrite = pendingWrite
      .catch(() => {})
      .then(async () => {
        const { disabledProviders } = await extAPI.storage.local.get({
          disabledProviders: [],
        });
        const next = disabledProviders.filter((p) => p !== name);
        if (!enabled) next.push(name);
        await extAPI.storage.local.set({ disabledProviders: next });
      });
    return pendingWrite;
  }

  async function render(listElement, options = {}) {
    const providers = options.providers || (await loadProviders());
    const { disabledProviders } = await extAPI.storage.local.get({
      disabledProviders: [],
    });

    listElement.replaceChildren();
    for (const provider of providers) {
      const label = document.createElement("label");
      label.className = "toggle-row";

      const span = document.createElement("span");
      span.textContent = provider.name;

      const input = document.createElement("input");
      input.type = "checkbox";
      input.className = "provider-toggle";
      input.value = provider.name;
      input.checked = !disabledProviders.includes(provider.name);
      input.addEventListener("change", () => {
        setEnabled(provider.name, input.checked).catch((e) =>
          console.error("Saving provider setting failed:", e),
        );
      });

      label.append(span, input);
      listElement.appendChild(label);
    }
  }

  window.LLMProviderList = { render, loadProviders };
})();
