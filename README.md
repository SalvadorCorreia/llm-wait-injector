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
| `src/providers/*.js`  | One file per site: its URLs, generating signals, theme colours and test samples.                                                     |
| `src/injector.js`     | Watches the page, debounces state changes (150 ms to mount, 600 ms to unmount), mounts and unmounts the payload and times each wait. |
| _your_ `payload/*.js` | Defines `window.LLMPayload = { mount(container, theme), unmount() }`.                                                                |

`src/analytics-worker.js` is the background script that adds each finished
wait to the total wait time. `src/ui/provider-list.js` renders provider
toggles for an extension's popup or options page.

Extensions never edit the core's part of their manifest by hand. This command
writes it from `src/providers/`:

```bash
node core/dev/sync-manifest.mjs          # update ./manifest.json
node core/dev/sync-manifest.mjs --check  # fail when it is out of date (CI)
```

## Supported sites

One file each in [`src/providers/`](src/providers). Claude, Duck.ai, Gemini
Notebook, Grok and Perplexity are recognised by an English button label, so
they are only detected when the site's interface is in English.

CI proves that the engine works in a real browser, using a sample of each
site's page. Only a run against the real sites proves that the samples are
still true; see [CONTRIBUTING.md](.github/CONTRIBUTING.md), which also explains
how to add or fix a site.

## Upgrading an extension

After updating `core/`, run `sync-manifest`. Coming from the first version:

- the background script receives one `WAIT_DONE { durationMs }` message per
  wait instead of `START_WAIT` and `STOP_WAIT`;
- providers of your own declare `matches` (match patterns) instead of
  `urlMatch`.

Report vulnerabilities privately through the repository's **Security** tab.

## License

[MIT](LICENSE)
