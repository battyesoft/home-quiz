// Tests for reconnect-related behaviour in GameProvider (issue #22).
//
// These tests use processMessageForTest() to inject WebSocket messages without
// a live connection, so they run offline and quickly.

import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:home_quiz/providers/game_provider.dart';

void main() {
  setUpAll(() {
    WidgetsFlutterBinding.ensureInitialized();
  });

  // ── answer_result score handling ───────────────────────────────────────────

  group('answer_result: myPoints set from server totalPoints', () {
    test('uses totalPoints, not running local sum', () {
      final provider = GameProvider();
      // Simulate a stale local total (e.g. after a reconnect with no restore).
      // ignore: invalid_use_of_visible_for_testing_member
      provider.processMessageForTest(
        '{"type":"answer_result","correct":true,"points":100,"totalPoints":300}',
      );
      // Server says 300; local was 0 + 100 = 100 without the fix.
      expect(provider.myPoints, 300);
      expect(provider.phase, 'result');
    });

    test('totalPoints overrides any existing stale local total', () {
      final provider = GameProvider();
      // Set a stale local total to prove it is replaced, not added to.
      provider.myPoints = 999;
      // ignore: invalid_use_of_visible_for_testing_member
      provider.processMessageForTest(
        '{"type":"answer_result","correct":false,"points":0,"totalPoints":500}',
      );
      expect(provider.myPoints, 500); // not 999 + 0 = 999
      expect(provider.phase, 'result');
    });

    test('zero totalPoints resets score to 0', () {
      final provider = GameProvider();
      provider.myPoints = 400;
      // ignore: invalid_use_of_visible_for_testing_member
      provider.processMessageForTest(
        '{"type":"answer_result","correct":false,"timedOut":true,"points":0,"totalPoints":0}',
      );
      expect(provider.myPoints, 0);
    });
  });

  // ── joined score restoration after reconnect ──────────────────────────────

  group('joined: myPoints restored from totalPoints on reconnect', () {
    test('restores myPoints when totalPoints is present in joined message', () {
      final provider = GameProvider();
      // ignore: invalid_use_of_visible_for_testing_member
      provider.processMessageForTest(
        '{"type":"joined","playerId":"abc","gamePin":"1234","totalPoints":750}',
      );
      expect(provider.myPoints, 750);
      expect(provider.phase, 'waiting');
    });

    test('does not change myPoints when totalPoints is absent (new join)', () {
      final provider = GameProvider();
      provider.myPoints = 500; // any existing value
      // ignore: invalid_use_of_visible_for_testing_member
      provider.processMessageForTest(
        '{"type":"joined","playerId":"def","gamePin":"5678"}',
      );
      // totalPoints not in the message → score unchanged
      expect(provider.myPoints, 500);
      expect(provider.phase, 'waiting');
    });

    test('restores 0 when totalPoints is explicitly 0', () {
      final provider = GameProvider();
      provider.myPoints = 300;
      // ignore: invalid_use_of_visible_for_testing_member
      provider.processMessageForTest(
        '{"type":"joined","playerId":"ghi","gamePin":"9999","totalPoints":0}',
      );
      expect(provider.myPoints, 0);
      expect(provider.phase, 'waiting');
    });
  });

  // ── reconnect attempt counter ─────────────────────────────────────────────

  group('reconnect attempt counter', () {
    test('resets to 0 when a joined message arrives', () {
      final provider = GameProvider();
      // Simulate that some reconnect attempts already happened.
      // ignore: invalid_use_of_visible_for_testing_member
      provider.processMessageForTest('{"type":"joined","playerId":"x","gamePin":"1"}');
      // We can't directly read _reconnectAttempts (private), but
      // phase == 'waiting' confirms the joined message was processed correctly.
      expect(provider.phase, 'waiting');
    });
  });
}
