# Home Quiz — Milestone Research

_Generated: 2026-12-17_

---

## Current State

### Repository

- One commit on `main` (`5a68e7f Initial commit`) — just a README.
- Three local feature branches (`feature/backend`, `feature/web`, `feature/flutter`) all point to the same initial commit; **none have been pushed to origin**.
- All actual code lives in the **working tree only** (uncommitted on `feature/flutter`).

### Backend (`backend/`)

Functionally complete:

- Express 5 + Socket.io 4 + better-sqlite3 (WAL mode, foreign keys, auto-schema init)
- Full REST: `GET/POST/PUT/DELETE /api/quizzes`, nested questions/options, image upload via multer, `GET /health`
- WebSocket game events: `host_join`, `player_join`, `host_start_game`, `player_answer`, `host_next_question`, `host_show_leaderboard`, `disconnect`
- Speed-based scoring: `points = floor(1000 × remaining_time / time_limit)`
- Leaderboard built into `game_ended` and `host_show_leaderboard` events
- **Gap:** nothing committed; `node_modules` and `quiz.db` present on disk but not in git

### Web (`web/`)

Partially complete:

- React 19 + Vite + React Router + socket.io-client + qrcode.react
- **Implemented:** `HomePage` (quiz list), `QuizEditor` (create/edit quiz, media upload), `HostGame` (lobby with QR code, question view with timer bar, leaderboard)
- **Missing:** `JoinPage.jsx` and `PlayerGame.jsx` are imported in `App.jsx` but the files **do not exist** — `vite build` fails right now
- No web CI workflow

### Flutter (`flutter_app/`)

Scaffolded but not wired:

- Dependencies declared: `socket_io_client`, `mobile_scanner`, `provider`
- Screens implemented: `HomeScreen` (name + PIN entry + QR scanner), `WaitingScreen`, `QuestionScreen`, `AnsweredScreen`, `ResultScreen`
- `GameProvider` fully handles socket lifecycle (connect, question, answer_result, leaderboard, game_ended)
- **Gap:** `main.dart` is still the default Flutter counter demo — it does not register `GameProvider` or route to any Home Quiz screen

### CI (`.github/workflows/`)

- One workflow: `backend-ci.yml` — starts server, hits `/api/quizzes`, passes on `feature/backend` and `main` pushes
- No web or Flutter CI

---

## Proposed Milestones

| # | Milestone | Target | Why it matters |
|---|-----------|--------|----------------|
| 1 | Code committed to branches and backend starts | `curl -sf http://localhost:3001/health` returns `{"status":"ok"}` | Nothing is in git; this is the foundation everything else rests on |
| 2 | Quiz created and game session started via web UI | `GET /api/games/<pin>` returns a game record after clicking "Host" in the browser | Host creation flow is built; confirms backend ↔ web wiring works end-to-end |
| 3 | Player joins game via PIN in a web browser | Visiting `http://localhost:5173/play?pin=<PIN>` shows the waiting room; player appears in host lobby | JoinPage + PlayerGame are missing; this milestone requires writing those two files |
| 4 | Full game playable in browser: create → host → join → answer → leaderboard | Final leaderboard renders in both host and player views after all questions answered | MVP complete — proves the whole Socket.io game loop works |
| 5 | Flutter app routes to Home Quiz screens and a player can join and answer | `flutter run` shows the "Home Quiz" join screen; entering a PIN and name connects and receives questions | main.dart must be rewritten to wire GameProvider + screen routing |
| 6 | GitHub Actions green on `main` for all three components | All CI jobs pass on a push to `main` (backend smoke test + web `vite build` + `flutter build apk --debug`) | Prevents regressions; web and Flutter CI workflows need to be added |
