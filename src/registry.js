/*
  Provider contract. Each provider file (e.g. providers/chatgpt.js) calls
  window.LLMRegistry.register() with an object like:

  {
    name: "ProviderName",          // unique display name, also the settings key
    // Pages where the provider is active, as WebExtension match patterns.
    // Extensions' manifests are generated from the same list.
    matches: ["*://chat.example.com/*"],

    // How to tell that the model is generating. Preferred: a list of
    // signals (see detect.js); the provider is generating when any matches.
    generating: [{ selector: '[data-testid="stop-button"]' }],
    // Legacy alternative: isGenerating: () => boolean

    // Optional: signals that must match on a healthy, idle chat page (for
    // example the prompt box). Used by the tests to notice that the site
    // changed before users do.
    health: [{ selector: "#prompt-textarea" }],

    getContainer: () => HTMLElement, // optional, defaults to document.body
    getThemeColors: () => ({ background: "css color", text: "css color" }),

    // For the tests only; the extension never reads it.
    test: {
      url: "https://chat.example.com/",  // page where a new chat starts
      composer: "#prompt-textarea",      // the prompt box
      submitKey: "Enter",                // optional, "Enter" by default
      idle: "<textarea>...",             // the page's relevant HTML while idle
      generating: "<textarea>...",       // and while a response streams
    },
  }

  The registered provider always exposes isGenerating(), and
  findGeneratingMatch() / isHealthy() when signals are declared.
*/
window.LLMRegistry = {
  providers: [],

  /** Converts a match pattern such as "*://*.example.com/*" to a RegExp. */
  patternToRegExp: function (pattern) {
    const parts = /^(\*|https?):\/\/(\*\.)?([^/*]+)(\/.*)$/.exec(pattern);
    if (!parts) throw new TypeError(`Invalid match pattern "${pattern}".`);
    const [, scheme, subdomains, host, path] = parts;
    const escape = (text) => text.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(
      `^${scheme === "*" ? "https?" : scheme}://` +
        (subdomains ? "(?:[^/]+\\.)?" : "") +
        escape(host) +
        path.split("*").map(escape).join(".*") +
        "$",
    );
  },

  register: function (definition) {
    const fail = (message) => {
      const label = definition && definition.name ? definition.name : "?";
      throw new TypeError(`Invalid provider "${label}": ${message}`);
    };

    if (!definition || typeof definition !== "object") fail("not an object");
    if (typeof definition.name !== "string" || !definition.name.trim()) {
      fail("`name` must be a non-empty string.");
    }
    if (!Array.isArray(definition.matches) || !definition.matches.length) {
      fail("`matches` must be a non-empty list of match patterns.");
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
    const urlPatterns = definition.matches.map(this.patternToRegExp);
    provider.matchesUrl = (url) => urlPatterns.some((p) => p.test(url));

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
    return this.providers.find((provider) => provider.matchesUrl(currentUrl));
  },
};
