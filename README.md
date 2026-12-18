# Home Quiz

A local Kahoot-style real-time quiz platform. Create quizzes with image/video questions, host live games with QR-code joining, speed-based scoring, and a leaderboard — all running on your laptop.

---

## Components

| Service | Tech | Local port |
|---|---|---|
| `backend/` | Node.js, Express, Socket.io, SQLite | 3001 |
| `web/` | React, Vite (quiz editor + host view + browser player) | 3000 / 5173 |
| `flutter_app/` | Flutter (Android + Web player) | 3002 (web) |

---

## Running locally

### Option A — Docker (recommended, all services in one command)

```bash
docker compose up --build
```

| URL | What it is |
|---|---|
| http://localhost:3000 | React web app (create quizzes, host games, join as browser player) |
| http://localhost:3001 | Backend API + WebSocket |
| http://localhost:3002 | Flutter web player (optional — same player UI, runs in browser) |

Data persists in `backend/data/quiz.db` and `backend/uploads/` between restarts.

To stop without deleting data:
```bash
docker compose down          # stop containers, keep data
docker compose down -v       # stop + wipe volumes
```

---

### Option B — Local dev (hot reload)

**Terminal 1 — backend**
```bash
cd backend
npm install
node src/index.js          # API + WebSocket on :3001
```

**Terminal 2 — web app**
```bash
cd web
npm install
npm run dev                # React dev server on :5173 (proxies /api and /socket.io to :3001)
```

**Terminal 3 — Flutter (Android device)**
```bash
# One-time: set up USB port forwarding so the phone reaches the backend
~/Library/Android/sdk/platform-tools/adb reverse tcp:3001 tcp:3001

cd flutter_app
flutter run                # launches on connected device
```

**Terminal 3 (alternative) — Flutter web**
```bash
cd flutter_app
flutter run -d chrome      # opens in Chrome on a random port
# or build and serve statically:
flutter build web --release
cd build/web && python3 -m http.server 3002
```

> **WiFi instead of USB?** Edit `flutter_app/lib/config.dart` and set `kServerUrl`
> to your laptop's LAN IP (find it with `ifconfig | grep inet | grep -v 127.0.0.1`).

---

## Playing a game

1. Open http://localhost:3000 (or :3000 via Docker)
2. Create a quiz — add questions, images, 4 answer options, mark the correct one
3. Click **Host** on a quiz — a QR code and 6-digit PIN appear
4. Players join: scan the QR on a phone, or open http://localhost:3000/play?pin=XXXXXX in a browser
5. Click **Start Game** — questions are pushed to all players in real time
6. Speed-based scoring: faster correct answers score more points (up to 1000 per question)
7. A leaderboard is shown between questions and at the end

---

## Test coverage

### Backend — Jest + Supertest

```bash
cd backend && npm test
```

| File | Type | What it covers |
|---|---|---|
| `tests/game.test.js` | Unit | Speed scoring formula, PIN generation |
| `tests/api.test.js` | Integration | REST endpoints: quizzes, questions, games |
| `tests/socket.test.js` | Integration | Full socket game flow: join → start → answer → next → game_ended |

### Web — Playwright end-to-end

```bash
cd web && npx playwright test
# or run a single spec:
npx playwright test tests/game-flow-full.spec.js --headed
```

> Requires the backend to be running on :3001 (`node src/index.js` or Docker).

| File | What it tests |
|---|---|
| `tests/quiz-editor.spec.js` | Create a quiz, add question + options, save, appears on home page |
| `tests/game-flow.spec.js` | Host page shows QR code and game PIN |
| `tests/join.spec.js` | Player joins via PIN, waiting screen shown |
| `tests/game-flow-full.spec.js` | Full game: host starts, player answers, leaderboard on both sides |
| `tests/quiz-crud.spec.js` | Edit title, delete quiz |
| `tests/host-view.spec.js` | Host sees correct answer, answer count, leaderboard between questions |

### Flutter — unit and widget tests (no device, no network)

```bash
cd flutter_app && flutter test
```

All Flutter tests use `mocktail` to mock the socket — no backend or device is needed.

| File | What it tests |
|---|---|
| `test/providers/game_provider_test.dart` | Phase state machine (waiting → question → result → leaderboard → ended), scoring, socket calls |
| `test/widgets/question_screen_test.dart` | 4 coloured buttons rendered, buttons disabled after answer, result shown |
| `test/widgets/leaderboard_screen_test.dart` | Players sorted by rank, current player highlighted |
| `test/unit/scoring_test.dart` | Speed scoring formula edge cases |

### Running all tests at once

```bash
# Backend + web in parallel (requires backend running on :3001)
cd backend && npm test &
cd web && npx playwright test

# Flutter (standalone, no backend needed)
cd flutter_app && flutter test
```

---

## CI — GitHub Actions

Three parallel jobs run on every push to `main`:

| Job | Runs | What it checks |
|---|---|---|
| **Backend CI** | `npm ci && npm test` | API smoke test + Jest unit/integration tests |
| **Web CI** | `npm ci && npm run build` | React build passes without errors |
| **Flutter: test** | `flutter test` | Unit + mocked widget tests |
| **Flutter: Android build** | `flutter build apk --debug` | APK compiles (16 KB aligned) |
| **Flutter: web build** | `flutter build web --release` | Web bundle compiles |

CI status: [battyesoft/home-quiz actions](https://github.com/battyesoft/home-quiz/actions)

---

## Project structure

```
home-quiz/
├── backend/              Node.js API + Socket.io game server
│   ├── src/
│   │   ├── index.js      Express + Socket.io setup
│   │   ├── db.js         SQLite schema (auto-created on startup)
│   │   ├── routes/       REST endpoints (quizzes, games)
│   │   └── socket/       Real-time game events
│   ├── tests/            Jest unit + integration tests
│   └── data/             SQLite DB (git-ignored, persists via Docker volume)
│
├── web/                  React + Vite frontend
│   ├── src/pages/        HomePage, QuizEditor, HostGame, JoinPage, PlayerGame
│   └── tests/            Playwright e2e tests
│
├── flutter_app/          Flutter player app (Android + Web)
│   ├── lib/
│   │   ├── screens/      7 screens: Home, Waiting, Question, Result, Leaderboard…
│   │   ├── providers/    GameProvider (socket state machine)
│   │   └── config.dart   Server URL config
│   └── test/             Mocked unit + widget tests
│
├── docker-compose.yml    Runs backend + web + flutter-web
└── .github/workflows/    CI for all three components
```

---

## Notes

- All commits use `git commit --no-verify` on this repo (Jira hook is not applicable).
- Image uploads use the field name `media` (multipart/form-data).
- The backend emits a `joined` event back to the player socket after `player_join`.
- Flutter USB connection: re-run `adb reverse tcp:3001 tcp:3001` each time the cable is reconnected.
