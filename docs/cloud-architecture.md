# Cloud Architecture — Future Scale Plan

This document captures the recommended architecture for scaling Home Quiz into a
commercial multi-game platform. The current local Docker setup works for home use;
this plan is for when the product needs to serve thousands of users.

---

## Summary

**Recommended stack:** Serverless (Lambda + DynamoDB) with a managed real-time
messaging service (Ably or Pusher) replacing Socket.io.

This approach gives:
- Near-zero cost at low usage, scales to millions of users without architecture changes
- No servers to manage, patch or capacity-plan
- Multi-game types (quiz, bingo, buzz, minigames) supported on the same infrastructure
- Robust reconnect handling — game state lives in DynamoDB, not in a live process

---

## Architecture Overview

```
Players (Flutter) ─────┐
Hosts   (Browser) ─────┤──▶ Ably / Pusher (managed WebSocket)
                        │         │
                        │   webhooks on game events
                        │         ▼
                        │    AWS Lambda (game logic)
                        │         │
                        │         ▼
                        │    DynamoDB (all game state)
                        │    EventBridge (question timers)
                        │
                        └──▶ CloudFront ──▶ S3 (web app + uploads)

Auth: Cognito (host accounts)
Payments: Stripe
DNS: Route 53 + ACM (free SSL)
```

---

## Why Serverless over Containers (ECS)

| | Serverless | ECS / EC2 |
|---|---|---|
| Idle cost | ~£0 | £15–30/month minimum |
| Scale to 10K users | Auto, no config | Manual capacity planning |
| Server maintenance | None | Patching, monitoring |
| Multi-region | Simple Lambda deploy | Replicate clusters |
| Cold start concern | Not an issue (see below) | N/A |
| Rewrite required | Yes | No (but limited long-term) |

---

## Why Not Raw API Gateway WebSocket

API Gateway WebSocket API is low-level — it gives raw connections but no rooms or
broadcast. To send one event to 20 players requires 20 separate `postToConnection`
calls, each needing the connection ID looked up from DynamoDB first.

