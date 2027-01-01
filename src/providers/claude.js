window.ClaudeProvider = {
  name: "Claude",
  matches: ["*://claude.ai/*"],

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

  test: {
    url: "https://claude.ai/new",
    composer: "div[contenteditable='true'], textarea",
    // Written by hand from the signals above, not captured from the site.
    idle: '<fieldset><div contenteditable="true"></div><button aria-label="Send message">Send</button></fieldset><div inert><button aria-label="Stop response">Stop</button></div>',
    generating:
      '<fieldset><div contenteditable="true"></div><button aria-label="Stop response">Stop</button></fieldset>',
  },
};

if (window.LLMRegistry) {
  window.LLMRegistry.register(window.ClaudeProvider);
}
