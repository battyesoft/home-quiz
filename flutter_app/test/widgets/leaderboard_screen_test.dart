import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:home_quiz/providers/game_provider.dart';
import 'package:home_quiz/screens/leaderboard_screen.dart';
import 'package:home_quiz/theme/kahoot_theme.dart';
import '../mocks/mock_socket.dart';

Widget buildTestApp(GameProvider provider) {
  return ChangeNotifierProvider<GameProvider>.value(
    value: provider,
    child: MaterialApp(
      theme: buildKahootTheme(),
      home: const LeaderboardScreen(),
    ),
  );
}

GameProvider providerWithLeaderboard({
  String playerName = 'Alice',
  List<Map<String, dynamic>>? board,
}) {
  final fakeSocket = FakeSocketClient();
  final provider = GameProvider(socketFactory: (_, __) => fakeSocket);
  provider.connect('123456', playerName);
  provider.processSocketEvent('leaderboard', {
    'leaderboard': board ??
        [
          {'name': 'Alice', 'points': 850, 'rank': 1},
          {'name': 'Bob', 'points': 500, 'rank': 2},
          {'name': 'Carol', 'points': 200, 'rank': 3},
        ],
  });
  return provider;
}

void main() {
  group('LeaderboardScreen', () {
    testWidgets('shows all player names', (tester) async {
      final provider = providerWithLeaderboard();
      await tester.pumpWidget(buildTestApp(provider));
      await tester.pump();

      expect(find.text('Alice'), findsWidgets);
      expect(find.text('Bob'), findsWidgets);
      expect(find.text('Carol'), findsWidgets);
    });

    testWidgets('shows players sorted by rank — 1st place medal visible',
        (tester) async {
      final provider = providerWithLeaderboard();
      await tester.pumpWidget(buildTestApp(provider));
      await tester.pump();

      // 🥇 medal should appear for first place
      expect(find.text('🥇'), findsWidgets);
      expect(find.text('🥈'), findsWidgets);
      expect(find.text('🥉'), findsWidgets);
    });

    testWidgets('shows point totals', (tester) async {
      final provider = providerWithLeaderboard(
        board: [
          {'name': 'Alice', 'points': 850, 'rank': 1},
          {'name': 'Bob', 'points': 500, 'rank': 2},
        ],
      );
      await tester.pumpWidget(buildTestApp(provider));
      await tester.pump();

      expect(find.text('850'), findsWidgets);
      expect(find.text('500'), findsWidgets);
    });

    testWidgets('highlights current player name in blue', (tester) async {
      final provider = providerWithLeaderboard(playerName: 'Alice');
      await tester.pumpWidget(buildTestApp(provider));
      await tester.pump();

      // The podium slot for 'Alice' (rank 1) renders her name in
      // KahootColors.primaryBlue when isMe == true.
      final aliceTexts = tester
          .widgetList<Text>(
            find.descendant(
              of: find.byType(LeaderboardScreen),
              matching: find.text('Alice'),
            ),
          )
          .toList();

      final highlighted = aliceTexts.any(
        (t) => t.style?.color == KahootColors.primaryBlue,
      );
      expect(highlighted, isTrue,
          reason: 'Current player name should be rendered in primaryBlue');
    });
  });
}
