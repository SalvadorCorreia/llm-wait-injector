(function initInjector() {
  const extAPI = typeof browser !== "undefined" ? browser : chrome;

  // Mutations are batched into one check per window; streaming responses
  // otherwise trigger a check for every rendered token.
  const CHECK_COALESCE_MS = 50;
  // A new state must hold this long before the payload reacts. Stop buttons
  // briefly disappear between tool calls, thinking phases and re-renders;
  // without this the payload flickers and one answer counts as many waits.
  const MOUNT_DELAY_MS = 150;
  const UNMOUNT_DELAY_MS = 600;
  // Safety net for changes no observer reports (and for throttled tabs).
  const POLL_INTERVAL_MS = 1000;
  // Only attributes that detection signals can depend on.
  const OBSERVED_ATTRIBUTES = [
    "aria-busy",
    "aria-hidden",
    "aria-label",
    "class",
    "d",
    "data-state",
    "data-testid",
    "disabled",
    "hidden",
    "inert",
    "style",
    "tabindex",
  ];

  // Debug mode publishes the detection state as data-llm-wait-* attributes
  // on <html> so the end-to-end canary (and contributors) can read it. It is
  // enabled by a script that sets window.LLMWaitDebug = true before this one
  // runs; regular builds never touch the page this way.
  const DEBUG = window.LLMWaitDebug === true;

  let isCurrentlyInjecting = false;
  let payloadContainer = null;
  let currentProvider = null;
  let currentUrl = "";
  let isEnabledForProvider = true;
  // Set when the payload throws while mounting. Retrying would remove and
  // re-add our root on every DOM mutation, which re-triggers the observer and
  // freezes the page, so we wait for the next generation instead.
  let mountFailed = false;
  // Debounced generating state the payload follows, plus a pending change
  // that becomes `committedGenerating` once it has held long enough.
  let committedGenerating = false;
  let generatingSince = null; // Date.now() when generation was first seen
  let pendingState = null; // { value, since, timer } or null
  // A provider that throws is reported once per page, not on every check.
  let checkErrorLogged = false;
  // Date.now() when the current wait started, or null when none is timed.
  let waitStartedAt = null;
  let checkTimer = null;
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

  function reportWaitDone(endedAt = Date.now()) {
    if (waitStartedAt === null) return;
    const durationMs = endedAt - waitStartedAt;
    waitStartedAt = null;
    sendMessage({ type: "WAIT_DONE", durationMs });
  }

  function publishDebugState(isGenerating) {
    if (!DEBUG) return;
    const root = document.documentElement;
    const set = (name, value) => {
      if (value === null) root.removeAttribute(name);
      else if (root.getAttribute(name) !== value)
        root.setAttribute(name, value);
    };

    if (!currentProvider) {
      for (const name of [
        "data-llm-wait-provider",
        "data-llm-wait-enabled",
        "data-llm-wait-raw",
        "data-llm-wait-state",
        "data-llm-wait-signal",
        "data-llm-wait-health",
      ]) {
        set(name, null);
      }
      return;
    }

    let signal = null;
    if (isGenerating && currentProvider.findGeneratingMatch) {
      const match = currentProvider.findGeneratingMatch();
      signal = match ? match.signal.selector : null;
    }
    let health = "unknown";
    if (currentProvider.isHealthy) {
      try {
        health = currentProvider.isHealthy() ? "ok" : "missing";
      } catch (e) {
        health = "error";
      }
    }

    set("data-llm-wait-provider", currentProvider.name);
    set("data-llm-wait-enabled", String(isEnabledForProvider));
    set("data-llm-wait-raw", isGenerating ? "generating" : "idle");
    set("data-llm-wait-state", isCurrentlyInjecting ? "mounted" : "idle");
    set("data-llm-wait-signal", signal);
    set("data-llm-wait-health", health);
  }

  function clearPendingState() {
    if (pendingState) clearTimeout(pendingState.timer);
    pendingState = null;
  }

  function resetState() {
    clearPendingState();
    committedGenerating = false;
    generatingSince = null;
    mountFailed = false;
  }

  async function handleUrlChange() {
    if (window.location.href === currentUrl) return;
    currentUrl = window.location.href;
    const changeId = ++urlChangeId;

    // Chat sites navigate as a response starts (for example from "/" to
    // "/c/<id>" on the first prompt). Staying on the same provider must not
    // reset anything, or detection goes blind exactly when generation starts.
    const nextProvider = window.LLMRegistry.getActiveProvider();
    if (currentProvider && nextProvider === currentProvider) {
      checkGeneratingState();
      return;
    }

    if (isCurrentlyInjecting) unmountPayload();

    currentProvider = null;
    checkErrorLogged = false;
    resetState();
    publishDebugState(false);

    const provider = nextProvider;
    if (!provider) return;

    const enabled = window.LLMSettings
      ? await window.LLMSettings.isProviderEnabled(provider.name)
      : true;
    if (changeId !== urlChangeId) return;

    isEnabledForProvider = enabled;
    currentProvider = provider;
    checkGeneratingState();
  }

  function runCheck() {
    if (window.location.href !== currentUrl) {
      handleUrlChange();
    } else {
      checkGeneratingState();
    }
  }

  function scheduleCheck() {
    if (checkTimer !== null) return;
    checkTimer = setTimeout(() => {
      checkTimer = null;
      runCheck();
    }, CHECK_COALESCE_MS);
  }

  function readGenerating() {
    try {
      // Truthy, not strictly true: legacy providers may return an element.
      return Boolean(currentProvider.isGenerating());
    } catch (e) {
      if (!checkErrorLogged) {
        checkErrorLogged = true;
        console.error("State check error:", e);
      }
      return false;
    }
  }

  function checkGeneratingState() {
    if (!currentProvider || !isEnabledForProvider) {
      resetState();
      if (isCurrentlyInjecting) unmountPayload();
      publishDebugState(false);
      return;
    }

    const isGenerating = readGenerating();

    if (isGenerating === committedGenerating) {
      clearPendingState();
    } else if (!pendingState || pendingState.value !== isGenerating) {
      clearPendingState();
      const since = Date.now();
      const delay = isGenerating ? MOUNT_DELAY_MS : UNMOUNT_DELAY_MS;
      const timer = setTimeout(() => {
        pendingState = null;
        if (!currentProvider || !isEnabledForProvider) return;
        if (readGenerating() !== isGenerating) return;
        commitState(isGenerating, since);
        publishDebugState(isGenerating);
      }, delay);
      pendingState = { value: isGenerating, since, timer };
    }

    applyState();
    publishDebugState(isGenerating);
  }

  function commitState(isGenerating, since) {
    committedGenerating = isGenerating;
    if (isGenerating) {
      generatingSince = since;
    } else {
      mountFailed = false;
      if (isCurrentlyInjecting) unmountPayload(since);
      generatingSince = null;
    }
    applyState();
  }

  function applyState() {
    if (committedGenerating && !isCurrentlyInjecting && !mountFailed) {
      mountPayload();
    } else if (!committedGenerating && isCurrentlyInjecting) {
      unmountPayload();
    } else if (
      isCurrentlyInjecting &&
      payloadContainer &&
      !payloadContainer.isConnected
    ) {
      // The host page re-rendered and dropped our root mid-generation.
      // Remount without ending the wait: mountPayload() restarts timing
      // from generatingSince, so the wait stays a single measurement.
      waitStartedAt = null;
      unmountPayload();
      mountPayload();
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

      // Time the wait from when generation was first seen, not from the
      // (debounced) mount, so the debounce does not skew the statistics.
      waitStartedAt = generatingSince !== null ? generatingSince : Date.now();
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

  function unmountPayload(endedAt = Date.now()) {
    isCurrentlyInjecting = false;

    reportWaitDone(endedAt);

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

  // Content scripts run in an isolated world, so wrapping history.pushState
  // here would never see the page's own router calls. Instead, every
  // coalesced check compares the URL, the Navigation API (where available)
  // reports same-document navigations, and the poll below catches the rest.
  window.addEventListener("popstate", scheduleCheck);
  if (window.navigation && window.navigation.addEventListener) {
    window.navigation.addEventListener("currententrychange", scheduleCheck);
  }

  // Best effort: report a wait that is still running when the tab closes.
  window.addEventListener("pagehide", () => {
    if (isCurrentlyInjecting) reportWaitDone();
  });

  handleUrlChange();

  const observer = new MutationObserver(scheduleCheck);

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: OBSERVED_ATTRIBUTES,
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") scheduleCheck();
  });

  window.addEventListener("focus", scheduleCheck);

  setInterval(runCheck, POLL_INTERVAL_MS);
})();
