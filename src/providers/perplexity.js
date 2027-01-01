window.PerplexityProvider = {
  name: "Perplexity",
  matches: ["*://www.perplexity.ai/*"],

  generating: [{ selector: '[aria-label="Stop response (Esc)"]' }],

  getContainer: () => {
    return document.body;
  },

  getThemeColors: () => {
    const rootStyles = window.getComputedStyle(document.documentElement);
    const bodyStyles = window.getComputedStyle(document.body);

    return {
      background:
        rootStyles.getPropertyValue("--surface-base").trim() ||
        bodyStyles.backgroundColor ||
        "#171615",
      text:
        rootStyles.getPropertyValue("--accent-fg-primary").trim() || "#4e99a3",
    };
  },

  test: {
    url: "https://www.perplexity.ai/",
    composer: "#ask-input, [contenteditable='true'], textarea",
    // Written by hand from the signals above, not captured from the site.
    idle: '<div id="ask-input" contenteditable="true"></div><button aria-label="Submit">Submit</button>',
    generating:
      '<div id="ask-input" contenteditable="true"></div><button aria-label="Stop response (Esc)">Stop</button>',
  },
};

if (window.LLMRegistry) {
  window.LLMRegistry.register(window.PerplexityProvider);
}
