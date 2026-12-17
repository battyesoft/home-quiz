import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:home_quiz/main.dart';
import 'package:home_quiz/providers/game_provider.dart';

void main() {
  testWidgets('HomeQuizApp renders without crashing', (WidgetTester tester) async {
    await tester.pumpWidget(
      ChangeNotifierProvider(
        create: (_) => GameProvider(),
        child: const HomeQuizApp(),
      ),
    );
    expect(find.text('Home Quiz'), findsWidgets);
  });
}
