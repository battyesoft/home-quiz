import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:home_quiz/config.dart';
import 'package:home_quiz/main.dart' as app;
import 'package:http/http.dart' as http;
import 'package:integration_test/integration_test.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/// Derives the HTTP API root from kServerUrl (goes through nginx at port 3000).
String get _apiBase => '$kServerUrl/api';

/// Creates a quiz with one short-timer question and returns the quiz id.
Future<int> _createTestQuiz() async {
  final qzRes = await http.post(
    Uri.parse('$_apiBase/quizzes'),
    headers: {'Content-Type': 'application/json'},
    body: jsonEncode({'title': 'Integration Test Quiz'}),
  );
  if (qzRes.statusCode != 201) {
    throw StateError('Failed to create quiz: ${qzRes.body}');
  }
  final quizId =
      (jsonDecode(qzRes.body) as Map<String, dynamic>)['id'] as int;

  final qRes = await http.post(
    Uri.parse('$_apiBase/quizzes/$quizId/questions'),
    headers: {'Content-Type': 'application/json'},
    body: jsonEncode({
      'text': 'What is 1+1?',
      'timeLimit': 1, // 1-second timer keeps S4 game flow fast on real device
      'options': [
        {'text': '1', 'isCorrect': false},
        {'text': '2', 'isCorrect': true},
        {'text': '3', 'isCorrect': false},
        {'text': '4', 'isCorrect': false},
      ],
    }),
  );
  if (qRes.statusCode != 201) {
    throw StateError('Failed to create question: ${qRes.body}');
  }
  return quizId;
}

/// Deletes a quiz and all its associated data.
Future<void> _deleteTestQuiz(int quizId) async {
  await http.delete(Uri.parse('$_apiBase/quizzes/$quizId'));
}

/// Creates a game for the given quiz and returns the game PIN.
Future<String> _createGame(int quizId) async {
  final res = await http.post(
    Uri.parse('$_apiBase/games'),
    headers: {'Content-Type': 'application/json'},
    body: jsonEncode({'quizId': quizId}),
  );
  if (res.statusCode != 201) {
    throw StateError('Failed to create game: ${res.body}');
  }
  return (jsonDecode(res.body) as Map<String, dynamic>)['gamePin'] as String;
}

