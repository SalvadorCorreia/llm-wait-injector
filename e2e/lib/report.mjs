/**
 * Public copy of a canary report, safe to upload as a CI artifact or quote
 * in a GitHub issue. Pages are visited with logged-in test accounts, so the
 * full report can hold account details: selector candidates are taken from
 * the page (button labels may contain names) and URLs carry conversation
 * ids. Those stay in the local report on the runner; the public copy keeps
 * statuses, reasons, timings and URL origins only.
 */
export function redactReport(report) {
  return {
    createdAt: report.createdAt,
    results: report.results.map((result) => {
      const copy = { ...result };
      delete copy.fixtures;
      if (typeof copy.message === "string") {
        // Harness errors quote Playwright messages, which can embed URLs.
        copy.message = copy.message.replace(
          /https?:\/\/[^\s"'`<>)]+/g,
          originOf,
        );
      }
      if (result.details) {
        copy.details = {};
        if (result.details.url) copy.details.url = originOf(result.details.url);
        if (result.details.candidates) {
          copy.details.candidateCount = result.details.candidates.length;
        }
      }
      return copy;
    }),
  };
}

function originOf(url) {
  try {
    return new URL(url).origin;
  } catch {
    return "(invalid URL)";
  }
}
