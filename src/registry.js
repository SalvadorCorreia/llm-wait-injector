/*
  Provider contract. Each provider file (e.g. providers/chatgpt.js) calls
  window.LLMRegistry.register() with an object like:

  {
    name: "ProviderName",          // unique display name, also the settings key
    // Pages where the provider is active, tested against the full URL.
    // Anchor it to the origin: another site's URL can contain this host,
    // for example in a search query.
    urlMatch: /^https:\/\/chat\.example\.com\//,

    // How to tell that the model is generating. Preferred: a list of
    // signals (see detect.js); the provider is generating when any matches.
    generating: [{ selector: '[data-testid="stop-button"]' }],
    // Legacy alternative: isGenerating: () => boolean

    // Optional: signals that must match on a healthy, idle chat page (for
    // example the prompt box). Used by tests and the live canary to notice
    // that the site changed before users do.
    health: [{ selector: "#prompt-textarea" }],

    getContainer: () => HTMLElement, // optional, defaults to document.body
    getThemeColors: () => ({ background: "css color", text: "css color" }),
  }

  The registered provider always exposes isGenerating(), and
  findGeneratingMatch() / isHealthy() when signals are declared.
*/
window.LLMRegistry = {
  providers: [],

  register: function (definition) {
    const fail = (message) => {
      const label = definition && definition.name ? definition.name : "?";
      throw new TypeError(`Invalid provider "${label}": ${message}`);
    };

    if (!definition || typeof definition !== "object") fail("not an object");
    if (typeof definition.name !== "string" || !definition.name.trim()) {
      fail("`name` must be a non-empty string.");
    }
    if (
      Object.prototype.toString.call(definition.urlMatch) !== "[object RegExp]"
    ) {
      fail("`urlMatch` must be a RegExp.");
    }
    if (this.providers.some((p) => p.name === definition.name)) {
      fail("a provider with this name is already registered.");
    }

    const hasSignals = definition.generating !== undefined;
    const hasFunction = typeof definition.isGenerating === "function";
    if (hasSignals === hasFunction) {
      fail("define exactly one of `generating` or `isGenerating`.");
    }

    const usesSignals = hasSignals || definition.health !== undefined;
    if (usesSignals && !window.LLMDetect) {
      fail("detect.js must be loaded before providers that declare signals.");
    }

    const provider = { ...definition };

    if (typeof provider.getContainer !== "function") {
      provider.getContainer = () => document.body;
    }

    if (hasSignals) {
      const signals = window.LLMDetect.normalizeSignals(definition.generating);
      provider.generating = signals;
      provider.findGeneratingMatch = () =>
        window.LLMDetect.findMatch(document, signals);
      provider.isGenerating = () =>
        window.LLMDetect.anyMatch(document, signals);
    }

    if (definition.health !== undefined) {
      const signals = window.LLMDetect.normalizeSignals(definition.health);
      provider.health = signals;
      provider.isHealthy = () => window.LLMDetect.anyMatch(document, signals);
    }

    this.providers.push(provider);
    return provider;
  },

  getActiveProvider: function () {
    const currentUrl = window.location.href;
    return this.providers.find((provider) => {
      provider.urlMatch.lastIndex = 0;
      return provider.urlMatch.test(currentUrl);
    });
  },
};
