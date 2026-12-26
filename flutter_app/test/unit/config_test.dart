import 'package:flutter_test/flutter_test.dart';
import 'package:home_quiz/config.dart';

void main() {
  test('only the prod flavor talks to the production server', () {
    expect(serverUrlForFlavor('prod'), 'https://home-quiz.battyesoft.workers.dev');
    for (final flavor in ['staging', null, '']) {
      expect(serverUrlForFlavor(flavor), contains('home-quiz-staging'));
    }
  });
}
