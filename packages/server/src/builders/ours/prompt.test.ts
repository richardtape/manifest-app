import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { machineryIn } from '../../../../web/src/screens/machinery.js'
import { EMBEDDING, LARGER, ON_CAMPUS, SMALL } from '../../model/app-models.js'
import { cwl, CWL_PROMPT, type CwlBrief } from './cwl.js'
import { lead } from './lead.js'
import { leadMoves } from './moves/index.js'
import { CHANGE_PARAGRAPH, LEAD_PROMPT } from './prompt.js'
import type { LeadView } from './view.js'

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

  it("declares the app's data every time in UBC's U1 levels, any personal information high; an app above medium has no embedding model (the U1 adoption; the platform's S2)", () => {
    expect(LEAD_PROMPT).toMatch(/data\.classification[^.]*every time/i)
    expect(LEAD_PROMPT).toMatch(
      /low \([^)]*\), medium \([^)]*\), high \(any personal information[^)]*\) or very-high \([^)]*\)/,
    )
    // S2: default-chat and default-embed stay medium, so the knowledge pack's own example
    // (`ai.models: [default-chat, default-embed]`) is refused for a high app at validation.
    expect(LEAD_PROMPT).toMatch(/no embedding model/)
    expect(LEAD_PROMPT).toMatch(
      /default-chat and default-embed are approved only to medium/,
    )
    expect(LEAD_PROMPT).toMatch(/refuses a model approved below the app's level/)
    expect(LEAD_PROMPT).toMatch(
      /where the blueprint's guide says otherwise about models, this is right/,
    )
    // The three old names stay valid on the platform, as aliases; we never offer one.
    expect(LEAD_PROMPT).not.toMatch(/confidential/i)
  })

  it('an app’s own chat model is the small one up to high, and only very-high stays on campus (Rich, 2026-12-23)', () => {
    expect(LEAD_PROMPT).toContain(
      `Its chat model is ${SMALL} at low, medium or high, and ${ON_CAMPUS} at very-high`,
    )
    expect(LEAD_PROMPT).toContain(
      `Add ${EMBEDDING} when it needs embeddings, at low or medium alone`,
    )
    expect(LEAD_PROMPT).toMatch(/keeps it until they ask/)
    expect(LEAD_PROMPT).toMatch(
      /gains AI, or whose level rises above what its model allows, takes the one above for its level/,
    )
    expect(LEAD_PROMPT).toMatch(/Never name default-chat-large/)
  })

  it('the larger model is theirs to ask for: never chosen by itself, and none at very-high', () => {
    expect(LEAD_PROMPT).toMatch(new RegExp(`ask for a better model, put ${LARGER}`))
    expect(LEAD_PROMPT).toMatch(/Never choose it yourself/)
    expect(LEAD_PROMPT).toMatch(
      /If they ask for a larger one at very-high, there is no larger model/,
    )
    expect(LEAD_PROMPT).toMatch(/Never write a model's name or a level's where they read/)
  })

  it('the level is never lowered, for a model or a check', () => {
    expect(LEAD_PROMPT).toMatch(
      /Never lower data\.classification to get any model or to pass a check: it says what the app holds/,
    )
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
  const PAGES =
    'The page components are installed: make every page of them, and never write a CSS framework or elements of your own.'
  const told = (packages: string[]) => lead.told!({ packages } as LeadView)

  it('an app without any of it: both prompts are what they were, byte for byte', () => {
    expect(sha(LEAD_PROMPT)).toBe(
      '4cd409aaddd84f2e8efe41b3bc714ef705a25d59c75e93347b516c636bfc0cea',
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
    [['ubc-web-components'], [PAGES]],
    [
      ['ubc-manifest-signin', 'ubc-web-components', 'ubc-manifest-live'],
      [SIGN_IN, PAGES, LIVE],
    ],
  ])('the lead of an app with %j is told of those alone', (packages, lines) => {
    expect(told(packages)).toBe([LEAD_PROMPT, ...lines].join('\n'))
  })
})
