# Home Quiz

A local Kahoot-style real-time quiz platform. Create quizzes with image/video questions, host live games with QR-code joining, speed-based scoring, and leaderboards — all running on your laptop with Android phones joining over WiFi.

---

## Components

| Service | Tech | Port |
|---|---|---|
| `backend/` | Node.js, Express, Socket.io, SQLite | 3001 |
| `web/` | React, Vite — quiz editor, host view, browser player | 3000 |
| `flutter_app/` | Flutter — Android player app | — |

---

## Running locally

### Docker (recommended)

```bash
./start.sh        # auto-detects your LAN IP and starts both containers
```

> `start.sh` sets `HOST_LAN_IP` so the QR code embeds your real WiFi address.
> Plain `docker compose up -d` works too but the QR code will show `localhost`.

| URL | Purpose |
|---|---|
| http://localhost:3000 | Web app (create quizzes, host games, browser player) |
| http://localhost:3001 | Backend API + WebSocket |

Data persists in `backend/data/quiz.db` and `backend/uploads/` between restarts.

```bash
docker compose down      # stop, keep data
docker compose down -v   # stop + wipe volumes
```

### Local dev (hot reload)

```bash
# Terminal 1 — backend
cd backend && npm install && node src/index.js

# Terminal 2 — web
cd web && npm install && npm run dev    # :5173, proxies /api and /socket.io to :3001
```

---

## Flutter Android app

The app connects to the host laptop over WiFi — no USB needed once installed.

**Install** (do once per device, or after rebuilding):
```bash
cd flutter_app
flutter build apk --debug
adb install -r build/app/outputs/flutter-apk/app-debug.apk
```

**Connect**: the app reads the server URL from the QR code shown on the host screen, so it works on any network without code changes.

The app shows the question text and answer options directly on screen — no need to look at the host TV to read the question. The home screen displays the current build number (`v1.0.0 (N)`) so you can verify it matches the latest Play Store release.

---

## Playing a game

1. Open http://localhost:3000
2. Create a quiz — questions, images/video, 4 answer options, mark correct answers
3. Click **Host** on a quiz → QR code and 6-digit PIN appear
4. Players join: scan the QR on a phone, or open `http://[your-ip]:3000/play?pin=XXXXXX`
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

**Current totals: 34 Jest · 17 Playwright · 36 Flutter unit** (all run in CI)

### Backend — Jest

```bash
cd backend && npm test
```

| File | What it covers |
|---|---|
| `tests/game.test.js` | Speed scoring, PIN generation |
| `tests/api.test.js` | REST endpoints: quizzes, questions, games |
| `tests/socket.test.js` | Full socket flow, disconnect notification, reconnect scenarios (mid-question, already answered, leaderboard phase, timer expired), "Game already started" regression |

### Web — Playwright end-to-end

```bash
cd web && npx playwright test
```

Requires the backend running on :3001.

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

Requires the backend running (see [Running locally](#running-locally)).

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

Workflows are path-filtered: each only runs when its own component changes.

| Workflow | Triggered by | What it checks |
|---|---|---|
| **Backend CI** | `backend/**` changes | Jest tests + API smoke test |
| **Web CI** | `web/**` changes | React build + Playwright e2e |
| **Flutter CI** | `flutter_app/**` changes | Unit tests + widget tests + Android emulator integration tests (S1, S2, S4) + Android/web builds |
| **Deploy Android** | Flutter CI green on main | Builds signed AAB, uploads to Play Store internal track |

The deploy gate checks Backend CI and Web CI for the same commit. A CI that didn't run (no changes in that component) is treated as OK — only a CI that ran and failed blocks the deploy.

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
├── backend/              Node.js API + Socket.io game server
│   ├── src/
│   │   ├── index.js      Express setup, /api/server-info endpoint
│   │   ├── db.js         SQLite schema (auto-created on startup)
│   │   ├── routes/       REST: quizzes, questions, games
│   │   └── socket/       Real-time game events (player_join, host_next_question…)
│   └── tests/            Jest unit + integration + socket tests
│
├── web/                  React + Vite frontend
│   ├── src/pages/        HomePage, QuizEditor, HostGame, JoinPage, PlayerGame
│   └── tests/            Playwright e2e + fixtures.js (auto-cleanup)
│
├── flutter_app/          Flutter Android player app
│   ├── lib/
│   │   ├── screens/      Home, Waiting, Question, Answered, GameEnd…
│   │   ├── providers/    GameProvider (socket state machine with identity guard)
│   │   └── config.dart   Server URL (port 3000 via nginx)
│   └── test/             Unit + widget tests (mocked socket, no device)
│
├── docker-compose.yml    Backend + web containers
├── start.sh              Wrapper that injects HOST_LAN_IP for QR code
└── .github/workflows/    CI/CD for all three components
```
