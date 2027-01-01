#!/usr/bin/env node
// Live canary: loads the core into a real browser, sends a short prompt to
// each provider's site and checks that generation is detected and ends.
//
//   npm run e2e -- [--provider chatgpt]... [--headed] [--capture-fixtures]
//
// See docs/testing.md for setup (logged-in browser profile) and the report.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { CORE_DIR, loadProviders } from "../../dev/lib/manifest.mjs";
import { buildExtension } from "./build-extension.mjs";
import { redactReport } from "./lib/report.mjs";
import { DEFAULT_PROFILE } from "./profile.mjs";
import {
  captureSkeleton,
  collectControls,
  diagnoseBlockedPrompt,
} from "./lib/probes.mjs";

const TIMEOUTS = {
  extensionActive: 20_000,
  composer: 30_000,
  detect: 20_000,
  generationEnd: 180_000,
};

const { values: options } = parseArgs({
  options: {
    provider: { type: "string", multiple: true },
    profile: { type: "string" },
    headed: { type: "boolean", default: false },
    "capture-fixtures": { type: "boolean", default: false },
    report: { type: "string" },
    retries: { type: "string", default: "1" },
  },
});

const providers = loadProviders();
const config = JSON.parse(
  readFileSync(path.join(CORE_DIR, "test/e2e/sites.json"), "utf8"),
);

const selected = options.provider
  ? options.provider.flatMap((p) => p.split(","))
  : providers.map((p) => p.id);
for (const id of selected) {
  if (!providers.some((p) => p.id === id)) {
    console.error(
      `Unknown provider "${id}". Known: ${providers.map((p) => p.id).join(", ")}`,
    );
    process.exit(2);
  }
}
const retries = Number.parseInt(options.retries, 10);
if (!Number.isInteger(retries) || retries < 0 || retries > 5) {
  console.error("--retries must be an integer from 0 to 5.");
  process.exit(2);
}

const profileDir =
  options.profile || process.env.LLM_WAIT_PROFILE || DEFAULT_PROFILE;
const artifactsDir = path.join(CORE_DIR, "test/e2e/artifacts");
const reportPath = path.resolve(
  options.report || path.join(artifactsDir, "report.json"),
);
const publicReportPath = reportPath.replace(/\.json$/, "") + ".public.json";

class CanaryFailure extends Error {
  constructor(reason, message, details = {}) {
    super(message);
    this.reason = reason;
    this.details = details;
  }
}

const attr = (page, name) =>
  page.evaluate((n) => document.documentElement.getAttribute(n), name);

async function waitForAttr(page, name, expected, timeout) {
  await page.waitForFunction(
    ([n, v]) => document.documentElement.getAttribute(n) === v,
    [name, expected],
    { timeout, polling: 100 },
  );
}

async function findComposer(page, selectors, timeout) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const selector of selectors) {
      for (const locator of await page.locator(selector).all()) {
        if (await locator.isVisible().catch(() => false)) {
          return { locator, selector };
        }
      }
    }
    await page.waitForTimeout(500);
  }
  return null;
}

