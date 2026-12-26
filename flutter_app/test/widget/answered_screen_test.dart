// Widget tests for AnsweredScreen.
// Covers content, navigation transitions, and the duplicate-push guard.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:home_quiz/providers/game_provider.dart';
import 'package:home_quiz/screens/answered_screen.dart';
import 'package:home_quiz/screens/result_screen.dart';
import 'package:home_quiz/screens/leaderboard_screen.dart';
import 'package:home_quiz/screens/game_end_screen.dart';

Widget _wrap(GameProvider p) => ChangeNotifierProvider.value(
      value: p,
      child: const MaterialApp(home: AnsweredScreen()),
    );

void main() {
  // ── content ───────────────────────────────────────────────────────────────

  group('content', () {
    testWidgets('shows Answer submitted header', (tester) async {
      final p = GameProvider();
      p.phase = 'answered';
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      expect(find.text('Answer submitted!'), findsOneWidget);
    });

    testWidgets('shows waiting for other players hint', (tester) async {
      final p = GameProvider();
      p.phase = 'answered';
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      expect(find.textContaining('Waiting for other players'), findsOneWidget);
    });

    testWidgets('shows check icon', (tester) async {
      final p = GameProvider();
      p.phase = 'answered';
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      expect(find.byIcon(Icons.check_rounded), findsOneWidget);
    });
  });

  // ── navigation transitions ────────────────────────────────────────────────

  group('navigation', () {
    testWidgets('phase=result navigates to ResultScreen', (tester) async {
      final p = GameProvider();
      p.phase = 'answered';
      await tester.pumpWidget(_wrap(p));

      p.processMessageForTest(
        '{"type":"answer_result","correct":true,"points":500,"totalPoints":500}',
      );
      await tester.pump();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byType(ResultScreen), findsOneWidget);
    });

    testWidgets('phase=leaderboard navigates to LeaderboardScreen',
        (tester) async {
      final p = GameProvider();
      p.phase = 'answered';
      await tester.pumpWidget(_wrap(p));

      p.processMessageForTest(
        '{"type":"leaderboard","leaderboard":['
        '{"name":"Alice","points":500}'
        ']}',
      );
      await tester.pump();
      await tester.pumpAndSettle();
      expect(find.byType(LeaderboardScreen), findsOneWidget);
    });

    testWidgets('phase=ended navigates to GameEndScreen', (tester) async {
      final p = GameProvider();
      p.phase = 'answered';
      await tester.pumpWidget(_wrap(p));

      p.processMessageForTest('{"type":"game_ended"}');
      await tester.pump();
      await tester.pumpAndSettle();
      expect(find.byType(GameEndScreen), findsOneWidget);
    });

    testWidgets('duplicate phase=ended notifications do not crash',
        (tester) async {
      final p = GameProvider();
      p.phase = 'answered';
      await tester.pumpWidget(_wrap(p));

      p.phase = 'ended';
      p.notifyListeners();
      p.notifyListeners(); // second rapid fire

      await tester.pump();
      await tester.pumpAndSettle();
      expect(find.byType(GameEndScreen), findsOneWidget);
    });
  });
}
