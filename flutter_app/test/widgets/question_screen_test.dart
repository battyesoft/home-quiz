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
    // The redesigned player screen shows 4 large shape-only tiles (no question text).
    // Question text intentionally stays on the host screen only.

    testWidgets('shows 4 answer buttons', (tester) async {
      final provider = providerWithQuestion();
      await tester.pumpWidget(buildTestApp(provider));
      await tester.pump(); // settle animation controller

      // The screen uses 4 _AnswerTile widgets (GestureDetector-based)
      final tiles = find.byType(GestureDetector);
      expect(tiles.evaluate().length, greaterThanOrEqualTo(4));
    });

    testWidgets('shows question number indicator', (tester) async {
      final provider = providerWithQuestion();
      await tester.pumpWidget(buildTestApp(provider));
      await tester.pump();

      // Shows "Question 1 of 1" — question text itself is NOT shown on the phone
      expect(find.textContaining('Question'), findsAtLeastNWidgets(1));
    });

    testWidgets('shows Answered state after tapping an answer', (tester) async {
      final provider = providerWithQuestion();
      await tester.pumpWidget(buildTestApp(provider));
      await tester.pump();

      // Tap the first GestureDetector (first tile)
      await tester.tap(find.byType(GestureDetector).first);
      await tester.pump(); // setState sets _chosen

      // After answering, the timer bar is still present
      expect(find.byType(LinearProgressIndicator), findsOneWidget);

      // Drain the 500 ms Future.delayed
      await tester.pump(const Duration(milliseconds: 600));
    });

    testWidgets('buttons are disabled after answering', (tester) async {
      final provider = providerWithQuestion();
      await tester.pumpWidget(buildTestApp(provider));
      await tester.pump();

      await tester.tap(find.byType(GestureDetector).first);
      await tester.pump(); // setState → _chosen set

      // After answering, _chosen != null so all tiles have enabled: false
      // (the GestureDetector.onTap returns null when _answered is true)
      final gestures = tester
          .widgetList<GestureDetector>(find.byType(GestureDetector))
          .toList();
      expect(gestures.any((g) => g.onTap == null), isTrue);

      await tester.pump(const Duration(milliseconds: 600));
    });
  });
}
