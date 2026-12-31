# Testing

Three layers check that detection works. The first two run on every push and
pull request; the third talks to the real sites.

| Layer             | Command       | What it proves                                                                      |
| ----------------- | ------------- | ----------------------------------------------------------------------------------- |
| Unit tests        | `npm test`    | The engine (debouncing, navigation, analytics, manifest sync) behaves as specified. |
| Provider fixtures | `npm test`    | Each provider reports the right state on saved idle and generating pages.           |
| Live canary       | `npm run e2e` | Each provider still detects generation on the real, current site.                   |

## Unit tests

Tests use [Vitest](https://vitest.dev/) and [jsdom](https://github.com/jsdom/jsdom).
`test/helpers/env.js` evaluates the real extension scripts in a fresh jsdom
window with an in-memory stand-in for the WebExtension APIs, and
`test/helpers/injector.js` boots the injector against a fake provider whose
state the test controls. Timers are faked, so debounce timings are exact.

## Provider fixtures

`test/fixtures/<id>/idle.html` and `generating.html` hold a page in each
state; see [test/fixtures/README.md](../test/fixtures/README.md). Fixtures are
either synthetic (hand-written) or live (captured by the canary). Only live
fixtures prove anything about the real site, so replace synthetic ones
whenever you can run the canary for that provider.

## Live canary

`npm run e2e` builds a test extension from the core (debug mode plus a no-op
payload that counts mounts), opens each provider's `chatUrl` in Chromium with
that extension, sends the prompt from `e2e/sites.json` and checks that:

1. the core activates on the page,
2. the prompt box is found,
3. generation is detected within 20 s of sending,
4. the payload mounts once (more mounts means flicker),
5. the state returns to idle within 180 s,
6. the provider's health signals still match.

### One-time setup

1. **Use dedicated test accounts**, never personal ones. Free tiers are
   enough: each run sends one short prompt per site.
2. Run `npm run e2e:login`. A browser opens with every site in its own tab,
   using the canary's profile (by default
   `~/.cache/llm-wait-injector/e2e-profile`, or `LLM_WAIT_PROFILE`). Sign in
   where needed and handle cookie-consent and terms dialogs yourself; the
   canary never accepts terms or makes consent choices for you. Close the
   browser when done; the sessions stay in the profile.
3. Run `npm run e2e`.

Automating a site's consumer interface may be against its terms of service.
Keep runs infrequent (the CI schedule is weekly) and check each site's terms
for your accounts.

### Options

| Option               | Meaning                                                             |
| -------------------- | ------------------------------------------------------------------- |
| `--provider <id>`    | Only these providers (repeatable or comma-separated). Default: all. |
| `--headed`           | Show the browser. Also enabled by `LLM_WAIT_HEADED=1`.              |
| `--capture-fixtures` | On success, overwrite `test/fixtures/<id>/` with live skeletons.    |
| `--retries <n>`      | Retry a failing provider up to `n` times (0 to 5, default 1).       |
| `--profile <dir>`    | Browser profile to use. Also `LLM_WAIT_PROFILE`.                    |
| `--report <file>`    | Where to write the report (default `e2e/artifacts/report.json`).    |

Some sites (Cloudflare-protected ones in particular) block headless
browsers; use `--headed` for those.

### Results

Each provider ends as `pass`, `warn` (works, but flickered or failed its
health check), `fail` or `skipped` (no entry in `e2e/sites.json`). Failure
reasons:

| Reason                 | Meaning                                                                     | Usual fix                                        |
| ---------------------- | --------------------------------------------------------------------------- | ------------------------------------------------ |
| `extension-not-active` | The core did not activate on the page.                                      | The site moved: update `urlMatch` and `matches`. |
| `composer-not-found`   | No prompt box matched `e2e/sites.json`.                                     | Sign in, or update the `composer` selectors.     |
| `blocked`              | The prompt was not answered: a dialog is open or the prompt was never sent. | Handle the dialog with `npm run e2e:login`.      |
| `never-detected`       | The site answered but no generating signal matched.                         | Update the provider's `generating` signals.      |
| `never-mounted`        | Generation was detected but the payload did not mount.                      | A core bug: open an issue.                       |
| `never-ended`          | Still "generating" after 180 s.                                             | A signal also matches an idle element.           |
| `harness-error`        | The browser automation itself failed (timeout, crash).                      | Rerun; open an issue if it repeats.              |

Two reports are written:

- `e2e/artifacts/report.json`: the full report, including the controls that
  appeared after sending the prompt (`details.candidates`), which usually
  contain the new stop button. It can contain account details, so it stays
  on the machine that ran the canary.
- `e2e/artifacts/report.public.json`: a redacted copy without candidates and
  with URLs reduced to their origin. This is the only copy CI uploads.

Failing runs also save a screenshot to `e2e/artifacts/<id>-failure.png`.
Screenshots can show account details; they are git-ignored and never
uploaded.

## Running the canary in CI

`.github/workflows/canary.yml` runs the canary every Monday and on demand
(**Actions → Live canary → Run workflow**, optionally with provider ids). It
needs a self-hosted runner, because the browser profile holds signed-in
sessions that must not leave your control.

### Security model

- The workflow has no `pull_request` trigger, so code from pull requests
  never runs on the self-hosted runner.
- The self-hosted job runs in the `canary` environment, restricted to the
  `main` branch, so manual runs from other branches cannot reach it.
- The self-hosted job's token can only read the repository. It uploads the
  redacted report; a separate job on a GitHub-hosted runner holds the
  `issues: write` permission and files the issues.
- Text taken from the tested sites only reaches issues inside unbreakable
  code spans and fences, and is passed to `gh` through stdin, never a shell.
- Every action is pinned to a full commit SHA and every container image to
  a digest; actionlint and zizmor check the workflows on every push.

### Setup

1. Use a dedicated machine, VM or at least a dedicated OS user for the
   runner. Do not share it with other repositories.
2. [Add a self-hosted runner](https://docs.github.com/en/actions/hosting-your-own-runners/managing-self-hosted-runners/adding-self-hosted-runners)
   to this repository with the extra label `llm-canary`.
3. As the runner's user, install Playwright's system dependencies once
   (`npx playwright install-deps chromium`, needs sudo), then run
   `npm ci && npm run e2e:login` to create and sign in the profile.
4. Create the `canary` environment (**Settings → Environments**) and, under
   **Deployment branches and tags**, allow `main` only. Add environment
   variables:
   - `LLM_WAIT_PROFILE`: absolute path of the profile from step 3.
   - `LLM_WAIT_HEADED`: `1` if the runner has a display (or runs under
     `xvfb-run`), which helps with sites that block headless browsers.
5. Run the workflow once by hand to check the setup.

Sessions expire. When a site starts failing with `composer-not-found` or
`blocked`, sign in again with `npm run e2e:login` on the runner. GitHub
also disables scheduled workflows in public repositories after 60 days
without activity; re-enable it from the Actions tab if that happens.
