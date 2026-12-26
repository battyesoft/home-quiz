// Requires the backend to be running on port 8787.
import { test, expect } from './fixtures.js'

test('join a game via PIN', async ({ browser, request, createQuiz }) => {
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

  // Open the host page — this initialises the Durable Object game state via
  // the host WebSocket (host_init), creating the game and generating a PIN.
  const hostCtx  = await browser.newContext()
  const hostPage = await hostCtx.newPage()
  await hostPage.goto(`/host/${quiz.id}`)
  await expect(hostPage.getByText('Game Lobby')).toBeVisible({ timeout: 10000 })

  const pinEl  = hostPage.locator('p').filter({ hasText: /^\d{6}$/ }).first()
  const gamePin = (await pinEl.textContent({ timeout: 5000 })).trim()

  // Player opens the join page with the PIN pre-filled
  const playerCtx  = await browser.newContext()
  const playerPage = await playerCtx.newPage()
  await playerPage.goto(`/play?pin=${gamePin}`)
  await expect(playerPage.locator('input[placeholder="e.g. 123456"]')).toHaveValue(gamePin)

  await playerPage.locator('input[placeholder="Enter your name"]').fill('TestPlayer')
  await playerPage.getByRole('button', { name: /Join Game/i }).click()

  await expect(playerPage).toHaveURL(/\/play\/game/, { timeout: 6000 })
  await expect(playerPage.getByText('Waiting for the host to start the game')).toBeVisible({ timeout: 5000 })

  await hostCtx.close()
  await playerCtx.close()
})
