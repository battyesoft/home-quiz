// Widget tests for WaitingScreen.
// Covers connecting vs waiting display states and navigation to QuestionScreen.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:home_quiz/providers/game_provider.dart';
import 'package:home_quiz/screens/waiting_screen.dart';
import 'package:home_quiz/screens/question_screen.dart';

Widget _wrap(GameProvider p) => ChangeNotifierProvider.value(
      value: p,
      child: const MaterialApp(home: WaitingScreen()),
    );

void main() {
  // ── connecting state ──────────────────────────────────────────────────────

  group('connecting state', () {
    testWidgets('shows Joining... status text', (tester) async {
      final p = GameProvider();
      p.phase = 'connecting';
      p.gamePin = '12345';
      p.playerName = 'Alice';
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      expect(find.text('Joining...'), findsOneWidget);
    });

    testWidgets('shows game PIN', (tester) async {
      final p = GameProvider();
      p.phase = 'connecting';
      p.gamePin = '99999';
      p.playerName = 'Alice';
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      expect(find.text('99999'), findsOneWidget);
    });
  });

  // ── waiting state ─────────────────────────────────────────────────────────

  group('waiting state', () {
    testWidgets("shows You're in! status text", (tester) async {
      final p = GameProvider();
      p.phase = 'waiting';
      p.gamePin = '12345';
      p.playerName = 'Bob';
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      expect(find.text("You're in!"), findsOneWidget);
    });

    testWidgets('shows player name', (tester) async {
      final p = GameProvider();
      p.phase = 'waiting';
      p.gamePin = '12345';
      p.playerName = 'Charlie';
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      expect(find.text('Charlie'), findsOneWidget);
    });

    testWidgets('shows game PIN', (tester) async {
      final p = GameProvider();
      p.phase = 'waiting';
      p.gamePin = '55555';
      p.playerName = 'Eve';
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      expect(find.text('55555'), findsOneWidget);
    });

    testWidgets('shows GAME PIN label', (tester) async {
      final p = GameProvider();
      p.phase = 'waiting';
      p.gamePin = '11111';
      p.playerName = 'Fred';
      await tester.pumpWidget(_wrap(p));
      await tester.pump();
      expect(find.text('GAME PIN'), findsOneWidget);
    });
  });

  // ── navigation ────────────────────────────────────────────────────────────

  group('navigation', () {
    testWidgets('phase=question navigates to QuestionScreen', (tester) async {
      final p = GameProvider();
      p.phase = 'waiting';
      p.gamePin = '12345';
      p.playerName = 'Alice';
      await tester.pumpWidget(_wrap(p));
      await tester.pump();

      p.currentQuestion = {
        'questionIndex': 0,
        'totalQuestions': 5,
        'text': 'What is the capital of France?',
        'options': ['London', 'Paris', 'Berlin', 'Rome'],
        'timeLimit': 20,
      };
      p.phase = 'question';
      p.notifyListeners();
      await tester.pump();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byType(QuestionScreen), findsOneWidget);
    });

    testWidgets('duplicate question notifications do not crash',
        (tester) async {
      final p = GameProvider();
      p.phase = 'waiting';
      p.gamePin = '12345';
      p.playerName = 'Alice';
      await tester.pumpWidget(_wrap(p));
      await tester.pump();

      p.currentQuestion = {
        'questionIndex': 0,
        'totalQuestions': 1,
        'text': 'Q',
        'options': ['A', 'B', 'C', 'D'],
        'timeLimit': 20,
      };
      p.phase = 'question';
      p.notifyListeners();
      p.notifyListeners(); // second rapid fire

      await tester.pump();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byType(QuestionScreen), findsOneWidget);
    });
  });
}
