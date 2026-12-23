// Requires the backend running on port 3001 and the Vite dev server on 5173.
import { test, expect } from './fixtures.js'

/** Create a quiz with one question and start a game. */
async function createAndStartGame(browser, request, createQuiz, { playerName = 'HostViewPlayer', timeLimit = 20 } = {}) {
  const quiz = await createQuiz({ title: 'Host View Quiz' })

  await request.post(`/api/quizzes/${quiz.id}/questions`, {
    data: {
      text: 'Host view test question',
      timeLimit,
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

test('host view shows question text after game starts', async ({ browser, request, createQuiz }) => {
  const { hostPage, hostCtx, playerCtx } = await createAndStartGame(browser, request, createQuiz)
  await expect(hostPage.getByText('Host view test question')).toBeVisible({ timeout: 10000 })
  await hostCtx.close()
  await playerCtx.close()
})

test('host view shows correct answer highlighted after timer ends', async ({ browser, request, createQuiz }) => {
  // Use a 1-second time limit so the timer expires quickly and the answer is revealed
  const { hostPage, hostCtx, playerCtx } = await createAndStartGame(browser, request, createQuiz, { timeLimit: 1 })
  await expect(hostPage.getByText('Host view test question')).toBeVisible({ timeout: 10000 })
  // Tick should NOT be visible while the timer is running
  await expect(hostPage.getByText('✓')).not.toBeVisible({ timeout: 500 })
  // After the 1s timer expires, the correct answer is revealed
  await expect(hostPage.getByText('✓')).toBeVisible({ timeout: 8000 })
  await hostCtx.close()
  await playerCtx.close()
})

test('host view shows answer count incrementing as players answer', async ({ browser, request, createQuiz }) => {
  const { hostPage, hostCtx, playerPage, playerCtx } = await createAndStartGame(browser, request, createQuiz)
  await expect(hostPage.getByText('Host view test question')).toBeVisible({ timeout: 10000 })
  await expect(hostPage.getByText(/0\s*\/\s*1\s*answered/i).first()).toBeVisible({ timeout: 5000 })
  // Wait for the question to reach the player via polling transport before clicking
  await expect(playerPage.locator('button').first()).toBeVisible({ timeout: 15000 })
  await playerPage.locator('button').nth(0).click()
  await expect(hostPage.getByText(/1\s*\/\s*1\s*answered/i).first()).toBeVisible({ timeout: 8000 })
  await hostCtx.close()
  await playerCtx.close()
})

test('host sees leaderboard between questions when clicked', async ({ browser, request, createQuiz }) => {
  const { hostPage, hostCtx, playerPage, playerCtx } = await createAndStartGame(browser, request, createQuiz)
  await expect(hostPage.getByText('Host view test question')).toBeVisible({ timeout: 10000 })
  // Wait for the question to reach the player via polling transport before clicking
  await expect(playerPage.locator('button').first()).toBeVisible({ timeout: 15000 })
  await playerPage.locator('button').nth(0).click()
  await expect(playerPage.getByText('Answer submitted!')).toBeVisible({ timeout: 5000 })
  await hostPage.getByRole('button', { name: /Next/i }).click()
  await expect(hostPage.getByRole('heading', { name: /Scores/i })).toBeVisible({ timeout: 8000 })
  // Player name appears in leaderboard rankings — use first() since it also appears in the connection status panel
  await expect(hostPage.getByText('HostViewPlayer').first()).toBeVisible({ timeout: 5000 })
  await hostCtx.close()
  await playerCtx.close()
})

test('preview players appear on leaderboard when game starts with zero real players', async ({ page, request, createQuiz }) => {
  const quiz = await createQuiz({ title: 'Preview Players Test' })
  await request.post(`/api/quizzes/${quiz.id}/questions`, {
    data: {
      text: 'Preview question',
      timeLimit: 3,
      options: [
        { text: 'A', isCorrect: true },
        { text: 'B', isCorrect: false },
        { text: 'C', isCorrect: false },
        { text: 'D', isCorrect: false },
      ],
    },
  })

  await page.goto(`/host/${quiz.id}`)
  await expect(page.getByText('Game Lobby')).toBeVisible({ timeout: 10000 })
  // Start with zero players — preview players should be injected
  await page.getByText('Start Game').click()

  // Wait for question screen
  await expect(page.getByText('Preview question')).toBeVisible({ timeout: 10000 })

  // The player answer sidebar should list the 5 preview players
  await expect(page.getByText('Alice')).toBeVisible({ timeout: 5000 })
  await expect(page.getByText('Bob')).toBeVisible({ timeout: 3000 })

  // Advance to scores
  await page.getByText('Next').click()
  await expect(page.getByRole('heading', { name: /Scores/i })).toBeVisible({ timeout: 8000 })

  // All 5 preview players should appear on the leaderboard
  for (const name of ['Alice', 'Bob', 'Carol', 'Dave', 'Eve']) {
    await expect(page.getByText(name)).toBeVisible({ timeout: 5000 })
  }
})

test('question progress panel: marks current and completed questions', async ({ page, request, createQuiz }) => {
  const quiz = await createQuiz({ title: 'Progress Panel Test' })
  // Add 2 questions
  for (const text of ['Progress Q1', 'Progress Q2']) {
    await request.post(`/api/quizzes/${quiz.id}/questions`, {
      data: {
        text,
        timeLimit: 3,
        options: [
          { text: 'A', isCorrect: true },
          { text: 'B', isCorrect: false },
          { text: 'C', isCorrect: false },
          { text: 'D', isCorrect: false },
        ],
      },
    })
  }

  await page.goto(`/host/${quiz.id}`)
  await expect(page.getByText('Game Lobby')).toBeVisible({ timeout: 10000 })
  await page.getByText('Start Game').click()

  // Q1 should be marked as current (▶) in the left panel
  await expect(page.getByText('Progress Q1')).toBeVisible({ timeout: 10000 })
  const leftPanel = page.locator('.hg-question-sidebar')
  await expect(leftPanel).toBeVisible({ timeout: 5000 })
  await expect(leftPanel.getByText('▶').first()).toBeVisible({ timeout: 3000 })

  // Advance to scores then to Q2
  await page.getByText('Next').click()
  await expect(page.getByRole('heading', { name: /Scores/i })).toBeVisible({ timeout: 8000 })
  await page.getByText('Next').click()

  // Q1 should now show ✅ and Q2 should be current
  await expect(page.getByText('Progress Q2')).toBeVisible({ timeout: 10000 })
  await expect(leftPanel.getByText('✅').first()).toBeVisible({ timeout: 3000 })
})
