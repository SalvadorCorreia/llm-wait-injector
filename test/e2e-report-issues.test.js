import { describe, expect, it } from "vitest";
import {
  code,
  codeBlock,
  failureBody,
  issueTitle,
  planActions,
  runUrl,
  summaryTable,
} from "../e2e/report-issues.mjs";

const fail = {
  provider: "claude",
  name: "Claude",
  status: "fail",
  reason: "never-detected",
  message: "No generating signal matched.",
  attempts: 2,
  details: { candidates: ['button[aria-label="Stop"]'] },
};
const pass = {
  provider: "gemini",
  name: "Gemini",
  status: "pass",
  detectMs: 400,
  mounts: 1,
};

describe("planActions", () => {
  it("opens an issue for a new failure", () => {
    expect(planActions([fail], [])).toEqual([
      { type: "create", title: issueTitle("Claude"), result: fail },
    ]);
  });

  it("comments instead of duplicating an open issue", () => {
    const open = [{ number: 7, title: issueTitle("Claude") }];
    expect(planActions([fail], open)).toEqual([
      { type: "comment", number: 7, result: fail },
    ]);
  });

  it("closes the issue once the provider passes again", () => {
    const open = [{ number: 9, title: issueTitle("Gemini") }];
    expect(planActions([pass], open)).toEqual([
      { type: "close", number: 9, result: pass },
    ]);
  });

  it("does nothing for passing providers without an issue or skipped ones", () => {
    const skipped = { name: "Poe", status: "skipped" };
    expect(planActions([pass, skipped], [])).toEqual([]);
  });
});

describe("untrusted text", () => {
  it("cannot break out of an inline code span", () => {
    const span = code("a`b``c\n[link](https://evil.example)");
    expect(span.startsWith("``` ")).toBe(true);
    expect(span.endsWith(" ```")).toBe(true);
    expect(span).not.toContain("\n");
  });

  it("cannot break out of a fenced block", () => {
    const block = codeBlock(["~~~", "~~~~ @someone"]);
    const fence = block.split("\n")[0].replace("text", "");
    expect(fence).toBe("~~~~~");
    expect(block.endsWith(`\n${fence}`)).toBe(true);
  });

  it("keeps candidates inside the fenced block of the issue body", () => {
    const body = failureBody(
      { ...fail, details: { candidates: ["~~~\n# injected heading"] } },
      null,
    );
    // The fence is longer than any run of tildes inside, so the injected
    // "~~~" cannot close it and the heading stays literal text.
    expect(body).toContain("~~~~text\n~~~\n# injected heading\n~~~~");
  });
});

describe("failureBody", () => {
  it("includes the reason, details and run link", () => {
    const body = failureBody(fail, "https://github.com/o/r/actions/runs/1");
    expect(body).toContain("**Claude**");
    expect(body).toContain("` never-detected `");
    expect(body).toContain("https://github.com/o/r/actions/runs/1");
    expect(body).toContain('button[aria-label="Stop"]');
  });
});

describe("runUrl", () => {
  it("is built from the GitHub Actions environment", () => {
    expect(
      runUrl({
        GITHUB_SERVER_URL: "https://github.com",
        GITHUB_REPOSITORY: "o/r",
        GITHUB_RUN_ID: "42",
      }),
    ).toBe("https://github.com/o/r/actions/runs/42");
    expect(runUrl({})).toBeNull();
  });
});

describe("summaryTable", () => {
  it("renders one row per provider", () => {
    const table = summaryTable([fail, pass]);
    expect(table.split("\n")).toHaveLength(5);
    expect(table).toContain("| Claude | fail |");
  });
});
