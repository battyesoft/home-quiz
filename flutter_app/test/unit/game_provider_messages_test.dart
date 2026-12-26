// Unit tests for GameProvider message handling.
// Covers every server message type and several reconnect-path edge-cases.

import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:home_quiz/providers/game_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUpAll(() {
    WidgetsFlutterBinding.ensureInitialized();
    SharedPreferences.setMockInitialValues({});
  });

  // ── 'question' message ────────────────────────────────────────────────────

  group('question message', () {
    test('sets currentQuestion and phase=question for a live question', () {
      final p = GameProvider();
      p.processMessageForTest(
        '{"type":"question","questionIndex":0,"totalQuestions":5,'
        '"text":"What colour is the sky?","options":["Red","Blue","Green","Yellow"],'
        '"timeLimit":20}',
      );
      expect(p.phase, 'question');
      expect(p.currentQuestion['text'], 'What colour is the sky?');
      expect(p.currentQuestion['questionIndex'], 0);
    });

    test('sets phase=answered when alreadyAnswered is true', () {
      final p = GameProvider();
      p.processMessageForTest(
        '{"type":"question","questionIndex":1,"totalQuestions":5,'
        '"text":"Q","options":["A","B","C","D"],'
        '"timeLimit":20,"alreadyAnswered":true}',
      );
      expect(p.phase, 'answered');
    });

    test('sets phase=answered when questionEnded is true', () {
      final p = GameProvider();
      p.processMessageForTest(
        '{"type":"question","questionIndex":2,"totalQuestions":5,'
        '"text":"Q","options":["A","B","C","D"],'
        '"timeLimit":20,"questionEnded":true}',
      );
      expect(p.phase, 'answered');
    });
  });

  // ── 'leaderboard' message ─────────────────────────────────────────────────

  group('leaderboard message', () {
    test('sets leaderboard list and phase=leaderboard', () {
      final p = GameProvider();
      p.processMessageForTest(
        '{"type":"leaderboard","leaderboard":['
        '{"name":"Alice","points":900},'
        '{"name":"Bob","points":600}'
        ']}',
      );
      expect(p.phase, 'leaderboard');
      expect(p.leaderboard.length, 2);
      expect((p.leaderboard[0] as Map)['name'], 'Alice');
    });

    test('sets empty leaderboard for null payload', () {
      final p = GameProvider();
      p.processMessageForTest('{"type":"leaderboard","leaderboard":null}');
      expect(p.phase, 'leaderboard');
      expect(p.leaderboard, isEmpty);
    });
  });

  // ── 'game_ended' message ──────────────────────────────────────────────────

  group('game_ended message', () {
    test('sets phase=ended and captures final leaderboard', () {
      final p = GameProvider();
      p.processMessageForTest(
        '{"type":"game_ended","leaderboard":['
        '{"name":"Eve","points":1500},'
        '{"name":"Fred","points":1200},'
        '{"name":"Gina","points":900}'
        ']}',
      );
      expect(p.phase, 'ended');
      expect(p.leaderboard.length, 3);
      expect((p.leaderboard[0] as Map)['name'], 'Eve');
    });

    test('sets phase=ended even with no leaderboard field', () {
      final p = GameProvider();
      p.processMessageForTest('{"type":"game_ended"}');
      expect(p.phase, 'ended');
    });
  });

  // ── 'error' message ───────────────────────────────────────────────────────

  group('error message', () {
    test('sets connectionError and phase=home', () {
      final p = GameProvider();
      p.phase = 'waiting';
      p.processMessageForTest(
        '{"type":"error","message":"Game not found"}',
      );
      expect(p.phase, 'home');
      expect(p.connectionError, 'Game not found');
    });

    test('uses fallback message when message field is absent', () {
      final p = GameProvider();
      p.processMessageForTest('{"type":"error"}');
      expect(p.phase, 'home');
      expect(p.connectionError, 'Connection failed');
    });
  });

  // ── connectionError cleared on 'joined' (reconnect bug fix) ──────────────

  group('joined clears connectionError', () {
    test('connectionError is empty after a successful joined message', () {
      final p = GameProvider();
      // Simulate a prior connection drop that set the error.
      p.gamePin = '1234';
      p.playerName = 'Alice';
      p.phase = 'question';
      p.simulateConnectionDropForTest();
      expect(p.connectionError, 'Disconnected from server');

      // Server responds with joined → error must be cleared.
      p.processMessageForTest(
        '{"type":"joined","playerId":"abc","gamePin":"1234"}',
      );
      expect(p.connectionError, isEmpty);
      expect(p.phase, 'waiting');
    });

    test('connectionError stays empty on a fresh join with no prior error', () {
      final p = GameProvider();
      p.processMessageForTest(
        '{"type":"joined","playerId":"xyz","gamePin":"5678"}',
      );
      expect(p.connectionError, isEmpty);
    });
  });

  // ── host-only events are silently ignored ─────────────────────────────────

  group('host-only events', () {
    test('player_joined does not change phase', () {
      final p = GameProvider();
      p.phase = 'waiting';
      p.processMessageForTest('{"type":"player_joined","name":"Dave"}');
      expect(p.phase, 'waiting');
    });

    test('player_answered does not change phase', () {
      final p = GameProvider();
      p.phase = 'question';
      p.processMessageForTest('{"type":"player_answered","name":"Dave"}');
      expect(p.phase, 'question');
    });

    test('player_disconnected does not change phase', () {
      final p = GameProvider();
      p.phase = 'waiting';
      p.processMessageForTest('{"type":"player_disconnected","name":"Dave"}');
      expect(p.phase, 'waiting');
    });
  });

  // ── reconnect backoff (tester.pump-based clock test) ─────────────────────

  group('reconnect backoff timing', () {
    test('first drop keeps phase and schedules a retry', () {
      final p = GameProvider();
      p.gamePin = '1234';
      p.playerName = 'Alice';
      p.phase = 'question';

      p.simulateConnectionDropForTest();

      // Phase is NOT set to home; reconnect is scheduled
      expect(p.phase, 'question');
      expect(p.connectionError, 'Disconnected from server');

      p.disconnect(); // cancels the pending timer
    });

    testWidgets('gives up after max attempts and sets phase=home',
        (tester) async {
      final p = GameProvider();
      await tester.pumpWidget(const SizedBox());

      p.gamePin = '9999';
      p.playerName = 'Bob';
      p.phase = 'question';

      // Exhaust the 5-slot budget then fire once more
      for (var i = 0; i < 5; i++) {
        p.simulateConnectionDropForTest();
      }
      p.simulateConnectionDropForTest(); // 6th — should give up

      expect(p.phase, 'home');
    });
  });
}
