// Widget tests for GameEndScreen.
// Covers the final leaderboard display states.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:home_quiz/providers/game_provider.dart';
import 'package:home_quiz/screens/game_end_screen.dart';

Widget _wrap(GameProvider p) => ChangeNotifierProvider.value(
      value: p,
      child: const MaterialApp(home: GameEndScreen()),
    );

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  // ── content ───────────────────────────────────────────────────────────────

  group('content', () {
    testWidgets('shows Game Over! heading', (tester) async {
      final p = GameProvider();
      p.phase = 'ended';
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      expect(find.text('Game Over!'), findsOneWidget);
    });

    testWidgets('shows Final results subtitle', (tester) async {
      final p = GameProvider();
      p.phase = 'ended';
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      expect(find.text('Final results'), findsOneWidget);
    });

    testWidgets('shows No scores available for empty board', (tester) async {
      final p = GameProvider();
      p.phase = 'ended';
      p.leaderboard = [];
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      expect(find.textContaining('No scores'), findsOneWidget);
    });

    testWidgets('shows player names and scores from leaderboard', (tester) async {
      final p = GameProvider();
      p.phase = 'ended';
      p.playerName = 'Alice';
      p.leaderboard = [
        {'name': 'Alice', 'points': 2000},
        {'name': 'Bob', 'points': 1500},
        {'name': 'Charlie', 'points': 1000},
      ];
      await tester.pumpWidget(_wrap(p));
      await tester.pump();

      expect(find.text('Alice'), findsOneWidget);
      expect(find.text('Bob'), findsOneWidget);
      expect(find.text('Charlie'), findsOneWidget);
      expect(find.textContaining('2000 pts'), findsOneWidget);
      expect(find.textContaining('1500 pts'), findsOneWidget);
    });

    testWidgets('shows Play Again button', (tester) async {
      final p = GameProvider();
      p.phase = 'ended';
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      expect(find.text('Play Again'), findsOneWidget);
    });

    testWidgets('shows medal emojis for top 3', (tester) async {
      final p = GameProvider();
      p.phase = 'ended';
      p.leaderboard = [
        {'name': 'A', 'points': 3000},
        {'name': 'B', 'points': 2000},
        {'name': 'C', 'points': 1000},
      ];
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      expect(find.text('🥇'), findsOneWidget);
      expect(find.text('🥈'), findsOneWidget);
      expect(find.text('🥉'), findsOneWidget);
    });

    testWidgets('single-player board shows the player', (tester) async {
      final p = GameProvider();
      p.phase = 'ended';
      p.playerName = 'Solo';
      p.leaderboard = [
        {'name': 'Solo', 'points': 800},
      ];
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      expect(find.text('Solo'), findsOneWidget);
      expect(find.textContaining('800 pts'), findsOneWidget);
    });
  });
}
