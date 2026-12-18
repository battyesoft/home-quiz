import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:home_quiz/providers/game_provider.dart';
import 'package:home_quiz/screens/question_screen.dart';
import 'package:home_quiz/theme/kahoot_theme.dart';
import '../mocks/mock_socket.dart';

/// Build a minimal MaterialApp around [QuestionScreen] with [provider] injected.
Widget buildTestApp(GameProvider provider) {
  return ChangeNotifierProvider<GameProvider>.value(
    value: provider,
    child: MaterialApp(
      theme: buildKahootTheme(),
      home: const QuestionScreen(),
    ),
  );
}

/// Create a [GameProvider] in question phase using processSocketEvent.
GameProvider providerWithQuestion({
  String pin = '123456',
  String name = 'Tester',
  Map<String, dynamic>? question,
}) {
  final fakeSocket = FakeSocketClient();
  final provider = GameProvider(socketFactory: (_, __) => fakeSocket);
  provider.connect(pin, name); // phase → waiting
  provider.processSocketEvent('question', question ?? {
    'questionIndex': 0,
    'text': 'What colour is the sky?',
    'options': ['Blue', 'Green', 'Red', 'Yellow'],
    'timeLimit': 20,
    'totalQuestions': 1,
    'correctIndex': 0,
  });
  return provider;
}

void main() {
  group('QuestionScreen', () {
    testWidgets('shows 4 answer buttons', (tester) async {
      final provider = providerWithQuestion();
      await tester.pumpWidget(buildTestApp(provider));
      await tester.pump(); // settle animation controller

      // Find the 4 ElevatedButtons used for answers
      final buttons = tester.widgetList<ElevatedButton>(
        find.byType(ElevatedButton),
      ).toList();
      expect(buttons.length, greaterThanOrEqualTo(4));
    });

    testWidgets('shows question text', (tester) async {
      final provider = providerWithQuestion();
      await tester.pumpWidget(buildTestApp(provider));
      await tester.pump();

      expect(find.text('What colour is the sky?'), findsOneWidget);
    });

    testWidgets('shows Answered overlay after tapping an answer', (tester) async {
      final provider = providerWithQuestion();
      await tester.pumpWidget(buildTestApp(provider));
      await tester.pump();

      await tester.tap(find.byType(ElevatedButton).first);
      // One frame: setState sets _answered = true, overlay renders
      await tester.pump();
      expect(find.text('Answered!'), findsOneWidget);

      // Drain the 700 ms Future.delayed so the test framework sees no pending timers.
      // Navigation to AnsweredScreen happens here but is irrelevant to this assertion.
      await tester.pump(const Duration(milliseconds: 800));
    });

    testWidgets('buttons are disabled after answering', (tester) async {
      final provider = providerWithQuestion();
      await tester.pumpWidget(buildTestApp(provider));
      await tester.pump();

      await tester.tap(find.byType(ElevatedButton).first);
      await tester.pump(); // setState → _answered = true

      // All ElevatedButtons should now have onPressed == null (disabled)
      final buttons = tester
          .widgetList<ElevatedButton>(find.byType(ElevatedButton))
          .toList();
      expect(buttons.every((b) => b.onPressed == null), isTrue);

      // Drain pending 700 ms timer to satisfy the test framework
      await tester.pump(const Duration(milliseconds: 800));
    });
  });
}
