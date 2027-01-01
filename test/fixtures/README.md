# Provider fixtures

Each provider has a folder named after its `id` in `providers.json`:

- `idle.html`: the chat page while waiting for a prompt.
  `isGenerating()` must be `false` and, when the provider declares `health`
  signals, `isHealthy()` must be `true`.
- `generating.html`: the chat page while a response streams.
  `isGenerating()` must be `true`.

The first line of every fixture records where it came from:

- `source: synthetic`: written by hand from the provider's selectors. It
  guards against regressions in our own code, but it cannot prove the
  selectors still match the real site.
- `source: live canary`: a minimal skeleton captured from the real site by
  `npm run e2e -- --capture-fixtures` (see `docs/testing.md`). Skeletons
  only keep the matched elements and their ancestors, with no text content,
  so they never contain conversation or account data.

When a site changes, refresh its fixtures from the live canary in the same
pull request that fixes the provider.
