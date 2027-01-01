window.ClaudeProvider = {
  name: "Claude",
  urlMatch: /^https:\/\/claude\.ai\//,

  // The stop button is identified by its aria-label. Matches inside an
  // `inert` container are ignored, as the previous implementation did.
  generating: [
    { selector: 'button[aria-label="Stop response"]', notInside: "[inert]" },
  ],

  getContainer: () => {
    return document.body;
  },

  getThemeColors: () => {
    const styles = window.getComputedStyle(document.body);
    return {
      background: styles.getPropertyValue("--cds-page-bg").trim() || "#151515",
      text: styles.getPropertyValue("--cds-fill-brand").trim() || "#c6613f",
    };
  },
};

if (window.LLMRegistry) {
  window.LLMRegistry.register(window.ClaudeProvider);
}
