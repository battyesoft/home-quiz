## What does this PR do?

<!-- One sentence describing the change. -->

## Type of change

- [ ] Bug fix
- [ ] New feature
- [ ] Refactor / cleanup
- [ ] CI / tooling

## Tests

- [ ] I added or updated tests for this change (see below for which type to use)
- [ ] All existing tests still pass locally (`npm test`, `flutter test`, `npx playwright test`)
- [ ] CI is green

### Which test type to add

| What changed | Test to add |
|---|---|
| Backend scoring / game logic | `backend/tests/game.test.js` — Jest unit test |
| Backend REST endpoint | `backend/tests/api.test.js` — Supertest integration test |
| Backend socket event | `backend/tests/socket.test.js` — socket integration test |
| Web UI page or flow | `web/tests/*.spec.js` — Playwright e2e test |
| Flutter screen / widget | `flutter_app/test/widgets/*.dart` — widget test with mocked socket |
| Flutter game state | `flutter_app/test/providers/game_provider_test.dart` — provider test |

If none of the above applies (e.g. a docs change or CSS tweak), explain why no test is needed.

## Checklist

- [ ] `git commit --no-verify` used (Jira hook not applicable on this repo)
- [ ] Image uploads use the `media` field name
- [ ] No hardcoded server URLs (use `kServerUrl` in Flutter, vite proxy in web dev)
