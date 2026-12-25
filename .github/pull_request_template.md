## What does this PR do?

<!-- One or two sentences. Link the issue: "Closes #123". -->

## Type of change

- [ ] Bug fix
- [ ] New feature
- [ ] Refactor / cleanup
- [ ] CI / tooling

## Tests

- [ ] I added or updated a test for this change, or explained below why none is needed
- [ ] CI is green

| What changed | Where the test goes | Run locally |
|---|---|---|
| Worker or game logic (`cloud/`) | Playwright flow in `web/tests/` (no server unit tests yet, see #25) | `cd web && npx playwright test` with the Worker running |
| Web page or flow (`web/`) | `web/tests/*.spec.js` | `cd web && npx playwright test` |
| Android app (`flutter_app/`) | `flutter_app/test/` | `cd flutter_app && flutter test` |

## Documentation

- [ ] Setup, behaviour or architecture changed, and README, CONTRIBUTING or `docs/` changed with it
- [ ] No documentation change needed

## Checklist

- [ ] No hardcoded server URLs (use `kServerUrl` in Flutter, the Vite proxy in web dev)
- [ ] Schema changes come with a new file in `cloud/migrations/`
