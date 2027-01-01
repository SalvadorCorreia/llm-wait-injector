window.MetaAIProvider = {
  name: "Meta AI",
  matches: ["*://*.meta.ai/*"],
  generating: [{ selector: '[data-testid="composer-stop-button"]' }],
  getContainer: () => {
    return document.body;
  },
  getThemeColors: () => {
    const rootStyles = window.getComputedStyle(document.documentElement);
    const bodyStyles = window.getComputedStyle(document.body);

    // Check body first, fallback to root, then hardcoded fallback
    const getVar = (varName, fallback) =>
      bodyStyles.getPropertyValue(varName).trim() ||
      rootStyles.getPropertyValue(varName).trim() ||
      fallback;

    return {
      background: getVar("--background-primary", "#181819"),
      text: getVar("--accent", "#0064d4"),
    };
  },

  test: {
    url: "https://www.meta.ai/",
    composer: "[contenteditable='true'], textarea",
    // Written by hand from the signals above, not captured from the site.
    idle: '<div contenteditable="true"></div><div data-testid="composer-send-button" role="button">Send</div>',
    generating:
      '<div contenteditable="true"></div><div data-testid="composer-stop-button" role="button">Stop</div>',
  },
};

if (window.LLMRegistry) {
  window.LLMRegistry.register(window.MetaAIProvider);
}
