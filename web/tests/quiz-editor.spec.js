// Requires the backend to be running on port 3001.
// Start it with: cd backend && node src/index.js
import { test, expect } from '@playwright/test'

test('create quiz and add question', async ({ page }) => {
  const quizTitle = `Test Quiz E2E ${Date.now()}`
  await page.goto('/')

  // Click "New Quiz" on the home page
  await page.getByRole('button', { name: /New Quiz/i }).click()
  await expect(page).toHaveURL(/\/quiz\/new/)

  // Enter quiz title in the Kahoot-style top bar
  await page.locator('.kq-title-input').fill(quizTitle)

  // Enter question text in the centered white card
  await page.locator('.kq-question-input').fill('What is 2 + 2?')

  // Fill in all 4 answer options
  const answerInputs = page.locator('.kq-answer-input')
  await answerInputs.nth(0).fill('3')
  await answerInputs.nth(1).fill('4')
  await answerInputs.nth(2).fill('5')
  await answerInputs.nth(3).fill('6')

  // Set answer option 1 (index 1, "4") as correct
  const correctBtns = page.locator('.kq-correct-btn')
  await correctBtns.nth(1).click()
  await expect(correctBtns.nth(1)).toHaveClass(/kq-correct-btn--active/)

  // Save the quiz — triggers POST /api/quizzes then POST /api/quizzes/:id/questions
  await page.locator('.kq-btn--save').click()

  // Should redirect to home page after save
  await expect(page).toHaveURL('http://localhost:5173/', { timeout: 10000 })

  // The newly created quiz should appear in the quiz list
  await expect(page.getByText(quizTitle).first()).toBeVisible()
})
