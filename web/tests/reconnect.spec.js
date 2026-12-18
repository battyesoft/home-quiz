// Resilience tests: host refresh and socket reconnect scenarios.
import { test, expect } from './fixtures.js'

test('host refresh mid-lobby: player still visible after host navigates away and back', async ({
  browser,
  request,
  createQuiz,
}) => {
  const quiz = await createQuiz({ title: 'Host-Refresh Test Quiz' })

  await request.post(`/api/quizzes/${quiz.id}/questions`, {
    data: {
      text: 'What is 3+3?',
      timeLimit: 20,
      options: [
        { text: '6', isCorrect: true },
        { text: '5', isCorrect: false },
        { text: '7', isCorrect: false },
        { text: '8', isCorrect: false },
      ],
    },
  })

  // Open host
  const hostCtx = await browser.newContext()
  const hostPage = await hostCtx.newPage()
  await hostPage.goto(`/host/${quiz.id}`)
  await expect(hostPage.getByText('Game Lobby')).toBeVisible({ timeout: 10000 })

  const pinEl = hostPage.locator('p').filter({ hasText: /^\d{6}$/ }).first()
  const gamePin = (await pinEl.textContent({ timeout: 5000 })).trim()

  // Player joins
  const playerCtx = await browser.newContext()
  const playerPage = await playerCtx.newPage()
  await playerPage.goto(`/play?pin=${gamePin}`)
  await playerPage.locator('input[placeholder="Enter your name"]').fill('RefreshPlayer')
  await playerPage.getByRole('button', { name: /Join Game/i }).click()
  await expect(playerPage).toHaveURL(/\/play\/game/, { timeout: 6000 })

  // Host sees the player
  await expect(hostPage.getByText('Players joined: 1')).toBeVisible({ timeout: 10000 })

  // Simulate host "refresh": navigate away then back
  await hostPage.goto('/')
  await hostPage.goto(`/host/${quiz.id}`)
  await expect(hostPage.getByText('Game Lobby')).toBeVisible({ timeout: 10000 })

  // After refresh, host should still see the connected player
  await expect(hostPage.getByText('Players joined: 1')).toBeVisible({ timeout: 20000 })
  await expect(hostPage.getByText('RefreshPlayer')).toBeVisible({ timeout: 10000 })

  await hostCtx.close()
  await playerCtx.close()
})

test('two players join; one disconnects; host sees one player remaining', async ({
  browser,
  request,
  createQuiz,
}) => {
  const quiz = await createQuiz({ title: 'Multi-Player Disconnect Test' })

  await request.post(`/api/quizzes/${quiz.id}/questions`, {
    data: {
      text: 'Multi-player question',
      timeLimit: 20,
      options: [
        { text: 'A', isCorrect: true },
        { text: 'B', isCorrect: false },
        { text: 'C', isCorrect: false },
        { text: 'D', isCorrect: false },
      ],
    },
  })

  // Open host
  const hostCtx = await browser.newContext()
  const hostPage = await hostCtx.newPage()
  await hostPage.goto(`/host/${quiz.id}`)
  await expect(hostPage.getByText('Game Lobby')).toBeVisible({ timeout: 10000 })

  const pinEl = hostPage.locator('p').filter({ hasText: /^\d{6}$/ }).first()
  const gamePin = (await pinEl.textContent({ timeout: 5000 })).trim()

  // Player 1 joins
  const p1Ctx = await browser.newContext()
  const p1Page = await p1Ctx.newPage()
  await p1Page.goto(`/play?pin=${gamePin}`)
  await p1Page.locator('input[placeholder="Enter your name"]').fill('Alice')
  await p1Page.getByRole('button', { name: /Join Game/i }).click()
  await expect(p1Page).toHaveURL(/\/play\/game/, { timeout: 6000 })
  await expect(hostPage.getByText('Players joined: 1')).toBeVisible({ timeout: 10000 })

  // Player 2 joins
  const p2Ctx = await browser.newContext()
  const p2Page = await p2Ctx.newPage()
  await p2Page.goto(`/play?pin=${gamePin}`)
  await p2Page.locator('input[placeholder="Enter your name"]').fill('Bob')
  await p2Page.getByRole('button', { name: /Join Game/i }).click()
  await expect(p2Page).toHaveURL(/\/play\/game/, { timeout: 6000 })
  await expect(hostPage.getByText('Players joined: 2')).toBeVisible({ timeout: 10000 })

  // Player 2 (Bob) disconnects — explicitly call socket.disconnect() so the
  // backend receives the event immediately (polling transport doesn't send a
  // close signal when the browser context closes cold).
  await p2Page.evaluate(() => window.__hqSocket?.disconnect())
  await p2Ctx.close()

  // Host should drop to 1 player
  await expect(hostPage.getByText('Players joined: 1')).toBeVisible({ timeout: 8000 })
  await expect(hostPage.getByText('Alice')).toBeVisible({ timeout: 5000 })

  // Player 2 reconnects
  const p2bCtx = await browser.newContext()
  const p2bPage = await p2bCtx.newPage()
  await p2bPage.goto(`/play?pin=${gamePin}`)
  await p2bPage.locator('input[placeholder="Enter your name"]').fill('Bob')
  await p2bPage.getByRole('button', { name: /Join Game/i }).click()
  await expect(p2bPage).toHaveURL(/\/play\/game/, { timeout: 6000 })
  await expect(hostPage.getByText('Players joined: 2')).toBeVisible({ timeout: 10000 })

  await hostCtx.close()
  await p1Ctx.close()
  await p2bCtx.close()
})
