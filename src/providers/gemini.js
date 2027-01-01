window.GeminiProvider = {
  name: "Gemini",
  matches: ["*://gemini.google.com/*"],

  // The send button becomes the stop button while generating: its wrapper's
  // class changes from "submit" to "stop" in every interface language. The
  // label is translated, so it only backs the class up in English.
  generating: [
    { selector: "gem-icon-button.send-button.stop" },
    { selector: 'button[aria-label="Stop response"]' },
  ],

  // The prompt box; if it disappears the page layout changed.
  health: [{ selector: 'rich-textarea [contenteditable="true"]' }],

  getContainer: () => {
    return document.body;
  },

  getThemeColors: () => {
    const styles = window.getComputedStyle(document.body);
    return {
      background:
        styles.getPropertyValue("--gem-sys-color--surface").trim() || "#131314",
      text:
        styles.getPropertyValue("--gem-sys-color--primary").trim() || "#a8c7fa",
    };
  },

  test: {
    url: "https://gemini.google.com/app",
    composer:
      "rich-textarea [contenteditable='true'], [contenteditable='true']",
    // Cut down from the live page, 2026-12-31.
    idle: '<rich-textarea><div role="textbox" contenteditable="true"></div></rich-textarea><gem-icon-button class="send-button submit"><button aria-label="Send message"></button></gem-icon-button>',
    generating:
      '<rich-textarea><div role="textbox" contenteditable="true"></div></rich-textarea><gem-icon-button class="send-button stop"><button aria-label="Stop response"></button></gem-icon-button>',
  },
};

if (window.LLMRegistry) {
  window.LLMRegistry.register(window.GeminiProvider);
}
