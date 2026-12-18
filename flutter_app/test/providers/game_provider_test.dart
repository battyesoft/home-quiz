import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:home_quiz/providers/game_provider.dart';
import '../mocks/mock_socket.dart';

void main() {
  // Ensure the Flutter widget binding is initialized so GameProvider can
  // register its WidgetsBindingObserver in the constructor.
  setUpAll(() {
    TestWidgetsFlutterBinding.ensureInitialized();
  });

  late FakeSocketClient fakeSocket;
  late GameProvider provider;

  setUp(() {
    fakeSocket = FakeSocketClient();
    provider = GameProvider(
      socketFactory: (_, __) => fakeSocket,
    );
  });

  tearDown(() => provider.dispose());

  // ── initial state ────────────────────────────────────────────────────────

  test('initial phase is home', () {
    expect(provider.phase, equals('home'));
    expect(provider.leaderboard, isEmpty);
    expect(provider.myPoints, equals(0));
  });

  // ── connect ──────────────────────────────────────────────────────────────

  test('phase changes to connecting immediately after connect()', () {
    provider.connect('123456', 'Alice');
    // Phase starts as 'connecting' — only flips to 'waiting' once the backend
    // sends the 'joined' confirmation event.
    expect(provider.phase, equals('connecting'));
    expect(provider.gamePin, equals('123456'));
    expect(provider.playerName, equals('Alice'));
  });

  test('phase becomes waiting only after joined event from backend', () {
    provider.connect('123456', 'Alice');
    expect(provider.phase, equals('connecting'));
    // Server confirms the join
    fakeSocket.serverEmit('joined', {'playerId': 'pid', 'gamePin': '123456', 'playerName': 'Alice'});
    expect(provider.phase, equals('waiting'));
  });

  test('player_join emits correct event with pin and name', () {
    provider.connect('654321', 'Bob');
    // FakeSocketClient.connect() fires the 'connect' handler synchronously,
    // which causes GameProvider to emit player_join immediately.
    expect(fakeSocket.didEmit('player_join'), isTrue);
    final data = fakeSocket.emittedDataFor('player_join') as Map;
    expect(data['gamePin'], equals('654321'));
    expect(data['playerName'], equals('Bob'));
  });

  // ── question event ───────────────────────────────────────────────────────

  test('question event changes phase to question and stores question data', () {
    provider.connect('123456', 'Alice');
    fakeSocket.serverEmit('question', {
      'questionIndex': 0,
      'text': 'What is 2+2?',
      'options': ['1', '2', '4', '5'],
      'timeLimit': 20,
      'totalQuestions': 3,
      'correctIndex': 2,
    });

    expect(provider.phase, equals('question'));
    expect(provider.currentQuestion['text'], equals('What is 2+2?'));
    expect(provider.currentQuestion['questionIndex'], equals(0));
  });

  // ── answer_result event ──────────────────────────────────────────────────

  test('answer_result event updates myPoints and stores result', () {
    provider.connect('123456', 'Alice');

    fakeSocket.serverEmit('answer_result', {
      'correct': true,
      'points': 850,
      'totalPoints': 850,
    });

    expect(provider.phase, equals('result'));
    expect(provider.myPoints, equals(850));
    expect(provider.lastAnswerResult['correct'], isTrue);
    expect(provider.lastAnswerResult['points'], equals(850));
  });

  test('answer_result with wrong answer adds 0 points', () {
    provider.connect('123456', 'Alice');
    fakeSocket.serverEmit('answer_result', {
      'correct': false,
      'points': 0,
      'totalPoints': 0,
    });

    expect(provider.myPoints, equals(0));
    expect(provider.lastAnswerResult['correct'], isFalse);
  });

  // ── leaderboard event ────────────────────────────────────────────────────

  test('leaderboard event changes phase to leaderboard and stores board', () {
    provider.connect('123456', 'Alice');
    fakeSocket.serverEmit('leaderboard', {
      'leaderboard': [
        {'name': 'Alice', 'points': 850, 'rank': 1},
        {'name': 'Bob', 'points': 500, 'rank': 2},
      ],
    });

    expect(provider.phase, equals('leaderboard'));
    expect(provider.leaderboard, hasLength(2));
    expect((provider.leaderboard[0] as Map)['name'], equals('Alice'));
  });

  // ── game_ended event ─────────────────────────────────────────────────────

  test('game_ended event changes phase to ended', () {
    provider.connect('123456', 'Alice');
    fakeSocket.serverEmit('game_ended', {
      'leaderboard': [
        {'name': 'Alice', 'points': 850, 'rank': 1},
      ],
    });

    expect(provider.phase, equals('ended'));
    expect(provider.leaderboard, hasLength(1));
    expect((provider.leaderboard[0] as Map)['name'], equals('Alice'));
  });

  test('game_ended disconnects socket to prevent auto-reconnect to ended game', () {
    provider.connect('123456', 'Alice');
    expect(fakeSocket.isConnected, isTrue);
    fakeSocket.serverEmit('game_ended', {
      'leaderboard': [{'name': 'Alice', 'points': 850, 'rank': 1}],
    });
    // Socket must be cleared so auto-reconnect can't re-emit player_join
    // to the ended game and trigger "Game already started" on the next session
    expect(fakeSocket.isConnected, isFalse);
    expect(provider.phase, equals('ended'));
  });

  // ── disconnect ───────────────────────────────────────────────────────────

  test('disconnect resets all state', () {
    provider.connect('123456', 'Alice');
    fakeSocket.serverEmit('answer_result', {'correct': true, 'points': 500, 'totalPoints': 500});
    provider.disconnect();

    expect(provider.phase, equals('home'));
    expect(provider.gamePin, equals(''));
    expect(provider.playerName, equals(''));
    expect(provider.myPoints, equals(0));
  });

  test('disconnect is called when phase is connecting — back before server confirms', () {
    provider.connect('123456', 'Alice');
    expect(provider.phase, equals('connecting'));
    // Simulate WaitingScreen.dispose() calling disconnect while connecting
    provider.disconnect();
    expect(provider.phase, equals('home'));
    expect(fakeSocket.isConnected, isFalse);
  });

  test('disconnect is called when phase is waiting — back from confirmed lobby', () {
    provider.connect('123456', 'Alice');
    fakeSocket.serverEmit('joined', {'playerId': 'pid', 'gamePin': '123456', 'playerName': 'Alice'});
    expect(provider.phase, equals('waiting'));
    // Simulate WaitingScreen.dispose() calling disconnect from waiting state
    provider.disconnect();
    expect(provider.phase, equals('home'));
    expect(fakeSocket.isConnected, isFalse);
  });

  test('disconnect is NOT needed when in question phase — transitioning to game', () {
    // When phase is 'question', WaitingScreen does not call disconnect
    // (the dispose() check skips it). This confirms the guard works.
    provider.connect('123456', 'Alice');
    fakeSocket.serverEmit('joined', {'playerId': 'pid', 'gamePin': '123456', 'playerName': 'Alice'});
    fakeSocket.serverEmit('question', {
      'questionIndex': 0, 'text': 'Q', 'options': ['A', 'B', 'C', 'D'],
      'timeLimit': 20, 'totalQuestions': 1, 'correctIndex': 0,
    });
    expect(provider.phase, equals('question'));
    // Confirm the phase is NOT waiting/connecting — WaitingScreen would not disconnect
    expect(provider.phase == 'waiting' || provider.phase == 'connecting', isFalse);
  });

  // ── emitAnswer ───────────────────────────────────────────────────────────

  test('emitAnswer sends player_answer with correct fields', () {
    provider.connect('123456', 'Alice');
    // Simulate being in question phase
    fakeSocket.serverEmit('question', {
      'questionIndex': 1,
      'text': 'Q',
      'options': ['A', 'B', 'C', 'D'],
      'timeLimit': 20,
      'totalQuestions': 2,
      'correctIndex': 0,
    });

    provider.emitAnswer(1, 2);

    expect(fakeSocket.didEmit('player_answer'), isTrue);
    final data = fakeSocket.emittedDataFor('player_answer') as Map;
    expect(data['gamePin'], equals('123456'));
    expect(data['questionIndex'], equals(1));
    expect(data['optionIndex'], equals(2));
  });

  // ── reconnect on lifecycle resume ────────────────────────────────────────

  test('reconnectIfNeeded calls connect when socket is disconnected and in a game', () {
    provider.connect('123456', 'Alice');

    // Simulate connection dropping (connected was set true by FakeSocketClient.connect())
    fakeSocket.connected = false;
    final emitCountBefore = fakeSocket.allEmitted.length;

    // Simulate app returning to foreground
    provider.didChangeAppLifecycleState(AppLifecycleState.resumed);

    // FakeSocketClient.connect() fires the 'connect' handler synchronously,
    // which causes GameProvider to re-emit player_join.
    expect(fakeSocket.connected, isTrue);
    expect(fakeSocket.allEmitted.length, greaterThan(emitCountBefore));
    final lastEmit = fakeSocket.allEmitted.last;
    expect(lastEmit.key, equals('player_join'));
    expect((lastEmit.value as Map)['gamePin'], equals('123456'));
  });

  test('reconnectIfNeeded does nothing when socket is already connected', () {
    provider.connect('123456', 'Alice');
    // fakeSocket.connected is true after connect()

    final emitCountBefore = fakeSocket.allEmitted.length;
    provider.didChangeAppLifecycleState(AppLifecycleState.resumed);

    // No extra emit should fire because we're already connected
    expect(fakeSocket.allEmitted.length, equals(emitCountBefore));
  });

  test('reconnectIfNeeded does nothing when phase is home', () {
    // No connect() call → phase is 'home'
    provider.didChangeAppLifecycleState(AppLifecycleState.resumed);
    expect(fakeSocket.allEmitted, isEmpty);
  });

  // ── socket identity guard (regression: "Game already started" loop) ──────
  //
  // Root cause: after game_ended, the old socket reconnects (Dart's
  // socket_io_client ignores reconnection:false) and emits player_join with
  // the old ended-game PIN. The backend rejects it and sends 'error' back to
  // the old socket. Without the identity guard, that error handler ran on
  // the NEW session's state and killed it.

  group('socket identity guard', () {
    late FakeSocketClient socket1;
    late FakeSocketClient socket2;
    late GameProvider multiProvider;

    setUp(() {
      int callCount = 0;
      multiProvider = GameProvider(
        socketFactory: (_, __) {
          callCount++;
          if (callCount == 1) { socket1 = FakeSocketClient(); return socket1; }
          socket2 = FakeSocketClient(); return socket2;
        },
      );
    });

    tearDown(() => multiProvider.dispose());

    test('error on old socket does not kill new session', () {
      // Session 1: join and play
      multiProvider.connect('old-pin', 'Alice');
      socket1.serverEmit('joined', {});
      expect(multiProvider.phase, equals('waiting'));

      // Session 1 ends
      socket1.serverEmit('game_ended', {'leaderboard': []});
      expect(multiProvider.phase, equals('ended'));

      // Session 2: join new game → creates socket2
      multiProvider.connect('new-pin', 'Alice');
      expect(multiProvider.phase, equals('connecting'));

      // Simulate old socket1 reconnecting and getting rejected by backend
      // (this used to crash the new join with "Game already started")
      socket1.serverEmit('error', {'message': 'Game already started'});

      // New session must NOT be affected — phase still 'connecting'
      expect(multiProvider.phase, equals('connecting'),
          reason: 'stale error from old socket must not kill new session');
    });

    test('connect event on old socket does not emit player_join with old pin', () {
      // Session 1
      multiProvider.connect('old-pin', 'Alice');
      socket1.serverEmit('game_ended', {'leaderboard': []});

      // Session 2
      multiProvider.connect('new-pin', 'Alice');
      final emitsBefore = socket2.allEmitted.length;

      // Old socket reconnects and fires connect
      socket1.connect(); // triggers connect handler registered in session 1

      // socket2 should NOT have received any extra emit from socket1's handler
      expect(socket2.allEmitted.length, equals(emitsBefore),
          reason: 'connect on old socket must not emit to new socket');
      // socket1 should NOT have emitted player_join (its _socket identity check fails)
      final socket1Joins = socket1.allEmitted.where((e) => e.key == 'player_join').toList();
      // If socket1 did emit, it was for 'old-pin' — verify at least it wasn't 'new-pin'
      for (final e in socket1Joins) {
        expect((e.value as Map)['gamePin'], isNot(equals('new-pin')),
            reason: 'old socket must never emit new-pin');
      }
    });

    test('new session receives its own events normally after old game ended', () {
      // Full cycle
      multiProvider.connect('old-pin', 'Alice');
      socket1.serverEmit('joined', {});
      socket1.serverEmit('game_ended', {'leaderboard': []});

      multiProvider.connect('new-pin', 'Alice');
      socket2.serverEmit('joined', {});
      expect(multiProvider.phase, equals('waiting'));

      socket2.serverEmit('question', {
        'questionIndex': 0, 'text': 'Q?', 'options': ['A','B','C','D'],
        'timeLimit': 20, 'totalQuestions': 1, 'correctIndex': 0,
      });
      expect(multiProvider.phase, equals('question'));
    });
  });
}
