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
