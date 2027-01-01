window.DuckAIProvider = {
  name: "Duck.ai",
  matches: ["*://duck.ai/*"],

  // Only a focusable (tabindex="0") stop button counts, as the previous
  // implementation required.
  generating: [
    {
      selector: 'button[aria-label="Stop generating"]',
      attributes: { tabindex: "0" },
    },
  ],

  // The prompt box; if it disappears the page layout changed.
  health: [{ selector: 'textarea[name="user-prompt"]' }],

  getContainer: () => {
    return document.body;
  },

  getThemeColors: () => {
    const styles = window.getComputedStyle(document.body);
    const rootStyles = window.getComputedStyle(document.documentElement);

    return {
      background:
        rootStyles.getPropertyValue("--theme-col-bg-page").trim() ||
        styles.backgroundColor ||
        "#161616",
      text:
        rootStyles.getPropertyValue("--theme-col-bg-button-primary").trim() ||
        "#7295f6",
    };
  },

  test: {
    url: "https://duck.ai/",
    composer: "textarea[name='user-prompt'], textarea",
    // Written by hand from the signals above, not captured from the site.
    idle: '<textarea name="user-prompt"></textarea><button aria-label="Stop generating" tabindex="-1">Stop</button><button aria-label="Send" tabindex="0">Send</button>',
    generating:
      '<textarea name="user-prompt"></textarea><button aria-label="Stop generating" tabindex="0">Stop</button>',
  },
};

if (window.LLMRegistry) {
  window.LLMRegistry.register(window.DuckAIProvider);
}
