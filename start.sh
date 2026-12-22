#!/usr/bin/env bash
# start.sh — starts Home Quiz with the correct LAN IP injected into the QR code.
# The backend runs inside Docker so it can't auto-detect the host machine's IP;
# this script detects it on the host and passes it in as HOST_LAN_IP.
set -e

# Detect LAN IP (macOS: en0; Linux: first non-loopback)
if command -v ipconfig &>/dev/null; then
  LAN_IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo "")
fi
if [ -z "$LAN_IP" ]; then
  LAN_IP=$(ip route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") {print $(i+1); exit}}')
fi
if [ -z "$LAN_IP" ]; then
  echo "⚠️  Could not detect LAN IP — QR code will use localhost. Set HOST_LAN_IP manually if needed."
  LAN_IP="localhost"
fi

echo "🌐  LAN IP: $LAN_IP"
echo "🚀  Starting Home Quiz…"
export HOST_LAN_IP="$LAN_IP"
# Write to .env so the IP survives Docker daemon restarts (restart: unless-stopped)
echo "HOST_LAN_IP=$LAN_IP" > "$(dirname "$0")/.env"
docker compose up -d "$@"

echo ""
echo "✅  Home Quiz is running:"
echo "   Host web:  http://localhost:3000"
echo "   Backend:   http://localhost:3001"
echo "   QR code will embed: http://$LAN_IP:3000"
