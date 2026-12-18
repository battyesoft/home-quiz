// Requires the backend to be running on port 3001.
import { test, expect } from '@playwright/test'

test('create quiz and add question', async ({ page, request }) => {
  const quizTitle = `Test Quiz E2E ${Date.now()}`
  await page.goto('/')

  await page.getByRole('button', { name: /New Quiz/i }).click()
  await expect(page).toHaveURL(/\/quiz\/new/)

  await page.locator('.kq-title-input').fill(quizTitle)
  await page.locator('.kq-question-input').fill('What is 2 + 2?')

  const answerInputs = page.locator('.kq-answer-input')
  await answerInputs.nth(0).fill('3')
  await answerInputs.nth(1).fill('4')
  await answerInputs.nth(2).fill('5')
  await answerInputs.nth(3).fill('6')

  const correctBtns = page.locator('.kq-correct-btn')
  await correctBtns.nth(1).click()
  await expect(correctBtns.nth(1)).toHaveClass(/kq-correct-btn--active/)

  await page.locator('.kq-btn--save').click()
  await expect(page).toHaveURL('http://localhost:5173/', { timeout: 10000 })
  await expect(page.getByText(quizTitle).first()).toBeVisible()

  // Cleanup: find the quiz by title and delete it
  const quizzes = await request.get('/api/quizzes')
  const list = await quizzes.json()
  const created = list.find(q => q.title === quizTitle)
  if (created) {
    await request.delete(`/api/quizzes/${created.id}`)
  }
})
