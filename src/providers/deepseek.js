window.DeepSeekProvider = {
  name: "DeepSeek",
  matches: ["*://chat.deepseek.com/*"],

  // DeepSeek's stop control has no label or test id; this matches the
  // stop icon's SVG path, which breaks whenever the icon is redrawn.
  generating: [{ selector: 'div[role="button"] svg path[d^="M2 4.88C2"]' }],

  getContainer: () => {
    return document.body;
  },

  getThemeColors: () => {
    const target = document.querySelector("._58b31c9") || document.body;
    const styles = window.getComputedStyle(target);

    return {
      background:
        styles.getPropertyValue("--dsw-alias-bg-base").trim() || "#151517",
      text:
        styles.getPropertyValue("--dsw-alias-brand-primary").trim() ||
        "#5686fe",
    };
  },

  test: {
    url: "https://chat.deepseek.com/",
    composer: "textarea#chat-input, textarea",
    // Written by hand from the signals above, not captured from the site.
    idle: '<textarea id="chat-input"></textarea><div role="button"><svg viewBox="0 0 16 16"><path d="M8.3 1.3L14 7"></path></svg></div>',
    generating:
      '<textarea id="chat-input"></textarea><div role="button"><svg viewBox="0 0 16 16"><path d="M2 4.88C2 3.68 2.97 2.7 4.18 2.7h7.64"></path></svg></div>',
  },
};

if (window.LLMRegistry) {
  window.LLMRegistry.register(window.DeepSeekProvider);
}
