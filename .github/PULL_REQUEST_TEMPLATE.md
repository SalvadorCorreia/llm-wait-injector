<!-- Thanks! Please read CONTRIBUTING.md before opening a pull request. -->

## What and why

<!-- What does this change, and why? Link the issue it closes, e.g. "Closes #12". -->

## Checklist

- [ ] `npm run check` passes locally (lint, formatting, unit tests).
- [ ] Each commit is one logical change with a Conventional Commits message.
- [ ] Behaviour changes come with tests.
- [ ] Provider changes: fixtures in `test/fixtures/<id>/` are updated, captured
      live with `npm run e2e -- --provider <id> --capture-fixtures` when possible.
- [ ] Provider changes: I ran `npm run e2e -- --provider <id>` and it passed, or
      I explain below why I could not.
- [ ] Changes visible to extension authors are in `docs/CHANGELOG.md` and the docs.
