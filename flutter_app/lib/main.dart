import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:provider/provider.dart';
import 'package:sentry_flutter/sentry_flutter.dart';
import 'providers/game_provider.dart';
import 'screens/home_screen.dart';
import 'theme/kahoot_theme.dart';
import 'logger.dart';

const String _sentryDsn = String.fromEnvironment('SENTRY_DSN');
const String _sentryEnv = String.fromEnvironment('SENTRY_ENV', defaultValue: 'debug');

void main() async {
  if (_sentryDsn.isNotEmpty) {
    await SentryFlutter.init(
      (options) {
        options.dsn = _sentryDsn;
        options.tracesSampleRate = 0.2;
        options.environment = _sentryEnv;
        options.spotlight = Spotlight(enabled: false);
      },
      appRunner: _runApp,
    );
  } else {
    // No DSN configured — fall back to our basic error wiring
    _runApp();
  }
}

void _runApp() {
  FlutterError.onError = (details) {
    FlutterError.presentError(details);
    if (_sentryDsn.isEmpty) {
      AppLogger.error(
        'flutter_error',
        details.exceptionAsString(),
        data: {'stack': details.stack?.toString().split('\n').take(8).join('\n')},
      );
    }
  };

  PlatformDispatcher.instance.onError = (error, stack) {
    if (_sentryDsn.isEmpty) {
      AppLogger.error('dart_error', error,
          data: {'stack': stack.toString().split('\n').take(8).join('\n')});
    }
    return false;
  };

  unawaited(AppLogger.flushPending());

  runApp(
    ChangeNotifierProvider(
      create: (_) => GameProvider(),
      child: const HomeQuizApp(),
    ),
  );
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
