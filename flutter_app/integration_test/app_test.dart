import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:home_quiz/main.dart' as app;

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  group('HomeScreen', () {
    testWidgets('shows Join Game button', (tester) async {
      app.main();
      await tester.pumpAndSettle();

      expect(find.text('Join Game'), findsOneWidget);
    });

    testWidgets('shows Scan QR Code button', (tester) async {
      app.main();
      await tester.pumpAndSettle();

      expect(find.text('Scan QR Code'), findsOneWidget);
    });

    testWidgets('shows empty state warning when joining with empty PIN',
        (tester) async {
      app.main();
      await tester.pumpAndSettle();

      await tester.tap(find.text('Join Game'));
      await tester.pumpAndSettle();

      expect(
        find.text('Please enter your name and a game PIN.'),
        findsOneWidget,
      );
    });

    testWidgets('shows empty state warning when joining with empty name',
        (tester) async {
      app.main();
      await tester.pumpAndSettle();

      // Fill the PIN field but leave name empty
      await tester.enterText(
        find.byWidgetPredicate(
          (w) => w is TextField && (w.decoration?.hintText ?? '') == 'Game PIN',
        ),
        '123456',
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Join Game'));
      await tester.pumpAndSettle();

      expect(
        find.text('Please enter your name and a game PIN.'),
        findsOneWidget,
      );
    });
  });
}