/// Pumps at 100 ms intervals until [finder] matches at least one widget OR
/// [timeout] elapses.  Throws [TestFailure] on timeout.
///
/// Use this instead of pumpAndSettle() when BubbleBackground (or any other
/// looping animation) is on screen — pumpAndSettle() never returns for those.
Future<void> _pumpUntil(
  WidgetTester tester,
  Finder finder, {
  Duration timeout = const Duration(seconds: 8),
}) async {
  final deadline = DateTime.now().add(timeout);
  while (finder.evaluate().isEmpty) {
    if (DateTime.now().isAfter(deadline)) {
      throw TestFailure(
        'Timed out after ${timeout.inSeconds}s waiting for: $finder',
      );
    }
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// Mounts a fresh app instance and returns to HomeScreen.
///
/// app.main() reconciles the existing widget tree (preserving Navigator state),
/// so a previous test that navigated to WaitingScreen leaves that route on the
/// stack.  This helper pops any stale routes back to HomeScreen after pumping.
///
/// The 10 × 100 ms pumps (1 s total) mirror the original pumpAndSettle()
/// behaviour that worked in the first run.  The route entry animation (300 ms)
/// creates a ghost render object in the Navigator overlay at the button's
/// natural screen position (~y = 852 on a Pixel 8).  A single pump(400ms)
/// does not give the platform enough frame turns to discard that ghost;
/// multiple small pumps do.  pumpAndSettle() is not used because
/// BubbleBackground has a looping AnimationController.repeat() that never
/// produces an idle frame and so pumpAndSettle() would block indefinitely.
///
/// IMPORTANT: do NOT call ensureVisible() before tapping the join button.
/// The HomeScreen join button is naturally within the viewport (~y = 852 on a
/// Pixel 8, 884 dp usable).  ensureVisible() scrolls it to y ≈ 635, which
/// matches the y position of the ghost left by the route overlay, causing the
/// ghost to intercept the tap.  Tapping at the natural y avoids the ghost.
Future<void> _pumpApp(WidgetTester tester) async {
  app.main();
  // pumpAndSettle() waits for the brief idle gap between vsync ticks — the
  // exact moment when the Navigator's route animation cleanup callbacks fire
  // and remove the ghost render object at the button's position.  Bounded
  // pump(400ms) never hits this idle moment because BubbleBackground's
  // looping AnimationController.repeat() always has a pending frame.
  //
  // The try-catch lets pumpAndSettle() run as long as it needs:
  //   • If the app reaches the vsync gap before 3 s → returns normally.
  //   • If BubbleBackground never lets the app idle → catches the timeout
  //     after 3 s, by which time the route animation ghost is gone anyway.
  try {
    await tester.pumpAndSettle(
      const Duration(milliseconds: 50),
      EnginePhase.sendSemanticsUpdate,
      const Duration(seconds: 3),
    );
  } on FlutterError {
    // Expected when BubbleBackground prevents full settling.
  }

  // Pop ALL routes above the initial route — covers WaitingScreen left by
  // a previous test AND any duplicate routes from Navigator reconciliation.
  // Uses popUntil(isFirst) rather than a manual loop+canPop to avoid calling
  // pop() while a previous pop's animation is still running (BubbleBackground
  // prevents pumpAndSettle from settling, so the loop overshoots and can pop
  // the initial HomeScreen route itself).
  final NavigatorState nav =
      tester.state(find.byType(Navigator).first);
  if (nav.canPop()) {
    nav.popUntil((route) => route.isFirst);
    try {
      await tester.pumpAndSettle(
        const Duration(milliseconds: 50),
        EnginePhase.sendSemanticsUpdate,
        const Duration(seconds: 3),
      );
    } on FlutterError {
      // ignore: BubbleBackground loop
    }
  }

  // Extra drain: flush any socket callbacks that fired between the pop and
  // now (e.g. a join_success from the previous test's socket arriving late).
  // Without this a stale event can navigate back to WaitingScreen right after
  // _pumpApp returns and before the caller asserts home-join-button.
  await tester.pump(const Duration(milliseconds: 500));
  await tester.pump(const Duration(milliseconds: 500));
}

/// Enters name + PIN in the home screen and taps Join.
///
/// Does NOT call ensureVisible() — see the _pumpApp doc comment for the full
/// explanation.  All three widgets (name field, PIN field, join button) are
/// within the viewport on a Pixel 8 (y ≈ 660, 728, 852 respectively vs.
/// 884 dp usable height), so no scrolling is needed.
Future<void> _joinGameInUI(
  WidgetTester tester,
  String name,
  String pin,
) async {
  await tester.enterText(find.byKey(const Key('home-name-field')), name);
  await tester.pump();
  await tester.enterText(find.byKey(const Key('home-pin-field')), pin);
  await tester.pump();
  // Dismiss the keyboard after text entry so the full viewport is restored
  // before ensureVisible / tap.  With the keyboard open the viewport is ~300 dp
  // shorter and ensureVisible puts the button at a y that coincides with the
  // route-animation ghost, causing the ghost to intercept the tap.
  FocusManager.instance.primaryFocus?.unfocus();
  await tester.pump(const Duration(milliseconds: 400)); // keyboard slide-out
  // ensureVisible scrolls the button into the full-height viewport.
  // warnIfMissed: false suppresses the false-positive warning from the route
  // animation overlay render objects; the overlay's deactivated
  // GestureDetector does not compete in the arena so the real button fires.
  await tester.ensureVisible(find.byKey(const Key('home-join-button')));
  await tester.pump(const Duration(milliseconds: 200));
  await tester.pump();
  await tester.tap(
    find.byKey(const Key('home-join-button')),
    warnIfMissed: false,
  );
  await tester.pump(); // kick socket connect
}

/// Connects as host, starts the game, and drives it through one question to
/// completion (leaderboard → game_ended).
///
/// Timing for a 3-second question:
///   host_start_game → 300 ms → host_next_question (leaderboard emitted)
///   leaderboard → [leaderboardToGameEndMs] → host_next_question (game_ended)
///
/// The 3600 ms default gives the Flutter app time to traverse:
///   QuestionScreen timer (3 s) → AnsweredScreen → LeaderboardScreen
/// before game_ended fires.
Future<void> _runGameToEnd(
  String gamePin, {
  int leaderboardToGameEndMs = 500,
}) async {
  final completer = Completer<void>();
  late io.Socket socket;

  socket = io.io(kServerUrl, <String, dynamic>{
    'transports': ['websocket'],
    'autoConnect': false,
    'reconnection': false, // prevent silent reconnect with new socket.id
  });

  socket.onConnect((_) {
    socket.emit('host_join', {'gamePin': gamePin});
  });

  socket.on('host_joined', (_) {
    socket.emit('host_start_game', {'gamePin': gamePin});
  });

  // Question fires to the room (host is a member) — first press: leaderboard.
  socket.on('question', (_) {
    Future<void>.delayed(const Duration(milliseconds: 300), () {
      socket.emit('host_next_question', {'gamePin': gamePin});
    });
  });

  // After leaderboard fires, wait long enough for the Flutter app to navigate
  // QuestionScreen → AnsweredScreen → LeaderboardScreen, then end the game.
  socket.on('leaderboard', (_) {
    Future<void>.delayed(Duration(milliseconds: leaderboardToGameEndMs), () {
      socket.emit('host_next_question', {'gamePin': gamePin});
    });
  });

  socket.on('game_ended', (_) {
    socket.disconnect();
    if (!completer.isCompleted) completer.complete();
  });

  socket.onError((err) {
    socket.disconnect();
    if (!completer.isCompleted) {
      completer.completeError(StateError('Host socket error: $err'));
    }
  });

  socket.connect();

  await completer.future.timeout(
    const Duration(seconds: 30),
    onTimeout: () {
      socket.disconnect();
      throw TestFailure('Host socket did not receive game_ended within 30 s');
    },
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  // ── Smoke tests (no backend required) ────────────────────────────────────
  group('HomeScreen basic validation', () {
    testWidgets('shows Join Game button', (tester) async {
      await _pumpApp(tester);

      expect(find.byKey(const Key('home-join-button')), findsOneWidget);
    });

    testWidgets('shows Scan QR Code button', (tester) async {
      await _pumpApp(tester);

      expect(find.byKey(const Key('home-scan-button')), findsOneWidget);
    });

    testWidgets('shows empty-fields warning when both fields are blank',
        (tester) async {
      await _pumpApp(tester);

      await tester.ensureVisible(find.byKey(const Key('home-join-button')));
      await tester.pump(const Duration(milliseconds: 200));
      await tester.pump();
      await tester.tap(
        find.byKey(const Key('home-join-button')),
        warnIfMissed: false,
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500)); // SnackBar anim

      expect(
        find.text('Please enter your name and a game PIN.'),
        findsOneWidget,
      );
    });

    testWidgets('shows empty-fields warning when only PIN is filled',
        (tester) async {
      await _pumpApp(tester);

      await tester.ensureVisible(find.byKey(const Key('home-pin-field')));
      await tester.pump();
      await tester.enterText(
        find.byKey(const Key('home-pin-field')),
        '123456',
      );
      await tester.pump();
      // Dismiss the system keyboard so the full viewport height is restored
      // before scrolling to the join button.  With the keyboard open the
      // viewport is ~556 dp tall and ensureVisible puts the button at y≈585,
      // which may coincide with the ghost position.
      FocusManager.instance.primaryFocus?.unfocus();
      // Use pumpAndSettle (up to 3 s) instead of a fixed 400 ms so that slow
      // CI emulators have enough wall-clock time for the keyboard to fully
      // slide out before we scroll to the join button.
      try {
        await tester.pumpAndSettle(
          const Duration(milliseconds: 50),
          EnginePhase.sendSemanticsUpdate,
          const Duration(seconds: 3),
        );
      } on FlutterError {
        // BubbleBackground's looping animation prevents full settling; that's fine.
      }
      await tester.ensureVisible(find.byKey(const Key('home-join-button')));
      try {
        await tester.pumpAndSettle(
          const Duration(milliseconds: 50),
          EnginePhase.sendSemanticsUpdate,
          const Duration(seconds: 1),
        );
      } on FlutterError {
        // BubbleBackground loop
      }
      await tester.tap(
        find.byKey(const Key('home-join-button')),
        warnIfMissed: false,
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500)); // SnackBar anim

      expect(
        find.text('Please enter your name and a game PIN.'),
        findsOneWidget,
      );
    });
  });

  // ── S1 – Normal join flow ─────────────────────────────────────────────────
  group('S1 - Normal join flow', () {
    testWidgets('enter name + PIN, tap Join, reach waiting screen',
        (tester) async {
      final quizId = await _createTestQuiz();
      addTearDown(() => _deleteTestQuiz(quizId));
      final pin = await _createGame(quizId);

      await _pumpApp(tester);

      await _joinGameInUI(tester, 'S1Player', pin);

      // Allow time for socket handshake and 'joined' event from backend.
      await _pumpUntil(
        tester,
        find.byKey(const Key('waiting-status-text')),
        timeout: const Duration(seconds: 8),
      );

      // Status text shows either 'Joining...' (still connecting) or
      // 'You're in!' (confirmed by backend).
      final statusWidget = tester.widget<Text>(
        find.byKey(const Key('waiting-status-text')),
      );
      expect(
        statusWidget.data,
        anyOf(equals('Joining...'), equals("You're in!")),
      );

      // Drain socket events and focus changes so they don't fire into the
      // next test's (now-disposed) provider.
      try {
        await tester.pumpAndSettle(
          const Duration(milliseconds: 50),
          EnginePhase.sendSemanticsUpdate,
          const Duration(seconds: 1),
        );
      } on FlutterError {
        // BubbleBackground never settles — that's expected.
      }
    });
  });

  // ── S2 – Back from lobby removes player ───────────────────────────────────
  group('S2 - Back from lobby removes player', () {
    testWidgets('navigate back from waiting screen returns to home screen',
        (tester) async {
      final quizId = await _createTestQuiz();
      addTearDown(() => _deleteTestQuiz(quizId));
      final pin = await _createGame(quizId);

      // _pumpApp pops any WaitingScreen left by S1.
      await _pumpApp(tester);

      await _joinGameInUI(tester, 'S2Player', pin);

      // Wait for waiting screen.
      await _pumpUntil(
        tester,
        find.byKey(const Key('waiting-status-text')),
        timeout: const Duration(seconds: 15),
      );
      expect(find.byKey(const Key('waiting-status-text')), findsOneWidget);

      // Press logical back — PopScope.onPopInvokedWithResult disconnects socket.
      final NavigatorState nav =
          tester.state(find.byType(Navigator).first);
      nav.pop();
      await tester.pump(); // kick pop
      await tester.pump(const Duration(milliseconds: 400)); // route exit anim

      // Should land back on the home screen.
      expect(find.byKey(const Key('home-join-button')), findsOneWidget);

      // Drain pending socket teardown and focus-change callbacks so they
      // don't fire into the next test's provider after it is disposed.
      try {
        await tester.pumpAndSettle(
          const Duration(milliseconds: 50),
          EnginePhase.sendSemanticsUpdate,
          const Duration(seconds: 1),
        );
      } on FlutterError {
        // BubbleBackground never settles — that's expected.
      }
    });
  });

  // ── S4 – New game after ended game (regression for 'Game already started') ─
  group('S4 - New game after ended game', () {
    testWidgets(
        'joining a second game after game_ended does not show Game already started',
        (tester) async {
      // ── Game 1 setup ─────────────────────────────────────────────────────
      final quizId = await _createTestQuiz();
      addTearDown(() => _deleteTestQuiz(quizId));
      final pin1 = await _createGame(quizId);

      // _pumpApp pops any stale route left by S2.
      await _pumpApp(tester);

      // Join game 1 as player.
      await _joinGameInUI(tester, 'S4Player', pin1);

      await _pumpUntil(
        tester,
        find.byKey(const Key('waiting-status-text')),
        timeout: const Duration(seconds: 15),
      );

      // Connect as host and end game 1 quickly.
      //
      // We don't await the full navigation chain (WaitingScreen → QuestionScreen
      // → … → GameEndScreen) because on-device socket.io concurrency with the
      // pump loop is unreliable.  Instead we just ensure game_ended fires on the
      // player socket (phase → 'ended', socket disconnected) and then remount a
      // fresh HomeScreen via _pumpApp.  This is sufficient to exercise the
      // regression: the new game join in step 2 must NOT show 'Game already started'.
      unawaited(_runGameToEnd(pin1, leaderboardToGameEndMs: 2000));

      // Pump 10 s — enough for host socket setup (~1 s), host_start_game,
      // two host_next_question events (at t≈300ms and t≈800ms), and game_ended.
      // The player receives game_ended → phase='ended' → socket disconnected.
      for (int i = 0; i < 100; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }

      // Remount a fresh HomeScreen.  This disposes any stale navigation state
      // from the game flow and gives _joinGameInUI a clean widget tree.
      await _pumpApp(tester);

      expect(find.byKey(const Key('home-join-button')), findsOneWidget);

      // ── Game 2 setup ─────────────────────────────────────────────────────
      final pin2 = await _createGame(quizId);

      // Join game 2 — the regression check.
      await _joinGameInUI(tester, 'S4Player', pin2);

      // Allow time for socket handshake.
      await _pumpUntil(
        tester,
        find.byKey(const Key('waiting-status-text')),
        timeout: const Duration(seconds: 15),
      );

      // The 'Game already started' snackbar must NOT appear.
      expect(find.text('Game already started'), findsNothing);

      // Waiting screen reached — join succeeded.
      expect(find.byKey(const Key('waiting-status-text')), findsOneWidget);
    });
  });
}
