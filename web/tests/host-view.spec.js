// Requires the backend running on port 3001 and the Vite dev server on 5173.
import { test, expect } from '@playwright/test'

/** Create a quiz with one question and start a game, returning { gamePin, quizId }. */
async function createAndStartGame(browser, request, { playerName = 'HostViewPlayer' } = {}) {
  const quizRes = await request.post('/api/quizzes', { data: { title: 'Host View Quiz' } })
  const quiz = await quizRes.json()

  await request.post(`/api/quizzes/${quiz.id}/questions`, {
    data: {
      text: 'Host view test question',
      timeLimit: 20,
      options: [
        { text: 'Correct Option', isCorrect: true },
        { text: 'Wrong A', isCorrect: false },
        { text: 'Wrong B', isCorrect: false },
        { text: 'Wrong C', isCorrect: false },
      ],
    },
  })

  const hostCtx = await browser.newContext()
  const hostPage = await hostCtx.newPage()
  await hostPage.goto(`/host/${quiz.id}`)
  await expect(hostPage.getByText('Game Lobby')).toBeVisible({ timeout: 10000 })

  const pinEl = hostPage.locator('p').filter({ hasText: /^\d{6}$/ }).first()
  const gamePin = (await pinEl.textContent({ timeout: 5000 })).trim()

  const playerCtx = await browser.newContext()
  const playerPage = await playerCtx.newPage()
  await playerPage.goto(`/play?pin=${gamePin}`)
  await playerPage.locator('input[placeholder="Enter your name"]').fill(playerName)
  await playerPage.getByRole('button', { name: /Join Game/i }).click()
  await expect(playerPage).toHaveURL(/\/play\/game/, { timeout: 6000 })

  await expect(hostPage.getByText('Players joined: 1')).toBeVisible({ timeout: 10000 })
  await hostPage.getByRole('button', { name: /Start Game/i }).click()

  return { hostPage, hostCtx, playerPage, playerCtx, gamePin, quizId: quiz.id }
}

test('host view shows question text after game starts', async ({ browser, request }) => {
  const { hostPage, hostCtx, playerCtx } = await createAndStartGame(browser, request)

  await expect(hostPage.getByText('Host view test question')).toBeVisible({ timeout: 10000 })

  await hostCtx.close()
  await playerCtx.close()
})

test('host view shows correct answer highlighted (tick / border)', async ({
  browser,
  request,
}) => {
  const { hostPage, hostCtx, playerCtx } = await createAndStartGame(browser, request)

  await expect(hostPage.getByText('Host view test question')).toBeVisible({ timeout: 10000 })

  // The correct option should have a checkmark (✓) rendered by HostGame.jsx
  // when correctIndex is included in the question event (fixed in this PR)
  await expect(hostPage.getByText('✓')).toBeVisible({ timeout: 5000 })

  await hostCtx.close()
  await playerCtx.close()
})

test('host view shows answer count incrementing as players answer', async ({
  browser,
  request,
}) => {
  const { hostPage, hostCtx, playerPage, playerCtx } = await createAndStartGame(browser, request)

  await expect(hostPage.getByText('Host view test question')).toBeVisible({ timeout: 10000 })

  // Initial count is 0
  await expect(hostPage.getByText(/Answers:\s*0/i)).toBeVisible({ timeout: 5000 })

  // Player submits an answer
  await playerPage.locator('button').nth(0).click()

  // Count should increment to 1
  await expect(hostPage.getByText(/Answers:\s*1/i)).toBeVisible({ timeout: 8000 })

  await hostCtx.close()
  await playerCtx.close()
})

test('host sees leaderboard between questions when clicked', async ({
  browser,
  request,
}) => {
  const { hostPage, hostCtx, playerPage, playerCtx } = await createAndStartGame(browser, request)

  await expect(hostPage.getByText('Host view test question')).toBeVisible({ timeout: 10000 })

  // Player answers so points are recorded
  await playerPage.locator('button').nth(0).click()
  await expect(playerPage.getByText('Answer submitted!')).toBeVisible({ timeout: 5000 })

  // Host clicks "Show Leaderboard"
  await hostPage.getByRole('button', { name: /Show Leaderboard/i }).click()

  await expect(hostPage.getByText(/Leaderboard/i)).toBeVisible({ timeout: 8000 })
  await expect(hostPage.getByText('HostViewPlayer')).toBeVisible({ timeout: 5000 })

  await hostCtx.close()
  await playerCtx.close()
})
