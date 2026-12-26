// Requires the backend running on port 8787 and the Vite dev server on 5173.
import { test, expect } from './fixtures.js'

test('edit quiz: change title on quiz editor page', async ({ page, createQuiz }) => {
  const quiz = await createQuiz({ title: 'Original Title' })

  await page.goto(`/quiz/${quiz.id}/edit`)
  await expect(page.locator('.kq-title-input')).toHaveValue('Original Title', { timeout: 8000 })

  const titleField = page.locator('.kq-title-input')
  await titleField.fill('Updated Title')
  await titleField.blur()

  await expect(page.locator('.kq-title-input')).toHaveValue('Updated Title', { timeout: 5000 })
})

test('add question to quiz and verify it appears', async ({ page, createQuiz }) => {
  const quiz = await createQuiz({ title: 'Quiz With Questions' })

  await page.goto(`/quiz/${quiz.id}/edit`)

  const addBtn = page.locator('.kq-add-btn')
  await expect(addBtn).toBeVisible({ timeout: 8000 })
  await addBtn.click()

  await expect(page.locator('.kq-question-input').first()).toBeVisible({ timeout: 5000 })
})

test('delete quiz: removed from home page', async ({ page, request, createQuiz }) => {
  const quiz = await createQuiz({ title: 'Quiz To Delete' })

  await page.goto('/')
  await expect(page.locator('.kq-quiz-title').filter({ hasText: 'Quiz To Delete' }).first()).toBeVisible({ timeout: 8000 })

  // Delete via API (the UI requires a window.confirm dialog — API path is simpler for E2E)
  const delRes = await request.delete(`/api/quizzes/${quiz.id}`)
  expect([200, 204, 404]).toContain(delRes.status())

  await page.reload()
  await expect(page.locator('.kq-quiz-title').filter({ hasText: 'Quiz To Delete' })).not.toBeVisible({ timeout: 5000 })
  // Already deleted — remove from fixture tracking to avoid a redundant 404 attempt
})

test('delete question: bin button removes question from sidebar', async ({ page, createQuiz }) => {
  const quiz = await createQuiz({ title: 'Delete Question Test' })
  await page.goto(`/quiz/${quiz.id}/edit`)
  await expect(page.locator('.kq-add-btn')).toBeVisible({ timeout: 8000 })

  // Add a second question so we have 2 to work with
  await page.locator('.kq-add-btn').click()
  await expect(page.locator('.kq-sidebar-item')).toHaveCount(2, { timeout: 5000 })

  // Hover first question to reveal the delete button, then click it
  const firstItem = page.locator('.kq-sidebar-item').first()
  await firstItem.hover()
  const deleteBtn = firstItem.locator('.kq-sidebar-delete-btn')
  await expect(deleteBtn).toBeVisible({ timeout: 3000 })

  page.once('dialog', dialog => dialog.accept())
  await deleteBtn.click()

  await expect(page.locator('.kq-sidebar-item')).toHaveCount(1, { timeout: 5000 })
})

test('save existing quiz: question count unchanged after re-save (issue #19)', async ({ page, createQuiz, request }) => {
  const quiz = await createQuiz({ title: 'Re-save Count Test' })

  // Add a question directly via API so the editor starts with real saved data
  const addRes = await request.post(`/api/quizzes/${quiz.id}/questions`, {
    data: {
      text: 'What is the capital of France?',
      options: [
        { text: 'Berlin', isCorrect: false },
        { text: 'Paris', isCorrect: true },
        { text: 'Madrid', isCorrect: false },
        { text: 'Rome', isCorrect: false },
      ],
    },
  })
  expect(addRes.ok()).toBeTruthy()

  // Confirm baseline: 1 question in DB
  let res = await request.get(`/api/quizzes/${quiz.id}`)
  expect((await res.json()).questions.length).toBe(1)

  // Open the editor — the saved question appears in the sidebar
  await page.goto(`/quiz/${quiz.id}/edit`)
  await expect(page.locator('.kq-sidebar-item')).toHaveCount(1, { timeout: 8000 })

  // Re-save without changing anything
  await page.locator('.kq-btn--save').click()
  await page.waitForURL('/', { timeout: 8000 })

  // Verify: still 1 question (not 2×1=2 as the missing-DELETE bug caused)
  res = await request.get(`/api/quizzes/${quiz.id}`)
  expect((await res.json()).questions.length).toBe(1)
})

test('drag-and-drop: reorders questions in sidebar', async ({ page, createQuiz }) => {
  const quiz = await createQuiz({ title: 'Reorder Test' })
  await page.goto(`/quiz/${quiz.id}/edit`)
  await expect(page.locator('.kq-add-btn')).toBeVisible({ timeout: 8000 })

  // Add a second question so we have Q1 and Q2
  await page.locator('.kq-add-btn').click()
  await expect(page.locator('.kq-sidebar-item')).toHaveCount(2, { timeout: 5000 })

  // Name them so we can tell them apart
  await page.locator('.kq-sidebar-item').nth(0).click()
  await page.locator('.kq-question-input').first().fill('First Question')
  await page.locator('.kq-sidebar-item').nth(1).click()
  await page.locator('.kq-question-input').first().fill('Second Question')

  // Drag Q1 (first item) down to Q2 position
  const item0 = page.locator('.kq-sidebar-item').nth(0)
  const item1 = page.locator('.kq-sidebar-item').nth(1)
  const box0 = await item0.boundingBox()
  const box1 = await item1.boundingBox()

  await page.mouse.move(box0.x + box0.width / 2, box0.y + box0.height / 2)
  await page.mouse.down()
  await page.mouse.move(box1.x + box1.width / 2, box1.y + box1.height / 2, { steps: 10 })
  await page.mouse.up()

  // After drag, the previously-second item should now be first
  await expect(page.locator('.kq-sidebar-item').nth(0).locator('.kq-sidebar-title'))
    .toHaveText('Second Question', { timeout: 3000 })
})
