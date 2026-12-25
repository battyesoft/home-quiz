import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.json' },
    }),
  ],
  test: {
    coverage: {
      provider: 'istanbul', // the Workers runtime does not support v8 coverage
      reporter: ['text-summary', 'lcov'],
      include: ['src/**/*.ts'], // list untested files too
      exclude: ['src/**/*.test.ts'],
    },
  },
});
