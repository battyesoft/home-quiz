# Contributing to Home Quiz

## The rule: every feature ships with tests

If you add or change behaviour, add or update a test. This is enforced in two ways:

1. **CI** — coverage thresholds on the backend (60% lines/functions, 50% branches) and `flutter test` in the Flutter CI job. CI fails if coverage regresses.
2. **PR template** — the PR checklist asks you to tick the tests box and link the test file added.

---

## Which test type to write

| What you built | Where to test it | How to run |
|---|---|---|
| Backend scoring or game rule | `backend/tests/game.test.js` (Jest unit) | `cd backend && npm test` |
| New REST endpoint | `backend/tests/api.test.js` (Supertest) | `cd backend && npm test` |
| New socket event | `backend/tests/socket.test.js` (socket integration) | `cd backend && npm test` |
| New web page or UI flow | `web/tests/<feature>.spec.js` (Playwright) | `cd web && npx playwright test` |
| Flutter widget or screen | `flutter_app/test/widgets/<screen>_test.dart` | `cd flutter_app && flutter test` |
| Flutter game state change | `flutter_app/test/providers/game_provider_test.dart` | `cd flutter_app && flutter test` |

---

## Running tests locally

```bash
# Backend (Jest — 26 tests, ~1s, no server needed)
cd backend && npm test

# Flutter (mocked — 25 tests, ~5s, no device needed)
cd flutter_app && flutter test

# Playwright e2e (requires backend running on :3001)
cd backend && node src/index.js &
cd web && npx playwright test
```

---

## Adding a backend test

The backend test suite uses an **in-memory SQLite database** — no running server is needed for unit or REST tests. For socket tests, the server starts and stops inside the test file.

```js
// backend/tests/api.test.js — add a new describe block
describe('PUT /api/quizzes/:id', () => {
  test('updates title', async () => {
    // create a quiz, then update it, verify response
  });
});
```

---

## Adding a Playwright test

```js
// web/tests/my-feature.spec.js
import { test, expect } from '@playwright/test';

test('my feature does X', async ({ page, request }) => {
  // set up data via API, then drive the UI
  await page.goto('/');
  await expect(page.getByText('expected text')).toBeVisible();
});
```

Playwright tests need the backend running. The `webServer` in `playwright.config.js` starts the Vite dev server automatically; start the backend separately first:
```bash
cd backend && node src/index.js &
cd web && npx playwright test
```

---

## Adding a Flutter test

Flutter tests use `mocktail` — no device or backend needed.

```dart
// flutter_app/test/providers/game_provider_test.dart
test('new event sets correct phase', () {
  final fake = FakeSocketClient();
  final provider = GameProvider(socketClient: fake);
  fake.emit('new_event', {'data': 'value'});
  expect(provider.phase, equals('expected_phase'));
});
```

---

## Coverage gates

The backend CI enforces minimum coverage:

| Metric | Threshold |
|---|---|
| Lines | 60% |
| Functions | 60% |
| Branches | 50% |

If your PR drops coverage below these values, CI fails. Raise the threshold when your new code is well-covered — it only goes up over time.
