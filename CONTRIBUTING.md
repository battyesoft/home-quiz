# Contributing to Home Quiz

## The rule: every feature ships with tests

If you add or change behaviour, add or update a test. CI enforces this.

---

## Which test type to write

| What you built | Where to test it | How to run |
|---|---|---|
| Worker route or REST endpoint | Integration test via Playwright fixture | `cd web && npx playwright test` |
| Game Durable Object logic | `cloud/` vitest tests (see #25) | `cd cloud && npm test` |
| New web page or UI flow | `web/tests/<feature>.spec.js` (Playwright) | `cd web && npx playwright test` |
| Flutter widget or screen | `flutter_app/test/widgets/<screen>_test.dart` | `cd flutter_app && flutter test` |
| Flutter game state change | `flutter_app/test/providers/game_provider_test.dart` | `cd flutter_app && flutter test` |

---

## Running tests locally

```bash
# Cloud Worker + Playwright (requires Node 22+)
cd cloud && npm install && npx wrangler@4 d1 migrations apply home-quiz-dev --local
npx wrangler@4 dev --local --persist-to .wrangler/state &
cd ../web && npm ci && npx playwright test

# Flutter
cd ../flutter_app && flutter test
```

---

## Workflow

All changes must go through a pull request. Direct pushes to `main` are blocked.

The PR requires all CI checks to pass:

| Check | What it covers |
|---|---|
| TypeScript check | `tsc --noEmit` on `cloud/` |
| Web lint + audit | oxlint + npm audit |
| Web build + Playwright | React build + 17 Playwright e2e tests against local Worker |
| Flutter unit & widget tests | `flutter analyze` + unit tests |
| Flutter Android build | Signed AAB build |

---

## Architecture

The platform runs on **Cloudflare Workers** with **Durable Objects** (one per game PIN) and **D1** (SQLite). The web app is served as static assets from the same Worker. The Flutter app connects to the Worker over WebSocket.

See `docs/` for strategy, roadmap, and architecture details.
