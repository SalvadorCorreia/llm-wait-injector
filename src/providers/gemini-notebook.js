window.GeminiNotebookProvider = {
  name: "Gemini Notebook",
  matches: ["*://notebook.google.com/notebook/*"],

  generating: [{ selector: 'button[aria-label="Stop generating"]' }],

  getContainer: () => {
    return document.body;
  },

  getThemeColors: () => {
    const styles = window.getComputedStyle(document.body);

    return {
      background:
        styles.getPropertyValue("--nlm-fills-surface-page").trim() || "#1a1d22",
      text: styles.getPropertyValue("--mat-sys-primary").trim() || "#a8c7fa",
    };
  },

  test: {
    url: "https://notebook.google.com/notebook/",
    composer: "textarea, [contenteditable='true']",
    // Written by hand from the signals above, not captured from the site.
    idle: '<textarea aria-label="Query box"></textarea><button aria-label="Submit">Submit</button>',
    generating:
      '<textarea aria-label="Query box"></textarea><button aria-label="Stop generating">Stop</button>',
  },
};

if (window.LLMRegistry) {
  window.LLMRegistry.register(window.GeminiNotebookProvider);
}