async function checkProvider(context, provider, site) {
  const page = await context.newPage();
  const result = { provider: provider.id, name: provider.name };
  try {
    await page.goto(provider.chatUrl, { waitUntil: "domcontentloaded" });

    try {
      await waitForAttr(
        page,
        "data-llm-wait-provider",
        provider.name,
        TIMEOUTS.extensionActive,
      );
    } catch {
      throw new CanaryFailure(
        "extension-not-active",
        `The core never activated ${provider.name}: the URL may no longer match urlMatch or the manifest patterns.`,
        { url: page.url() },
      );
    }

    const composer = await findComposer(page, site.composer, TIMEOUTS.composer);
    if (!composer) {
      throw new CanaryFailure(
        "composer-not-found",
        `No prompt box matched ${JSON.stringify(site.composer)}. ` +
          (site.requiresLogin
            ? "This site needs a logged-in profile: run `npm run e2e:login`."
            : "The site may show a login wall, a consent dialog or a CAPTCHA."),
        { url: page.url(), title: await page.title() },
      );
    }
    result.composer = composer.selector;
    result.health = await attr(page, "data-llm-wait-health");

    const idleControls = await page.evaluate(collectControls);
    let idleSkeleton = null;
    if (options["capture-fixtures"]) {
      idleSkeleton = await page.evaluate(captureSkeleton, [composer.selector]);
    }

    // Some composers sit under decorative overlays that intercept clicks;
    // focusing them directly is equivalent for typing.
    await composer.locator
      .click({ timeout: 5_000 })
      .catch(() => composer.locator.focus());
    await page.keyboard.type(config.prompt, { delay: 10 });
    const submittedAt = Date.now();
    await page.keyboard.press(site.submitKey || "Enter");

    // While waiting for detection, keep sampling the controls that appear
    // after submitting: if detection fails, they are the selector candidates
    // a maintainer needs (a stop button is usually among them).
    const appeared = new Set();
    const sample = async () => {
      for (const c of await page.evaluate(collectControls).catch(() => [])) {
        if (!idleControls.includes(c)) appeared.add(c);
      }
    };

    let detected = false;
    const detectDeadline = submittedAt + TIMEOUTS.detect;
    while (!detected && Date.now() < detectDeadline) {
      await sample();
      detected = (await attr(page, "data-llm-wait-raw")) === "generating";
      if (!detected) await page.waitForTimeout(250);
    }
    if (!detected) {
      const blocked = await page
        .evaluate(diagnoseBlockedPrompt, config.prompt.slice(0, 20))
        .catch(() => ({ dialogs: 0, promptStillTyped: false }));
      if (blocked.dialogs > 0 || blocked.promptStillTyped) {
        throw new CanaryFailure(
          "blocked",
          "The prompt was probably never answered: " +
            (blocked.dialogs > 0
              ? `${blocked.dialogs} dialog(s) are open (consent, sign-in or terms). `
              : "the prompt is still in the composer. ") +
            "Open the profile with `npm run e2e:login` and deal with it by hand.",
          { candidates: [...appeared].sort() },
        );
      }
      throw new CanaryFailure(
        "never-detected",
        `No generating signal matched within ${TIMEOUTS.detect / 1000}s of submitting.`,
        { candidates: [...appeared].sort() },
      );
    }
    result.detectMs = Date.now() - submittedAt;
    result.signal = await attr(page, "data-llm-wait-signal");

    let generatingSkeleton = null;
    if (options["capture-fixtures"] && result.signal) {
      generatingSkeleton = await page.evaluate(captureSkeleton, [
        composer.selector,
        result.signal,
      ]);
    }

    try {
      // The mount counter, not the current state: a short answer can finish
      // and unmount before this check runs.
      await page.waitForFunction(
        () =>
          Number(
            document.documentElement.getAttribute("data-llm-wait-e2e-mounts"),
          ) > 0,
        null,
        { timeout: 5_000, polling: 100 },
      );
    } catch {
      throw new CanaryFailure(
        "never-mounted",
        "Generation was detected but the payload never mounted.",
      );
    }

    try {
      await page.waitForFunction(
        () =>
          document.documentElement.getAttribute("data-llm-wait-raw") ===
            "idle" &&
          document.documentElement.getAttribute("data-llm-wait-state") ===
            "idle",
        null,
        { timeout: TIMEOUTS.generationEnd, polling: 100 },
      );
    } catch {
      throw new CanaryFailure(
        "never-ended",
        `Still "generating" ${TIMEOUTS.generationEnd / 1000}s after submitting: the signal may also match an idle element.`,
        { signal: result.signal, candidates: [...appeared].sort() },
      );
    }
    result.generationMs = Date.now() - submittedAt;
    result.mounts = Number(await attr(page, "data-llm-wait-e2e-mounts"));
    result.healthAfter = await attr(page, "data-llm-wait-health");

    result.warnings = [];
    if (result.mounts !== 1) {
      result.warnings.push(
        `Payload mounted ${result.mounts} times for one response (flicker).`,
      );
    }
    if (result.health === "missing" || result.healthAfter === "missing") {
      result.warnings.push(
        "Health signals did not match: the idle UI changed.",
      );
    }
    result.status = result.warnings.length ? "warn" : "pass";

    if (idleSkeleton !== null && generatingSkeleton !== null) {
      result.fixtures = { idle: idleSkeleton, generating: generatingSkeleton };
    }
    return result;
  } catch (error) {
    // Local diagnosis only: screenshots can show account details, so they
    // stay in the git-ignored artifacts folder and are never uploaded by CI.
    const screenshot = path.join(artifactsDir, `${provider.id}-failure.png`);
    await page.screenshot({ path: screenshot }).catch(() => {});
    // Anything unexpected (a Playwright timeout, a crashed page) is reported
    // for this provider instead of aborting the whole run.
    const failure =
      error instanceof CanaryFailure
        ? error
        : new CanaryFailure(
            "harness-error",
            String(error && error.message ? error.message : error).split(
              "\n",
            )[0],
            { url: page.url() },
          );
    return {
      ...result,
      status: "fail",
      reason: failure.reason,
      message: failure.message,
      details: failure.details,
    };
  } finally {
    await page.close().catch(() => {});
  }
}

