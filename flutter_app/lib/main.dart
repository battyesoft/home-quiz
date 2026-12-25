import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:provider/provider.dart';
import 'providers/game_provider.dart';
import 'screens/home_screen.dart';
import 'theme/kahoot_theme.dart';
import 'logger.dart';

void main() {
  // Catch ALL uncaught Dart errors (async + sync, not just Flutter framework)
  runZonedGuarded(() async {
    WidgetsFlutterBinding.ensureInitialized();

    // Catch Flutter framework errors (widget build, rendering)
    FlutterError.onError = (details) {
      FlutterError.presentError(details);
      AppLogger.error(
        'flutter_error',
        details.exceptionAsString(),
        data: {'stack': details.stack?.toString().split('\n').take(8).join('\n')},
      );
    };

    // Catch platform dispatcher errors (Dart VM unhandled exceptions)
    PlatformDispatcher.instance.onError = (error, stack) {
      AppLogger.error(
        'dart_error',
        error,
        data: {'stack': stack.toString().split('\n').take(8).join('\n')},
      );
      return false; // Let default handler run too
    };

    // Flush any events that were queued during a previous crash
    unawaited(AppLogger.flushPending());

    runApp(
      ChangeNotifierProvider(
        create: (_) => GameProvider(),
        child: const HomeQuizApp(),
      ),
    );
  }, (error, stack) {
    // Zone-level catch for anything that escapes the above
    AppLogger.error(
      'zone_error',
      error,
      data: {'stack': stack.toString().split('\n').take(8).join('\n')},
    );
  });
}

class HomeQuizApp extends StatelessWidget {
  const HomeQuizApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Home Quiz',
      debugShowCheckedModeBanner: false,
      theme: buildKahootTheme(),
      home: const HomeScreen(),
    );
  }
}
