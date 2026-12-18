import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/game_provider.dart';
import '../theme/kahoot_theme.dart';
import '../widgets/bubble_background.dart';
import 'question_screen.dart';

class WaitingScreen extends StatefulWidget {
  const WaitingScreen({super.key});

  @override
  State<WaitingScreen> createState() => _WaitingScreenState();
}

class _WaitingScreenState extends State<WaitingScreen>
    with SingleTickerProviderStateMixin {
  late final AnimationController _dotCtrl;

  @override
  void initState() {
    super.initState();
    _dotCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1500),
    )..repeat();
  }

  @override
  void dispose() {
    _dotCtrl.dispose();
    // Disconnect the socket when the user navigates back from the lobby.
    // Don't disconnect if we're transitioning into the game (phase = 'question'
    // etc.) — only if we're still in the pre-game waiting/connecting state.
    final provider = context.read<GameProvider>();
    if (provider.phase == 'waiting' || provider.phase == 'connecting') {
      provider.disconnect();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Consumer<GameProvider>(
      builder: (context, provider, _) {
        // If connection failed, pop back to home with error
        if (provider.phase == 'home') {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) {
              Navigator.pop(context);
              if (provider.connectionError.isNotEmpty) {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text(provider.connectionError),
                    backgroundColor: Colors.red,
                  ),
                );
              }
            }
          });
        }

        if (provider.phase == 'question') {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            Navigator.pushReplacement(
              context,
              MaterialPageRoute(builder: (_) => const QuestionScreen()),
            );
          });
        }

        // Show connecting spinner until backend confirms the join
        final isConnecting = provider.phase == 'connecting';

        return Scaffold(
          body: BubbleBackground(
            child: SafeArea(
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 32),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      // PIN card
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 36,
                          vertical: 20,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(20),
                          boxShadow: [
                            BoxShadow(
                              color: Colors.black.withValues(alpha: 0.10),
                              blurRadius: 16,
                              offset: const Offset(0, 4),
                            ),
                          ],
                        ),
                        child: Column(
                          children: [
                            Text(
                              'GAME PIN',
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.bold,
                                color: KahootColors.textDark.withValues(
                                  alpha: 0.5,
                                ),
                                letterSpacing: 2,
                              ),
                            ),
                            const SizedBox(height: 6),
                            Text(
                              provider.gamePin,
                              style: const TextStyle(
                                fontSize: 52,
                                fontWeight: FontWeight.w900,
                                color: KahootColors.primaryBlue,
                                letterSpacing: 6,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 32),
                      // Avatar + player name
                      Text(
                        provider.selectedAvatar,
                        style: const TextStyle(fontSize: 52),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        provider.playerName,
                        style: const TextStyle(
                          fontSize: 24,
                          fontWeight: FontWeight.w800,
                          color: KahootColors.textDark,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        isConnecting ? 'Joining...' : 'You\'re in!',
                        style: TextStyle(
                          fontSize: 15,
                          color: KahootColors.textDark.withValues(alpha: 0.6),
                        ),
                      ),
                      const SizedBox(height: 40),
                      // Pulsing dots
                      AnimatedBuilder(
                        animation: _dotCtrl,
                        builder: (_, _) {
                          final dotCount = (_dotCtrl.value * 3)
                              .floor()
                              .clamp(0, 2);
                          final dots = '.' * (dotCount + 1);
                          return Text(
                            isConnecting
                                ? 'Connecting$dots'
                                : 'Waiting for host to start$dots',
                            style: TextStyle(
                              fontSize: 16,
                              color: KahootColors.textDark.withValues(
                                alpha: 0.65,
                              ),
                            ),
                          );
                        },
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
