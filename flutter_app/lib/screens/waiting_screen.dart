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
  late final GameProvider _provider;
  bool _isPopping = false; // true once the user pressed Back (prevents double-pop)

  @override
  void initState() {
    super.initState();
    _provider = context.read<GameProvider>();
    _dotCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1500),
    )..repeat();
  }

  @override
  void dispose() {
    _dotCtrl.dispose();
    // Intentionally NOT calling _provider.disconnect() here.
    // Calling notifyListeners() during widget-tree finalization (which is
    // when dispose() runs for a popped route) throws "setState called when
    // widget tree was locked".  Disconnect is handled by PopScope below,
    // which fires before the route is removed from the navigator stack.
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Consumer<GameProvider>(
      builder: (context, provider, _) {
        // If connection failed or disconnected, pop back to home with error.
        // Guard against double-pop: when the user pressed Back, _isPopping is
        // already true and the route is being removed by the system gesture.
        if (provider.phase == 'home') {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted && !_isPopping) {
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
            if (!mounted) return;
            Navigator.pushReplacement(
              context,
              MaterialPageRoute(builder: (_) => const QuestionScreen()),
            );
          });
        }

        // Show connecting spinner until backend confirms the join
        final isConnecting = provider.phase == 'connecting';

        return PopScope(
          // Disconnect the socket when the user navigates Back from the lobby
          // while still in a waiting/connecting phase.  PopScope fires before
          // the route is removed from the navigator stack, so the provider is
          // still alive and notifyListeners() is safe to call.
          onPopInvokedWithResult: (didPop, _) {
            if (didPop &&
                (_provider.phase == 'waiting' ||
                    _provider.phase == 'connecting')) {
              _isPopping = true;
              _provider.disconnect();
            }
          },
          child: Scaffold(
          body: BubbleBackground(
            child: SafeArea(
              child: Stack(
                children: [
                  Positioned(
                    top: 4,
                    left: 4,
                    child: IconButton(
                      icon: const Icon(Icons.arrow_back, color: KahootColors.textDark),
                      tooltip: 'Leave lobby',
                      onPressed: () {
                        _isPopping = true;
                        _provider.disconnect();
                        Navigator.pop(context);
                      },
                    ),
                  ),
                  Center(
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
                        key: const Key('waiting-status-text'),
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
                            key: const Key('waiting-lobby-text'),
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
              ),   // Center
                ],
              ),   // Stack
            ),     // SafeArea
          ),       // BubbleBackground
        ),
      );
      },
    );
  }
}
