import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/game_provider.dart';
import '../theme/kahoot_theme.dart';
import 'answered_screen.dart';

class QuestionScreen extends StatefulWidget {
  const QuestionScreen({super.key});

  @override
  State<QuestionScreen> createState() => _QuestionScreenState();
}

class _QuestionScreenState extends State<QuestionScreen>
    with SingleTickerProviderStateMixin {
  late final AnimationController _timerCtrl;
  late final num _timeLimit;
  int? _chosen;

  static const List<IconData> _icons = [
    Icons.change_history, // ▲
    Icons.diamond,        // ◆
    Icons.circle,         // ●
    Icons.square,         // ■
  ];

  @override
  void initState() {
    super.initState();
    final provider = context.read<GameProvider>();
    _timeLimit = (provider.currentQuestion['timeLimit'] ?? 20) as num;
    _timerCtrl = AnimationController(
      vsync: this,
      duration: Duration(seconds: _timeLimit.toInt()),
    )..forward();

    // Auto-submit as timed out when the timer reaches zero
    _timerCtrl.addStatusListener((status) {
      if (status == AnimationStatus.completed) {
        _submitAnswer(-1); // -1 = timed out
      }
    });
  }

  @override
  void dispose() {
    _timerCtrl.dispose();
    super.dispose();
  }

  Future<void> _submitAnswer(int optionIndex) async {
    if (_chosen != null) return;
    setState(() => _chosen = optionIndex);
    final provider = context.read<GameProvider>();
    final questionIndex =
        (provider.currentQuestion['questionIndex'] ?? 0) as num;
    provider.emitAnswer(questionIndex.toInt(), optionIndex);
    await Future.delayed(const Duration(milliseconds: 500));
    if (mounted) {
      Navigator.pushReplacement(
        context,
        MaterialPageRoute(builder: (_) => const AnsweredScreen()),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<GameProvider>();
    final question = provider.currentQuestion;
    final questionIndex = (question['questionIndex'] ?? 0) as num;
    final totalQuestions = (question['totalQuestions'] ?? 1) as num;
    final answered = _chosen != null;

    return Scaffold(
      backgroundColor: const Color(0xFF1a1a2e),
      body: SafeArea(
        child: Column(
          children: [
            // ── thin timer bar ──────────────────────────────────────────
            AnimatedBuilder(
              animation: _timerCtrl,
              builder: (_, _) {
                final fraction = 1.0 - _timerCtrl.value;
                final Color barColor;
                if (fraction > 0.5) {
                  barColor = KahootColors.answerGreen;
                } else if (fraction > 0.25) {
                  barColor = KahootColors.answerYellow;
                } else {
                  barColor = KahootColors.answerRed;
                }
                return LinearProgressIndicator(
                  value: fraction,
                  backgroundColor: Colors.white12,
                  valueColor: AlwaysStoppedAnimation<Color>(barColor),
                  minHeight: 8,
                );
              },
            ),
            // ── question number indicator ───────────────────────────────
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 10),
              child: Text(
                'Question ${questionIndex.toInt() + 1} of ${totalQuestions.toInt()}',
                style: const TextStyle(
                  color: Colors.white54,
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  letterSpacing: 0.5,
                ),
              ),
            ),
            // ── 4 big answer buttons filling the rest of the screen ─────
            Expanded(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 0, 12, 16),
                child: Column(
                  children: [
                    Expanded(
                      child: Row(
                        children: [
                          _AnswerTile(
                            index: 0,
                            icon: _icons[0],
                            color: KahootColors.answerColors[0],
                            enabled: !answered,
                            chosen: _chosen == 0,
                            onTap: () => _submitAnswer(0),
                          ),
                          const SizedBox(width: 10),
                          _AnswerTile(
                            index: 1,
                            icon: _icons[1],
                            color: KahootColors.answerColors[1],
                            enabled: !answered,
                            chosen: _chosen == 1,
                            onTap: () => _submitAnswer(1),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 10),
                    Expanded(
                      child: Row(
                        children: [
                          _AnswerTile(
                            index: 2,
                            icon: _icons[2],
                            color: KahootColors.answerColors[2],
                            enabled: !answered,
                            chosen: _chosen == 2,
                            onTap: () => _submitAnswer(2),
                          ),
                          const SizedBox(width: 10),
                          _AnswerTile(
                            index: 3,
                            icon: _icons[3],
                            color: KahootColors.answerColors[3],
                            enabled: !answered,
                            chosen: _chosen == 3,
                            onTap: () => _submitAnswer(3),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ── Individual answer tile ───────────────────────────────────────────────────

class _AnswerTile extends StatelessWidget {
  final int index;
  final IconData icon;
  final Color color;
  final bool enabled;
  final bool chosen;
  final VoidCallback onTap;

  const _AnswerTile({
    required this.index,
    required this.icon,
    required this.color,
    required this.enabled,
    required this.chosen,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: GestureDetector(
        onTap: enabled ? onTap : null,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 150),
          decoration: BoxDecoration(
            color: enabled
                ? color
                : chosen
                    ? color
                    : color.withValues(alpha: 0.35),
            borderRadius: BorderRadius.circular(14),
            boxShadow: [
              BoxShadow(
                color: color.withValues(alpha: enabled ? 0.4 : 0.1),
                blurRadius: 8,
                offset: const Offset(0, 4),
              ),
            ],
          ),
          child: Center(
            child: Icon(
              icon,
              color: Colors.white.withValues(alpha: enabled || chosen ? 1.0 : 0.4),
              size: 56,
            ),
          ),
        ),
      ),
    );
  }
}
