import { expect, it } from 'vitest'
import { IDEAS } from '../draw/drawings.testing.js'
import type { Conversation } from '../store/db.js'
import { mockupsOf } from './mockups-state.js'

it('only what is named goes out: what a row has more, of a design or of its pages, does not', () => {
  const more = { costUsd: 'for-our-records' }
  const pages = IDEAS.pages.map((page) => ({ ...page, ...more }))
  const design = {
    ...{ id: 'one', name: 'The one', say: 'What it is.', from: null, words: null },
    ...{ planVersion: 1, at: '2026-12-31T20:00:00.000Z' },
  }
  const store = {
    drawing: () => ({
      ...{ status: 'done', ideas: { ...IDEAS, pages }, lost: {}, wishes: [], redraws: 0 },
      ...{ failure: null, agentSessions: {}, caps: {}, ...more },
    }),
    mockups: () => [{ ...design, pages, ...more }],
    latestPlan: () => undefined,
    listMessages: () => [],
  } as unknown as Parameters<typeof mockupsOf>[0]
  const sent = mockupsOf(store, { draws: () => true, howFar: () => [] }, {
    id: 'c-1',
  } as Conversation)
  expect(sent?.pages).toEqual(IDEAS.pages)
  expect(sent?.designs).toEqual([{ ...design, pages: IDEAS.pages, old: false }])
  expect(JSON.stringify(sent)).not.toContain('for-our-records')
})
