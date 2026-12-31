window.PoeProvider = {
  name: "Poe",
  urlMatch: /^https:\/\/poe\.com\//,

  // Poe uses CSS-module class names; the stable part of the generated name
  // is matched as a substring.
  generating: [{ selector: '[class*="AnimatedStopIcon"]' }],

  getContainer: () => {
    return document.body;
  },

  getThemeColors: () => {
    const styles = window.getComputedStyle(document.body);
    return {
      background:
        styles.getPropertyValue("background-color") || "rgb(16, 16, 18)",
      text: styles.getPropertyValue("color") || "rgb(252, 252, 252)",
    };
  },
};

if (window.LLMRegistry) {
  window.LLMRegistry.register(window.PoeProvider);
}
