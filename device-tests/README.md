# Device Integration Tests

End-to-end tests that run against a real Android device.
These do NOT run in CI — they need a physical phone, USB cable, and Docker running.

## Scenarios covered

| # | Test | What it verifies |
|---|------|-----------------|
| S1 | Normal join | Player joins → host sees them immediately |
| S2 | Back from lobby | Player presses Back → removed from host lobby |
| S3 | App killed | Force-close → removed from host lobby |
| S4 | Full game → new game | Game ends, player can join a fresh game without "Game already started" |
| S5 | Multiple players, one disconnects | Host count drops correctly when one player leaves |
| S6 | Host page refresh | Host reconnects and still sees connected players |
| S7 | App backgrounded → foregrounded | Socket survives or reconnects after Android suspends it |

## Prerequisites

1. **Docker running** — `cd .. && ./start.sh`
2. **Android device** connected via USB with USB debugging on
3. **Latest app installed**:
   ```bash
   cd ../flutter_app
   flutter build apk --debug
   adb install -r build/app/outputs/flutter-apk/app-debug.apk
   ```

## Running the tests

```bash
cd device-tests
npm install
npm test
```

Target a specific device (if multiple connected):
```bash
ADB_DEVICE=4A111FDJH001X2 npm test
```

Run with verbose output to see each scenario:
```bash
npm run test:verbose
```

## Why not in CI?

These tests require:
- A physical Android device
- A WiFi network (for the app→backend connection)
- ADB over USB

GitHub Actions runners don't have physical devices. The logic consequences
of device-level bugs are covered by Flutter unit tests (mocked sockets) and
Playwright e2e tests (browser-based). Device tests close the final gap for
scenarios that only appear on real hardware.
