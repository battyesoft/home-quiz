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
  bool _answered = false;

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
  }

  @override
  void dispose() {
    _timerCtrl.dispose();
    super.dispose();
  }

  Future<void> _submitAnswer(int optionIndex) async {
    if (_answered) return;
    setState(() => _answered = true);
    final provider = context.read<GameProvider>();
    final questionIndex =
        (provider.currentQuestion['questionIndex'] ?? 0) as num;
    provider.emitAnswer(questionIndex.toInt(), optionIndex);
    // Brief pause so the "Answered!" overlay is visible before navigating.
    await Future.delayed(const Duration(milliseconds: 700));
    if (mounted) {
      Navigator.pushReplacement(
        context,
        MaterialPageRoute(builder: (_) => const AnsweredScreen()),
      );
    }
  }

  // ── header ──────────────────────────────────────────────────────────────

  Widget _buildHeader(int questionIndex) {
    return Container(
      color: KahootColors.questionHeader,
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.15),
              borderRadius: BorderRadius.circular(20),
            ),
            child: Text(
              'Question ${questionIndex + 1}',
              style: const TextStyle(
                color: Colors.white,
                fontWeight: FontWeight.bold,
                fontSize: 14,
              ),
            ),
          ),
          const Spacer(),
          AnimatedBuilder(
            animation: _timerCtrl,
            builder: (_, _) {
              final remaining =
                  ((_timeLimit * (1.0 - _timerCtrl.value)).ceil())
                      .clamp(0, _timeLimit.toInt());
              return Text(
                '$remaining',
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 32,
                  fontWeight: FontWeight.w900,
                ),
              );
            },
          ),
        ],
      ),
    );
  }

  // ── timer bar ────────────────────────────────────────────────────────────

  Widget _buildTimerBar() {
    return AnimatedBuilder(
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
          backgroundColor: Colors.white.withValues(alpha: 0.2),
          valueColor: AlwaysStoppedAnimation<Color>(barColor),
          minHeight: 10,
        );
      },
    );
  }

  // ── question card ────────────────────────────────────────────────────────

  Widget _buildQuestionCard(String text, String imageUrl) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.15),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        children: [
          Text(
            text,
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 22,
              fontWeight: FontWeight.bold,
              color: KahootColors.textDark,
              height: 1.4,
            ),
          ),
          if (imageUrl.isNotEmpty) ...[
            const SizedBox(height: 14),
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: Image.network(
                imageUrl,
                height: 150,
                width: double.infinity,
                fit: BoxFit.cover,
                errorBuilder: (_, _, _) => const SizedBox.shrink(),
              ),
            ),
          ],
        ],
      ),
    );
  }

  // ── answer button ────────────────────────────────────────────────────────

  Widget _buildAnswerButton(int i, List<String> options) {
    if (i >= options.length) return const SizedBox.shrink();

    final color = KahootColors.answerColors[i];
    final isDisabled = _answered;

    return SizedBox(
      height: 90,
      child: ElevatedButton(
        onPressed: isDisabled ? null : () => _submitAnswer(i),
        style: ElevatedButton.styleFrom(
          backgroundColor: color,
          disabledBackgroundColor: color.withValues(alpha: 0.45),
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
          elevation: 3,
        ),
        child: Row(
          children: [
            Icon(_icons[i], color: Colors.white, size: 22),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                options[i],
                textAlign: TextAlign.center,
                style: const TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.bold,
                  fontSize: 15,
                ),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
      ),
    );
  }

  // ── answered overlay ─────────────────────────────────────────────────────

  Widget _buildAnsweredOverlay() {
    return Positioned.fill(
      child: Container(
        decoration: BoxDecoration(
          color: Colors.black.withValues(alpha: 0.55),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Center(
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 18),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(16),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: 0.2),
                  blurRadius: 12,
                ),
              ],
            ),
            child: const Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  Icons.check_circle_rounded,
                  color: KahootColors.answerGreen,
                  size: 48,
                ),
                SizedBox(height: 8),
                Text(
                  'Answered!',
                  style: TextStyle(
                    fontSize: 22,
                    fontWeight: FontWeight.w900,
                    color: KahootColors.textDark,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  // ── build ────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<GameProvider>();
    final question = provider.currentQuestion;
    final text = question['text'] as String? ?? '';
    final imageUrl = question['imageUrl'] as String? ?? '';
    final options = (question['options'] as List?)?.cast<String>() ?? [];
    final questionIndex = (question['questionIndex'] ?? 0) as num;

    return Scaffold(
      backgroundColor: KahootColors.questionHeader,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Dark header: question number + countdown
            _buildHeader(questionIndex.toInt()),
            // Animated timer bar
            _buildTimerBar(),
            // Question text card
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
              child: _buildQuestionCard(text, imageUrl),
            ),
            const Spacer(),
            // 2×2 answer grid with optional "Answered!" overlay
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
              child: Stack(
                children: [
                  Column(
                    children: [
                      Row(
                        children: [
                          Expanded(child: _buildAnswerButton(0, options)),
                          const SizedBox(width: 10),
                          Expanded(child: _buildAnswerButton(1, options)),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(child: _buildAnswerButton(2, options)),
                          const SizedBox(width: 10),
                          Expanded(child: _buildAnswerButton(3, options)),
                        ],
                      ),
                    ],
                  ),
                  if (_answered) _buildAnsweredOverlay(),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
