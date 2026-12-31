window.GoogleAiStudioProvider = {
  name: "Google AI Studio",
  urlMatch: /^https:\/\/aistudio\.google\.com\//,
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
};

if (window.LLMRegistry) {
  window.LLMRegistry.register(window.GoogleAiStudioProvider);
}
