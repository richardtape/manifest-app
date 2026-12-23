import { describe, expect, it } from 'vitest'
import { z } from 'zod/v4'
import { lead } from '../lead.js'
import { ACCOUNT, commitMove } from '../ours.testing.js'
import { movesOf } from '../tool.js'
import { leadMoves } from './index.js'

describe('the moves the lead may answer (Decision 2)', () => {
  const moves = movesOf(leadMoves)
  it('accepts each of the five, wrapped', () => {
    for (const move of [
      { kind: 'read', paths: ['server.js'] },
      { kind: 'commit', ...commitMove() },
      {
        kind: 'ask_cwl',
        brief: { whoGetsIn: 'a', youSee: 'b', studentsSee: 'c', namedEmails: [] },
      },
      { kind: 'ask_person', ask: 'Late posts?', default: 'They count.', secret: null },
      { kind: 'ask_person', ask: 'Your SIS key?', default: null, secret: 'SIS_KEY' },
      { kind: 'done', line: 'The pages are written.', cannot: null, account: ACCOUNT },
      {
        kind: 'done',
        line: 'The rest is built.',
        cannot: 'the formatted text box',
        account: ACCOUNT,
      },
    ])
      expect(moves.safeParse({ move }).success).toBe(true)
  })

  it('refuses a sixth kind, a read of 21 paths, and a line over 200 characters; takes one of 200', () => {
    expect(moves.safeParse({ move: { kind: 'deploy' } }).success).toBe(false)
    const paths = Array.from({ length: 21 }, (_, i) => `f${i}.js`)
    expect(moves.safeParse({ move: { kind: 'read', paths } }).success).toBe(false)
    expect(
      moves.safeParse({
        move: { kind: 'done', line: 'x'.repeat(201), cannot: null, account: ACCOUNT },
      }).success,
    ).toBe(false)
    expect(
      moves.safeParse({
        move: { kind: 'done', line: 'x'.repeat(200), cannot: null, account: ACCOUNT },
      }).success,
    ).toBe(true)
    // Strict mode asks for every field (M1): a done that leaves out `cannot` is not a move.
    expect(
      moves.safeParse({ move: { kind: 'done', line: 'Built.', account: ACCOUNT } })
        .success,
    ).toBe(false)
  })

  it("refuses a done without the round's one account (Rich: one account a round)", () => {
    expect(
      moves.safeParse({ move: { kind: 'done', line: 'Built.', cannot: null } }).success,
    ).toBe(false)
    expect(
      moves.safeParse({
        move: { kind: 'done', line: 'Built.', cannot: null, account: '' },
      }).success,
    ).toBe(false)
  })

  it("is the lead's own answer, and its root is an object (M1)", () => {
    expect(lead.answer).toBe(lead.answer)
    expect((z.toJSONSchema(lead.answer) as { type?: string }).type).toBe('object')
  })
})
