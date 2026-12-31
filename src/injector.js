(function initInjector() {
  const extAPI = typeof browser !== "undefined" ? browser : chrome;
  let isCurrentlyInjecting = false;
  let payloadContainer = null;
  let currentProvider = null;
  let currentUrl = "";
  let isEnabledForProvider = true;
  // Set when the payload throws while mounting. Retrying would remove and
  // re-add our root on every DOM mutation, which re-triggers the observer and
  // freezes the page, so we wait for the next generation instead.
  let mountFailed = false;
  // Date.now() of the current mount, or null when no wait is being timed.
  let waitStartedAt = null;
  // Incremented on every URL change so a slow settings read for an old URL
  // cannot overwrite the state of a newer one.
  let urlChangeId = 0;

  function sendMessage(message) {
    try {
      // No callback: Firefox's `browser.*` rejects callbacks. A rejection only
      // means no listener is awake to receive the message.
      Promise.resolve(extAPI.runtime.sendMessage(message)).catch(() => {});
    } catch (e) {
      // The extension context can be invalidated after an update.
    }
  }

  function reportWaitDone() {
    if (waitStartedAt === null) return;
    const durationMs = Date.now() - waitStartedAt;
    waitStartedAt = null;
    sendMessage({ type: "WAIT_DONE", durationMs });
  }

  async function handleUrlChange() {
    if (window.location.href === currentUrl && currentProvider) return;
    currentUrl = window.location.href;
    const changeId = ++urlChangeId;

    if (isCurrentlyInjecting) unmountPayload();

    currentProvider = null;
    mountFailed = false;

    const provider = window.LLMRegistry.getActiveProvider();
    if (!provider) return;

    const enabled = window.LLMSettings
      ? await window.LLMSettings.isProviderEnabled(provider.name)
      : true;
    if (changeId !== urlChangeId) return;

    isEnabledForProvider = enabled;
    currentProvider = provider;
    checkGeneratingState();
  }

  function checkGeneratingState() {
    if (!currentProvider || !isEnabledForProvider) {
      if (isCurrentlyInjecting) unmountPayload();
      return;
    }

    try {
      const isGenerating = currentProvider.isGenerating();

      if (!isGenerating) mountFailed = false;

      if (isGenerating && !isCurrentlyInjecting && !mountFailed) {
        mountPayload();
      } else if (!isGenerating && isCurrentlyInjecting) {
        unmountPayload();
      }
    } catch (e) {
      console.error("State check error:", e);
      if (isCurrentlyInjecting) unmountPayload();
    }
  }

  function mountPayload() {
    if (isCurrentlyInjecting) {
      unmountPayload();
    }

    const zombieContainer = document.getElementById("llm-wait-injector-root");
    if (zombieContainer) {
      zombieContainer.remove();
    }

    isCurrentlyInjecting = true;

    try {
      const targetElement = currentProvider.getContainer();
      if (!targetElement) {
        isCurrentlyInjecting = false;
        return;
      }

      const theme = currentProvider.getThemeColors
        ? currentProvider.getThemeColors()
        : { background: "#fff", text: "#000" };

      payloadContainer = document.createElement("div");
      payloadContainer.id = "llm-wait-injector-root";
      targetElement.appendChild(payloadContainer);

      if (window.LLMPayload && typeof window.LLMPayload.mount === "function") {
        window.LLMPayload.mount(payloadContainer, theme);
      }

      // Only start timing once the payload is actually on screen.
      waitStartedAt = Date.now();
    } catch (e) {
      console.error("Mount error:", e);
      isCurrentlyInjecting = false;
      mountFailed = true;
      if (payloadContainer) {
        payloadContainer.remove();
        payloadContainer = null;
      }
    }
  }

  function unmountPayload() {
    isCurrentlyInjecting = false;

    reportWaitDone();

    if (window.LLMPayload && typeof window.LLMPayload.unmount === "function") {
      try {
        window.LLMPayload.unmount();
      } catch (e) {
        console.error("Payload unmount error:", e);
      }
    }

    if (payloadContainer) {
      try {
        payloadContainer.remove();
      } catch (e) {
        // The node may already be detached by the host page.
      }
      payloadContainer = null;
    }
  }

  extAPI.storage.onChanged.addListener(async (changes, areaName) => {
    if (areaName === "local" && currentProvider) {
      isEnabledForProvider = window.LLMSettings
        ? await window.LLMSettings.isProviderEnabled(currentProvider.name)
        : true;

      checkGeneratingState();
    }
  });

  const originalPushState = history.pushState;
  history.pushState = function () {
    originalPushState.apply(this, arguments);
    handleUrlChange();
  };

  const originalReplaceState = history.replaceState;
  history.replaceState = function () {
    originalReplaceState.apply(this, arguments);
    handleUrlChange();
  };

  window.addEventListener("popstate", handleUrlChange);

  // Best effort: report a wait that is still running when the tab closes.
  window.addEventListener("pagehide", () => {
    if (isCurrentlyInjecting) reportWaitDone();
  });

  handleUrlChange();

  const observer = new MutationObserver(() => {
    checkGeneratingState();
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      checkGeneratingState();
    }
  });

  window.addEventListener("focus", () => {
    checkGeneratingState();
  });

  setInterval(() => {
    if (window.location.href !== currentUrl) {
      handleUrlChange();
    } else {
      checkGeneratingState();
    }
  }, 2000);
})();
