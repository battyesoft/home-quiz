// Widget tests for QuestionScreen.
// Covers question display, option rendering, answer selection lock-out, and
// the timer bar.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:home_quiz/providers/game_provider.dart';
import 'package:home_quiz/screens/question_screen.dart';
import 'package:home_quiz/screens/answered_screen.dart';

// Build a QuestionScreen with a fully-populated currentQuestion.
Widget _wrap({
  String questionText = 'What is 2 + 2?',
  List<String> options = const ['1', '2', '4', '8'],
  int questionIndex = 0,
  int totalQuestions = 5,
  int timeLimit = 20,
  String playerName = 'Alice',
}) {
  final p = GameProvider();
  p.phase = 'question';
  p.playerName = playerName;
  p.currentQuestion = {
    'questionIndex': questionIndex,
    'totalQuestions': totalQuestions,
    'text': questionText,
    'options': options,
    'timeLimit': timeLimit,
  };
  return ChangeNotifierProvider.value(
    value: p,
    child: const MaterialApp(home: QuestionScreen()),
  );
}

void main() {
  // ── question text and progress ────────────────────────────────────────────

  group('question display', () {
    testWidgets('shows the question text', (tester) async {
      await tester.pumpWidget(_wrap());
      await tester.pump(const Duration(milliseconds: 50));
      expect(find.text('What is 2 + 2?'), findsOneWidget);
    });

    testWidgets('shows question progress label', (tester) async {
      await tester.pumpWidget(_wrap(questionIndex: 1, totalQuestions: 10));
      await tester.pump(const Duration(milliseconds: 50));
      expect(find.text('Question 2 of 10'), findsOneWidget);
    });

    testWidgets('shows all four answer options', (tester) async {
      await tester.pumpWidget(
        _wrap(options: ['Paris', 'London', 'Berlin', 'Rome']),
      );
      await tester.pump(const Duration(milliseconds: 50));
      expect(find.text('Paris'), findsOneWidget);
      expect(find.text('London'), findsOneWidget);
      expect(find.text('Berlin'), findsOneWidget);
      expect(find.text('Rome'), findsOneWidget);
    });
  });

  // ── timer bar ─────────────────────────────────────────────────────────────

  group('timer bar', () {
    testWidgets('renders a LinearProgressIndicator', (tester) async {
      await tester.pumpWidget(_wrap());
      await tester.pump(const Duration(milliseconds: 50));
      expect(find.byType(LinearProgressIndicator), findsOneWidget);
    });

    testWidgets('progress bar starts near full (100 % time remaining)',
        (tester) async {
      await tester.pumpWidget(_wrap());
      await tester.pump(); // t=0 frame
      final bar = tester.widget<LinearProgressIndicator>(
        find.byType(LinearProgressIndicator),
      );
      // At t≈0 the fraction should be 1.0 (full remaining time)
      expect(bar.value, closeTo(1.0, 0.05));
    });

    testWidgets('progress bar decreases as time passes', (tester) async {
      await tester.pumpWidget(_wrap(timeLimit: 10));
      await tester.pump(); // t=0
      final barAtStart = tester.widget<LinearProgressIndicator>(
        find.byType(LinearProgressIndicator),
      );

      await tester.pump(const Duration(seconds: 5)); // t=5
      final barAt5s = tester.widget<LinearProgressIndicator>(
        find.byType(LinearProgressIndicator),
      );

      // At 5 of 10 seconds, ~50 % remains
      expect(barAt5s.value!, lessThan(barAtStart.value!));
      expect(barAt5s.value!, closeTo(0.5, 0.1));
    });
  });

  // ── answer selection ──────────────────────────────────────────────────────

  group('answer selection', () {
    testWidgets('tapping an option navigates to AnsweredScreen', (tester) async {
      await tester.pumpWidget(_wrap());
      await tester.pump(const Duration(milliseconds: 50));

      await tester.tap(find.text('4'));
      await tester.pump(); // process tap
      await tester.pump(const Duration(milliseconds: 600)); // Future.delayed(500ms) fires + nav
      await tester.pump(const Duration(milliseconds: 100)); // AnsweredScreen renders
      expect(find.byType(AnsweredScreen), findsOneWidget);
    });

    testWidgets('selecting one option does not leave active tap targets for others',
        (tester) async {
      await tester.pumpWidget(_wrap());
      await tester.pump(const Duration(milliseconds: 50));

      await tester.tap(find.text('1'));
      await tester.pump(); // process tap — answer recorded, waiting for delay
      // A second tap should be silently ignored (no crash)
      await tester.tap(find.text('2'), warnIfMissed: false);
      await tester.pump(const Duration(milliseconds: 600));
      await tester.pump(const Duration(milliseconds: 100));
      // Should navigate to AnsweredScreen exactly once
      expect(find.byType(AnsweredScreen), findsOneWidget);
    });
  });
}
