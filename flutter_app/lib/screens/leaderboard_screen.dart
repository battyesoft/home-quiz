import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/game_provider.dart';
import '../theme/kahoot_theme.dart';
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
            if (!context.mounted) return;
            Navigator.pushReplacement(
              context,
              MaterialPageRoute(builder: (_) => const QuestionScreen()),
            );
          });
        } else if (provider.phase == 'ended') {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (!context.mounted) return;
            Navigator.pushReplacement(
              context,
              MaterialPageRoute(builder: (_) => const GameEndScreen()),
            );
          });
        }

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
                  // Title
                  const Padding(
                    padding: EdgeInsets.fromLTRB(20, 16, 20, 8),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(Icons.leaderboard, color: KahootColors.gold, size: 28),
                        SizedBox(width: 10),
                        Text(
                          'Leaderboard',
                          style: TextStyle(
                            fontSize: 26,
                            fontWeight: FontWeight.w900,
                            color: Colors.white,
                          ),
                        ),
                      ],
                    ),
                  ),

                  if (board.isEmpty)
                    const Expanded(
                      child: Center(
                        child: Text(
                          'Loading\u2026',
                          style: TextStyle(color: Colors.white54),
                        ),
                      ),
                    )
                  else ...[
                    // Podium (top 3)
                    if (board.length >= 2)
                      Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 12,
                        ),
                        child: _buildPodium(board, myName),
                      ),

                    // For a solo game (issue #53) show the single player in a
                    // rank row so they always see their score on the leaderboard.
                    // Remaining players start at rank 4 when a full podium is shown.
                    if (board.length == 1)
                      Expanded(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 16),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              _buildRankRow(board[0] as Map, 1, myName),
                            ],
                          ),
                        ),
                      )
                    else if (board.length > 3)
                      Expanded(
                        child: ListView.builder(
                          padding: const EdgeInsets.symmetric(horizontal: 16),
                          itemCount: board.length - 3,
                          itemBuilder: (_, i) {
                            return _buildRankRow(
                              board[i + 3] as Map,
                              i + 4,
                              myName,
                            );
                          },
                        ),
                      )
                    else
                      const Spacer(),
                  ],

                  // Bottom hint
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: Text(
                      'Waiting for next question\u2026',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 13,
                        color: Colors.white.withValues(alpha: 0.5),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  // ── podium ───────────────────────────────────────────────────────────────

  Widget _buildPodium(List<dynamic> board, String myName) {
    // Kahoot order: 2nd left, 1st centre, 3rd right.
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        if (board.length >= 2)
          _PodiumSlot(
            entry: board[1] as Map,
            rank: 2,
            blockHeight: 70,
            medalColor: KahootColors.silver,
            isMe: (board[1] as Map)['name']?.toString() == myName,
          ),
        const SizedBox(width: 8),
        _PodiumSlot(
          entry: board[0] as Map,
          rank: 1,
          blockHeight: 100,
          medalColor: KahootColors.gold,
          isMe: (board[0] as Map)['name']?.toString() == myName,
        ),
        const SizedBox(width: 8),
        if (board.length >= 3)
          _PodiumSlot(
            entry: board[2] as Map,
            rank: 3,
            blockHeight: 55,
            medalColor: KahootColors.bronze,
            isMe: (board[2] as Map)['name']?.toString() == myName,
          ),
      ],
    );
  }

  // ── rank row (4th place and below) ───────────────────────────────────────

  Widget _buildRankRow(Map entry, int rank, String myName) {
    final name = entry['name']?.toString() ?? '';
    final points = (entry['points'] ?? 0) as num;
    final avatar = entry['avatar']?.toString() ?? '';
    final isMe = name == myName;

    return Container(
      margin: const EdgeInsets.symmetric(vertical: 3),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: isMe
            ? KahootColors.primaryBlue
            : Colors.white.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Row(
        children: [
          SizedBox(
            width: 32,
            child: Text(
              '$rank',
              style: TextStyle(
                color: Colors.white.withValues(alpha: 0.6),
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
          if (avatar.isNotEmpty) ...[
            Text(avatar, style: const TextStyle(fontSize: 20)),
            const SizedBox(width: 8),
          ],
          Expanded(
            child: Text(
              name,
              style: TextStyle(
                color: Colors.white,
                fontWeight: isMe ? FontWeight.bold : FontWeight.normal,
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
  }
}

// ── podium slot widget ───────────────────────────────────────────────────────

class _PodiumSlot extends StatelessWidget {
  final Map entry;
  final int rank;
  final double blockHeight;
  final Color medalColor;
  final bool isMe;

  const _PodiumSlot({
    required this.entry,
    required this.rank,
    required this.blockHeight,
    required this.medalColor,
    required this.isMe,
  });

  @override
  Widget build(BuildContext context) {
    final name = entry['name']?.toString() ?? '';
    final points = (entry['points'] ?? 0) as num;
    final avatar = entry['avatar']?.toString() ?? '';

    final String medal = switch (rank) {
      1 => '🥇',
      2 => '🥈',
      _ => '🥉',
    };

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (avatar.isNotEmpty)
          Text(avatar, style: TextStyle(fontSize: rank == 1 ? 32 : 26))
        else
          Text(medal, style: TextStyle(fontSize: rank == 1 ? 32 : 26)),
        const SizedBox(height: 4),
        SizedBox(
          width: 90,
          child: Text(
            name,
            textAlign: TextAlign.center,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              color: isMe ? KahootColors.primaryBlue : Colors.white,
              fontWeight: FontWeight.bold,
              fontSize: rank == 1 ? 15 : 13,
            ),
          ),
        ),
        Text(
          '${points.toInt()}',
          style: TextStyle(
            color: Colors.white.withValues(alpha: 0.75),
            fontSize: 13,
          ),
        ),
        const SizedBox(height: 4),
        Container(
          width: 90,
          height: blockHeight,
          decoration: BoxDecoration(
            color: medalColor,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(8)),
          ),
          child: Center(
            child: Text(
              '$rank',
              style: const TextStyle(
                color: Colors.white,
                fontSize: 22,
                fontWeight: FontWeight.w900,
              ),
            ),
          ),
        ),
      ],
    );
  }
}
