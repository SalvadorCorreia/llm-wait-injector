# Contributing

The idea behind this repository: **one site, one file.** Everything about a
site lives in `src/providers/<id>.js`; manifests, settings pages and tests are
generated from it. Please keep it that way, and keep the tooling smaller than
the engine.

```bash
npm ci
npm run check             # lint, formatting and unit tests
npm run e2e -- --offline  # every site in a real browser, using its samples
```

The browser test needs `npx playwright install chromium` once. CI runs both
commands.

## Adding a site

Create `src/providers/<id>.js`. The fields are documented at the top of
`src/registry.js`, and `dev/prompt_template.md` helps an LLM draft the file
from the site's HTML. There is nothing else to register.

- Prefer `data-testid`, then structural attributes, then `aria-label`: labels
  change with the user's language, generated class names with every release.
- Hidden elements never match. Use `notInside` and `attributes` to rule out
  look-alikes.

## Fixing a site

Run `npm run e2e -- --provider <id> --headed`. When the response is not
detected, it prints the buttons that appeared after the prompt was sent; the
new stop button is usually among them. Update `generating` and the samples in
the provider file.

## Testing the real sites

Without `--offline`, `npm run e2e` sends one short prompt to each real site.

1. Run `npm run e2e:login` and sign in with **test accounts, never your own**.
   Handle terms and cookie dialogs yourself; the script never does. Sessions
   stay in `~/.cache/llm-wait-injector/e2e-profile` (or `LLM_WAIT_PROFILE`).
2. Run `npm run e2e`, or add `--headed` for sites that refuse headless
   browsers.

Automation may be against a site's terms: check them, and run this rarely.

Never register a self-hosted runner on this repository. It is public, and a
pull request from a fork runs the fork's own workflow files, so anyone could
run code next to the signed-in browser profile.

## Pull requests

One logical change per commit, each passing `npm run check`, with a
[Conventional Commits](https://www.conventionalcommits.org/) message that says
why. Add or update tests when behaviour changes.
