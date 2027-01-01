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

  // The manifest already lists the provider scripts. Running them here with a
  // stand-in registry yields their names, so there is no second list.
  async function loadProviders() {
    const providers = [];
    window.LLMRegistry = { register: (provider) => providers.push(provider) };

    const paths = extAPI.runtime
      .getManifest()
      .content_scripts.flatMap((entry) => entry.js || [])
      .filter((path) => /(^|\/)providers\/[^/]+\.js$/.test(path));
    await Promise.all(
      paths.map(
        (path) =>
          new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = extAPI.runtime.getURL(path);
            script.async = false; // keep the manifest's order
            script.onload = resolve;
            script.onerror = () => reject(new Error(`Cannot load ${path}.`));
            document.head.append(script);
          }),
      ),
    );
    return providers;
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
