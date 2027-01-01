import { afterEach, describe, expect, it } from "vitest";
import { collectControls, diagnoseBlockedPrompt } from "./e2e/lib/probes.mjs";
import { createEnv } from "./helpers/env.js";

let env;
afterEach(() => env?.close());

/** Runs a probe the way page.evaluate() does: from its source, in the page. */
function runInPage(probe, html, arg) {
  env = createEnv({
    html: `<!DOCTYPE html><html><head></head><body>${html}</body></html>`,
  });
  // jsdom has no layout: give it a minimal checkVisibility, as browsers have.
  env.window.Element.prototype.checkVisibility = function () {
    for (let node = this; node; node = node.parentElement) {
      if (node.hidden) return false;
    }
    return true;
  };
  return env.window.eval(`(${probe.toString()})`)(arg);
}

describe("collectControls", () => {
  it("describes visible controls by attributes, never by text", () => {
    const html = `
      <button aria-label="Stop response" data-testid="stop" class="a b c d">Jane's stop</button>
      <div role="button" class="chip">Visible chip</div>
      <button hidden aria-label="Hidden">x</button>`;

    expect(runInPage(collectControls, html)).toEqual([
      'button[data-testid="stop"][aria-label="Stop response"].a.b.c',
      'div[role="button"].chip',
    ]);
  });
});

describe("diagnoseBlockedPrompt", () => {
  it("reports open dialogs and a prompt left in the composer", () => {
    const html = `
      <div role="dialog">Accept cookies?</div>
      <textarea>Count from 1 to 25</textarea>`;

    expect(runInPage(diagnoseBlockedPrompt, html, "Count from 1")).toEqual({
      dialogs: 1,
      promptStillTyped: true,
    });
  });

  it("reports nothing on a clean page", () => {
    expect(
      runInPage(diagnoseBlockedPrompt, "<textarea></textarea>", "Count"),
    ).toEqual({ dialogs: 0, promptStillTyped: false });
  });
});
