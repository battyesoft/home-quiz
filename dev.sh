#!/usr/bin/env bash
# dev.sh — start the full local development environment
#
# Runs:
#   • Cloudflare Worker (backend + API) on http://localhost:8787
#   • Vite dev server (web UI)         on http://localhost:5173
#
# Data is persisted in cloud/.wrangler/state between restarts.
# Press Ctrl-C to stop both processes.

set -e
REPO_ROOT="$(cd "$(dirname "$0")" && pwd)"

echo "Starting Cloudflare Worker..."
(cd "$REPO_ROOT/cloud" && npx --yes wrangler@4 dev --local \
  --persist-to "$REPO_ROOT/cloud/.wrangler/state") &
WORKER_PID=$!

# Give the Worker a moment to initialise before Vite starts
sleep 2

echo "Starting Vite dev server..."
(cd "$REPO_ROOT/web" && npm run dev) &
VITE_PID=$!

echo ""
echo "  Worker:  http://localhost:8787"
echo "  Web UI:  http://localhost:5173"
echo ""
echo "Press Ctrl-C to stop."

cleanup() {
  echo "Stopping..."
  kill "$WORKER_PID" "$VITE_PID" 2>/dev/null
  wait "$WORKER_PID" "$VITE_PID" 2>/dev/null
}
trap cleanup INT TERM
wait
