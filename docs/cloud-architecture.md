# Cloud Architecture — Future Scale Plan

This document describes the planned architecture for running Home Quiz in the
cloud as a multi-game platform. The local Docker setup stays as-is for home use.

**Goals, in priority order:**
1. Free while there are fewer than ~50 users.
2. Reliable live games: no lost answers, fair speed scoring, clean reconnects.
3. Scales to hundreds of paying hosts with low, predictable cost.

Rewrite effort is not a constraint.

---

## Summary

**Recommended stack:** Cloudflare Workers + Durable Objects for everything that
runs a game, with AWS only for host sign-in (Cognito) and email (SES).

- **One Durable Object per game PIN** holds the players' WebSockets, the live game
  state and the question timer. Each game is fully isolated.
- **D1** (Cloudflare's SQLite) holds the quiz library, host accounts and game history.
- **R2** holds uploaded photos, video and music, with no egress fees.
- **Workers static assets** serve the React host app and the Flutter web build.

---

## Architecture Overview

```
Players (Flutter / web) ──┐   WebSocket
Host    (React)        ───┤──────────────▶ Worker (router) ──▶ Durable Object "QuizGame"
                          │                                      one per PIN
                          │                                      - sockets + broadcast
                          │                                      - live state (SQLite)
                          │                                      - question timer (alarm)
                          │                                           │ load quiz at start,
                          │                                           │ write results at end
                          │   HTTPS                                   ▼
                          └──────────────▶ Worker (REST API) ───▶ D1 (quizzes, accounts, history)
                                                │
                                                ├──▶ R2 (media, presigned uploads)
                                                └──▶ Static assets (React host app, Flutter web)

Auth:     AWS Cognito (host accounts) — Workers verify the JWT
Email:    AWS SES (sign-up, receipts)
Payments: Stripe — webhooks handled by a Worker
DNS/TLS:  Cloudflare (free). *.workers.dev until a domain is bought
```

The live game never leaves Cloudflare. AWS is only called for sign-in and email,
where an extra 20–50 ms does not matter.

---

## Why Durable Objects

A quiz is many small, independent rooms. A Durable Object is exactly that: a
single-threaded object addressed by name (the PIN), with its own storage,
alarms and WebSockets.

| Need | How the Durable Object handles it |
|---|---|
| Rooms / broadcast | All sockets for a PIN connect to the same object; broadcast is a loop over its own sockets. No connection-ID table, no per-message fan-out API. |
| Consistency | One request runs at a time per object, so "one answer per player" and "first buzz wins" cannot race. No conditional writes needed. |
| Fair speed scoring | Answers are timestamped where the game runs, not after a webhook or Lambda cold start. |
| Question timers | `setAlarm()` per question. No EventBridge or Step Functions. |
| Reconnect | State lives in the object's SQLite storage and survives evictions and restarts. |
| Idle cost | With the WebSocket Hibernation API, idle lobbies are not billed for duration. |

---

## Alternatives Considered

| | **Cloudflare Durable Objects** (chosen) | **Pusher + AWS** (Lambda, DynamoDB, API Gateway) | **AWS API Gateway WebSocket + Lambda** |
|---|---|---|---|
| Free under 50 users | Yes | Yes (Pusher Sandbox: 100 concurrent, 200K msg/day) | Yes (~£0.40/month Route 53) |
| Services in the live path | 1 | 4 | 3–4 |
| Answer path | Client → object | Client → API GW → Lambda → DynamoDB → Pusher → host | Client → API GW → Lambda → DynamoDB → `postToConnection` |
| Races between answers | Impossible (single-threaded) | Needs conditional writes | Needs conditional writes |
| Big rooms | ~1,000 req/s per object | Presence channels capped at 100 members | Fan-out is one call per player |
| Connection limits | None hard; reconnect after deploys | Managed by Pusher | 2-hour max connection, 10-min idle timeout |
| Local development | `wrangler dev` emulates everything | No Pusher emulator | SAM / local Lambda |
| ~1,200 games/month | ~$5/month | ~$49–99/month | ~£3–5/month |
| ~10,000 games/month | ~$5–15/month | ~$300+/month | ~$25–40/month |

Rejected earlier: **Ably** bills per monthly active user, and every party guest is
an MAU (10K MAU ≈ $479/month). **ECS / containers** avoid a rewrite but cost money
from day one.

Cost figures are estimates based on 20-player, 20-question games and published
pricing in December 2026. Re-check before relying on them.

---

## Free Tier Fit

Workers, Durable Objects and D1 run on the **Workers Free plan with no credit card**.

| Resource | Free plan limit | Approx. use per 20-player game |
|---|---|---|
| Durable Object requests | 100,000 / day (outgoing WebSocket messages free; incoming billed 20:1) | ~50 |
| Durable Object duration | 13,000 GB-s / day | Small with hibernation |
| SQLite rows written | 100,000 / day | A few hundred |
| SQLite storage | 5 GB total | Tiny |
| R2 | 10 GB storage free; **needs an R2 subscription via checkout** | Media only |

Rows written is the limit hit first, at roughly 200–400 games/day. Keep live state
in memory and only persist what reconnect and results need.

On the free plan, exceeding a limit makes requests fail rather than incurring a
charge. Move to **Workers Paid ($5/month)** before launching to paying hosts.

---

## Cost at Different Scales

| Stage | Monthly cost |
|---|---|
| < 50 users | £0 (plus a domain, optional) |
| Hundreds of paying hosts (~1,200 games/month) | ~$5 Workers Paid, usage inside included allowance |
| ~10,000 games/month | ~$5–15 |
| Cognito / SES | Free tier at these sizes |

Unavoidable fixed cost: a domain (~£1/month) once you stop using `*.workers.dev`.

---

## Game Flow

1. Host creates a game → REST Worker writes a `games` row in D1 and returns a PIN.
2. Host and players open a WebSocket to `/games/{pin}/ws`. The Worker routes it to
   `QuizGame` named by the PIN.
3. On start, the object loads the quiz from D1 once and keeps it in memory.
4. For each question the object broadcasts `question`, stores `questionStartTime`,
   and sets an alarm for the time limit.
5. Players send `answer`. The object timestamps it on arrival, rejects duplicates,
   scores it (speed bonus from `questionStartTime`) and notifies the host.
6. The alarm or the host ends the question; the object broadcasts results and the
   leaderboard.
7. At game end the object writes results to D1 and lets its storage expire.

---

## Reconnect Handling

When a player reconnects:
1. The client opens a new WebSocket to the same PIN with its `playerId`.
2. The object looks up the player and sends a `state` message: current question,
   `timeRemaining = max(0, timeLimit - (now - questionStartTime))`, whether they
   already answered, and the leaderboard.
3. The client renders the right screen.

**Disconnect indicator:** the object receives the WebSocket close event and sends
`player_disconnected` to the host; on reconnect it sends `player_reconnected`.

**Deploys** restart objects and drop sockets. Clients must reconnect automatically
with backoff; state is restored from storage.

---

## Multi-Game Platform

Each game type is a Durable Object class sharing a common base for lobby, presence,
reconnect and leaderboard logic.

```
Platform
  ├── QuizGame   → questions, speed scoring
  ├── BingoGame  → called numbers, claim validation
  ├── BuzzGame   → first buzz wins (single-threaded, no race)
  └── [future]   → new class + migration entry
```

**Shared across game types:** PIN lobby, join/presence, disconnect indicators,
reconnect, host start/pause/end controls, leaderboard, Flutter join screen,
host accounts.

**Buzz example:**
```
Player sends:   buzz
Object:         first message processed wins — no atomic write needed
Broadcasts:     buzz_won { playerName } to host, buzz_locked to everyone else
```

---

## Local Development

The entire cloud stack runs on your laptop with no Cloudflare account needed.

```bash
cd cloud          # the new Cloudflare app directory
npx wrangler dev --local
```

`wrangler dev --local` uses **Miniflare** to emulate Workers, Durable Objects,
D1 and R2 locally:

| Resource | Local behaviour |
|---|---|
| Workers | V8 isolate, same runtime as production |
| Durable Objects | Full emulation including storage and alarms |
| D1 | Local SQLite file (identical SQL to production) |
| R2 | Local disk directory |
| Port | `8787` by default |

**Persistent storage between sessions:** add `--persist-to .wrangler/state` so the
D1 database and DO storage survive restarts during development.

**Phone connection over WiFi:** `wrangler dev --local` binds to `0.0.0.0`, so
phones on the same network reach it at `http://192.168.0.x:8787`. Update
`config.dart` to use port `8787` when developing the cloud version.

**No internet required:** development and testing work entirely offline. Only
deploying to `*.workers.dev` needs a Cloudflare account.

**Side-by-side with the existing Docker setup:**

```
home-quiz/
  backend/      ← existing Node.js + Docker version (unchanged)
  web/          ← existing React app (unchanged)
  flutter_app/  ← shared; config.dart switches between local ports
  cloud/        ← new Cloudflare Workers app (wrangler dev --local)
  docs/
```

Run either with `./start.sh` (Docker, port 3000) or
`cd cloud && npx wrangler dev --local` (Workers, port 8787). The local Docker
version remains the home quiz night setup; the cloud version is built and tested
in parallel.

---

## CI / GitHub Actions

The existing three workflows (backend, web, Flutter) need updating for the cloud
version. The shape stays the same; the internals change.

### Backend tests

The Node.js Jest suite is replaced by **Vitest + `@cloudflare/vitest-pool-workers`**,
which runs tests inside the actual Workers runtime rather than Node.js.

Durable Objects are tested with `runInDurableObject()`. No running server or
network needed.

```yaml
- name: Install
  run: cd cloud && npm ci

- name: Test Workers
  run: cd cloud && npx vitest run
```

### Web (Playwright) tests

Replace `docker compose up` with `wrangler dev --local`. Everything else in the
Playwright suite stays the same in structure; the WebSocket URL changes from the
Socket.io handshake path to a plain `ws://` path, which the tests will reference
via an environment variable.

```yaml
- name: Start Cloudflare local dev server
  run: cd cloud && npx wrangler dev --local &

- name: Wait for server
  run: for i in $(seq 1 15); do curl -sf http://localhost:8787/health && break; sleep 1; done

- name: Run Playwright
  run: cd web && npx playwright test
  env:
    SERVER_URL: http://localhost:8787
```

No Docker required. `wrangler dev --local` starts in ~2 seconds.

### Flutter integration tests (Android emulator)

The emulator connects to the host machine via `10.0.2.2`. Change the port and
ensure the Flutter app uses `web_socket_channel` (native WebSocket) instead of
`socket_io_client`.

```yaml
- name: Start Cloudflare local dev server
  run: cd cloud && npx wrangler dev --local --host 0.0.0.0 &

- name: Run integration tests
  uses: reactivecircus/android-emulator-runner@v2
  with:
    script: cd flutter_app && flutter test integration_test/app_test.dart
              --dart-define=SERVER_URL=http://10.0.2.2:8787
```

No backend Docker image to build; startup time drops significantly.

### Play Store deploy

Unchanged — the Flutter build and Play Store upload are independent of the backend
architecture.

### CI workflow summary

| Workflow | Current | Cloud version |
|---|---|---|
| Backend | Jest + Docker smoke test | Vitest + Workers pool (no server needed) |
| Web | Docker Compose → Playwright | `wrangler dev --local` → Playwright |
| Flutter | Docker Compose → emulator tests | `wrangler dev --local` → emulator tests |
| Deploy Android | Flutter CI green → Play Store | Same trigger, unchanged |

---

| Layer | Tool | Covers |
|---|---|---|
| App | `wrangler.jsonc` + `wrangler deploy` | Workers, Durable Object classes and migrations, D1/R2 bindings, routes, environments |
| Database schema | `wrangler d1 migrations` | SQL migration files committed to the repo |
| Account (later) | Terraform `cloudflare/cloudflare` provider | DNS, WAF/rate-limit rules, buckets, API tokens. Can also manage Cognito and SES |
| CI/CD | `cloudflare/wrangler-action` in GitHub Actions | Deploy with a scoped API token |

Minimal config:

```jsonc
{
  "name": "home-quiz",
  "main": "src/index.ts",
  "compatibility_date": "2026-12-01",
  "durable_objects": {
    "bindings": [{ "name": "GAME", "class_name": "QuizGame" }]
  },
  "migrations": [{ "tag": "v1", "new_sqlite_classes": ["QuizGame"] }],
  "d1_databases": [{ "binding": "DB", "database_name": "home-quiz", "database_id": "<id>" }],
  "r2_buckets": [{ "binding": "MEDIA", "bucket_name": "home-quiz-media" }],
  "assets": { "directory": "./public" },
  "env": { "staging": { "name": "home-quiz-staging" } }
}
```

Secrets (Stripe keys, AWS SES credentials) are set with `wrangler secret put`,
never in the config file. The SES IAM user is least-privilege (send only) and its
keys are rotated.

---

## Rewrite Scope

| Component | Change |
|---|---|
| Backend (Node + Socket.io) | Worker router + `QuizGame` Durable Object |
| SQLite | D1 for library/accounts/history; object SQLite for live state (schema carries over) |
| Local file uploads | R2 with presigned uploads |
| React host app | Socket.io client → browser `WebSocket` |
| Flutter app | `socket_io_client` → `web_socket_channel` |
| Docker Compose | `wrangler.jsonc`; local dev with `wrangler dev` |

**Fix before any public launch, on any stack:**
- Host-only events (`host_start_game`, `host_next_question`) are not checked
  against the host today; anyone with the PIN can control a game. Issue a host
  token at game creation and require it.
- Question timers live in an in-memory `Map`; in the new design they are alarms
  backed by storage.

---

## Additional Commercial Requirements (not yet built)

| Feature | Notes |
|---|---|
| Host accounts | Cognito (or Clerk); Workers verify the JWT |
| Subscription billing | Stripe; webhook Worker verifies signatures |
| Email | SES |
| Custom branding / white-label | |
| Game history and analytics | D1 |
| Admin panel | |
| Landing page + pricing | Static assets |
| Rate limiting and abuse protection | Cloudflare rate-limit rules |
| **Music licensing** | Commercial use of music clips needs a licence |
| **Privacy / GDPR** | Hosts upload photos, possibly of children; needs a privacy policy, retention and deletion. Durable Objects support an EU jurisdiction |

---

## Risks

| Risk | Mitigation |
|---|---|
| Cloudflare outage | Client reconnect + state restore; no provider avoids outages |
| Free-plan limits fail requests | Move to Workers Paid before paying users |
| Very large single games (thousands of players) | Shard a game across objects if ever needed; party/pub quizzes are far below this |
| Lock-in to the Durable Objects model | Keep game rules in plain TypeScript modules, separate from the object wrapper |

---

## Migration Path

1. Keep the local Docker version running for home use.
2. Build the Cloudflare version as a separate app in this repo, developed locally
   with `wrangler dev` (no account needed).
3. Quiz only first; deploy to `*.workers.dev` on the free plan.
4. Add R2 for media, then Cognito host accounts.
5. Validate with real users before adding game types, billing and a domain.

**Do not migrate the local version.** Run both until the cloud version is proven.

---

*Last updated: December 2026*
