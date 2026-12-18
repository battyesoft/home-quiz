'use strict';

// ── Unit tests — no server or database required ────────────────────────────

describe('PIN generation', () => {
  // Extract the same logic used in routes/games.js
  function generatePin() {
    return String(Math.floor(100000 + Math.random() * 900000));
  }

  test('PIN is exactly 6 digits', () => {
    for (let i = 0; i < 50; i++) {
      const pin = generatePin();
      expect(pin).toMatch(/^\d{6}$/);
    }
  });

  test('PIN is in range 100000–999999', () => {
    for (let i = 0; i < 50; i++) {
      const pin = Number(generatePin());
      expect(pin).toBeGreaterThanOrEqual(100000);
      expect(pin).toBeLessThanOrEqual(999999);
    }
  });
});

describe('Speed scoring formula', () => {
  // Mirror of the formula in socket/gameEvents.js:
  //   points = isCorrect ? Math.max(0, Math.floor(1000 * (timeRemaining / timeLimit))) : 0
  function calcPoints(isCorrect, elapsed, timeLimit) {
    const timeRemaining = Math.max(0, timeLimit - elapsed);
    return isCorrect ? Math.max(0, Math.floor(1000 * (timeRemaining / timeLimit))) : 0;
  }

  test('correct answer answered immediately scores 1000', () => {
    expect(calcPoints(true, 0, 20)).toBe(1000);
  });

  test('correct answer at exactly half time scores 500', () => {
    expect(calcPoints(true, 10, 20)).toBe(500);
  });

  test('correct answer with 1 second left scores floor(1000 * 1/20) = 50', () => {
    expect(calcPoints(true, 19, 20)).toBe(50);
  });

  test('wrong answer always scores 0', () => {
    expect(calcPoints(false, 0, 20)).toBe(0);
    expect(calcPoints(false, 5, 20)).toBe(0);
    expect(calcPoints(false, 20, 20)).toBe(0);
  });

  test('correct answer when time is exactly up scores 0', () => {
    expect(calcPoints(true, 20, 20)).toBe(0);
  });

  test('correct answer when time is over (late submit) scores 0', () => {
    expect(calcPoints(true, 25, 20)).toBe(0);
  });

  test('score is never negative', () => {
    for (const elapsed of [0, 10, 19, 20, 30]) {
      expect(calcPoints(true, elapsed, 20)).toBeGreaterThanOrEqual(0);
      expect(calcPoints(false, elapsed, 20)).toBeGreaterThanOrEqual(0);
    }
  });
});
