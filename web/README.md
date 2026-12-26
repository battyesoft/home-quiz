# Home Quiz — Web App

React + Vite quiz editor and game interface, served via Cloudflare Worker static assets.

## Development

```bash
# Start full local dev environment (Worker + web)
./dev.sh

# Or individually:
cd cloud && npx wrangler@4 dev --local --persist-to .wrangler/state &
cd web && npm run dev
```

Vite runs on `http://localhost:5173` and proxies API + WebSocket requests to the Worker on `http://localhost:8787`.

## Tests

```bash
cd web

npm run build          # React production build check
npm run lint           # oxlint
npx playwright test    # e2e tests (requires Worker running)
```

## Deployment

Deployed automatically via CI/CD — see `.github/workflows/` and the root `README.md`.

Staging: https://home-quiz-staging.battyesoft.workers.dev  
Production: https://home-quiz.battyesoft.workers.dev
