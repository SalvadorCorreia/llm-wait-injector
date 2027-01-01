window.GrokProvider = {
  name: "Grok",
  matches: ["*://grok.com/*"],

  generating: [{ selector: '[aria-label="Stop model response"]' }],

  getContainer: () => {
    return document.body;
  },

  getThemeColors: () => {
    const bodyStyles = window.getComputedStyle(document.body);

    let bgColor = bodyStyles.backgroundColor;
    if (!bgColor || bgColor === "rgba(0, 0, 0, 0)") {
      bgColor = "rgb(19, 18, 17)";
    }

    return {
      background: bgColor,
      text: bodyStyles.color || "rgb(252, 252, 252)",
    };
  },

  test: {
    url: "https://grok.com/",
    composer: "textarea, [contenteditable='true']",
    // Written by hand from the signals above, not captured from the site.
    idle: '<textarea aria-label="Ask Grok anything"></textarea><button aria-label="Submit">Submit</button>',
    generating:
      '<textarea aria-label="Ask Grok anything"></textarea><button aria-label="Stop model response">Stop</button>',
  },
};

if (window.LLMRegistry) {
  window.LLMRegistry.register(window.GrokProvider);
}
