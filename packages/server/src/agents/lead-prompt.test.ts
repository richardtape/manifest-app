import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { z } from 'zod/v4'
import { machineryIn } from '../../../web/src/screens/machinery.js'
import { leadMoves } from '../build/moves.js'
import { movesOf } from '../runtime/tool.js'
import { cwl, CWL_PROMPT, type CwlBrief } from './cwl.js'
import { CHANGE_PARAGRAPH, LEAD_PROMPT, lead, type LeadView } from './lead.js'
import { partsOf } from './parts.js'
import { FILES, roundContext, runOf, ACCOUNT, commitMove } from './building.testing.js'

describe("the lead's prompt", () => {
  it('says we; the stack is fixed; no dependency; no Dockerfile; plain words in line and account; ask only what only they know, with a default', () => {
    expect(LEAD_PROMPT).toMatch(/\bwe\b/i)
    expect(LEAD_PROMPT).toMatch(/stack is fixed/i)
    expect(LEAD_PROMPT).toMatch(/never add a (package|dependency)/i)
    expect(LEAD_PROMPT).toMatch(/Dockerfile/)
    expect(LEAD_PROMPT).toMatch(/\.npmrc/)
    expect(LEAD_PROMPT).toMatch(/line.*account|account.*line/is)
    expect(LEAD_PROMPT).toMatch(/what (the person|they) will see/i)
    expect(LEAD_PROMPT).toMatch(/only (the person|they) can answer/i)
    expect(LEAD_PROMPT).toMatch(/default/i)
    // Task 12's walk: strict mode cuts a line at the schema's ceiling, mid-word ("…the full-in-").
    expect(LEAD_PROMPT).toMatch(/one short sentence, under 100 characters/)
    for (const move of leadMoves) expect(LEAD_PROMPT).toContain(move.describe)
  })

  it('reads a file before it rewrites it (F4 Decision 9)', () => {
    expect(LEAD_PROMPT).toMatch(/read a file before you rewrite it/i)
  })

  it("declares the app's data every time in UBC's U1 levels, any personal information high; an app at high or above asks the on-campus model for its own AI, and has no embedding model (the U1 adoption; the platform's S2)", () => {
    expect(LEAD_PROMPT).toMatch(/data\.classification[^.]*every time/i)
    expect(LEAD_PROMPT).toMatch(
      /low \([^)]*\), medium \([^)]*\), high \(any personal information[^)]*\) or very-high \([^)]*\)/,
    )
    // S2: default-chat and default-embed stay medium, so the knowledge pack's own example
    // (`ai.models: [default-chat, default-embed]`) is refused for a high app at validation.
    expect(LEAD_PROMPT).toMatch(/high or very-high[^.]*default-chat-onprem/)
    expect(LEAD_PROMPT).toMatch(/no embedding model/)
    expect(LEAD_PROMPT).toMatch(
      /default-chat and default-embed are approved only to medium/,
    )
    expect(LEAD_PROMPT).toMatch(/refuses a model approved below the app's level/)
    // The three old names stay valid on the platform, as aliases; we never offer one.
    expect(LEAD_PROMPT).not.toMatch(/confidential/i)
  })

  it('the change paragraph holds its three rules: an app that already works, read before rewriting, only what the change needs', () => {
    expect(CHANGE_PARAGRAPH).toMatch(/already works/)
    expect(CHANGE_PARAGRAPH).toMatch(/read .* before you (re)?write/i)
    expect(CHANGE_PARAGRAPH).toMatch(/only what the (agreed )?change needs/i)
    expect(machineryIn(CHANGE_PARAGRAPH)).toEqual([])
  })
})

describe('what an app has installed (better apps, Task 8)', () => {
  const sha = (text: string) => createHash('sha256').update(text).digest('hex')
  const SIGN_IN =
    'Sign-in and roles are installed: use them, and never write your own staff check.'
  const LIVE = 'Use live updates: never write a page that asks again every few seconds.'
  const told = (packages: string[]) => lead.told!({ packages } as LeadView)

  it('an app without any of it: both prompts are what they were, byte for byte', () => {
    expect(sha(LEAD_PROMPT)).toBe(
      'f690780cbe72b0460a3556c12549e067c8b17cf9e49899645b9d997671a49766',
    )
    expect(sha(CWL_PROMPT)).toBe(
      '17375760de7abc2cdf9f8a7b9abf3c43d5131d1e6889c00d4f92e1508e3fc0a0',
    )
    expect(told(['express', 'passport-ubcshib'])).toBe(LEAD_PROMPT)
    expect(cwl.told!({ signin: false } as CwlBrief)).toBe(CWL_PROMPT)
  })

  it.each([
    [['ubc-manifest-signin'], [SIGN_IN]],
    [['ubc-manifest-live'], [LIVE]],
    [
      ['express', 'ubc-manifest-live', 'ubc-manifest-signin'],
      [SIGN_IN, LIVE],
    ],
  ])('the lead of an app with %j is told of those alone', (packages, lines) => {
    expect(told(packages)).toBe([LEAD_PROMPT, ...lines].join('\n'))
  })
})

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

describe('read', () => {
  it("answers the files' contents at the base, keeps them for the view, and a file it cannot read is one line", async () => {
    const r = roundContext()
    const result = await runOf(
      'read',
      { paths: ['server.js', 'big.bin', 'nowhere.js'] },
      r.context,
    )
    expect(result.report).toContain("import express from 'express'")
    expect(result.report).toMatch(/big\.bin: too large to read/)
    expect(result.report).toMatch(/nowhere\.js: there is no such file/)
    expect(r.did).toEqual([
      'file server.js@169f00c',
      'file big.bin@169f00c',
      'file nowhere.js@169f00c',
    ])
    expect(r.kept).toEqual([{ path: 'server.js', content: FILES['server.js'] }])
    expect(result.stop).toBeUndefined()
  })
})

describe('read, a part of what we agreed (when it is too long to be shown whole)', () => {
  const LONG = Array.from({ length: 200 }, (_, n) => `Rule ${n}, and why it is.`).join(
    '\n',
  )

  it('answers that part of the file, under the path it was asked by; a part that is not there is one line', async () => {
    const r = roundContext()
    r.files['docs/plan.md'] = LONG
    const result = await runOf(
      'read',
      { paths: ['docs/plan.md:2', 'docs/plan.md:99', 'docs/plan.md:0'] },
      r.context,
    )
    expect(r.kept).toEqual([{ path: 'docs/plan.md:2', content: partsOf(LONG)[1] }])
    expect(result.report).toMatch(/docs\/plan\.md:99: there is no such file/)
    expect(result.report).toMatch(/docs\/plan\.md:0: there is no such file/)
    expect(r.did[0]).toBe('file docs/plan.md@169f00c')
  })

  it('and only of those two files: any other path is a path', async () => {
    const r = roundContext()
    await runOf('read', { paths: ['server.js:2'] }, r.context)
    expect(r.did).toEqual(['file server.js:2@169f00c'])
  })
})

describe('what the sign-in specialist is told', () => {
  it('has no most: the plan’s words are the lead’s to pass on whole', () => {
    const long = 'Only you can see it. '.repeat(400)
    const brief = { whoGetsIn: long, youSee: long, studentsSee: long, namedEmails: [] }
    const move = { kind: 'ask_cwl', brief }
    expect(movesOf(leadMoves).safeParse({ move }).success).toBe(true)
  })
})
