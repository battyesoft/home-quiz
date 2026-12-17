// Requires the backend to be running on port 3001.
// Start it with: cd backend && node src/index.js
import { test, expect } from '@playwright/test'

test('host a game - shows QR and PIN', async ({ page, request }) => {
  // Create a quiz with one question via the API
  const quizRes = await request.post('/api/quizzes', {
    data: { title: 'E2E Host Test Quiz', description: '' },
  })
  expect(quizRes.ok()).toBeTruthy()
  const quiz = await quizRes.json()

  const qRes = await request.post(`/api/quizzes/${quiz.id}/questions`, {
    data: {
      text: 'What colour is the sky?',
      timeLimit: 20,
      options: [
        { text: 'Blue', isCorrect: true },
        { text: 'Green', isCorrect: false },
        { text: 'Red', isCorrect: false },
        { text: 'Yellow', isCorrect: false },
      ],
    },
  })
  expect(qRes.ok()).toBeTruthy()

  // Navigate to the host page — HostGame.jsx creates a game on mount via POST /api/games
  await page.goto(`/host/${quiz.id}`)

  // Wait for the game lobby to load
  await expect(page.getByText('Game Lobby')).toBeVisible({ timeout: 10000 })

  // Verify the "Game PIN" label is shown
  await expect(page.getByText('Game PIN')).toBeVisible()

  // Verify the PIN is a string of digits
  const pinEl = page.locator('p').filter({ hasText: /^\d+$/ }).first()
  const pinText = await pinEl.textContent({ timeout: 5000 })
  expect(pinText?.trim()).toMatch(/^\d+$/)

  // Verify the QR code SVG is rendered
  await expect(page.locator('svg').first()).toBeVisible()
})
