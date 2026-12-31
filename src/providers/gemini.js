window.GeminiProvider = {
  name: "Gemini",
  urlMatch: /^https:\/\/gemini\.google\.com\//,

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
};

if (window.LLMRegistry) {
  window.LLMRegistry.register(window.GeminiProvider);
}
