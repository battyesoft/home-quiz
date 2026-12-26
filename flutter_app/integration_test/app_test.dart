// Player journeys on an emulator against a local Worker.
//
//   cd cloud && npx wrangler d1 migrations apply home-quiz-dev --local
//   npx wrangler dev --local --ip 127.0.0.1 --port 8787
//   cd flutter_app && flutter test integration_test \
//     --dart-define=SERVER_URL=http://10.0.2.2:8787
//
// The test plays the host over its own WebSocket. The app reaches the Worker
// through a small TCP proxy so a test can cut the player's connection.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:home_quiz/config.dart';
import 'package:home_quiz/main.dart';
import 'package:home_quiz/providers/game_provider.dart';
import 'package:http/http.dart' as http;
import 'package:integration_test/integration_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Forwards TCP connections to the backend until told to drop them.
class _Proxy {
  _Proxy._(this._server);
  final ServerSocket _server;
  final _sockets = <Socket>[];

  String get url => 'http://127.0.0.1:${_server.port}';

  static Future<_Proxy> start(Uri backend) async {
    final proxy = _Proxy._(await ServerSocket.bind('127.0.0.1', 0));
    proxy._server.listen((client) async {
      final upstream = await Socket.connect(backend.host, backend.port);
      proxy._sockets.addAll([client, upstream]);
      unawaited(upstream.addStream(client).catchError((_) {}));
      unawaited(client.addStream(upstream).catchError((_) {}));
    });
    return proxy;
  }

  /// Cuts every open connection; new ones are still accepted.
  void drop() {
    for (final socket in _sockets) {
      socket.destroy();
    }
    _sockets.clear();
  }

  Future<void> close() async {
    drop();
    await _server.close();
  }
}

/// The host side of a game: a one-or-more question quiz and its WebSocket.
class _Host {
  _Host._(this.quizId, this.pin, this._socket) {
    _socket.listen((raw) {
      _inbox.add(jsonDecode(raw as String) as Map<String, dynamic>);
    });
  }
  final String quizId;
  final String pin;
  final WebSocket _socket;
  final _inbox = <Map<String, dynamic>>[];
  WebSocket? _rival;

  static Future<Map<String, dynamic>> _post(String path, Object body) async {
    final res = await http.post(Uri.parse('$kServerUrl$path'),
        headers: {'Content-Type': 'application/json'}, body: jsonEncode(body));
    if (res.statusCode != 201) {
      throw StateError('POST $path: ${res.statusCode} ${res.body}');
    }
    return jsonDecode(res.body) as Map<String, dynamic>;
  }

  static Future<_Host> create({int questions = 1}) async {
    final quizId = (await _post('/api/quizzes', {'title': 'Integration'}))['id'] as String;
    for (var i = 1; i <= questions; i++) {
      await _post('/api/quizzes/$quizId/questions', {
        'text': 'Question number $i',
        'timeLimit': 60,
        'options': [
          {'text': 'Wrong A', 'isCorrect': false},
          {'text': 'Right', 'isCorrect': true},
          {'text': 'Wrong B', 'isCorrect': false},
          {'text': 'Wrong C', 'isCorrect': false},
        ],
      });
    }
    final pin = (await _post('/api/games', {'quizId': quizId}))['gamePin'] as String;
    final ws = await WebSocket.connect(
        '${kServerUrl.replaceFirst('http', 'ws')}/games/$pin/ws');
    final host = _Host._(quizId, pin, ws);
    host.send({'type': 'host_init', 'quizId': quizId});
    await host.waitFor('lobby_ready');
    return host;
  }

  void send(Map<String, dynamic> message) => _socket.add(jsonEncode(message));
  void start() => send({'type': 'host_start', 'quizId': quizId});
  void next() => send({'type': 'next'});

  /// Returns, and consumes, the first message of [type].
  Future<Map<String, dynamic>> waitFor(String type) async {
    final deadline = DateTime.now().add(const Duration(seconds: 20));
    while (DateTime.now().isBefore(deadline)) {
      final i = _inbox.indexWhere((m) => m['type'] == type);
      if (i >= 0) return _inbox.removeAt(i);
      await Future<void>.delayed(const Duration(milliseconds: 50));
    }
    throw TestFailure('Host never received "$type"');
  }

  /// A second player who joins and never answers.
  Future<void> addRival() async {
    _rival = await WebSocket.connect('${kServerUrl.replaceFirst('http', 'ws')}/games/$pin/ws');
    _rival!.listen((_) {});
    _rival!.add(jsonEncode({'type': 'join', 'playerName': 'Rival'}));
    await waitFor('player_joined');
  }

