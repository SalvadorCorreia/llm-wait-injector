window.LLMSettings = {
  DEFAULTS: {
    globalEnabled: true,
    disabledProviders: [],
    totalWaitTimeMs: 0,
  },

  // Promise-based on purpose: Firefox's `browser.*` namespace does not accept
  // callbacks, and Chrome's MV3 `chrome.*` APIs return promises when no
  // callback is passed.
  getConfig: function () {
    const extAPI = typeof browser !== "undefined" ? browser : chrome;
    return extAPI.storage.local.get(this.DEFAULTS);
  },

  isProviderEnabled: async function (providerName) {
    const config = await this.getConfig();
    return (
      config.globalEnabled && !config.disabledProviders.includes(providerName)
    );
  },
};
