# Home Quiz — Flutter Player App

Android player app for the Home Quiz platform.

## Setup

The app connects to the cloud backend at `https://home-quiz-staging.battyesoft.workers.dev` by default. No local server needed.

### Install (Play Store internal testing)

[https://play.google.com/apps/internaltest/4701678439350462980](https://play.google.com/apps/internaltest/4701678439350462980)

### Build from source

```bash
cd flutter_app
flutter pub get
flutter build apk --debug --flavor staging
adb install -r build/app/outputs/flutter-apk/app-staging-debug.apk
```

Override the server URL at build time:
```bash
flutter build apk --flavor staging --dart-define=SERVER_URL=https://home-quiz-staging.battyesoft.workers.dev
```

## Staging and production apps

| Flavor | Name | Package | Server |
|---|---|---|---|
| `staging` (default) | Home Quiz Staging | `com.battyesoft.home_quiz.staging` | staging |
| `prod` | Home Quiz | `com.battyesoft.home_quiz` | production |

Merges to `main` upload the staging app. Upload production by running the
"Deploy Android to Play Store" workflow by hand and choosing `prod`.

## Tests

```bash
cd flutter_app
flutter test          # unit + widget tests (no device)
flutter analyze       # lint
```

## Architecture

- Connects to the Worker backend via native WebSocket (`wss://`)
- State managed in `lib/providers/game_provider.dart`
- Screens: Home → Waiting → Question → Answered → Leaderboard → GameEnd
- Configuration in `lib/config.dart`
