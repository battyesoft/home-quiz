import 'package:flutter_test/flutter_test.dart';
import 'package:home_quiz/utils/scoring.dart';

void main() {
  group('calcScore', () {
    test('correct answer with full time remaining scores 1000', () {
      expect(
        calcScore(correct: true, elapsed: 0, timeLimit: 20),
        equals(1000),
      );
    });

    test('correct answer at half time scores approximately 500', () {
      final score = calcScore(correct: true, elapsed: 10, timeLimit: 20);
      expect(score, equals(500));
    });

    test('correct answer with one second left scores floor(1000 * 1/20) = 50', () {
      expect(
        calcScore(correct: true, elapsed: 19, timeLimit: 20),
        equals(50),
      );
    });

    test('wrong answer always scores 0', () {
      expect(
        calcScore(correct: false, elapsed: 0, timeLimit: 20),
        equals(0),
      );
      expect(
        calcScore(correct: false, elapsed: 5, timeLimit: 20),
        equals(0),
      );
    });

    test('time expired scores 0 even when correct', () {
      expect(
        calcScore(correct: true, elapsed: 20, timeLimit: 20),
        equals(0),
      );
      // Over time
      expect(
        calcScore(correct: true, elapsed: 25, timeLimit: 20),
        equals(0),
      );
    });

    test('zero timeLimit returns 0 to avoid division by zero', () {
      expect(
        calcScore(correct: true, elapsed: 0, timeLimit: 0),
        equals(0),
      );
    });
  });
}
