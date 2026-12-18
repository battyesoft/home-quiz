/**
 * Custom Playwright fixtures for Home Quiz tests.
 *
 * Usage:
 *   import { test, expect } from './fixtures.js'
 *
 * The `createQuiz` fixture tracks every quiz created via the helper and
 * deletes them all in teardown, keeping the live database clean after each
 * test run.
 */
import { test as base, expect } from '@playwright/test'

export { expect }

export const test = base.extend({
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
})
