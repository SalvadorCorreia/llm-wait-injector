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
