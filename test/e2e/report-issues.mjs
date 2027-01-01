#!/usr/bin/env node
// Turns a canary report into GitHub issues with the gh CLI: one open issue
// per failing provider (commented on while it keeps failing) that is closed
// automatically once the provider passes again.
//
//   node test/e2e/report-issues.mjs [path/to/report.public.json] [--dry-run]
//
// CI passes the redacted public report (see test/e2e/lib/report.mjs).
//
// Text that comes from the tested websites (URLs, selector candidates) is
// untrusted: it only ever appears inside code spans or fenced code blocks,
// and is passed to gh through stdin, never through a shell.
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";

export const LABEL = "canary";

export const issueTitle = (name) => `Canary: ${name} check is failing`;

/** Inline code span that cannot be broken out of. */
export function code(value) {
  const text = String(value ?? "")
    .replace(/[\r\n]+/g, " ")
    .slice(0, 300);
  const longestRun = Math.max(
    0,
    ...(text.match(/`+/g) || []).map((r) => r.length),
  );
  const fence = "`".repeat(longestRun + 1);
  return `${fence} ${text} ${fence}`;
}

/** Fenced block that cannot be broken out of. */
export function codeBlock(lines) {
  const text = lines.map((l) => String(l).slice(0, 300)).join("\n");
  const longestRun = Math.max(
    2,
    ...(text.match(/~+/g) || []).map((r) => r.length),
  );
  const fence = "~".repeat(longestRun + 1);
  return `${fence}text\n${text}\n${fence}`;
}

export function runUrl(env = process.env) {
  const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } = env;
  if (!GITHUB_SERVER_URL || !GITHUB_REPOSITORY || !GITHUB_RUN_ID) return null;
  return `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;
}

export function failureBody(result, url) {
  const lines = [
    `The live canary could not verify **${result.name}** (\`${result.provider}\`).`,
    "",
    `- Reason: ${code(result.reason)}`,
    `- Details: ${code(result.message)}`,
  ];
  if (result.details?.url) lines.push(`- Page: ${code(result.details.url)}`);
  if (result.attempts) lines.push(`- Attempts: ${result.attempts}`);
  if (url) lines.push(`- Run: ${url}`);

  const candidates = result.details?.candidates || [];
  if (candidates.length > 0) {
    lines.push(
      "",
      "Controls that appeared after submitting the prompt (selector candidates):",
      "",
      codeBlock(candidates.slice(0, 50)),
    );
  } else if (result.details?.candidateCount) {
    lines.push(
      "",
      `${result.details.candidateCount} selector candidates were recorded in the full report on the canary machine (\`test/e2e/artifacts/report.json\`); they are not published because they come from signed-in pages.`,
    );
  }
  lines.push(
    "",
    // Absolute: issues are filed in the private repository that runs the canary.
    "See [docs/testing.md](https://github.com/SalvadorCorreia/llm-wait-injector/blob/main/docs/testing.md) for how to reproduce this locally and refresh the fixtures.",
  );
  return lines.join("\n") + "\n";
}

export function summaryTable(results) {
  const rows = results.map((r) => {
    const detail =
      r.status === "fail"
        ? r.reason
        : r.status === "skipped"
          ? r.message
          : `detected in ${r.detectMs} ms, ${r.mounts} mount(s)`;
    return `| ${r.name} | ${r.status} | ${code(detail)} |`;
  });
  return (
    ["| Provider | Status | Detail |", "| --- | --- | --- |", ...rows].join(
      "\n",
    ) + "\n"
  );
}

/** Decides what to do for each result given the currently open issues. */
export function planActions(results, openIssues) {
  const actions = [];
  for (const result of results) {
    const title = issueTitle(result.name);
    const existing = openIssues.find((issue) => issue.title === title);
    if (result.status === "fail") {
      actions.push(
        existing
          ? { type: "comment", number: existing.number, result }
          : { type: "create", title, result },
      );
    } else if (
      (result.status === "pass" || result.status === "warn") &&
      existing
    ) {
      actions.push({ type: "close", number: existing.number, result });
    }
  }
  return actions;
}

function gh(args, input) {
  return execFileSync("gh", args, {
    encoding: "utf8",
    input,
    stdio: [input === undefined ? "ignore" : "pipe", "pipe", "inherit"],
  });
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { "dry-run": { type: "boolean", default: false } },
  });
  const reportPath = path.resolve(
    positionals[0] || "test/e2e/artifacts/report.public.json",
  );
  const { results } = JSON.parse(readFileSync(reportPath, "utf8"));
  const url = runUrl();
  const dryRun = values["dry-run"];

  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `## Live canary\n\n${summaryTable(results)}`,
    );
  }

  if (!dryRun) {
    gh([
      "label",
      "create",
      LABEL,
      "--force",
      "--color",
      "d93f0b",
      "--description",
      "Opened by the live canary when provider detection breaks",
    ]);
  }
  const openIssues = dryRun
    ? []
    : JSON.parse(
        gh([
          "issue",
          "list",
          "--label",
          LABEL,
          "--state",
          "open",
          "--json",
          "number,title",
          "--limit",
          "200",
        ]),
      );

  for (const action of planActions(results, openIssues)) {
    const { result } = action;
    if (action.type === "create") {
      console.log(`Opening issue: ${action.title}`);
      if (!dryRun) {
        gh(
          [
            "issue",
            "create",
            "--title",
            action.title,
            "--label",
            LABEL,
            "--body-file",
            "-",
          ],
          failureBody(result, url),
        );
      }
    } else if (action.type === "comment") {
      console.log(
        `Commenting on #${action.number} (${result.name} still failing)`,
      );
      if (!dryRun) {
        gh(
          ["issue", "comment", String(action.number), "--body-file", "-"],
          failureBody(result, url),
        );
      }
    } else if (action.type === "close") {
      console.log(`Closing #${action.number} (${result.name} passes again)`);
      if (!dryRun) {
        const note = `The live canary passes again for **${result.name}**${url ? ` (${url})` : ""}.`;
        gh(["issue", "close", String(action.number), "--comment", note]);
      }
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
