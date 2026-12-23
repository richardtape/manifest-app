import { describe, expect, it } from 'vitest'
import { roundContext, guardOf, runOf } from '../ours.testing.js'

describe('ask_person', () => {
  it('with a default: answers at once with it, and the question is recorded', async () => {
    const r = roundContext()
    const result = await runOf(
      'ask_person',
      {
        ask: 'Should a TA see everything you see?',
        default: "We've built it so only you can.",
        secret: null,
      },
      r.context,
    )
    expect(r.questions).toEqual([
      {
        ask: 'Should a TA see everything you see?',
        fallback: "We've built it so only you can.",
        secret: null,
      },
    ])
    expect(result.report).toContain("We've built it so only you can.")
    expect(result.stop).toBeUndefined()
  })

  it('without a default, or a secret: the run pauses on the question', async () => {
    const r = roundContext()
    expect(
      (
        await runOf(
          'ask_person',
          { ask: 'Is a late post still a post?', default: null, secret: null },
          r.context,
        )
      ).stop,
    ).toEqual({
      kind: 'paused',
      questionId: 'q-1',
    })
    expect(
      (
        await runOf(
          'ask_person',
          { ask: 'What is the SIS key?', default: null, secret: 'SIS_KEY' },
          r.context,
        )
      ).stop,
    ).toEqual({
      kind: 'paused',
      questionId: 'q-2',
    })
    // The name the app reads it by is recorded with the question; the value never is.
    expect(r.questions[1]).toEqual({
      ask: 'What is the SIS key?',
      fallback: null,
      secret: 'SIS_KEY',
    })
  })

  it("a secret's name is one the platform takes (upper case, digits and underscores), or the move is sent back", () => {
    const { context } = roundContext()
    for (const secret of ['sis key', 'SIS-KEY', '9LIVES', 'x'.repeat(129).toUpperCase()])
      expect(
        guardOf(
          'ask_person',
          { ask: 'What is the SIS key?', default: null, secret },
          context,
        ),
      ).not.toBeNull()
    expect(
      guardOf(
        'ask_person',
        { ask: 'What is the SIS key?', default: null, secret: 'SIS_KEY' },
        context,
      ),
    ).toBeNull()
  })

  it('is guarded: never what we know already, unless it is for a value only they hold', () => {
    const { context } = roundContext()
    const ask = 'Which CWL account should see everything?'
    expect(guardOf('ask_person', { ask, default: null, secret: null }, context)).toMatch(
      /we already know that/,
    )
    expect(
      guardOf('ask_person', { ask, default: null, secret: 'ACCOUNT_KEY' }, context),
    ).toBeNull()
  })

  it('is guarded: the question and its default are words the person reads', () => {
    const { context } = roundContext()
    expect(
      guardOf(
        'ask_person',
        { ask: 'Should we deploy to the sandbox?', default: null, secret: null },
        context,
      ),
    ).not.toBeNull()
  })
})
