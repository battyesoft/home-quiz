import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../theme/kahoot_theme.dart';

/// Light-blue gradient background with gently floating white bubble circles.
/// Respects [MediaQuery.disableAnimations] for reduced-motion accessibility.
class BubbleBackground extends StatefulWidget {
  final Widget child;

  const BubbleBackground({super.key, required this.child});

  @override
  State<BubbleBackground> createState() => _BubbleBackgroundState();
}

class _BubbleBackgroundState extends State<BubbleBackground>
    with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 4),
    )..repeat();
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final reduced = MediaQuery.of(context).disableAnimations;
    return Stack(
      fit: StackFit.expand,
      children: [
        // Gradient base layer
        Container(
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: [KahootColors.bgGradientTop, KahootColors.bgGradientBottom],
            ),
          ),
        ),
        // Bubble layer (skipped if reduce-motion is on)
        if (!reduced)
          AnimatedBuilder(
            animation: _ctrl,
            builder: (_, _) => CustomPaint(
              painter: _BubblePainter(_ctrl.value),
            ),
          ),
        // Content
        widget.child,
      ],
    );
  }
}

// Deterministic bubble seeds: (xFraction, yFraction, radius, phaseOffset)
class _BubbleSeed {
  final double x, y, r, phase;
  const _BubbleSeed(this.x, this.y, this.r, this.phase);
}

const _kBubbles = <_BubbleSeed>[
  _BubbleSeed(0.10, 0.80, 60.0, 0.00),
  _BubbleSeed(0.28, 0.90, 42.0, 0.25),
  _BubbleSeed(0.55, 0.85, 75.0, 0.60),
  _BubbleSeed(0.78, 0.78, 50.0, 0.10),
  _BubbleSeed(0.45, 0.95, 32.0, 0.80),
  _BubbleSeed(0.15, 0.55, 22.0, 0.45),
  _BubbleSeed(0.88, 0.88, 44.0, 0.35),
  _BubbleSeed(0.65, 0.65, 28.0, 0.70),
];

class _BubblePainter extends CustomPainter {
  final double t;
  _BubblePainter(this.t);

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = Colors.white.withValues(alpha: 0.18)
      ..style = PaintingStyle.fill;

    for (final b in _kBubbles) {
      final p = (t + b.phase) % 1.0;
      final dy = math.sin(p * 2 * math.pi) * 12.0;
      canvas.drawCircle(
        Offset(b.x * size.width, b.y * size.height + dy),
        b.r,
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(_BubblePainter old) => old.t != t;
}
