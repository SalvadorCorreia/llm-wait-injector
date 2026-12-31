/*
  Detection helpers shared by every provider.

  A "signal" describes one way to recognise a UI state, for example the stop
  button that only exists while a model is generating:

    {
      selector: 'button[data-testid="stop-button"]', // required CSS selector
      visible: true,          // optional, default true: ignore hidden matches
      notInside: "[inert]",   // optional: ignore matches inside this ancestor
      attributes: {           // optional: every attribute must match
        tabindex: "0",            // exact string match
        "aria-label": /^stop/i,   // or a RegExp
      },
    }

  A plain string is shorthand for { selector: "<string>" }.
  A list of signals matches when any one of them matches.
*/
(function initDetect() {
  const SIGNAL_KEYS = ["selector", "visible", "notInside", "attributes"];

  // Realm-safe: a RegExp created in another JS realm fails `instanceof`.
  function isRegExp(value) {
    return Object.prototype.toString.call(value) === "[object RegExp]";
  }

  function normalizeSignal(signal) {
    if (typeof signal === "string") signal = { selector: signal };

    if (!signal || typeof signal !== "object") {
      throw new TypeError("A signal must be a string or an object.");
    }
    for (const key of Object.keys(signal)) {
      if (!SIGNAL_KEYS.includes(key)) {
        throw new TypeError(`Unknown signal property "${key}".`);
      }
    }
    if (typeof signal.selector !== "string" || signal.selector.trim() === "") {
      throw new TypeError("A signal needs a non-empty `selector` string.");
    }
    if (signal.visible !== undefined && typeof signal.visible !== "boolean") {
      throw new TypeError("Signal `visible` must be a boolean.");
    }
    if (
      signal.notInside !== undefined &&
      (typeof signal.notInside !== "string" || signal.notInside.trim() === "")
    ) {
      throw new TypeError("Signal `notInside` must be a non-empty string.");
    }
    if (signal.attributes !== undefined) {
      if (!signal.attributes || typeof signal.attributes !== "object") {
        throw new TypeError("Signal `attributes` must be an object.");
      }
      for (const [name, expected] of Object.entries(signal.attributes)) {
        if (typeof expected !== "string" && !isRegExp(expected)) {
          throw new TypeError(
            `Signal attribute "${name}" must be a string or a RegExp.`,
          );
        }
      }
    }

    return Object.freeze({
      selector: signal.selector,
      visible: signal.visible !== false,
      notInside: signal.notInside || null,
      attributes: Object.freeze({ ...(signal.attributes || {}) }),
    });
  }

  function normalizeSignals(signals) {
    const list = Array.isArray(signals) ? signals : [signals];
    if (list.length === 0) {
      throw new TypeError("A signal list must not be empty.");
    }
    return Object.freeze(list.map(normalizeSignal));
  }

  function isVisible(element) {
    if (!element || !element.isConnected) return false;

    if (typeof element.checkVisibility === "function") {
      // Both option names: older engines only know checkVisibilityCSS.
      return element.checkVisibility({
        checkVisibilityCSS: true,
        visibilityProperty: true,
      });
    }

    // Fallback for environments without checkVisibility (and for jsdom).
    const view = element.ownerDocument.defaultView;
    for (let node = element; node; node = node.parentElement) {
      if (node.hidden) return false;
      if (view.getComputedStyle(node).display === "none") return false;
    }
    const visibility = view.getComputedStyle(element).visibility;
    return visibility !== "hidden" && visibility !== "collapse";
  }

  function attributesMatch(element, attributes) {
    for (const [name, expected] of Object.entries(attributes)) {
      const actual = element.getAttribute(name);
      if (actual === null) return false;
      if (isRegExp(expected)) {
        expected.lastIndex = 0;
        if (!expected.test(actual)) return false;
      } else if (actual !== expected) {
        return false;
      }
    }
    return true;
  }

  function elementMatches(element, signal) {
    if (signal.notInside && element.closest(signal.notInside)) return false;
    if (!attributesMatch(element, signal.attributes)) return false;
    if (signal.visible && !isVisible(element)) return false;
    return true;
  }

  /**
   * Returns { signal, element } for the first signal with a matching element,
   * or null. `signals` must come from normalizeSignals().
   */
  function findMatch(root, signals) {
    for (const signal of signals) {
      for (const element of root.querySelectorAll(signal.selector)) {
        if (elementMatches(element, signal)) return { signal, element };
      }
    }
    return null;
  }

  function anyMatch(root, signals) {
    return findMatch(root, signals) !== null;
  }

  window.LLMDetect = {
    normalizeSignal,
    normalizeSignals,
    isVisible,
    findMatch,
    anyMatch,
  };
})();
