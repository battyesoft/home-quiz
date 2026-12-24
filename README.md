# Home Quiz

A Kahoot-style real-time quiz platform. Create quizzes with image questions, host live games with QR-code joining, speed-based scoring, and leaderboards — running on Cloudflare Workers + Durable Objects, with Android and browser players joining from anywhere.

---

## Components

| Component | Tech | Notes |
|---|---|---|
| `cloud/` | Cloudflare Worker + Durable Objects, D1 (SQLite) | Backend API + WebSocket game server |
| `web/` | React, Vite — quiz editor, host view, browser player | Served via Worker ASSETS binding |
| `flutter_app/` | Flutter — Android player app | Connects to Worker WebSocket |

---

## Running locally

```bash
./dev.sh
```

This starts the Cloudflare Worker (backend + API) on `http://localhost:8787` and the Vite dev server (web UI) on `http://localhost:5173`. The Vite proxy forwards API and WebSocket requests to the Worker, so the full stack runs locally with hot reload.

| URL | Purpose |
|---|---|
| http://localhost:5173 | Web app (create quizzes, host games, browser player) |
| http://localhost:8787 | Worker API + WebSocket (direct) |

Local data persists in `cloud/.wrangler/state` between restarts. Press Ctrl-C to stop both processes.

**Prerequisites:** Node.js, `npm install` in both `cloud/` and `web/`.

---

## Flutter Android app

**Install** (do once per device, or after rebuilding):
```bash
cd flutter_app
flutter build apk --debug
adb install -r build/app/outputs/flutter-apk/app-debug.apk
```

**Connect**: the app reads the server URL from the QR code shown on the host screen. By default it points to the production Worker (`https://home-quiz.battyesoft.workers.dev`), so no code changes are needed to play on any network.

The app shows the question text and answer options directly on screen — no need to look at the host TV to read the question. The home screen displays the current build number (`v1.0.0 (N)`) so you can verify it matches the latest Play Store release.

---

## Playing a game

1. Open http://localhost:5173 (local) or https://home-quiz.battyesoft.workers.dev (production)
2. Create a quiz — questions, images, 4 answer options, mark correct answers
3. Click **Host** on a quiz → QR code and 6-digit PIN appear
4. Players join: scan the QR on a phone, or open the URL with `?pin=XXXXXX`
5. Click **Start Game** → questions pushed to all players in real time
6. Speed scoring: faster correct answers score more (up to 1000 pts/question)
7. Leaderboard between questions and at the end

### Host features

- **Question sidebar** (left): question progress — ▶ current, ✅ done
- **Answer sidebar** (right): live per-player answer status with ✅/❌ after reveal; 📵 if a player disconnects mid-question, clears on reconnect
- **Leaderboard screen**: player connection status panel below scores — green pill if online, greyed if offline — updates live so the host can wait for everyone before pressing Next
- **PIN overlay**: tap the PIN button to show the QR code and re-invite players at any time

---

## Test coverage

**Current totals: 17 Playwright · 36 Flutter unit** (all run in CI)

### Web — Playwright end-to-end

```bash
cd web && npx playwright test
```

Requires the Worker running locally (`./dev.sh` or `wrangler dev --local` in `cloud/`).

| File | What it tests |
|---|---|
| `tests/quiz-editor.spec.js` | Create quiz, add question, save |
| `tests/game-flow.spec.js` | Host page shows QR + PIN |
| `tests/join.spec.js` | Player joins via PIN, waiting screen shown |
| `tests/game-flow-full.spec.js` | Full game: host starts, player answers, leaderboard both sides |
| `tests/quiz-crud.spec.js` | Edit title, delete quiz |
| `tests/host-view.spec.js` | Correct answer reveal, answer count, leaderboard |
| `tests/reconnect.spec.js` | Host refresh keeps player visible; disconnect → host count drops |

> Every test uses a `createQuiz` fixture that auto-deletes the quiz after the test.

### Flutter — unit and widget tests (no device, no network)

```bash
cd flutter_app && flutter test
```

| File | What it tests |
|---|---|
| `test/providers/game_provider_test.dart` | Phase state machine, scoring, socket events, reconnect logic, socket identity guard |
| `test/widgets/question_screen_test.dart` | 4 coloured buttons, disable-after-answer, result state |

