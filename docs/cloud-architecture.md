# Cloud Architecture

The platform runs entirely on **Cloudflare Workers** infrastructure. There is no traditional server.

## Components

```
Browser / Flutter app
        │
        ▼
Cloudflare Worker (edge, global)
  ├── REST API         /api/quizzes, /api/games, /api/events
  ├── Static assets    React SPA served via ASSETS binding
  └── WebSocket        /games/:pin/ws → Durable Object
              │
              ▼
      QuizGame Durable Object  (one per game PIN)
        ├── Holds all player WebSockets
        ├── Runs the game state machine
        ├── Sets alarms for question timers
        └── Persists to built-in SQLite storage
              │
              ▼
         D1 Database (SQLite)
           ├── quizzes, questions, options
           ├── game_results, player_results
           └── app_events (remote logging)
```

## Key design decisions

**One DO per game PIN** — each active game is isolated. Players connect via `acceptWebSocket` with a session tag for hibernation safety. The DO wakes on each message and sleeps between events.

**Hibernation safety** — in-memory state (`players`, `questions`, `answers`) is restored from durable storage on every wake via `restoreInMemoryState()`.

**Static assets via ASSETS binding** — the React SPA is bundled into the Worker deploy. No separate CDN or storage needed.

**D1 for persistence** — quiz content, game results, and remote app logs all go to D1. Schema in `cloud/migrations/`.

## Environments

| Environment | Worker URL | D1 database |
|---|---|---|
| Staging | `home-quiz-staging.battyesoft.workers.dev` | `home-quiz-staging` |
| Production | `home-quiz.battyesoft.workers.dev` | `home-quiz-dev` |

Both are deployed via the CD pipeline in `.github/workflows/deploy-cloud.yml`.

## Local development

```bash
./dev.sh
# → wrangler dev --local on :8787
# → Vite dev server on :5173 (proxies /api and /games to :8787)
```