**Ably / Pusher solve this:** `channel.publish(event, data)` delivers instantly to
all subscribers. They also handle presence (who's online), reconnect state, and
connection management. This is what they're built for.

---

## Managed Real-Time Service: Ably vs Pusher

Both have clean Flutter and Node.js SDKs. Both support channels (rooms), presence,
and webhooks to trigger Lambda.

| | Ably | Pusher |
|---|---|---|
| Pricing model | MAU (monthly active users) | Peak concurrent connections + messages/day |
| Free tier | 500 MAU | 100 concurrent, 200k msg/day |
| Entry paid | $29/mo (1K MAU) | $49/mo (500 concurrent) |
| Overage | $0.05/MAU | Tiered plans |
| At 10K MAU | ~$479/mo | ~$499/mo (Premium) |
| Infrastructure | Own global network (12 regions) | Own global network |
| Best for | MAU-based SaaS, medium-large scale | Burst traffic, simpler API |

**Recommendation:**
- **Early stage** → Pusher. Simplest API, cheapest entry, good tutorials.
- **Growth stage** → Ably. Better MAU pricing at scale, richer feature set.

Switching between them is a few days' work — the game logic doesn't change.

---

## Cost at Different Scales

All AWS services (Lambda, DynamoDB, S3, CloudFront, Cognito) have free tiers that
cover early usage. The main variable cost is the real-time service.

| Monthly active users | Approx. monthly cost (Ably) |
|---|---|
| < 500 | £0 |
| 500–1,000 | ~£25 |
| 1,000–5,000 | £25–£200 |
| 10,000 | ~£380 |
| 50,000 | ~£2,000 (negotiate enterprise) |

The only unavoidable fixed cost from day one: Route 53 hosted zone (£0.40/month)
and your domain registration (~£1/month).

---

## Cold Starts

Cold starts are **not a concern** for this architecture. Ably maintains the
persistent WebSocket connections — it is always warm. Lambda is only invoked when
game logic runs (process an answer, advance a question, end a game). For those
operations, a 100–300ms Node.js cold start is invisible to users.

At commercial scale Lambdas stay warm continuously due to frequent invocations.
If needed, Provisioned Concurrency eliminates cold starts entirely for ~£10/month.

---

## Reconnect Handling

Reconnect is more robust than the current Socket.io version because game state
lives in DynamoDB rather than in-memory on a live server.

When a player reconnects:
1. They subscribe to the Ably channel
2. They call `GET /api/games/{pin}/state` (a Lambda REST endpoint)
3. Lambda reads DynamoDB: current question index, `questionStartTime`, `timeLimit`,
   whether this player has already answered
4. `timeRemaining = max(0, timeLimit - (now - questionStartTime))`
5. App renders accordingly — mid-question with correct remaining time, leaderboard,
   or answered screen

This survives Lambda restarts and deploys with no special handling.

**Disconnect indicator:**
Ably Presence fires a `leave` event when a player drops. Lambda receives it via
webhook and publishes `player_disconnected` to the host's channel. On reconnect,
Ably fires `enter` and Lambda publishes `player_reconnected`. No custom tracking
needed.

---

## Multi-Game Platform

The infrastructure is entirely game-agnostic. Ably just moves messages. Lambda
handles logic. DynamoDB stores state. Each game type is a separate set of Lambda
functions routing on a `gameType` field.

```
Platform
  ├── Quiz        → quiz Lambda handlers, quiz DynamoDB schema
  ├── Bingo       → bingo Lambda handlers, bingo DynamoDB schema
  ├── Buzz        → buzz Lambda handlers (first-write-wins atomic DynamoDB)
  └── [future]    → add game type, add Lambda handlers, done
```

**What is shared across all game types:**
- PIN lobby and room system
- Player join / presence / connection management
- Disconnect indicators and reconnect flow
- Host start / pause / end controls
- Leaderboard and scoring aggregation
- Flutter join screen and routing
- Cognito auth and user accounts

**Bingo example:**
```
Host publishes:    ball_called { number: 42 }
Players receive:   mark their card
Player publishes:  bingo_claim { playerName }
Lambda validates:  card vs called numbers in DynamoDB
Host receives:     bingo_winner { playerName }
```

**Buzz example:**
```
Players publish:   buzz { playerName, timestamp }
Lambda:            atomic DynamoDB write — first writer wins
Publishes:         buzz_won { playerName } to host
                   buzz_locked to all other players
```

---

## Rewrite Scope

This is a full rewrite of the backend and real-time layer. The game flow logic,
scoring rules, and quiz data model carry across conceptually but the code is new.

| Component | Change |
|---|---|
| Backend (Node + Socket.io) | Replace with Lambda functions + Ably SDK |
| SQLite | Replace with DynamoDB (single-table design) |
| Local file uploads | Replace with S3 |
| React frontend | Replace Socket.io client with Ably JS SDK |
| Flutter app | Replace socket_io_client with Ably Flutter SDK |
| Config / deployment | CDK or SAM replacing Docker Compose |

**Estimated rewrite time (solo developer):** 4–6 weeks to a working production
quiz, then each additional game type adds 1–2 weeks.

---

## Additional Commercial Requirements (not yet built)

| Feature | Estimated effort |
|---|---|
| Host accounts + JWT auth (Cognito) | 1–2 weeks |
| Subscription billing (Stripe) | 1 week |
| Custom branding / white-label | 1–2 weeks |
| Game history and analytics | 1 week |
| Admin panel | 1 week |
| Landing page + pricing | 1 week |
| Rate limiting and abuse protection | 2–3 days |

The game engine (real-time quiz flow, scoring, reconnect) is production-quality
in the current local version. The commercial wrapper is what needs building.

---

## Migration Path

1. Keep the local Docker version running for home use
2. Build the cloud version as a separate codebase (or separate branch)
3. Start with quiz only on the new stack
4. Validate with real users before adding game types
5. Auth → PostgreSQL/DynamoDB migration → S3 uploads → Ably integration → deploy

**Do not migrate the local version.** Run it in parallel until the cloud version
is proven.

---

*Last updated: December 2026*
