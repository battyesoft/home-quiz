import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/game_provider.dart';
import '../theme/kahoot_theme.dart';
import 'home_screen.dart';

class GameEndScreen extends StatelessWidget {
  const GameEndScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<GameProvider>();
    final board = provider.leaderboard;
    final myName = provider.playerName;

    return Scaffold(
      body: Container(
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [
              KahootColors.darkGradientTop,
              KahootColors.darkGradientBottom,
            ],
          ),
        ),
        child: SafeArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // ── Celebration header ──────────────────────────────────────
              const Padding(
                padding: EdgeInsets.fromLTRB(20, 24, 20, 4),
                child: Column(
                  children: [
                    Text(
                      '🏆',
                      style: TextStyle(fontSize: 72),
                    ),
                    SizedBox(height: 8),
                    Text(
                      'Game Over!',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 38,
                        fontWeight: FontWeight.w900,
                        color: Colors.white,
                      ),
                    ),
                    SizedBox(height: 4),
                    Text(
                      'Final results',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 15,
                        color: Colors.white54,
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 16),

              // ── Final leaderboard ───────────────────────────────────────
              Expanded(
                child: board.isEmpty
                    ? const Center(
                        child: Text(
                          'No scores available.',
                          style: TextStyle(color: Colors.white54),
                        ),
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.symmetric(horizontal: 20),
                        itemCount: board.length,
                        itemBuilder: (_, index) {
                          final entry = board[index] as Map;
                          final name =
                              entry['playerName']?.toString() ?? '';
                          final points = (entry['points'] ?? 0) as num;
                          final isMe = name == myName;

                          final String? medal = switch (index) {
                            0 => '🥇',
                            1 => '🥈',
                            2 => '🥉',
                            _ => null,
                          };

                          return Container(
                            margin: const EdgeInsets.symmetric(vertical: 4),
                            padding: const EdgeInsets.symmetric(
                              horizontal: 16,
                              vertical: 12,
                            ),
                            decoration: BoxDecoration(
                              color: isMe
                                  ? KahootColors.primaryBlue
                                  : Colors.white.withValues(alpha: 0.08),
                              borderRadius: BorderRadius.circular(12),
                              border: index == 0
                                  ? Border.all(
                                      color: KahootColors.gold,
                                      width: 2,
                                    )
                                  : null,
                            ),
                            child: Row(
                              children: [
                                SizedBox(
                                  width: 36,
                                  child: medal != null
                                      ? Text(
                                          medal,
                                          style: const TextStyle(fontSize: 20),
                                        )
                                      : Text(
                                          '${index + 1}',
                                          style: TextStyle(
                                            color: Colors.white.withValues(
                                              alpha: 0.55,
                                            ),
                                            fontWeight: FontWeight.bold,
                                          ),
                                        ),
                                ),
                                Expanded(
                                  child: Text(
                                    name,
                                    style: TextStyle(
                                      color: Colors.white,
                                      fontWeight: isMe
                                          ? FontWeight.w800
                                          : FontWeight.normal,
                                      fontSize: 16,
                                    ),
                                  ),
                                ),
                                Text(
                                  '${points.toInt()} pts',
                                  style: TextStyle(
                                    color: Colors.white.withValues(alpha: 0.85),
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ],
                            ),
                          );
                        },
                      ),
              ),

              // ── Play Again button ───────────────────────────────────────
              Padding(
                padding: const EdgeInsets.fromLTRB(24, 8, 24, 24),
                child: ElevatedButton(
                  onPressed: () {
                    provider.disconnect();
                    Navigator.pushAndRemoveUntil(
                      context,
                      MaterialPageRoute(builder: (_) => const HomeScreen()),
                      (_) => false,
                    );
                  },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Colors.white,
                    foregroundColor: KahootColors.textDark,
                    padding: const EdgeInsets.symmetric(vertical: 18),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    elevation: 2,
                  ),
                  child: const Text(
                    'Play Again',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
