import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/game_provider.dart';
import 'answered_screen.dart';

class QuestionScreen extends StatefulWidget {
  const QuestionScreen({super.key});

  @override
  State<QuestionScreen> createState() => _QuestionScreenState();
}

class _QuestionScreenState extends State<QuestionScreen>
    with SingleTickerProviderStateMixin {
  late AnimationController _timerController;
  bool _answered = false;

  static const List<Color> _optionColors = [
    Color(0xFFE21B3C), // red
    Color(0xFF1368CE), // blue
    Color(0xFFD89E00), // yellow
    Color(0xFF26890C), // green
  ];

  static const List<IconData> _optionIcons = [
    Icons.change_history,
    Icons.diamond,
    Icons.circle,
    Icons.square,
  ];

  @override
  void initState() {
    super.initState();
    final provider = context.read<GameProvider>();
    final timeLimit = (provider.currentQuestion['timeLimit'] ?? 20) as num;
    _timerController = AnimationController(
      vsync: this,
      duration: Duration(seconds: timeLimit.toInt()),
    )..forward();
  }

  @override
  void dispose() {
    _timerController.dispose();
    super.dispose();
  }

  void _submitAnswer(int optionIndex) {
    if (_answered) return;
    setState(() => _answered = true);
    final provider = context.read<GameProvider>();
    final questionIndex = (provider.currentQuestion['questionIndex'] ?? 0) as num;
    provider.emitAnswer(questionIndex.toInt(), optionIndex);
    Navigator.pushReplacement(
      context,
      MaterialPageRoute(builder: (_) => const AnsweredScreen()),
    );
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<GameProvider>();
    final question = provider.currentQuestion;
    final text = question['text'] as String? ?? '';
    final imageUrl = question['imageUrl'] as String? ?? '';
    final options = (question['options'] as List?)?.cast<String>() ?? [];

    return Scaffold(
      backgroundColor: const Color(0xFF46178F),
      body: SafeArea(
        child: Column(
          children: [
            // Timer bar
            AnimatedBuilder(
              animation: _timerController,
              builder: (_, child) {
                return LinearProgressIndicator(
                  value: 1.0 - _timerController.value,
                  backgroundColor: Colors.white24,
                  valueColor: AlwaysStoppedAnimation<Color>(
                    _timerController.value < 0.3 ? Colors.red : Colors.greenAccent,
                  ),
                  minHeight: 8,
                );
              },
            ),
            // Question text
            Padding(
              padding: const EdgeInsets.all(20),
              child: Text(
                text,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.bold,
                  color: Colors.white,
                ),
              ),
            ),
            // Optional image
            if (imageUrl.isNotEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: Image.network(
                    imageUrl,
                    height: 150,
                    fit: BoxFit.cover,
                    errorBuilder: (_, err, stack) => const SizedBox.shrink(),
                  ),
                ),
              ),
            const Spacer(),
            // Answer options
            Padding(
              padding: const EdgeInsets.all(16),
              child: GridView.builder(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 2,
                  crossAxisSpacing: 12,
                  mainAxisSpacing: 12,
                  childAspectRatio: 2.2,
                ),
                itemCount: options.length,
                itemBuilder: (context, i) {
                  return ElevatedButton.icon(
                    onPressed: _answered ? null : () => _submitAnswer(i),
                    icon: Icon(_optionIcons[i % 4], color: Colors.white),
                    label: Text(
                      options[i],
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.bold,
                      ),
                      textAlign: TextAlign.center,
                    ),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: _optionColors[i % 4],
                      disabledBackgroundColor: _optionColors[i % 4].withValues(alpha: 0.5),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}