### Flutter integration tests (device or emulator)

Requires a network connection to the production Worker, or a local Worker running.

```bash
cd flutter_app
flutter test integration_test/app_test.dart -d 4A111FDJH001X2   # real device
flutter test integration_test/app_test.dart                       # emulator if running
```

| Scenario | What it tests |
|---|---|
| S1 Normal join | Enter name+PIN, tap Join, reach waiting screen |
| S2 Back from lobby | Navigate back → returns to home screen, socket disconnected |
| S4 New game after end | No 'Game already started' after a game ends; second join succeeds |

These also run automatically in CI via the `Flutter: integration tests` job.

---

## CI — GitHub Actions

All workflows are path-filtered and only run on pushes to `main`. Each one only triggers when files in its own component change.

| Workflow | File | Triggered by | What it does |
|---|---|---|---|
| **Cloud CI** | `cloud-ci.yml` | Push to `main` touching `cloud/**` | TypeScript type-check (`tsc --noEmit`) |
| **Web CI** | `web-ci.yml` | Push to `main` touching `web/**` or `cloud/**` | React build + full Playwright e2e suite (Worker started locally via `wrangler dev`) |
| **Flutter CI** | `flutter-ci.yml` | Push to `main` touching `flutter_app/**` | Unit tests, widget tests, Android emulator integration tests (S1, S2, S4), Android + web builds |
| **Deploy Cloud** | `deploy-cloud.yml` | Push to `main` touching `cloud/**` or `web/**` | Builds the React web app, bundles it into the Worker via ASSETS binding, then deploys to staging → smoke test → production → smoke test. Gates on Cloud CI + Web CI passing for the same commit. |
| **Deploy Android** | `deploy-android.yml` | Flutter CI completes on `main` | Builds signed AAB, uploads to Play Store internal testing track |

### Deploy Cloud pipeline detail

```
push to main (cloud/** or web/**)
  └─ ci-gate        checks Cloud CI + Web CI passed for this SHA
  └─ deploy-staging builds web app + deploys Worker to staging environment
  └─ smoke-test-staging  GET /health, GET /api/quizzes, POST+DELETE round-trip
  └─ deploy-production  builds + deploys to production
  └─ smoke-test-production  same checks against prod URL
```

Staging: https://home-quiz-staging.battyesoft.workers.dev  
Production: https://home-quiz.battyesoft.workers.dev

`workflow_dispatch` is available on Deploy Cloud and Deploy Android for manual runs (skips the CI gate on Deploy Cloud).

CI status: [battyesoft/home-quiz actions](https://github.com/battyesoft/home-quiz/actions)

CI status: [battyesoft/home-quiz actions](https://github.com/battyesoft/home-quiz/actions)

---

## Play Store (Android)

The app is published to Google Play internal testing. Scan to opt in:

![Play Store opt-in QR code](docs/play-store-optin-qr.png)

Or open: https://play.google.com/apps/internaltest/4701678439350462980

> To install, your Gmail must be on the testers list. Contact the developer to be added.
>
> The home screen shows the current build number (`v1.0.0 (N)`). The number matches the GitHub Actions run number for the deploy that produced it.

---

## Project structure

```
home-quiz/
├── cloud/                Cloudflare Worker backend
│   ├── src/
│   │   ├── index.ts      Worker router (REST + WebSocket dispatch)
│   │   ├── quiz-game.ts  Durable Object — one per game PIN
│   │   └── routes/       REST: quizzes, questions, games
│   ├── migrations/       D1 SQL schema
│   └── wrangler.json     Worker config (staging + production environments)
│
├── web/                  React + Vite frontend
│   ├── src/pages/        HomePage, QuizEditor, HostGame, JoinPage, PlayerGame
│   └── tests/            Playwright e2e + fixtures.js (auto-cleanup)
│
├── flutter_app/          Flutter Android player app
│   ├── lib/
│   │   ├── screens/      Home, Waiting, Question, Answered, GameEnd…
│   │   ├── providers/    GameProvider (WebSocket state machine)
│   │   └── config.dart   Server URL (production Worker by default)
│   └── test/             Unit + widget tests (mocked WebSocket, no device)
│
├── dev.sh                Start full local dev environment (Worker + Vite)
└── .github/workflows/    CI/CD for all three components
```
