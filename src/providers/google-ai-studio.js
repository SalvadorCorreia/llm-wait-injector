window.GoogleAiStudioProvider = {
  name: "Google AI Studio",
  matches: ["*://aistudio.google.com/*"],
  generating: [{ selector: "ms-run-button .spin" }],
  getContainer: () => {
    return document.body;
  },
  getThemeColors: () => {
    const bodyStyles = window.getComputedStyle(document.body);
    const rootStyles = window.getComputedStyle(document.documentElement);

    return {
      background:
        bodyStyles.backgroundColor !== "rgba(0, 0, 0, 0)" &&
        bodyStyles.backgroundColor
          ? bodyStyles.backgroundColor
          : "#ffffff",
      text:
        rootStyles
          .getPropertyValue(
            "--mat-pseudo-checkbox-minimal-selected-checkmark-color",
          )
          .trim() || "#1a73e8",
    };
  },

  test: {
    url: "https://aistudio.google.com/prompts/new_chat",
    composer: "ms-prompt-input-wrapper textarea, textarea",
    submitKey: "Control+Enter",
    // Written by hand from the signals above, not captured from the site.
    idle: '<textarea aria-label="Type something"></textarea><ms-run-button><button><span class="run-icon"></span>Run</button></ms-run-button>',
    generating:
      '<textarea aria-label="Type something"></textarea><ms-run-button><button><span class="spin"></span>Stop</button></ms-run-button>',
  },
};

if (window.LLMRegistry) {
  window.LLMRegistry.register(window.GoogleAiStudioProvider);
}
