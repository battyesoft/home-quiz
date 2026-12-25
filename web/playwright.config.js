import { defineConfig } from '@playwright/test'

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
})
