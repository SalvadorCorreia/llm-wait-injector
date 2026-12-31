# Changelog

All notable changes to the core are documented here. Extension authors
should read the upgrade notes before updating the `core/` submodule.

## Unreleased (next major version)

### Upgrade notes

- **Regenerate your manifest.** The core now has a new content script,
  `src/detect.js`, which must load before the providers. Run
  `node core/scripts/sync-manifest.mjs` from your extension's root instead
  of editing `content_scripts` by hand.
- **Analytics messages changed.** The content script now sends one
  `WAIT_DONE { durationMs }` message per wait instead of
  `START_WAIT`/`STOP_WAIT`. Only extensions that listen to those messages
  themselves are affected.
- **Use promise-based extension APIs.** Firefox's `browser.*` namespace
  rejects callbacks; the core no longer passes any, and extension code
  should not either.

### Fixed

- Firefox: settings never loaded because callbacks were passed to
  `browser.*` APIs, so nothing was ever injected.
- Generations longer than about 30 s were not counted: the MV3 service
  worker kept start times in memory and is stopped when idle.
- Simultaneous waits in several tabs could overwrite each other's totals.
- A payload whose `mount()` throws no longer freezes the host page in an
  endless remount loop.
- SPA navigations are detected again: the `history.pushState` wrapper ran
  in the content script's isolated world and never saw the site's own
  navigations.
- Detection no longer goes blind when a site changes the URL as a response
  starts (for example `/` to `/c/<id>` on a first prompt).
- A slow settings read can no longer re-activate the previous page's
  provider after a navigation.
- The payload is remounted when the host page removes its root.
- A payload that fails to mount no longer starts a wait that never ends.
- The wrong provider could become active when a page's URL mentioned
  another site, for example a search for `chatgpt.com` on Perplexity.
- Gemini is detected in every interface language, not only in English.
- Microsoft Copilot: `copilot.com` is matched as well, since
  `copilot.microsoft.com` now redirects there.

### Added

- Declarative provider signals (`generating`, `health`) with visibility,
  `notInside` and attribute conditions; hidden matches are ignored.
- Debounced state changes (150 ms to mount, 600 ms to unmount), so brief
  gaps between tool calls no longer cause flicker or split one answer into
  several waits.
- Debug mode (`window.LLMWaitDebug = true`) publishing the detection state
  as `data-llm-wait-*` attributes on `<html>`.
- `providers.json` and `scripts/sync-manifest.mjs` (with `--check` for CI).
- `src/ui/provider-list.js`, a shared provider toggle list for menus.
- Unit tests, provider fixtures and a live canary with GitHub issue
  reporting, plus CI and Dependabot configuration.
