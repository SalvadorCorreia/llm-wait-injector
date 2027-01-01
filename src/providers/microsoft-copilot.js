window.MicrosoftCopilotProvider = {
  name: "Microsoft Copilot",
  // copilot.microsoft.com now redirects to copilot.com; match both.
  matches: ["*://copilot.microsoft.com/*", "*://copilot.com/*"],

  generating: [{ selector: '[data-testid="stop-button"]' }],

  getContainer: () => {
    return document.body;
  },

  getThemeColors: () => {
    const rootStyles = window.getComputedStyle(document.documentElement);
    const bodyStyles = window.getComputedStyle(document.body);

    return {
      background:
        rootStyles.getPropertyValue("--color-stone-150").trim() ||
        bodyStyles.backgroundColor ||
        "#f8f4f1",
      text:
        rootStyles.getPropertyValue("--color-accent-550").trim() ||
        bodyStyles.color ||
        "#5369b6",
    };
  },

  test: {
    url: "https://copilot.com/",
    composer: "textarea#userInput, textarea",
    // Written by hand from the signals above, not captured from the site.
    idle: '<textarea id="userInput"></textarea><button data-testid="submit-button">Send</button>',
    generating:
      '<textarea id="userInput"></textarea><button data-testid="stop-button">Stop</button>',
  },
};

if (window.LLMRegistry) {
  window.LLMRegistry.register(window.MicrosoftCopilotProvider);
}
