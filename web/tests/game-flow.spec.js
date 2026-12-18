// Requires the backend to be running on port 3001.
import { test, expect } from './fixtures.js'

test('host a game - shows QR and PIN', async ({ page, request, createQuiz }) => {
  const quiz = await createQuiz({ title: 'E2E Host Test Quiz' })

  await request.post(`/api/quizzes/${quiz.id}/questions`, {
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

  await page.goto(`/host/${quiz.id}`)
  await expect(page.getByText('Game Lobby')).toBeVisible({ timeout: 10000 })
  await expect(page.getByText('Game PIN')).toBeVisible()

  const pinEl = page.locator('p').filter({ hasText: /^\d+$/ }).first()
  const pinText = await pinEl.textContent({ timeout: 5000 })
  expect(pinText?.trim()).toMatch(/^\d+$/)

  await expect(page.locator('svg').first()).toBeVisible()
})
