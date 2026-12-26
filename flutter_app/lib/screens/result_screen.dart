import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/game_provider.dart';
import 'game_end_screen.dart';
import 'leaderboard_screen.dart';

class ResultScreen extends StatefulWidget {
  const ResultScreen({super.key});

  @override
  State<ResultScreen> createState() => _ResultScreenState();
}

class _ResultScreenState extends State<ResultScreen>
    with SingleTickerProviderStateMixin {
  late final AnimationController _scaleCtrl;
  late final Animation<double> _scale;

  @override
  void initState() {
    super.initState();
    _scaleCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 700),
    );
    _scale = CurvedAnimation(parent: _scaleCtrl, curve: Curves.elasticOut);
    _scaleCtrl.forward();
  }

  @override
  void dispose() {
    _scaleCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Consumer<GameProvider>(
      builder: (context, provider, _) {
        if (provider.phase == 'leaderboard') {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (!context.mounted) return;
            Navigator.pushReplacement(
              context,
              MaterialPageRoute(builder: (_) => const LeaderboardScreen()),
            );
          });
        } else if (provider.phase == 'ended') {
          // Edge case: game_ended arrives before leaderboard is shown.
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (!context.mounted) return;
            Navigator.pushReplacement(
              context,
              MaterialPageRoute(builder: (_) => const GameEndScreen()),
            );
          });
        }

        final result = provider.lastAnswerResult;
        final correct = result['correct'] == true;
        final timedOut = result['timedOut'] == true;
        final pointsEarned = (result['points'] ?? 0) as num;

        final topColor = correct
            ? const Color(0xFF26890C)
            : timedOut
                ? const Color(0xFF7B4F00)   // orange-brown for timeout
                : const Color(0xFFE21B3C);
        final bottomColor = correct
            ? const Color(0xFF1A5A08)
            : timedOut
                ? const Color(0xFF4A3000)
                : const Color(0xFF8B1020);

        return Scaffold(
          body: Container(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [topColor, bottomColor],
              ),
            ),
            child: SafeArea(
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 32),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      // Animated ✓ / ✗ circle
                      ScaleTransition(
                        scale: _scale,
                        child: Container(
                          width: 120,
                          height: 120,
                          decoration: const BoxDecoration(
                            color: Colors.white,
                            shape: BoxShape.circle,
                          ),
                          child: Icon(
                            correct
                                ? Icons.check_rounded
                                : timedOut
                                    ? Icons.timer_off_rounded
                                    : Icons.close_rounded,
                            size: 72,
                            color: topColor,
                          ),
                        ),
                      ),
                      const SizedBox(height: 28),
                      Text(
                        correct
                            ? 'Correct!'
                            : timedOut
                                ? "Time's up!"
                                : 'Incorrect',
                        style: const TextStyle(
                          fontSize: 38,
                          fontWeight: FontWeight.w900,
                          color: Colors.white,
                        ),
                      ),
                      if (correct) ...[
                        const SizedBox(height: 14),
                        Text(
                          '+${pointsEarned.toInt()} points',
                          style: const TextStyle(
                            fontSize: 30,
                            fontWeight: FontWeight.bold,
                            color: Colors.white,
                          ),
                        ),
                      ],
                      const SizedBox(height: 10),
                      Text(
                        'Total: ${provider.myPoints} pts',
                        style: TextStyle(
                          fontSize: 18,
                          color: Colors.white.withValues(alpha: 0.80),
                        ),
                      ),
                      const SizedBox(height: 56),
                      Text(
                        'Waiting for leaderboard\u2026',
                        style: TextStyle(
                          fontSize: 14,
                          color: Colors.white.withValues(alpha: 0.65),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}
