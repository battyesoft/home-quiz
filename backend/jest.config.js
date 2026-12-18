'use strict';

module.exports = {
  testEnvironment: 'node',
  testTimeout: 30000,
  setupFilesAfterEnv: [],
  testMatch: ['**/tests/**/*.test.js'],
  // uuid@14 is ESM-only; redirect to a CJS shim backed by crypto.randomUUID()
  moduleNameMapper: {
    '^uuid$': '<rootDir>/tests/__mocks__/uuid.js',
  },
  collectCoverage: true,
  collectCoverageFrom: ['src/**/*.js'],
  coverageThreshold: {
    global: {
      lines: 60,
      functions: 60,
      branches: 50,
    },
  },
  coverageReporters: ['text', 'lcov'],
};
