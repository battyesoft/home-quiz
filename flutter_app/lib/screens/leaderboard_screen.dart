import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/game_provider.dart';
import 'question_screen.dart';
import 'game_end_screen.dart';

class LeaderboardScreen extends StatelessWidget {
  const LeaderboardScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Consumer<GameProvider>(
      builder: (context, provider, _) {
        if (provider.phase == 'question') {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            Navigator.pushReplacement(
              context,
              MaterialPageRoute(builder: (_) => const QuestionScreen()),
            );
          });
        } else if (provider.phase == 'ended') {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            Navigator.pushReplacement(
              context,
              MaterialPageRoute(builder: (_) => const GameEndScreen()),
            );
          });
        }

        final board = provider.leaderboard;
        final myName = provider.playerName;

        return Scaffold(
          backgroundColor: const Color(0xFF46178F),
          appBar: AppBar(
            backgroundColor: const Color(0xFF46178F),
            elevation: 0,
            automaticallyImplyLeading: false,
            title: const Text(
              'Leaderboard',
              style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
            ),
          ),
          body: Column(
            children: [
              Expanded(
                child: board.isEmpty
                    ? const Center(
                        child: Text(
                          'Loading leaderboard...',
                          style: TextStyle(color: Colors.white70),
                        ),
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                        itemCount: board.length,
                        itemBuilder: (context, index) {
                          final entry = board[index] as Map;
                          final name = entry['playerName']?.toString() ?? '';
                          final points = (entry['points'] ?? 0) as num;
                          final isMe = name == myName;

                          return Container(
                            margin: const EdgeInsets.symmetric(vertical: 4),
                            decoration: BoxDecoration(
                              color: isMe ? Colors.amber : Colors.white.withValues(alpha: 0.1),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: ListTile(
                              leading: CircleAvatar(
                                backgroundColor: isMe ? Colors.amber.shade800 : Colors.white24,
                                child: Text(
                                  '${index + 1}',
                                  style: TextStyle(
                                    color: isMe ? Colors.white : Colors.white,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ),
                              title: Text(
                                name,
                                style: TextStyle(
                                  color: isMe ? Colors.black87 : Colors.white,
                                  fontWeight: isMe ? FontWeight.bold : FontWeight.normal,
                                ),
                              ),
                              trailing: Text(
                                '${points.toInt()} pts',
                                style: TextStyle(
                                  color: isMe ? Colors.black87 : Colors.white70,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ),
                          );
                        },
                      ),
              ),
              const Padding(
                padding: EdgeInsets.all(16),
                child: Text(
                  'Waiting for next question...',
                  style: TextStyle(color: Colors.white60, fontSize: 14),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}
