const extAPI = typeof browser !== "undefined" ? browser : chrome;
let activeWaits = {};

function addWaitTime(duration) {
  return extAPI.storage.local.get({ totalWaitTimeMs: 0 }).then((result) =>
    extAPI.storage.local.set({
      totalWaitTimeMs: result.totalWaitTimeMs + duration,
    }),
  );
}

extAPI.runtime.onMessage.addListener((message, sender) => {
  if (!sender.tab) return;
  const tabId = sender.tab.id;

  if (message.type === "START_WAIT") {
    activeWaits[tabId] = Date.now();
  } else if (message.type === "STOP_WAIT") {
    const startTime = activeWaits[tabId];
    if (startTime) {
      const duration = Date.now() - startTime;
      delete activeWaits[tabId];
      addWaitTime(duration);
    }
  }
});

extAPI.tabs.onRemoved.addListener((tabId) => {
  delete activeWaits[tabId];
});
