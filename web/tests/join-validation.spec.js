/**
 * Join-page validation tests: wrong PIN, missing name, avatar shown in waiting room.
 *
 * Safe for staging: no data is persisted unless a game is successfully joined.
 * Games created here are cleaned up via the createQuiz fixture.
 */
import { test, expect } from './fixtures.js'

test('wrong PIN shows an error and stays on the join page', async ({ page, createQuiz }) => {
  await page.goto('/play?pin=000000')

  // The PIN field should already be pre-filled from the query param
  await expect(page.locator('input[placeholder="e.g. 123456"]')).toHaveValue('000000')

  // Fill a name and try to join with a non-existent PIN
  await page.locator('input[placeholder="Enter your name"]').fill('TestPlayer')
  await page.getByRole('button', { name: /Join Game/i }).click()

  // The backend emits an error event; the error handler now cancels the 3s fallback.
  // The DO returns 'Game not found' for a PIN with no host-initialised game.
  await expect(page.getByText('Game not found')).toBeVisible({ timeout: 5000 })

  // Wait past the 3-second fallback window to verify it was truly cancelled.
  await page.waitForTimeout(3500)
  expect(page.url()).not.toMatch(/\/play\/game/)
})

test('submitting with an empty name shows an inline error', async ({ page }) => {
  await page.goto('/play')

  // Fill a valid-looking PIN but leave name blank
  await page.locator('input[placeholder="e.g. 123456"]').fill('123456')
  await page.getByRole('button', { name: /Join Game/i }).click()

  // An error should appear immediately (client-side validation)
  await expect(page.getByText('Enter your name')).toBeVisible({ timeout: 2000 })

  // Should NOT navigate away
  expect(page.url()).not.toMatch(/\/play\/game/)
})

test('submitting with an empty PIN shows an inline error', async ({ page }) => {
  await page.goto('/play')

  // Leave PIN blank, fill a name
  await page.locator('input[placeholder="Enter your name"]').fill('TestPlayer')
  await page.getByRole('button', { name: /Join Game/i }).click()

  // The error element has a red-tinted background and contains the error text
  await expect(page.getByText('Enter the game PIN')).toBeVisible({ timeout: 2000 })
  expect(page.url()).not.toMatch(/\/play\/game/)
})

test('chosen avatar appears on the waiting-room screen after joining', async ({
  browser,
  request,
  createQuiz,
}) => {
  const quiz = await createQuiz({ title: 'Avatar Waiting Room Test' })
  await request.post(`/api/quizzes/${quiz.id}/questions`, {
    data: {
      text: 'Avatar question?',
      timeLimit: 20,
      options: [
        { text: 'A', isCorrect: true },
        { text: 'B', isCorrect: false },
        { text: 'C', isCorrect: false },
        { text: 'D', isCorrect: false },
      ],
    },
  })

  // Open a host page — the DO game state is initialised when the host joins.
  const hostCtx  = await browser.newContext()
  const hostPage = await hostCtx.newPage()
  await hostPage.goto(`/host/${quiz.id}`)
  await expect(hostPage.getByText('Game Lobby')).toBeVisible({ timeout: 10000 })

  // Extract the PIN from the host lobby
  const pinEl  = hostPage.locator('p').filter({ hasText: /^\d{6}$/ }).first()
  const gamePin = (await pinEl.textContent({ timeout: 5000 })).trim()

  const playerCtx  = await browser.newContext()
  const playerPage = await playerCtx.newPage()
  await playerPage.goto(`/play?pin=${gamePin}`)

  // The first row of the avatar grid is 5 avatars.
  // Click the second avatar (index 1) so we're not picking the default (index 0).
  const avatarBtns = playerPage.locator('button[style*="border-radius: 10px"]')
  await expect(avatarBtns.first()).toBeVisible({ timeout: 5000 })
  await avatarBtns.nth(1).click()

  // The "Selected:" preview below the grid must update to show the new emoji
  await expect(playerPage.locator('p').filter({ hasText: /Selected:/ })).toBeVisible({ timeout: 3000 })

  // Capture the emoji that is now selected
  const selectedEmoji = (await avatarBtns.nth(1).textContent()).trim()

  // Join the game
  await playerPage.locator('input[placeholder="Enter your name"]').fill('AvatarPlayer')
  await playerPage.getByRole('button', { name: /Join Game/i }).click()
  await expect(playerPage).toHaveURL(/\/play\/game/, { timeout: 6000 })

  // The waiting-room screen (phase === 'waiting') shows the avatar in the welcome card
  await expect(playerPage.locator(`text=${selectedEmoji}`).first()).toBeVisible({ timeout: 5000 })

  await hostCtx.close()
  await playerCtx.close()
})
