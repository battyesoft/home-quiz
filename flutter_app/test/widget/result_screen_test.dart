// Widget tests for ResultScreen.
// Covers correct / incorrect / timed-out display states and navigation.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:home_quiz/providers/game_provider.dart';
import 'package:home_quiz/screens/result_screen.dart';
import 'package:home_quiz/screens/leaderboard_screen.dart';
import 'package:home_quiz/screens/game_end_screen.dart';

Widget _wrap(GameProvider p) => ChangeNotifierProvider.value(
      value: p,
      child: const MaterialApp(home: ResultScreen()),
    );

GameProvider _resultProvider({
  required bool correct,
  bool timedOut = false,
  int points = 0,
  int totalPoints = 0,
}) {
  final p = GameProvider();
  p.phase = 'result';
  p.myPoints = totalPoints;
  p.lastAnswerResult = {
    'correct': correct,
    'timedOut': timedOut,
    'points': points,
    'totalPoints': totalPoints,
  };
  return p;
}

void main() {
  // ── content states ────────────────────────────────────────────────────────

  group('correct answer', () {
    testWidgets('shows Correct! heading', (tester) async {
      final p = _resultProvider(correct: true, points: 750, totalPoints: 750);
      await tester.pumpWidget(_wrap(p));
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.text('Correct!'), findsOneWidget);
    });

    testWidgets('shows earned points', (tester) async {
      final p = _resultProvider(correct: true, points: 750, totalPoints: 750);
      await tester.pumpWidget(_wrap(p));
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.textContaining('+750'), findsOneWidget);
    });

    testWidgets('shows total points', (tester) async {
      final p = _resultProvider(correct: true, points: 500, totalPoints: 1500);
      await tester.pumpWidget(_wrap(p));
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.textContaining('1500 pts'), findsOneWidget);
    });

    testWidgets('shows check icon', (tester) async {
      final p = _resultProvider(correct: true, points: 500, totalPoints: 500);
      await tester.pumpWidget(_wrap(p));
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byIcon(Icons.check_rounded), findsOneWidget);
    });
  });

  group('incorrect answer', () {
    testWidgets('shows Incorrect heading', (tester) async {
      final p = _resultProvider(correct: false, totalPoints: 500);
      await tester.pumpWidget(_wrap(p));
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.text('Incorrect'), findsOneWidget);
    });

    testWidgets('does not show earned points line', (tester) async {
      final p = _resultProvider(correct: false, points: 0, totalPoints: 500);
      await tester.pumpWidget(_wrap(p));
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.textContaining('+'), findsNothing);
    });

    testWidgets('shows close icon', (tester) async {
      final p = _resultProvider(correct: false);
      await tester.pumpWidget(_wrap(p));
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byIcon(Icons.close_rounded), findsOneWidget);
    });
  });

  group('timed-out answer', () {
    testWidgets("shows Time's up! heading", (tester) async {
      final p = _resultProvider(correct: false, timedOut: true, totalPoints: 300);
      await tester.pumpWidget(_wrap(p));
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.textContaining("Time's up"), findsOneWidget);
    });

    testWidgets('shows timer_off icon', (tester) async {
      final p = _resultProvider(correct: false, timedOut: true);
      await tester.pumpWidget(_wrap(p));
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byIcon(Icons.timer_off_rounded), findsOneWidget);
    });
  });

  group('total score', () {
    testWidgets('shows total score for 0 pts', (tester) async {
      final p = _resultProvider(correct: false, totalPoints: 0);
      await tester.pumpWidget(_wrap(p));
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.textContaining('Total: 0 pts'), findsOneWidget);
    });
  });

  // ── navigation ────────────────────────────────────────────────────────────

  group('navigation', () {
    testWidgets('phase=leaderboard navigates to LeaderboardScreen',
        (tester) async {
      final p = _resultProvider(correct: true, totalPoints: 500);
      await tester.pumpWidget(_wrap(p));
      await tester.pump(const Duration(milliseconds: 100));

      p.processMessageForTest(
        '{"type":"leaderboard","leaderboard":['
        '{"name":"Alice","points":500}'
        ']}',
      );
      await tester.pump();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byType(LeaderboardScreen), findsOneWidget);
    });

    testWidgets('phase=ended navigates to GameEndScreen', (tester) async {
      final p = _resultProvider(correct: false, totalPoints: 200);
      await tester.pumpWidget(_wrap(p));
      await tester.pump(const Duration(milliseconds: 100));

      p.processMessageForTest('{"type":"game_ended"}');
      await tester.pump();
      await tester.pumpAndSettle();
      expect(find.byType(GameEndScreen), findsOneWidget);
    });

    testWidgets('duplicate phase notifications do not double-navigate',
        (tester) async {
      final p = _resultProvider(correct: true, totalPoints: 500);
      await tester.pumpWidget(_wrap(p));
      await tester.pump(const Duration(milliseconds: 100));

      p.phase = 'ended';
      p.notifyListeners();
      p.notifyListeners();
      await tester.pump();
      await tester.pumpAndSettle();
      expect(find.byType(GameEndScreen), findsOneWidget);
    });
  });
}
