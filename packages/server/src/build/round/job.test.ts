import { describe, expect, it } from 'vitest'
import type { Job } from '../../builders/job.js'
import type { Conversation } from '../../store/db.js'
import { agreedChange, fixing, STAGING, started, TREE_PLAN } from '../testing/changes.js'
import {
  ALICE,
  PLAN,
  PROJECT,
  WORDS,
  agreed,
  until,
  type H,
  type Options,
} from '../testing/harness.js'
import { pretend } from '../testing/pretend.js'

/** The job a builder is given, by the round of this conversation. */
async function jobOf(make: (h: H) => Conversation, options: Partial<Options> = {}) {
  const { builder, turns, did } = pretend(() => ({ kind: 'limit', reason: null }))
  const { h, id } = started({ script: {}, builder, ...options }, make)
  await until(
    () => did.at(-1) === 'close 1',
    () => h.did,
  )
  return { h, id, job: turns[0]!.job }
}
const LINE = {
  id: 'S1',
  about: 'students' as const,
  text: 'Post one response a week.',
  from: 'post a response',
  instead: null,
}

describe('the job a round gives its builder', () => {
  it('a first build: what they wrote, the plan and the list as the app holds them', async () => {
    const { job } = await jobOf(agreed, {
      files: { 'docs/plan.md': TREE_PLAN, 'docs/stories.md': '# The list\n' },
    })
    expect(job).toMatchObject({
      kind: 'first',
      words: [WORDS],
      plan: TREE_PLAN,
      stories: '# The list\n',
      change: null,
      fix: null,
      app: { name: PROJECT.name, slug: PROJECT.slug },
      guides: { pack: '## AGENTS.md\n\nThe stack is fixed.', pieces: [] },
    } satisfies Partial<Job>)
  })

  it('what we asked and what they said, before the plan and with it, and the list they agreed', async () => {
    const { job } = await jobOf((h) => {
      const made = agreed(h)
      h.store.addMessage(made.id, 'person', {
        kind: 'answers',
        round: 1,
        answers: { 'How long is a week?': 'Monday to Sunday.' },
        skipped: ['Who may see a name?'],
        asked: [
          {
            ask: 'How long is a week?',
            answer: 'Monday to Sunday.',
            usual: 'Seven days',
          },
          { ask: 'Who may see a name?', answer: null, usual: 'Only you' },
        ],
      })
      h.store.savePlan(made.id, {
        ...PLAN,
        stories: [LINE],
        onlyYouKnow: [...PLAN.onlyYouKnow, { id: 'marks', ask: 'Who marks them?' }],
      })
      return made
    })
    expect(job.answers).toEqual([
      { ask: 'How long is a week?', answer: 'Monday to Sunday.', usual: 'Seven days' },
      { ask: 'Who may see a name?', answer: null, usual: 'Only you' },
      {
        ask: 'Is a late post still a post?',
        answer: 'It closes at the deadline.',
        usual: '',
      },
      { ask: 'Who marks them?', answer: null, usual: '' },
    ])
    expect(job.list).toEqual([LINE])
  })

  it('answers kept before our guesses were: theirs, with none', async () => {
    const { job } = await jobOf((h) => {
      const made = agreed(h)
      h.store.addMessage(made.id, 'person', {
        kind: 'answers',
        round: 1,
        answers: { 'How long is a week?': 'Monday to Sunday.' },
        skipped: ['Who may see a name?'],
      })
      return made
    })
    expect(job.answers.slice(0, 2)).toEqual([
      { ask: 'How long is a week?', answer: 'Monday to Sunday.', usual: '' },
      { ask: 'Who may see a name?', answer: null, usual: '' },
    ])
    expect(job.list).toEqual([])
  })

  it('a plan that no longer reads, and nothing asked: none, and never a crash', async () => {
    const { job } = await jobOf((h) => {
      h.store.rememberPerson(ALICE)
      const made = h.store.createConversation(ALICE.id, WORDS)
      h.store.addMessage(made.id, 'we', { kind: 'project', project: PROJECT })
      h.store.savePlan(made.id, { studentsSee: 'One page.' })
      return h.store.setState(made.id, 'agreed', { projectId: PROJECT.id })
    })
    expect(job).toMatchObject({ kind: 'first', answers: [], list: [], stories: null })
  })

  it('a change: their words once, and what they altered; a fix: what went wrong', async () => {
    const change = await jobOf(agreedChange)
    expect(change.job).toMatchObject({
      kind: 'change',
      words: ['Also show a word count on each response.'],
      change: { asked: ['Also show a word count on each response.'] },
      fix: null,
    })
    const fix = await jobOf(fixing, { incident: () => STAGING })
    expect(fix.job).toMatchObject({
      kind: 'fix',
      change: null,
      fix: { environment: 'staging', incident: { exitReason: STAGING.exitReason } },
      answers: [],
      list: [],
    })
  })

  it('a change asked where the app was first made: what they first wrote, then each thing asked', async () => {
    const { job } = await jobOf((h) => {
      const made = agreed(h)
      for (const words of ['Show a count.', 'And in bold.'])
        h.store.addMessage(made.id, 'person', {
          kind: 'asked',
          change: 1,
          words,
          fix: null,
        })
      return made
    })
    expect(job).toMatchObject({
      kind: 'change',
      words: [WORDS, 'Show a count.', 'And in bold.'],
    })
  })

  it('their words on how it looks, for the first build alone: a change reads docs/look.md', async () => {
    const said = (h: H, words: string | null) => {
      const made = agreed(h)
      h.store.addMessage(made.id, 'person', { kind: 'looks', words })
      return made
    }
    expect((await jobOf(agreed)).job.looks).toBeNull()
    expect((await jobOf((h) => said(h, null))).job.looks).toBeNull()
    expect((await jobOf((h) => said(h, 'Calm.\nIn blue.'))).job.looks).toBe(
      'Calm.\nIn blue.',
    )
    const { job } = await jobOf((h) => {
      const made = said(h, 'Calm.')
      h.store.addMessage(made.id, 'person', {
        ...{ kind: 'asked', change: 1, words: 'Make it loud.', fix: null },
      })
      return made
    })
    expect([job.kind, job.looks]).toEqual(['change', null])
  })
})
