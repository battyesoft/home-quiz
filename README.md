# Home Quiz

A local Kahoot-style real-time quiz platform.

## Components

| Component | Tech | Port |
|-----------|------|------|
| `backend/` | Node.js, Express, Socket.io, SQLite | 3001 |
| `web/` | React, Vite | 3000 |
| `flutter_app/` | Flutter | — |

## Quick Start

```bash
# 1. Backend
cd backend && npm install && node src/index.js

# 2. Web app (new terminal)
cd web && npm install && npm run dev

# 3. Find your laptop IP (for Flutter)
ifconfig | grep "inet " | grep -v 127.0.0.1

# 4. Edit flutter_app/lib/config.dart with your IP
# 5. Flutter (new terminal)
cd flutter_app && flutter run
```

## Docker

```bash
docker compose up --build
```

Opens:
- Web app: http://localhost:3000
- Backend API: http://localhost:3001

Data and uploads persist in `backend/data/` and `backend/uploads/` on the host.

Note: Flutter runs on device (not in Docker). Edit `flutter_app/lib/config.dart`
and set `kServerUrl` to your machine's LAN IP or `http://localhost:3001` if on
the same machine as Docker.
