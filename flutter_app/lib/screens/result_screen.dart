import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/game_provider.dart';
import 'leaderboard_screen.dart';

class ResultScreen extends StatelessWidget {
  const ResultScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Consumer<GameProvider>(
      builder: (context, provider, _) {
        if (provider.phase == 'leaderboard') {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            Navigator.pushReplacement(
              context,
              MaterialPageRoute(builder: (_) => const LeaderboardScreen()),
            );
          });
        }

        final result = provider.lastAnswerResult;
        final correct = result['correct'] == true;
        final pointsEarned = (result['points'] ?? 0) as num;

        return Scaffold(
          backgroundColor: correct ? const Color(0xFF26890C) : const Color(0xFFE21B3C),
          body: SafeArea(
            child: Center(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(
                    correct ? Icons.check_circle : Icons.cancel,
                    size: 100,
                    color: Colors.white,
                  ),
                  const SizedBox(height: 20),
                  Text(
                    correct ? 'Correct!' : 'Incorrect',
                    style: const TextStyle(
                      fontSize: 32,
                      fontWeight: FontWeight.bold,
                      color: Colors.white,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    '+${pointsEarned.toInt()} points',
                    style: const TextStyle(fontSize: 24, color: Colors.white),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    'Total: ${provider.myPoints} points',
                    style: const TextStyle(fontSize: 18, color: Colors.white70),
                  ),
                  const SizedBox(height: 40),
                  const Text(
                    'Waiting for leaderboard...',
                    style: TextStyle(fontSize: 14, color: Colors.white60),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}
