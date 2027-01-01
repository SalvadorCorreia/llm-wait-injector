import { describe, expect, it } from "vitest";
import { redactReport } from "../e2e/lib/report.mjs";
import { failureBody } from "../e2e/report-issues.mjs";

const report = {
  createdAt: "2026-12-31T00:00:00.000Z",
  results: [
    {
      provider: "claude",
      name: "Claude",
      status: "fail",
      reason: "never-detected",
      message: "No generating signal matched within 20s of submitting.",
      details: {
        url: "https://claude.ai/chat/0b6b7c1e-private-conversation?x=1",
        candidates: ['button[aria-label="Jane Doe\'s account"]'],
      },
      fixtures: { idle: "<div></div>", generating: "<div></div>" },
    },
    { provider: "gemini", name: "Gemini", status: "pass", detectMs: 300 },
  ],
};

describe("redactReport", () => {
  it("keeps statuses, reasons and timings", () => {
    const redacted = redactReport(report);
    expect(redacted.createdAt).toBe(report.createdAt);
    expect(redacted.results[0]).toMatchObject({
      provider: "claude",
      status: "fail",
      reason: "never-detected",
    });
    expect(redacted.results[1]).toEqual(report.results[1]);
  });

  it("removes candidates, fixtures and everything but the URL origin", () => {
    const text = JSON.stringify(redactReport(report));
    expect(text).not.toContain("Jane");
    expect(text).not.toContain("private-conversation");
    expect(text).not.toContain("fixtures");
    expect(redactReport(report).results[0].details).toEqual({
      url: "https://claude.ai",
      candidateCount: 1,
    });
  });

  it("reduces URLs inside messages to their origin", () => {
    const redacted = redactReport({
      createdAt: "",
      results: [
        {
          provider: "x",
          name: "X",
          status: "fail",
          message:
            "page.goto: Timeout at https://chatgpt.com/c/secret-id?a=1 (x)",
        },
      ],
    });
    expect(redacted.results[0].message).toBe(
      "page.goto: Timeout at https://chatgpt.com (x)",
    );
  });

  it("drops fields that are not explicitly public", () => {
    const [result] = redactReport({
      createdAt: "",
      results: [
        { provider: "x", name: "X", status: "pass", pageTitle: "Jane" },
      ],
    }).results;
    expect(result).toEqual({ provider: "x", name: "X", status: "pass" });
  });

  it("does not modify the original report", () => {
    redactReport(report);
    expect(report.results[0].details.candidates).toHaveLength(1);
  });

  it("mentions withheld candidates in the issue body", () => {
    const body = failureBody(redactReport(report).results[0], null);
    expect(body).toContain("1 selector candidates were recorded");
    expect(body).not.toContain("Jane");
  });
});
