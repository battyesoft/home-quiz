/// Speed-based scoring: a correct answer earns up to 1 000 points proportional
/// to how fast the player answered relative to [timeLimit].
/// A wrong answer, or an answer submitted after time is up, always scores 0.
int calcScore({
  required bool correct,
  required double elapsed,
  required double timeLimit,
}) {
  if (!correct || timeLimit <= 0) return 0;
  final remaining = (timeLimit - elapsed).clamp(0.0, timeLimit);
  return (1000 * remaining / timeLimit).floor();
}
