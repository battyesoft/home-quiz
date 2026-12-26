/**
 * Player-side score, leaderboard and progressive-reveal tests.
 *
 * Safe to run against a deployed staging site:
 *   - Every quiz and game created here is cleaned up in teardown.
 *   - No reliance on an empty database.
 */
import { test, expect } from './fixtures.js'

// ─── Helpers ────────────────────────────────────────────────────────────────

/**
 * Create a quiz with one question, start a game, and have one player join.
 * Returns { hostPage, hostCtx, playerPage, playerCtx, gamePin, quizId }.
 */
async function setupGame(browser, request, createQuiz, createQuestion, questionOverrides = {}) {
  const quiz = await createQuiz({ title: 'Player Score Test Quiz' })
  await createQuestion(quiz.id, {
    text: 'What is 2 + 2?',
    timeLimit: 20,
    options: [
      { text: '4', isCorrect: true },
      { text: '3', isCorrect: false },
      { text: '5', isCorrect: false },
      { text: '6', isCorrect: false },
    ],
    ...questionOverrides,
  })

  const hostCtx  = await browser.newContext()
  const hostPage = await hostCtx.newPage()
  await hostPage.goto(`/host/${quiz.id}`)
  await expect(hostPage.getByText('Game Lobby')).toBeVisible({ timeout: 10000 })

  const pinEl  = hostPage.locator('p').filter({ hasText: /^\d{6}$/ }).first()
  const gamePin = (await pinEl.textContent({ timeout: 5000 })).trim()

  const playerCtx  = await browser.newContext()
  const playerPage = await playerCtx.newPage()
  const playerErrors = []
  playerPage.on('pageerror', err => playerErrors.push(err))

  await playerPage.goto(`/play?pin=${gamePin}`)
  await playerPage.locator('input[placeholder="Enter your name"]').fill('ScorePlayer')
  await playerPage.getByRole('button', { name: /Join Game/i }).click()
  await expect(playerPage).toHaveURL(/\/play\/game/, { timeout: 6000 })

  await expect(hostPage.getByText('Players joined: 1')).toBeVisible({ timeout: 10000 })
  await hostPage.getByRole('button', { name: /Start Game/i }).click()
  await expect(hostPage.getByText('What is 2 + 2?')).toBeVisible({ timeout: 10000 })

  return { hostPage, hostCtx, playerPage, playerCtx, gamePin, quizId: quiz.id, playerErrors }
}

// ─── Tests ───────────────────────────────────────────────────────────────────

test('player sees points earned and running total on result screen', async ({
  browser,
  request,
  createQuiz,
  createQuestion,
}) => {
  const { hostPage, hostCtx, playerPage, playerCtx, playerErrors } =
    await setupGame(browser, request, createQuiz, createQuestion)

  // Wait for the question to reach the player
  await expect(playerPage.locator('button').first()).toBeVisible({ timeout: 15000 })

  // Answer correctly (option 0 = '4', the correct answer)
  await playerPage.locator('button').nth(0).click()

  // Result screen: shows "Correct!", points earned, and running total
  await expect(playerPage.getByText(/Correct!/i)).toBeVisible({ timeout: 8000 })
  await expect(playerPage.locator('text=/\\+\\d+ pts/i').first()).toBeVisible({ timeout: 5000 })
  await expect(playerPage.locator('text=/Total:/i').first()).toBeVisible({ timeout: 5000 })

  // The points label must contain a non-zero number
  const ptsText = await playerPage.locator('text=/\\+\\d+ pts/i').first().textContent()
  const pts = parseInt(ptsText.replace(/\D/g, ''), 10)
  expect(pts).toBeGreaterThan(0)

  // Total must also be a non-zero number
  const totalText = await playerPage.locator('text=/Total:/i').first().textContent()
  const total = parseInt(totalText.replace(/\D/g, ''), 10)
  expect(total).toBeGreaterThan(0)

  if (playerErrors.length) throw new Error(`Uncaught player page error: ${playerErrors[0].message}`)

  await hostCtx.close()
  await playerCtx.close()
})

