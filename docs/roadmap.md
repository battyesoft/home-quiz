# Product Roadmap

## Guiding principle

Build depth before breadth. Each phase should produce something worth using before moving to the next.

---

## Phase 1 — Foundation (complete ✅)

The core quiz platform, cloud-hosted, with a CI/CD pipeline and mobile app.

- ✅ Cloudflare Workers backend (REST + WebSocket via Durable Objects)
- ✅ React web app (quiz editor, host view, player browser)
- ✅ Flutter Android app (player join, game play, leaderboard)
- ✅ Staging → production deployment pipeline
- ✅ Sentry error monitoring (Worker, Web, Flutter)
- ✅ PR-only workflow with lint, TypeScript, Playwright, Flutter checks

---

## Phase 2 — Polish and retain (current focus)

Make the existing quiz experience polished enough that users come back unprompted.

- [ ] Remove Kahoot visual references, establish own brand identity (#12)
- [ ] True/False question type (#6)
- [ ] Question explanation after answer reveal (#7)
- [ ] Points animation on player phone after answering (#2)
- [ ] Animated podium reveal on final results (#5)
- [ ] Rank change indicator on leaderboard (#4)
- [ ] Image upload improvements (larger files, R2 storage)
- [ ] Multiple correct answers per question (#11)

---

## Phase 3 — Daily quiz and global leaderboard (#17)

The first feature that gives users a reason to open the app every day, not just when hosting.

- Daily quiz: same questions for everyone, resets at midnight UTC
- Global leaderboard: score vs all other players worldwide
- Personal stats: average score, best day, percentile
- Share score/result card (social sharing)

---

## Phase 4 — New game modes

Expand beyond quiz to become a multi-mode party platform.

- **Buzz!** (#13) — phone as buzzer, first to answer wins, host asks questions verbally
- **Bingo** — host calls numbers/items, players mark off their card, first to complete wins
- **Social voting** — audience votes on a question (no right answer), results shown as chart
- **Family season leaderboard** (#9) — persistent leaderboard across multiple quiz sessions

---

## Phase 5 — Monetisation

Introduce paid tiers once Phase 3 and 4 deliver enough value to justify payment.

- Freemium model (see `monetization.md`)
- Player count gate (10 free, unlimited paid)
- Buzz!/Bingo/voting modes as Pro features
- Custom branding as Pro feature
- Stripe integration for subscription management

---

## Phase 6 — Platform

If there's a user base and revenue, invest in the platform layer.

- Embeddable widget (run a quiz inside any website)
- Question library / community sharing
- API access for integrations
- White-label offering for pubs, schools, corporate

---

## GitHub issues index

| # | Title | Phase |
|---|---|---|
| #2 | Points animation on phone | 2 |
| #3 | Streak bonus | 2 |
| #4 | Rank change indicator | 2 |
| #5 | Animated podium | 2 |
| #6 | True/False question type | 2 |
| #7 | Question explanation | 2 |
| #8 | Host +10s time extension | 2 |
| #9 | Family season leaderboard | 4 |
| #10 | Audio clip questions | 2 |
| #11 | Multiple correct answers | 2 |
| #12 | Remove Kahoot references | 2 |
| #13 | Buzz! game mode | 4 |
| #17 | Daily quiz + global leaderboard | 3 |
