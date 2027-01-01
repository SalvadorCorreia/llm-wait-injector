window.LLMSettings = {
  DEFAULTS: {
    globalEnabled: true,
    disabledProviders: [],
    totalWaitTimeMs: 0,
  },

  // Chrome's MV3 `chrome.*` and Firefox's `browser.*` both return promises
  // when no callback is passed.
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
