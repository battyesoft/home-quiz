import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'config.dart';
import 'providers/game_provider.dart';
import 'providers/cloud_game_provider.dart';
import 'screens/home_screen.dart';
import 'theme/kahoot_theme.dart';

void main() {
  runApp(
    ChangeNotifierProvider(
      // Switch provider at build time via --dart-define=USE_CLOUD=true
      create: (_) => kUseCloud ? CloudGameProvider() as ChangeNotifier : GameProvider(),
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
