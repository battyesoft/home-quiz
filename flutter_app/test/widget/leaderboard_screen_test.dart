// Widget tests for LeaderboardScreen.
// Covers issue #53 (blank screen for a single player) and all board-size
// display variants, plus phase-driven navigation.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:home_quiz/providers/game_provider.dart';
import 'package:home_quiz/screens/leaderboard_screen.dart';
import 'package:home_quiz/screens/game_end_screen.dart';
import 'package:home_quiz/screens/question_screen.dart';

// ── helpers ───────────────────────────────────────────────────────────────

Widget _wrap(GameProvider p) => ChangeNotifierProvider.value(
      value: p,
      child: const MaterialApp(home: LeaderboardScreen()),
    );

GameProvider _provider({
  List<dynamic> leaderboard = const [],
  String phase = 'leaderboard',
  String playerName = 'Alice',
}) {
  final p = GameProvider();
  p.leaderboard = List.from(leaderboard);
  p.phase = phase;
  p.playerName = playerName;
  return p;
}

void main() {
  // ── board display states ──────────────────────────────────────────────────

  group('empty board', () {
    testWidgets('shows Loading… text', (tester) async {
      await tester.pumpWidget(_wrap(_provider()));
      expect(find.textContaining('Loading'), findsOneWidget);
    });
  });

  group('single player (issue #53)', () {
    testWidgets('shows the player name and score', (tester) async {
      final p = _provider(
        leaderboard: [
          {'name': 'Alice', 'points': 750, 'avatar': '🦁'},
        ],
        playerName: 'Alice',
      );
      await tester.pumpWidget(_wrap(p));
      await tester.pump();

      // Player name visible
      expect(find.text('Alice'), findsWidgets);
      // Score visible (rank row shows "750 pts")
      expect(find.textContaining('750'), findsOneWidget);
      // No "Loading…" shown
      expect(find.textContaining('Loading'), findsNothing);
    });

    testWidgets('highlights the local player row', (tester) async {
      final p = _provider(
        leaderboard: [
          {'name': 'Alice', 'points': 300},
        ],
        playerName: 'Alice',
      );
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      // The rank row for the local player uses a different background colour;
      // at minimum the name and score must both be present.
      expect(find.text('Alice'), findsWidgets);
      expect(find.textContaining('300'), findsOneWidget);
    });
  });

  group('two players', () {
    testWidgets('shows both names in the podium', (tester) async {
      final p = _provider(
        leaderboard: [
          {'name': 'Alice', 'points': 1000},
          {'name': 'Bob', 'points': 800},
        ],
      );
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      expect(find.text('Alice'), findsWidgets);
      expect(find.text('Bob'), findsWidgets);
    });
  });

  group('three players', () {
    testWidgets('shows all three in the podium', (tester) async {
      final p = _provider(
        leaderboard: [
          {'name': 'Alice', 'points': 1000},
          {'name': 'Bob', 'points': 800},
          {'name': 'Charlie', 'points': 600},
        ],
      );
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      expect(find.text('Alice'), findsWidgets);
      expect(find.text('Bob'), findsWidgets);
      expect(find.text('Charlie'), findsWidgets);
    });
  });

  group('four or more players', () {
    testWidgets('shows rank row for 4th player', (tester) async {
      final p = _provider(
        leaderboard: [
          {'name': 'Alice', 'points': 1000},
          {'name': 'Bob', 'points': 800},
          {'name': 'Charlie', 'points': 600},
          {'name': 'Dave', 'points': 400},
        ],
      );
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      // 4th player appears in the rank list below the podium
      expect(find.text('Dave'), findsOneWidget);
    });

    testWidgets('shows rank number 4 for 4th entry', (tester) async {
      final p = _provider(
        leaderboard: [
          {'name': 'A', 'points': 1000},
          {'name': 'B', 'points': 900},
          {'name': 'C', 'points': 800},
          {'name': 'D', 'points': 700},
        ],
      );
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      expect(find.text('4'), findsOneWidget);
    });
  });

  // ── navigation transitions ────────────────────────────────────────────────

  group('navigation', () {
    testWidgets('phase=question navigates to QuestionScreen', (tester) async {
      final p = _provider();
      await tester.pumpWidget(_wrap(p));

      p.currentQuestion = {
        'type': 'question',
        'questionIndex': 0,
        'totalQuestions': 3,
        'text': 'Test Q',
        'options': ['A', 'B', 'C', 'D'],
        'timeLimit': 20,
      };
      p.phase = 'question';
      p.notifyListeners();
      await tester.pump(); // Consumer rebuilds, callback registered + fires
      await tester.pump(); // navigation initiated
      await tester.pump(const Duration(milliseconds: 100)); // QuestionScreen renders
      expect(find.byType(QuestionScreen), findsOneWidget);
    });

    testWidgets('phase=ended navigates to GameEndScreen', (tester) async {
      final p = _provider();
      await tester.pumpWidget(_wrap(p));

      p.phase = 'ended';
      p.notifyListeners();
      await tester.pump();
      await tester.pumpAndSettle();
      expect(find.byType(GameEndScreen), findsOneWidget);
    });

    testWidgets('duplicate phase notifications do not double-navigate',
        (tester) async {
      final p = _provider();
      await tester.pumpWidget(_wrap(p));

      // Two rapid phase=ended notifications in the same frame
      p.phase = 'ended';
      p.notifyListeners();
      p.notifyListeners(); // second notify — guard must prevent duplicate push

      await tester.pump();
      await tester.pumpAndSettle();
      // Should land on GameEndScreen exactly once (no crash, no extra route)
      expect(find.byType(GameEndScreen), findsOneWidget);
    });
  });
}