  Future<void> close() async {
    await _rival?.close();
    await _socket.close();
    await http.delete(Uri.parse('$kServerUrl/api/quizzes/$quizId'));
  }
}

/// pumpAndSettle() never returns here because of the looping animations.
Future<void> _pumpUntil(WidgetTester tester, Finder finder) async {
  final deadline = DateTime.now().add(const Duration(seconds: 20));
  while (finder.evaluate().isEmpty) {
    if (DateTime.now().isAfter(deadline)) {
      final shown = find.byType(Text).evaluate().map((e) => (e.widget as Text).data);
      throw TestFailure('Timed out waiting for $finder. On screen: ${shown.join(' | ')}');
    }
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  late _Proxy proxy;
  setUp(() async => proxy = await _Proxy.start(Uri.parse(kServerUrl)));
  tearDown(() => proxy.close());

  /// Starts a fresh app pointed at the proxy and joins [pin] as [name].
  Future<void> join(WidgetTester tester, String pin, String name) async {
    SharedPreferences.setMockInitialValues({'server_url': proxy.url});
    await tester.pumpWidget(ChangeNotifierProvider(
      key: UniqueKey(),
      create: (_) => GameProvider(),
      child: const HomeQuizApp(),
    ));
    await tester.pump(const Duration(seconds: 1));
    // Keep the soft keyboard closed: it shrinks the screen and hides the button.
    tester.testTextInput.register();
    await tester.enterText(find.byKey(const Key('home-name-field')), name);
    await tester.enterText(find.byKey(const Key('home-pin-field')), pin);
    final button = find.byKey(const Key('home-join-button'));
    await tester.ensureVisible(button);
    await tester.pump(const Duration(milliseconds: 500));
    await tester.tap(button);
    await tester.pump();
  }

  /// Unmounts the app so its socket and timers do not leak into the next test.
  Future<void> leave(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 1));
  }

  testWidgets('join: a player reaches the lobby and the host sees them', (tester) async {
    final host = await _Host.create();
    await join(tester, host.pin, 'Joiner');

    await _pumpUntil(tester, find.text("You're in!"));
    final list = await host.waitFor('player_joined');
    expect(jsonEncode(list), contains('Joiner'));

    await leave(tester);
    await host.close();
  });

  testWidgets('join: an unknown PIN returns to home with the reason', (tester) async {
    await join(tester, '000000', 'Nobody');

    await _pumpUntil(tester, find.text('Game not found'));
    expect(find.byKey(const Key('home-join-button')), findsOneWidget);

    await leave(tester);
  });

  testWidgets('answer: a correct answer scores and shows on the leaderboard', (tester) async {
    final host = await _Host.create();
    await host.addRival();
    await join(tester, host.pin, 'Answerer');
    await _pumpUntil(tester, find.text("You're in!"));

    host.start();
    await _pumpUntil(tester, find.text('Right'));
    await tester.tap(find.text('Right'));
    await _pumpUntil(tester, find.text('Correct!'));
    expect((await host.waitFor('player_answered'))['correct'], isTrue);

    host.next(); // end the question
    final board = await host.waitFor('leaderboard');
    final first = (board['leaderboard'] as List).first as Map<String, dynamic>;
    expect(first['name'], 'Answerer');
    expect(first['points'], greaterThan(0));
    await _pumpUntil(tester, find.text('Answerer'));

    await leave(tester);
    await host.close();
  });

  testWidgets('reconnect: a dropped player rejoins and keeps their score', (tester) async {
    final host = await _Host.create(questions: 2);
    await join(tester, host.pin, 'Dropper');
    await _pumpUntil(tester, find.text("You're in!"));
    GameProvider provider() =>
        tester.element(find.byType(Navigator).first).read<GameProvider>();

    host.start();
    await _pumpUntil(tester, find.text('Right'));
    await tester.tap(find.text('Right'));
    await _pumpUntil(tester, find.text('Correct!'));
    final firstScore = provider().myPoints;
    expect(firstScore, greaterThan(0));

    host.next(); // leaderboard
    await host.waitFor('leaderboard');
    await _pumpUntil(tester, find.text('Leaderboard'));
    host.next(); // question 2
    await _pumpUntil(tester, find.text('Question number 2'));
    await tester.pump(const Duration(seconds: 1)); // finish the page transition

    proxy.drop();
    await host.waitFor('player_disconnected');
    await host.waitFor('player_reconnected');
    await _pumpUntil(tester, find.text('Right'));
    await tester.tap(find.text('Right'));
    await _pumpUntil(tester, find.text('Correct!'));
    expect(provider().myPoints, greaterThan(firstScore));

    await leave(tester);
    await host.close();
  });
}
