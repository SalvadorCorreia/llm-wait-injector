window.ChatGPTProvider = {
  name: "ChatGPT",
  matches: ["*://chatgpt.com/*"],

  generating: [{ selector: '[data-testid="stop-button"]' }],

  getContainer: () => {
    return document.body;
  },

  getThemeColors: () => {
    const rootStyles = window.getComputedStyle(document.documentElement);
    const bodyStyles = window.getComputedStyle(document.body);

    return {
      background:
        rootStyles.getPropertyValue("--main-surface-background").trim() ||
        bodyStyles.backgroundColor ||
        "#212121",
      text: bodyStyles.color || "#ececec",
    };
  },

  test: {
    url: "https://chatgpt.com/",
    composer: "#prompt-textarea, textarea, [contenteditable='true']",
    // Written by hand from the signals above, not captured from the site.
    idle: '<form><div id="prompt-textarea" contenteditable="true"></div><button data-testid="send-button" aria-label="Send prompt">Send</button></form>',
    generating:
      '<form><div id="prompt-textarea" contenteditable="true"></div><button data-testid="stop-button" aria-label="Stop streaming">Stop</button></form>',
  },
};

if (window.LLMRegistry) {
  window.LLMRegistry.register(window.ChatGPTProvider);
}
