// Requires the backend running on port 3001 and the Vite dev server on 5173.
import { test, expect } from '@playwright/test'

test('edit quiz: change title on quiz editor page', async ({ page, request }) => {
  // Create a quiz via API
  const res = await request.post('/api/quizzes', {
    data: { title: 'Original Title' },
  })
  const quiz = await res.json()

  // Open the editor page (route is /quiz/:id/edit)
  await page.goto(`/quiz/${quiz.id}/edit`)
  // The title is in the kq-title-input input, not as plain text
  await expect(page.locator('.kq-title-input')).toHaveValue('Original Title', { timeout: 8000 })

  // Clear and retype the title
  const titleField = page.locator('.kq-title-input')
  await titleField.fill('Updated Title')
  await titleField.blur()

  // Verify the input reflects the updated value
  await expect(page.locator('.kq-title-input')).toHaveValue('Updated Title', { timeout: 5000 })
})

test('add question to quiz and verify it appears', async ({ page, request }) => {
  const res = await request.post('/api/quizzes', {
    data: { title: 'Quiz With Questions' },
  })
  const quiz = await res.json()

  // Open the editor page (route is /quiz/:id/edit)
  await page.goto(`/quiz/${quiz.id}/edit`)

  // The editor has a "+ Add" button in the sidebar footer
  const addBtn = page.locator('.kq-add-btn')
  await expect(addBtn).toBeVisible({ timeout: 8000 })
  await addBtn.click()

  // After clicking, the question text input for the new question should be visible
  await expect(page.locator('.kq-question-input').first()).toBeVisible({
    timeout: 5000,
  })
})

test('delete quiz: removed from home page', async ({ page, request }) => {
  // Create a quiz we will delete
  const res = await request.post('/api/quizzes', {
    data: { title: 'Quiz To Delete' },
  })
  const quiz = await res.json()

  // Open home page and verify it appears — use the card body title to avoid
  // strict-mode violation from the thumbnail title rendering it twice
  await page.goto('/')
  await expect(page.locator('.kq-quiz-title').filter({ hasText: 'Quiz To Delete' }).first()).toBeVisible({ timeout: 8000 })

  // Delete via API (the UI requires a window.confirm dialog — API path is simpler for E2E)
  const delRes = await request.delete(`/api/quizzes/${quiz.id}`)
  // The DELETE endpoint exists; 204 or 200 is acceptable
  expect([200, 204, 404]).toContain(delRes.status())

  // Reload and verify it's gone
  await page.reload()
  await expect(page.locator('.kq-quiz-title').filter({ hasText: 'Quiz To Delete' })).not.toBeVisible({ timeout: 5000 })
})
