#!/usr/bin/env node
// Runs the core in a real Chromium: opens each provider's site, sends a short
// prompt and checks that the payload mounts once and goes away again.
//
//   npm run e2e -- --offline            every site, replaced by its samples
//   npm run e2e:login                   sign in to the real sites by hand
//   npm run e2e -- [--provider chatgpt] [--headed]      the real sites
//
// See .github/CONTRIBUTING.md before running it against the real sites.
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import {
  CORE_DIR,
  coreContentScripts,
  loadProviders,
} from "../dev/sync-manifest.mjs";

const PROMPT = "Count from 1 to 25, one number per line, with no other text.";

const { values: options } = parseArgs({
  options: {
    provider: { type: "string", multiple: true },
    offline: { type: "boolean", default: false },
    login: { type: "boolean", default: false },
    headed: { type: "boolean", default: process.env.LLM_WAIT_HEADED === "1" },
  },
});

const all = loadProviders();
const ids = (options.provider ?? []).flatMap((value) => value.split(","));
const unknown = ids.filter((id) => !all.some((p) => p.id === id));
if (unknown.length > 0) {
  console.error(`Unknown provider: ${unknown.join(", ")}`);
  process.exit(2);
}
const providers = ids.length ? all.filter((p) => ids.includes(p.id)) : all;

/** Builds an extension from the core with a payload that counts its mounts. */
function buildExtension(dir) {
  cpSync(path.join(CORE_DIR, "src"), path.join(dir, "src"), {
    recursive: true,
  });
  writeFileSync(path.join(dir, "debug.js"), "window.LLMWaitDebug = true;");
  writeFileSync(
    path.join(dir, "payload.js"),
    `window.LLMPayload = {
      mount() {
        const { dataset } = document.documentElement;
        dataset.testMounts = Number(dataset.testMounts || 0) + 1;
      },
      unmount() {},
    };`,
  );
  const manifest = {
    manifest_version: 3,
    name: "llm-wait-injector test build",
    version: "0.0.0",
    permissions: ["storage"],
    background: { service_worker: "src/analytics-worker.js" },
    content_scripts: [
      {
        matches: all.flatMap((p) => p.matches),
        js: ["debug.js", ...coreContentScripts(all), "payload.js"],
        run_at: "document_end",
      },
    ],
  };
  writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest));
  return dir;
}

/** A stand-in site: Enter swaps the idle sample for the generating one. */
function samplePage({ idle, generating }) {
  const samples = JSON.stringify({ idle, generating }).replace(/</g, "\\u003c");
  return `<!doctype html><body><main>${idle}</main></body><script>
    const samples = ${samples};
    const main = document.querySelector("main");
    addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      main.innerHTML = samples.generating;
      setTimeout(() => (main.innerHTML = samples.idle), 700);
    });
  </script>`;
}

/** Waits until every data-llm-wait-* / data-test-* value is as expected. */
const waitForState = (page, expected, timeout) =>
  page.waitForFunction(
    (entries) =>
      entries.every(
        ([key, value]) => document.documentElement.dataset[key] === value,
      ),
    Object.entries(expected),
    { timeout, polling: 100 },
  );

/** Visible buttons, described by their attributes: candidates for a signal. */
const listButtons = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("button, [role='button']")]
      .filter((el) => el.checkVisibility({ checkVisibilityCSS: true }))
      .map((el) => el.cloneNode(false).outerHTML),
  );

async function check(page, provider) {
  // Each step throws `problem` when it takes longer than its timeout.
  const step = async (problem, action) => {
    try {
      return await action();
    } catch (error) {
      throw new Error(problem, { cause: error });
    }
  };

  await step("the page did not load", () =>
    page.goto(provider.test.url, { waitUntil: "domcontentloaded" }),
  );
  await step("the core is not active: did the site move?", () =>
    waitForState(page, { llmWaitProvider: provider.name }, 20_000),
  );
  const composer = page
    .locator(provider.test.composer)
    .filter({ visible: true })
    .first();
  await step("no prompt box: signed out, or the page changed", () =>
    composer.waitFor({ timeout: 30_000 }),
  );
  const { llmWaitHealth } = await page.evaluate(() => ({
    ...document.documentElement.dataset,
  }));

  const before = await listButtons(page);
  const seen = new Set();
  // Overlays can intercept the click; focusing is enough to type.
  await composer.click({ timeout: 5_000 }).catch(() => composer.focus());
  await page.keyboard.type(PROMPT);
  await page.keyboard.press(provider.test.submitKey ?? "Enter");

  const sampler = setInterval(async () => {
    for (const button of await listButtons(page).catch(() => [])) {
      if (!before.includes(button)) seen.add(button);
    }
  }, 500);
  try {
    await step("the response was not detected", () =>
      waitForState(page, { testMounts: "1" }, 20_000),
    );
  } catch (error) {
    const dialogs = await page
      .locator("[role='dialog'], [aria-modal='true'], dialog[open]")
      .filter({ visible: true })
      .count();
    if (dialogs > 0) error.message = "a dialog is open: handle it by hand";
    error.buttons = [...seen];
    throw error;
  } finally {
    clearInterval(sampler);
  }

  await step("the payload never went away", () =>
    waitForState(page, { llmWaitRaw: "idle", llmWaitState: "idle" }, 180_000),
  );
  await step("the payload mounted more than once (flicker)", () =>
    waitForState(page, { testMounts: "1" }, 1_000),
  );
  if (llmWaitHealth === "missing") {
    throw new Error("the health signal is missing: the idle page changed");
  }
}

async function main() {
  const temp = mkdtempSync(path.join(tmpdir(), "llm-wait-e2e-"));
  const extension = buildExtension(path.join(temp, "extension"));
  const profile = options.offline
    ? path.join(temp, "profile")
    : process.env.LLM_WAIT_PROFILE ||
      path.join(homedir(), ".cache/llm-wait-injector/e2e-profile");
  mkdirSync(profile, { recursive: true, mode: 0o700 });

  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
    headless: !(options.headed || options.login),
    viewport: options.login ? null : { width: 1280, height: 900 },
    args: options.login
      ? []
      : [
          `--disable-extensions-except=${extension}`,
          `--load-extension=${extension}`,
        ],
  });

  try {
    if (options.login) {
      for (const provider of providers) {
        const page = await context.newPage();
        await page.goto(provider.test.url).catch(() => {});
      }
      console.log(`Sign in, then close the browser. Profile: ${profile}`);
      await new Promise((resolve) => context.on("close", resolve));
      return;
    }

    let failures = 0;
    const run = async (provider) => {
      const page = await context.newPage();
      if (options.offline) {
        await page.route("**/*", (route) =>
          route.fulfill({
            contentType: "text/html",
            body: samplePage(provider.test),
          }),
        );
      }
      try {
        await check(page, provider);
        console.log(`PASS ${provider.name}`);
      } catch (error) {
        failures++;
        console.log(`FAIL ${provider.name}: ${error.message}`);
        // Labels on a signed-in page can name the account: never in CI logs.
        if (!process.env.CI) {
          for (const button of error.buttons ?? [])
            console.log(`     ${button}`);
        }
      }
      await page.close();
    };
    // The real sites one at a time, as a person would use them.
    if (options.offline) await Promise.all(providers.map(run));
    else for (const provider of providers) await run(provider);
    process.exitCode = failures > 0 ? 1 : 0;
  } finally {
    await context.close().catch(() => {});
    rmSync(temp, { recursive: true, force: true });
  }
}

await main();
