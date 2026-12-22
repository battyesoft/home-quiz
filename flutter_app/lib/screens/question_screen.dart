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
    final questionText = (question['text'] as String?) ?? '';
    final options = (question['options'] as List?)?.cast<String>() ?? [];
    final answered = _chosen != null;

    return Scaffold(
      backgroundColor: const Color(0xFF1a1a2e),
      body: SafeArea(
        child: Column(
          children: [
            // ── Timer bar ───────────────────────────────────────────────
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

            // ── Question card ────────────────────────────────────────────
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 4),
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.08),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Column(
                  children: [
                    Text(
                      'Question ${questionIndex.toInt() + 1} of ${totalQuestions.toInt()}',
                      style: const TextStyle(
                        color: Colors.white54,
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        letterSpacing: 0.5,
                      ),
                    ),
                    if (questionText.isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Text(
                        questionText,
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 17,
                          fontWeight: FontWeight.w700,
                          height: 1.3,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),

            // ── 4 answer buttons ─────────────────────────────────────────
            Expanded(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 6, 12, 16),
                child: Column(
                  children: [
                    Expanded(
                      child: Row(
                        children: [
                          _AnswerTile(
                            index: 0,
                            label: options.isNotEmpty ? options[0] : '',
                            color: KahootColors.answerColors[0],
                            enabled: !answered,
                            chosen: _chosen == 0,
                            onTap: () => _submitAnswer(0),
                          ),
                          const SizedBox(width: 10),
                          _AnswerTile(
                            index: 1,
                            label: options.length > 1 ? options[1] : '',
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
                            label: options.length > 2 ? options[2] : '',
                            color: KahootColors.answerColors[2],
                            enabled: !answered,
                            chosen: _chosen == 2,
                            onTap: () => _submitAnswer(2),
                          ),
                          const SizedBox(width: 10),
                          _AnswerTile(
                            index: 3,
                            label: options.length > 3 ? options[3] : '',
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
  final String label;
  final Color color;
  final bool enabled;
  final bool chosen;
  final VoidCallback onTap;

  const _AnswerTile({
    required this.index,
    required this.label,
    required this.color,
    required this.enabled,
    required this.chosen,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final effectiveOpacity = (enabled || chosen) ? 1.0 : 0.35;
    return Expanded(
      child: GestureDetector(
        onTap: enabled ? onTap : null,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 150),
          decoration: BoxDecoration(
            color: color.withValues(alpha: effectiveOpacity),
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
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              child: Text(
                label,
                textAlign: TextAlign.center,
                maxLines: 3,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: Colors.white.withValues(alpha: effectiveOpacity),
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  height: 1.25,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