test('leaderboard shows two players in score order after answering', async ({
  browser,
  request,
  createQuiz,
  createQuestion,
}) => {
  const quiz = await createQuiz({ title: 'Leaderboard Order Quiz' })
  await createQuestion(quiz.id, {
    text: 'Leaderboard order question?',
    timeLimit: 20,
    options: [
      { text: 'Right', isCorrect: true },
      { text: 'Wrong A', isCorrect: false },
      { text: 'Wrong B', isCorrect: false },
      { text: 'Wrong C', isCorrect: false },
    ],
  })

  // Open host
  const hostCtx  = await browser.newContext()
  const hostPage = await hostCtx.newPage()
  await hostPage.goto(`/host/${quiz.id}`)
  await expect(hostPage.getByText('Game Lobby')).toBeVisible({ timeout: 10000 })

  const pinEl  = hostPage.locator('p').filter({ hasText: /^\d{6}$/ }).first()
  const gamePin = (await pinEl.textContent({ timeout: 5000 })).trim()

  // Player 1 joins
  const p1Ctx  = await browser.newContext()
  const p1Page = await p1Ctx.newPage()
  await p1Page.goto(`/play?pin=${gamePin}`)
  await p1Page.locator('input[placeholder="Enter your name"]').fill('Alice')
  await p1Page.getByRole('button', { name: /Join Game/i }).click()
  await expect(p1Page).toHaveURL(/\/play\/game/, { timeout: 6000 })

  // Player 2 joins
  const p2Ctx  = await browser.newContext()
  const p2Page = await p2Ctx.newPage()
  await p2Page.goto(`/play?pin=${gamePin}`)
  await p2Page.locator('input[placeholder="Enter your name"]').fill('Bob')
  await p2Page.getByRole('button', { name: /Join Game/i }).click()
  await expect(p2Page).toHaveURL(/\/play\/game/, { timeout: 6000 })

  await expect(hostPage.getByText('Players joined: 2')).toBeVisible({ timeout: 10000 })
  await hostPage.getByRole('button', { name: /Start Game/i }).click()
  await expect(hostPage.getByText('Leaderboard order question?')).toBeVisible({ timeout: 10000 })

  // Alice answers correctly first → higher score (more time-bonus)
  await expect(p1Page.locator('button').first()).toBeVisible({ timeout: 15000 })
  await p1Page.locator('button').nth(0).click()   // correct

  // Brief delay so their answers land at different times (guaranteeing different points)
  await p1Page.waitForTimeout(500)

  // Bob answers correctly second → lower time-bonus
  await expect(p2Page.locator('button').first()).toBeVisible({ timeout: 15000 })
  await p2Page.locator('button').nth(0).click()   // correct

  // Host advances to scores
  await hostPage.getByRole('button', { name: /Next/i }).click()
  await expect(hostPage.getByRole('heading', { name: /Scores/i })).toBeVisible({ timeout: 8000 })

  // The player leaderboard section on the host screen lists players in score order.
  // We check the leaderboard on the player screens where we know we are showing both names.
  // Both players should see the leaderboard and Alice should be above Bob.
  await expect(p1Page.getByText('📊 Leaderboard')).toBeVisible({ timeout: 10000 })

  // Get the leaderboard entries in DOM order
  const entryTexts = await p1Page.locator('.card div[style*="display: flex"]').evaluateAll(
    els => els.map(el => el.textContent)
  )
  const aliceIdx = entryTexts.findIndex(t => t?.includes('Alice'))
  const bobIdx   = entryTexts.findIndex(t => t?.includes('Bob'))
  expect(aliceIdx).toBeGreaterThanOrEqual(0)
  expect(bobIdx).toBeGreaterThanOrEqual(0)
  // Alice answered first → more points → ranked above Bob
  expect(aliceIdx).toBeLessThan(bobIdx)

  await hostCtx.close()
  await p1Ctx.close()
  await p2Ctx.close()
})

test('progressive-reveal image question renders for a player without a page error', async ({
  browser,
  request,
  createQuiz,
  createQuestion,
}) => {
  const quiz = await createQuiz({ title: 'Progressive Reveal Quiz' })
  // Use a data-URI image so the test does not depend on external image hosting
  const imageUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  await createQuestion(quiz.id, {
    text: 'Progressive reveal image question',
    timeLimit: 20,
    imageUrl,
    progressiveReveal: true,
    options: [
      { text: 'A', isCorrect: true },
      { text: 'B', isCorrect: false },
      { text: 'C', isCorrect: false },
      { text: 'D', isCorrect: false },
    ],
  })

  const hostCtx  = await browser.newContext()
  const hostPage = await hostCtx.newPage()
  await hostPage.goto(`/host/${quiz.id}`)
  await expect(hostPage.getByText('Game Lobby')).toBeVisible({ timeout: 10000 })

  const pinEl  = hostPage.locator('p').filter({ hasText: /^\d{6}$/ }).first()
  const gamePin = (await pinEl.textContent({ timeout: 5000 })).trim()

  const playerCtx  = await browser.newContext()
  const playerPage = await playerCtx.newPage()
  const playerErrors = []
  playerPage.on('pageerror', err => playerErrors.push(err))

  await playerPage.goto(`/play?pin=${gamePin}`)
  await playerPage.locator('input[placeholder="Enter your name"]').fill('RevealPlayer')
  await playerPage.getByRole('button', { name: /Join Game/i }).click()
  await expect(playerPage).toHaveURL(/\/play\/game/, { timeout: 6000 })

  await expect(hostPage.getByText('Players joined: 1')).toBeVisible({ timeout: 10000 })
  await hostPage.getByRole('button', { name: /Start Game/i }).click()

  // Player should see the question text and an image (not a crash)
  await expect(playerPage.getByText('Progressive reveal image question')).toBeVisible({ timeout: 10000 })

  // The image element must be present and the page must not have errored
  await expect(playerPage.locator('img').first()).toBeVisible({ timeout: 5000 })

  // Let the reveal run for a moment
  await playerPage.waitForTimeout(1500)

  if (playerErrors.length) {
    throw new Error(`Uncaught player page error during progressive reveal: ${playerErrors[0].message}`)
  }

  await hostCtx.close()
  await playerCtx.close()
})
