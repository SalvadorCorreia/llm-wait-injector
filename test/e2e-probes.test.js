import { afterEach, describe, expect, it } from "vitest";
import {
  captureSkeleton,
  collectControls,
  diagnoseBlockedPrompt,
} from "../e2e/lib/probes.mjs";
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

describe("captureSkeleton", () => {
  it("keeps only the targets and their ancestors, without text", () => {
    const html = `
      <main class="app">
        <nav aria-label="Chats of Jane Doe"><a href="/c/1">Secret chat title</a></nav>
        <form class="composer" aria-label="Jane's composer">
          <p>Draft that must not leak</p>
          <button aria-label="Stop response" data-testid="stop">Stop</button>
        </form>
      </main>`;

    const skeleton = runInPage(captureSkeleton, html, ['[data-testid="stop"]']);

    expect(skeleton).toBe(
      '<main class="app"><form class="composer">' +
        '<button data-testid="stop" aria-label="Stop response"></button>' +
        "</form></main>",
    );
  });

  it("merges targets that share ancestors into one tree", () => {
    const html = `
      <div id="shell"><div id="bar">
        <textarea id="composer">typed text</textarea>
        <button id="stop">Stop</button>
      </div></div>`;

    const skeleton = runInPage(captureSkeleton, html, ["#composer", "#stop"]);

    expect(skeleton).toBe(
      '<div id="shell"><div id="bar">' +
        '<textarea id="composer"></textarea><button id="stop"></button>' +
        "</div></div>",
    );
  });

  it("drops attributes outside the allow-list", () => {
    const html = `<a id="x" href="https://example.com/?email=jane@example.com" title="Jane" style="color:red" data-user="jane">x</a>`;

    expect(runInPage(captureSkeleton, html, ["#x"])).toBe('<a id="x"></a>');
  });

  it("returns an empty string when nothing matches", () => {
    expect(runInPage(captureSkeleton, "<p>hi</p>", ["#missing"])).toBe("");
  });
});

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
