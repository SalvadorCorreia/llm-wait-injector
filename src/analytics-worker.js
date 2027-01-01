const extAPI = typeof browser !== "undefined" ? browser : chrome;

// Upper bound for a single reported wait. Anything longer is a stuck state
// (for example a tab left open for hours), not a real generation.
const MAX_WAIT_MS = 60 * 60 * 1000;

// The content script measures each wait and reports its duration once it
// ends. Keeping no per-tab state here matters: MV3 service workers are
// stopped after ~30s of inactivity, which used to drop the start time of
// any generation longer than that.
let pendingWrite = Promise.resolve();

function addWaitTime(durationMs) {
  // Chain writes so two tabs finishing at once cannot overwrite each other's
  // read-modify-write of the total.
  pendingWrite = pendingWrite
    .then(() => extAPI.storage.local.get({ totalWaitTimeMs: 0 }))
    .then((result) =>
      extAPI.storage.local.set({
        totalWaitTimeMs: result.totalWaitTimeMs + durationMs,
      }),
    )
    .catch((e) => console.error("Failed to record wait time:", e));
  return pendingWrite;
}

extAPI.runtime.onMessage.addListener((message, sender) => {
  if (!sender.tab || !message || message.type !== "WAIT_DONE") return;

  const durationMs = message.durationMs;
  if (
    typeof durationMs !== "number" ||
    !Number.isFinite(durationMs) ||
    durationMs <= 0
  ) {
    return;
  }

  addWaitTime(Math.min(Math.round(durationMs), MAX_WAIT_MS));
});
