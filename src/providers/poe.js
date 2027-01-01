window.PoeProvider = {
  name: "Poe",
  matches: ["*://poe.com/*"],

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

  test: {
    url: "https://poe.com/",
    composer: "textarea",
    // Written by hand from the signals above, not captured from the site.
    idle: '<textarea class="GrowingTextArea_textArea__abc12"></textarea><button class="ChatMessageSendButton_sendButton__x1y2z">Send</button>',
    generating:
      '<textarea class="GrowingTextArea_textArea__abc12"></textarea><button><div class="ChatStopMessageButton_AnimatedStopIcon__q9w8e"></div></button>',
  },
};

if (window.LLMRegistry) {
  window.LLMRegistry.register(window.PoeProvider);
}
