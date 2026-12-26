/**
 * Custom Playwright fixtures for Home Quiz tests.
 *
 * Usage:
 *   import { test, expect } from './fixtures.js'
 *
 * The `createQuiz` fixture tracks every quiz created via the helper and
 * deletes them all in teardown, keeping the live database clean after each
 * test run.
 *
 * The `page` fixture is extended to fail on any uncaught JavaScript error.
 */
import { test as base, expect } from '@playwright/test'

export { expect }

export const test = base.extend({
  /**
   * Override the default page fixture to fail on uncaught JS errors.
   * Does not apply to pages created via browser.newContext().newPage() —
   * those are covered individually where needed.
   */
  page: async ({ page }, use) => {
    const errors = []
    page.on('pageerror', err => errors.push(err))
    await use(page)
    if (errors.length) {
      throw new Error(`Uncaught page error: ${errors[0].message}`)
    }
  },

  /**
   * createQuiz({ title, description? })
   * Creates a quiz via REST and schedules it for deletion after the test.
   * Returns the quiz object { id, title, ... }.
   */
  createQuiz: async ({ request }, use) => {
    const created = []

    async function createQuiz(data) {
      const res = await request.post('/api/quizzes', { data })
      expect(res.ok()).toBeTruthy()
      const quiz = await res.json()
      created.push(quiz.id)
      return quiz
    }

    await use(createQuiz)

    // Teardown: delete every quiz created in this test
    for (const id of created) {
      await request.delete(`/api/quizzes/${id}`).catch(() => {})
    }
  },

  /**
   * createQuestion(quizId, questionData)
   * Adds a question to an existing quiz via REST.
   * Defaults: 20s time limit, 4 options with first correct.
   */
  createQuestion: async ({ request }, use) => {
    async function createQuestion(quizId, data = {}) {
      const payload = {
        text: data.text ?? 'Default question?',
        timeLimit: data.timeLimit ?? 20,
        imageUrl: data.imageUrl,
        progressiveReveal: data.progressiveReveal,
        options: data.options ?? [
          { text: 'Correct', isCorrect: true },
          { text: 'Wrong A', isCorrect: false },
          { text: 'Wrong B', isCorrect: false },
          { text: 'Wrong C', isCorrect: false },
        ],
      }
      // Drop undefined keys so the API doesn't receive them
      Object.keys(payload).forEach(k => payload[k] === undefined && delete payload[k])
      const res = await request.post(`/api/quizzes/${quizId}/questions`, { data: payload })
      expect(res.ok()).toBeTruthy()
      return res.json()
    }

    await use(createQuestion)
  },
})
