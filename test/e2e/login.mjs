#!/usr/bin/env node
// Opens the canary's browser profile with every provider's chat page, so you
// can sign in once. Sessions persist in the profile; close the browser when
// done. Use dedicated test accounts, never your personal ones.
import { mkdirSync } from "node:fs";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { loadProviders } from "../../dev/sync-manifest.mjs";
import { DEFAULT_PROFILE } from "./profile.mjs";

const { values } = parseArgs({ options: { profile: { type: "string" } } });
const profileDir =
  values.profile || process.env.LLM_WAIT_PROFILE || DEFAULT_PROFILE;
mkdirSync(profileDir, { recursive: true });

const context = await chromium.launchPersistentContext(profileDir, {
  channel: "chromium",
  headless: false,
  viewport: null,
});
for (const provider of loadProviders()) {
  const page = await context.newPage();
  await page.goto(provider.test.url).catch(() => {});
}
console.log(
  `Profile: ${profileDir}\nSign in where needed, then close the browser window.`,
);
await new Promise((resolve) => context.on("close", resolve));
