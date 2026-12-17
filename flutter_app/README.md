# Home Quiz — Flutter Player App

Mobile player app for the Home Quiz platform (local Kahoot-style quiz game).

## Setup

### 1. Find your laptop's local IP

```bash
ifconfig | grep 'inet ' | grep -v 127.0.0.1
```

Example output: `inet 192.168.1.100 netmask ...`

### 2. Set the server URL

Edit `lib/config.dart` and replace the placeholder IP:

```dart
// Before:
const String kServerUrl = 'http://10.0.0.1:3001';

// After (use YOUR laptop's IP):
const String kServerUrl = 'http://192.168.1.100:3001';
```

### 3. Run the app

```bash
flutter pub get
flutter run
```

The backend server must be running on the same local network as the mobile device.

## Game Flow

1. **Home** — enter your name and game PIN (or scan QR code from the host screen)
2. **Waiting** — wait for the host to start the game
3. **Question** — answer within the time limit by tapping one of the four coloured buttons
4. **Answered** — confirmation screen while waiting for the host to reveal results
5. **Result** — see if you were correct and how many points you earned
6. **Leaderboard** — see rankings after each question
7. **Game End** — final leaderboard and option to play again

## Dependencies

| Package | Purpose |
|---|---|
| `socket_io_client` | WebSocket connection to the game server |
| `mobile_scanner` | QR code scanning to join games |
| `provider` | State management |
