// Requires the backend to be running on port 3001.
// Start it with: cd backend && node src/index.js
import { test, expect } from '@playwright/test'

test('join a game via PIN', async ({ page, request }) => {
  // Create quiz and question via API
  const quizRes = await request.post('/api/quizzes', {
    data: { title: 'E2E Join Test Quiz', description: '' },
  })
  expect(quizRes.ok()).toBeTruthy()
  const quiz = await quizRes.json()

  const qRes = await request.post(`/api/quizzes/${quiz.id}/questions`, {
    data: {
      text: 'Test question?',
      timeLimit: 20,
      options: [
        { text: 'Yes', isCorrect: true },
        { text: 'No', isCorrect: false },
        { text: 'Maybe', isCorrect: false },
        { text: 'Never', isCorrect: false },
      ],
    },
  })
  expect(qRes.ok()).toBeTruthy()

  // Create a game session via API to get a PIN
  const gameRes = await request.post('/api/games', {
    data: { quizId: quiz.id },
  })
  expect(gameRes.ok()).toBeTruthy()
  const game = await gameRes.json()
  const gamePin = game.gamePin

  // Navigate to the join page with the PIN pre-filled via query param
  await page.goto(`/play?pin=${gamePin}`)

  // Verify the PIN input shows the value from the query param
  await expect(page.locator('input[placeholder="e.g. 123456"]')).toHaveValue(String(gamePin))

  // Enter a player name
  await page.locator('input[placeholder="Enter your name"]').fill('TestPlayer')

  // Click Join — JoinPage emits player_join via socket and navigates to /play/game
  await page.getByRole('button', { name: /Join Game/i }).click()

  // Wait for navigation to the player game page (3 s socket fallback at most)
  await expect(page).toHaveURL(/\/play\/game/, { timeout: 6000 })

  // Verify the waiting screen is shown
  await expect(
    page.getByText('Waiting for the host to start the game'),
  ).toBeVisible({ timeout: 5000 })
})