function writeFixtures(result) {
  const dir = path.join(CORE_DIR, "test/fixtures", result.provider);
  mkdirSync(dir, { recursive: true });
  const header = `<!-- source: live canary, captured ${new Date().toISOString().slice(0, 10)} -->\n`;
  for (const state of ["idle", "generating"]) {
    writeFileSync(
      path.join(dir, `${state}.html`),
      `${header}${result.fixtures[state]}\n`,
    );
  }
}

/** Writes the full (local) report and its redacted public copy. */
function writeReport(createdAt, results) {
  const report = { createdAt, results };
  mkdirSync(path.dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
  // The public copy is what CI uploads and turns into issues; the full
  // report (with selector candidates) never leaves this machine.
  writeFileSync(
    publicReportPath,
    JSON.stringify(redactReport(report), null, 2) + "\n",
  );
}

async function main() {
  const createdAt = new Date().toISOString();
  const extensionDir = buildExtension();
  mkdirSync(profileDir, { recursive: true });
  mkdirSync(artifactsDir, { recursive: true });

  const context = await chromium.launchPersistentContext(profileDir, {
    channel: "chromium",
    // Some sites (Cloudflare-protected ones in particular) refuse headless
    // browsers; LLM_WAIT_HEADED=1 makes headed the default on a runner.
    headless: !(options.headed || process.env.LLM_WAIT_HEADED === "1"),
    viewport: { width: 1280, height: 900 },
    args: [
      `--disable-extensions-except=${extensionDir}`,
      `--load-extension=${extensionDir}`,
    ],
  });

  const results = [];
  try {
    for (const id of selected) {
      const provider = providers.find((p) => p.id === id);
      const site = config.sites[id];
      if (!site) {
        results.push({
          provider: id,
          name: provider.name,
          status: "skipped",
          message: "No entry in test/e2e/sites.json.",
        });
        continue;
      }

      let result;
      for (let attempt = 1; attempt <= retries + 1; attempt++) {
        result = await checkProvider(context, provider, site);
        result.attempts = attempt;
        if (result.status !== "fail") break;
      }

      if (result.fixtures) {
        if (options["capture-fixtures"]) writeFixtures(result);
        delete result.fixtures;
      }
      const summary =
        result.status === "fail"
          ? `${result.reason}: ${result.message}`
          : `detected in ${result.detectMs}ms via ${result.signal}, done in ${result.generationMs}ms`;
      console.log(
        `${result.status.toUpperCase().padEnd(4)} ${provider.name}: ${summary}`,
      );
      for (const warning of result.warnings || [])
        console.log(`     ${warning}`);
      results.push(result);
      // After every provider, so a run that is cut short (a CI timeout, a
      // crashed browser) still reports the sites it reached.
      writeReport(createdAt, results);
    }
  } finally {
    await context.close();
  }

  writeReport(createdAt, results);
  console.log(
    `Report written to ${reportPath} (public copy: ${publicReportPath})`,
  );

  process.exitCode = results.some((r) => r.status === "fail") ? 1 : 0;
}

await main();
