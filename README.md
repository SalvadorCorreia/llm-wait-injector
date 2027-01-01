# llm-wait-injector

**Do not clone this repository to build an extension.** Start from
[llm-wait-injector-template](https://github.com/SalvadorCorreia/llm-wait-injector-template),
which pulls this repository in as a Git submodule.

The core injection engine for LLM wait-state browser extensions. It watches
LLM chat sites (ChatGPT, Claude, Gemini and others), detects when a model is
generating a response, and mounts the extension's payload only for that time.

## How it works

The core runs as content scripts, loaded in this order:

| File                  | Role                                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `src/registry.js`     | Validates and stores provider definitions; picks the provider for the current URL.                                                   |
| `src/settings.js`     | Reads the user's settings (global and per-provider on/off).                                                                          |
| `src/detect.js`       | Matches declarative _signals_ (selector, visibility, attributes) against the page.                                                   |
| `src/providers/*.js`  | One file per site: URL pattern, generating signals, optional health signals, theme colours.                                          |
| `src/injector.js`     | Watches the page, debounces state changes (150 ms to mount, 600 ms to unmount), mounts and unmounts the payload and times each wait. |
| _your_ `payload/*.js` | Defines `window.LLMPayload = { mount(container, theme), unmount() }`.                                                                |

`src/analytics-worker.js` is the background script that adds each finished
wait to the total wait time. `src/ui/provider-list.js` renders provider
toggles for an extension's popup or options page.

`providers.json` is the single list of shipped providers. Extensions never
edit their manifest's provider list by hand; they regenerate it:

```bash
node core/dev/sync-manifest.mjs          # rewrite ./manifest.json
node core/dev/sync-manifest.mjs --check  # fail when it is out of date (CI)
```

## Supported sites

See `providers.json`. Claude, Duck.ai, Gemini Notebook, Grok and Perplexity
are recognised by an English button label, so they are only detected when the
site's interface is in English. Language-independent signals are welcome; see
[CONTRIBUTING.md](.github/CONTRIBUTING.md).

Detection is checked three ways:

- **Unit tests** run every provider against idle and generating DOM fixtures
  on every push and pull request.
- **The live canary** sends a short prompt to the real sites and checks that
  the response is detected. Maintainers can schedule it; it reports failures
  as GitHub issues in a private repository, because it runs with signed-in
  test accounts.
- **Health signals** let a provider declare what its idle page must contain,
  so a redesign is flagged before users notice.

## Development

```bash
npm ci
npm run check        # lint, formatting and unit tests
npm run e2e          # live canary (see docs/testing.md first)
```

- [CONTRIBUTING.md](.github/CONTRIBUTING.md): workflow, commit style and how to add
  or fix a provider.
- [docs/testing.md](docs/testing.md): unit tests, fixtures and the live
  canary, including how to run it in CI safely.
- [CHANGELOG.md](docs/CHANGELOG.md): what changed between versions, and how to
  upgrade.
- Report vulnerabilities privately through the repository's **Security** tab.

## License

[MIT](LICENSE)
