// Requires the backend to be running on port 8787.
import { test, expect } from './fixtures.js'

test('join a game via PIN', async ({ page, request, createQuiz }) => {
  const quiz = await createQuiz({ title: 'E2E Join Test Quiz' })

  await request.post(`/api/quizzes/${quiz.id}/questions`, {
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

  const gameRes = await request.post('/api/games', { data: { quizId: quiz.id } })
  expect(gameRes.ok()).toBeTruthy()
  const game = await gameRes.json()

  await page.goto(`/play?pin=${game.gamePin}`)
  await expect(page.locator('input[placeholder="e.g. 123456"]')).toHaveValue(String(game.gamePin))

  await page.locator('input[placeholder="Enter your name"]').fill('TestPlayer')
  await page.getByRole('button', { name: /Join Game/i }).click()

  await expect(page).toHaveURL(/\/play\/game/, { timeout: 6000 })
  await expect(page.getByText('Waiting for the host to start the game')).toBeVisible({ timeout: 5000 })
})
