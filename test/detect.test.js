import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createEnv } from "./helpers/env.js";

let env;
let LLMDetect;

function setBody(html) {
  env.document.body.innerHTML = html;
}

function matches(signals) {
  return LLMDetect.anyMatch(env.document, LLMDetect.normalizeSignals(signals));
}

beforeEach(() => {
  env = createEnv();
  env.load("src/detect.js");
  LLMDetect = env.window.LLMDetect;
});
afterEach(() => env.close());

describe("normalizeSignal", () => {
  it("expands a string into a visible-only signal", () => {
    expect(LLMDetect.normalizeSignal("button")).toEqual({
      selector: "button",
      visible: true,
      notInside: null,
      attributes: {},
    });
  });

  it.each([
    ["a number", 5],
    ["an empty selector", { selector: " " }],
    ["a missing selector", { visible: true }],
    ["an unknown key", { selector: "b", ariaLabel: "x" }],
    ["a non-boolean visible", { selector: "b", visible: "yes" }],
    ["an empty notInside", { selector: "b", notInside: "" }],
    ["a non-string attribute", { selector: "b", attributes: { x: 1 } }],
  ])("rejects %s", (_label, signal) => {
    expect(() => LLMDetect.normalizeSignal(signal)).toThrow(
      env.window.TypeError,
    );
  });

  it("rejects an empty signal list", () => {
    expect(() => LLMDetect.normalizeSignals([])).toThrow(env.window.TypeError);
  });
});

describe("anyMatch", () => {
  it("matches when any signal in the list matches", () => {
    setBody(`<button data-testid="stop">Stop</button>`);
    expect(matches(["#missing", '[data-testid="stop"]'])).toBe(true);
    expect(matches(["#missing", ".also-missing"])).toBe(false);
  });

  it("ignores hidden elements by default", () => {
    setBody(`
      <button id="a" hidden>Stop</button>
      <div style="display:none"><button id="b">Stop</button></div>
      <button id="c" style="visibility:hidden">Stop</button>
    `);
    expect(matches(["#a", "#b", "#c"])).toBe(false);
  });

  it("can match hidden elements when visible is false", () => {
    setBody(`<button id="a" hidden>Stop</button>`);
    expect(matches([{ selector: "#a", visible: false }])).toBe(true);
  });

  it("skips elements inside a notInside ancestor", () => {
    setBody(`<div inert><button aria-label="Stop">Stop</button></div>`);
    expect(
      matches([
        { selector: 'button[aria-label="Stop"]', notInside: "[inert]" },
      ]),
    ).toBe(false);

    setBody(`<button aria-label="Stop">Stop</button>`);
    expect(
      matches([
        { selector: 'button[aria-label="Stop"]', notInside: "[inert]" },
      ]),
    ).toBe(true);
  });

  it("requires every listed attribute to match", () => {
    setBody(`<button id="a" tabindex="-1">Stop</button>`);
    expect(matches([{ selector: "#a", attributes: { tabindex: "0" } }])).toBe(
      false,
    );

    setBody(`<button id="a" tabindex="0">Stop</button>`);
    expect(matches([{ selector: "#a", attributes: { tabindex: "0" } }])).toBe(
      true,
    );
  });

  it("supports RegExp attribute values, including global ones", () => {
    setBody(`<button aria-label="Stop generating">x</button>`);
    const signal = {
      selector: "button",
      attributes: { "aria-label": /^stop/gi },
    };
    // A global RegExp keeps lastIndex between calls; it must not flip-flop.
    expect(matches([signal])).toBe(true);
    expect(matches([signal])).toBe(true);
  });

  it("checks every element a selector matches, not only the first", () => {
    setBody(`
      <button class="stop" hidden>Stop</button>
      <button class="stop">Stop</button>
    `);
    expect(matches([".stop"])).toBe(true);
  });
});

describe("findMatch", () => {
  it("reports which signal and element matched", () => {
    setBody(`<button id="b">Stop</button>`);
    const signals = LLMDetect.normalizeSignals(["#a", "#b"]);

    const match = LLMDetect.findMatch(env.document, signals);
    expect(match.signal.selector).toBe("#b");
    expect(match.element.id).toBe("b");
  });
});

describe("isVisible", () => {
  it("treats detached elements as invisible", () => {
    expect(LLMDetect.isVisible(env.document.createElement("div"))).toBe(false);
  });

  it("prefers the native checkVisibility when available", () => {
    setBody(`<button id="a">Stop</button>`);
    const button = env.document.getElementById("a");
    const calls = [];
    button.checkVisibility = (options) => {
      calls.push(options);
      return false;
    };

    expect(LLMDetect.isVisible(button)).toBe(false);
    expect(calls).toEqual([
      { checkVisibilityCSS: true, visibilityProperty: true },
    ]);
  });
});
