// Functions evaluated inside the page with page.evaluate(). Each one must be
// self-contained: Playwright serialises its source, so it cannot use imports
// or variables from this module.

/**
 * Describes the visible clickable controls on the page as short, stable
 * strings (tag plus identifying attributes, never text content). Diffing the
 * idle and generating lists suggests new selectors when detection breaks.
 */
export function collectControls() {
  const describe = (el) => {
    let out = el.tagName.toLowerCase();
    for (const name of [
      "data-testid",
      "aria-label",
      "role",
      "type",
      "data-state",
    ]) {
      const value = el.getAttribute(name);
      if (value !== null)
        out += `[${name}=${JSON.stringify(value.slice(0, 80))}]`;
    }
    const classes = [...el.classList].slice(0, 3).join(".");
    if (classes) out += `.${classes}`;
    return out;
  };
  const visible = (el) =>
    typeof el.checkVisibility === "function"
      ? el.checkVisibility({ checkVisibilityCSS: true })
      : el.getClientRects().length > 0;

  const seen = new Set();
  for (const el of document.querySelectorAll("button, [role='button']")) {
    if (visible(el)) seen.add(describe(el));
  }
  return [...seen].sort();
}

/**
 * Returns a privacy-safe HTML skeleton containing `selectors`' first matches
 * and their ancestors only: no siblings, no text, no styles, and only an
 * allow-list of attributes. aria-label is kept on the matched elements
 * themselves but dropped from ancestors, where it may name the account.
 */
export function captureSkeleton(selectors) {
  const KEEP = [
    "id",
    "class",
    "role",
    "type",
    "name",
    "data-testid",
    "data-state",
    "tabindex",
    "disabled",
    "hidden",
    "inert",
    "contenteditable",
    "aria-hidden",
    "aria-busy",
    "d",
    "viewBox",
  ];
  const targets = selectors
    .map((selector) => document.querySelector(selector))
    .filter(Boolean);

  const clones = new Map();
  const cloneOf = (el) => {
    if (clones.has(el)) return clones.get(el);
    const clone = document.createElementNS(el.namespaceURI, el.localName);
    for (const name of KEEP) {
      const value = el.getAttribute(name);
      if (value !== null) clone.setAttribute(name, value);
    }
    if (targets.includes(el) && el.hasAttribute("aria-label")) {
      clone.setAttribute("aria-label", el.getAttribute("aria-label"));
    }
    clones.set(el, clone);
    return clone;
  };

  const top = [];
  for (const target of targets) {
    let child = null;
    for (
      let el = target;
      el && el !== document.body && el !== document.documentElement;
      el = el.parentElement
    ) {
      const existed = clones.has(el);
      const clone = cloneOf(el);
      if (child && !child.parentNode) clone.appendChild(child);
      if (existed) {
        child = null;
        break;
      }
      child = clone;
    }
    if (child && !top.includes(child)) top.push(child);
  }
  return top.map((node) => node.outerHTML).join("");
}

/**
 * Explains why a submitted prompt may not have produced a response: an open
 * modal (consent, sign-in, terms) or a prompt still sitting in the composer.
 */
export function diagnoseBlockedPrompt(promptStart) {
  const visible = (el) =>
    typeof el.checkVisibility === "function"
      ? el.checkVisibility({ checkVisibilityCSS: true })
      : el.getClientRects().length > 0;
  const dialogs = [
    ...document.querySelectorAll(
      "[role='dialog'], [aria-modal='true'], dialog[open]",
    ),
  ].filter(visible).length;
  const promptStillTyped = [
    ...document.querySelectorAll("textarea, [contenteditable='true']"),
  ].some((el) => (el.value ?? el.textContent ?? "").includes(promptStart));
  return { dialogs, promptStillTyped };
}
