import 'package:flutter/material.dart';

/// Kahoot-inspired colour palette and shared theme.
class KahootColors {
  KahootColors._();

  // Light-blue background gradient (home / waiting screens)
  static const Color bgGradientTop = Color(0xFFB8DFF5);
  static const Color bgGradientBottom = Color(0xFF8EC5E0);

  // Dark background gradient (leaderboard / game-end)
  static const Color darkGradientTop = Color(0xFF1A1A2E);
  static const Color darkGradientBottom = Color(0xFF16213E);

  // Dark header on the question screen
  static const Color questionHeader = Color(0xFF1A1A2E);

  // Primary accent blue (buttons, highlights)
  static const Color primaryBlue = Color(0xFF1368CE);

  // Dark text for use on light backgrounds
  static const Color textDark = Color(0xFF1A1A2E);

  // Answer button colours — index order matches Kahoot
  static const Color answerRed    = Color(0xFFE21B3C); // 0 ▲
  static const Color answerBlue   = Color(0xFF1368CE); // 1 ◆
  static const Color answerYellow = Color(0xFFD89E00); // 2 ●
  static const Color answerGreen  = Color(0xFF26890C); // 3 ■

  static const List<Color> answerColors = [
    answerRed,
    answerBlue,
    answerYellow,
    answerGreen,
  ];

  // Podium medal colours
  static const Color gold   = Color(0xFFFFD700);
  static const Color silver = Color(0xFFC0C0C0);
  static const Color bronze = Color(0xFFCD7F32);
}

/// Returns a Kahoot-inspired [ThemeData].
ThemeData buildKahootTheme() {
  return ThemeData(
    useMaterial3: true,
    colorScheme: const ColorScheme.light(
      primary: KahootColors.primaryBlue,
      secondary: KahootColors.answerGreen,
      surface: Colors.white,
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
        ),
        padding: const EdgeInsets.symmetric(vertical: 16),
        textStyle: const TextStyle(
          fontSize: 16,
          fontWeight: FontWeight.bold,
        ),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide.none,
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide.none,
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: KahootColors.primaryBlue, width: 2),
      ),
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
    ),
    snackBarTheme: const SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
    ),
  );
}
