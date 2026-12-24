import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'providers/game_provider.dart';
import 'screens/home_screen.dart';
import 'theme/kahoot_theme.dart';

void main() {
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
