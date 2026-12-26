import { defineConfig, devices } from '@playwright/test'

const stagingUrl = process.env.PLAYWRIGHT_BASE_URL

export default defineConfig({
  testDir: './tests',
  timeout: 60000,
  use: {
    baseURL: stagingUrl ?? 'http://localhost:5173',
    headless: true,
  },
  // Only start the local dev server when not running against a real deployment
  webServer: stagingUrl ? undefined : {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 30000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // Phone-sized viewport for player journeys.
      // All tests in tests/player-*.spec.js and tests/join-*.spec.js run here.
      name: 'mobile-chrome',
      use: {
        ...devices['Pixel 5'],
        // Keep headless in CI
      },
      testMatch: ['**/player-*.spec.js', '**/join-*.spec.js'],
    },
  ],
})
