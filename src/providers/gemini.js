window.GeminiProvider = {
  name: "Gemini",
  urlMatch: /^https:\/\/gemini\.google\.com\//,

  // The send button turns into the stop button by changing its aria-label.
  generating: [{ selector: 'button[aria-label="Stop response"]' }],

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
