// Requires the backend running on port 3001 and the Vite dev server on 5173.
import { test, expect } from './fixtures.js'

test('full game: host starts, player answers, leaderboard shown', async ({
  browser,
  request,
  createQuiz,
}) => {
  // ── 1. Create a quiz with one question via REST ───────────────────────────
  const quiz = await createQuiz({ title: 'Full-Flow E2E Quiz' })

  await request.post(`/api/quizzes/${quiz.id}/questions`, {
    data: {
      text: 'What is 1+1?',
      timeLimit: 20,
      options: [
        { text: '2', isCorrect: true },
        { text: '3', isCorrect: false },
        { text: '4', isCorrect: false },
        { text: '5', isCorrect: false },
      ],
    },
  })

  // ── 2. Open host browser — HostGame.jsx creates the game on mount ─────────
  const hostCtx = await browser.newContext()
  const hostPage = await hostCtx.newPage()
  await hostPage.goto(`/host/${quiz.id}`)
  await expect(hostPage.getByText('Game Lobby')).toBeVisible({ timeout: 10000 })

  const pinEl = hostPage.locator('p').filter({ hasText: /^\d{6}$/ }).first()
  const gamePin = (await pinEl.textContent({ timeout: 5000 })).trim()
  expect(gamePin).toMatch(/^\d{6}$/)

  // ── 3. Player joins ───────────────────────────────────────────────────────
  const playerCtx = await browser.newContext()
  const playerPage = await playerCtx.newPage()
  await playerPage.goto(`/play?pin=${gamePin}`)
  await playerPage.locator('input[placeholder="Enter your name"]').fill('E2EPlayer')
  await playerPage.getByRole('button', { name: /Join Game/i }).click()
  await expect(playerPage).toHaveURL(/\/play\/game/, { timeout: 6000 })
  await expect(playerPage.getByText('Waiting for the host to start the game')).toBeVisible({ timeout: 5000 })

  // ── 4. Wait for host lobby to show the joined player ─────────────────────
  await expect(hostPage.getByText('Players joined: 1')).toBeVisible({ timeout: 10000 })

  // ── 5. Host starts the game ───────────────────────────────────────────────
  await hostPage.getByRole('button', { name: /Start Game/i }).click()

  // ── 6. Both contexts show the question ───────────────────────────────────
  await expect(hostPage.getByText('What is 1+1?')).toBeVisible({ timeout: 10000 })
  await expect(playerPage.getByText('What is 1+1?')).toBeVisible({ timeout: 10000 })

  // ── 7. Player answers the first option (correct answer '2') ──────────────
  await playerPage.locator('button').nth(0).click()

  // ── 8. Player sees result card ────────────────────────────────────────────
  await expect(playerPage.getByText(/Correct!/i)).toBeVisible({ timeout: 8000 })

  // ── 9. Host advances using the two-step flow ─────────────────────────────
  await hostPage.getByRole('button', { name: /Show Scores/i }).click()
  await expect(hostPage.getByRole('button', { name: /End Game/i })).toBeVisible({ timeout: 8000 })
  await hostPage.getByRole('button', { name: /End Game/i }).click()

  // ── 10. Final leaderboard shown on both sides ────────────────────────────
  await expect(hostPage.getByText(/Final Results/i)).toBeVisible({ timeout: 10000 })
  await expect(playerPage.getByText(/Game Over/i)).toBeVisible({ timeout: 10000 })
  await expect(hostPage.getByText('E2EPlayer')).toBeVisible({ timeout: 5000 })

  await hostCtx.close()
  await playerCtx.close()
})
