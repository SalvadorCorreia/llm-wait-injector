#!/usr/bin/env node
// Regenerates the core's content_scripts entry (match patterns and script
// list) in an extension's manifest.json from the core's providers.json.
//
//   node core/scripts/sync-manifest.mjs            # rewrite ./manifest.json
//   node core/scripts/sync-manifest.mjs --check    # exit 1 if out of date
//   node core/scripts/sync-manifest.mjs path/to/manifest.json
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  corePrefix,
  describeDifferences,
  formatJson,
  loadProviders,
  syncManifest,
} from "./lib/manifest.mjs";

const args = process.argv.slice(2);
const check = args.includes("--check");
const unknown = args.filter((a) => a.startsWith("--") && a !== "--check");
const positional = args.filter((a) => !a.startsWith("--"));

if (unknown.length > 0 || positional.length > 1) {
  console.error("Usage: sync-manifest.mjs [--check] [path/to/manifest.json]");
  process.exit(2);
}

const manifestPath = path.resolve(positional[0] || "manifest.json");
const current = JSON.parse(readFileSync(manifestPath, "utf8"));
const prefix = corePrefix(manifestPath);
const expected = syncManifest(current, { providers: loadProviders(), prefix });

if (check) {
  const differences = describeDifferences(current, expected, prefix);
  if (differences.length > 0) {
    console.error(`${manifestPath} is out of sync with the core:`);
    for (const difference of differences) console.error(`  - ${difference}`);
    console.error("Run: node core/scripts/sync-manifest.mjs");
    process.exit(1);
  }
  console.log(`${manifestPath} is in sync with the core.`);
} else {
  writeFileSync(manifestPath, formatJson(expected));
  console.log(`Updated ${manifestPath}.`);
}
