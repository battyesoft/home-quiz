'use strict';

module.exports = {
  testEnvironment: 'node',
  testTimeout: 30000,
  setupFilesAfterEnv: [],
  testMatch: ['**/tests/**/*.test.js'],
  // uuid@14 is ESM-only; redirect to a CJS shim backed by crypto.randomUUID()
  // which is available on Node 15.6+ and covers all uuid v4 usage in this project.
  moduleNameMapper: {
    '^uuid$': '<rootDir>/tests/__mocks__/uuid.js',
  },
};
