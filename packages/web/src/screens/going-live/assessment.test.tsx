// @vitest-environment jsdom
import { ManifestApiError, type Schemas } from '@manifest/contract'
import { fixtures } from '@manifest/mock'
import type { AnswerRow, AssessmentView } from '@manifest-app/server/progress'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OurRefusal, type Ours } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { words } from '../../words.js'
import { monthResetsAt, whenWords } from '../describe/model.js'
import { machineryIn } from '../machinery.js'
import { SUGGESTING } from '../making/token.js'
import { AssessmentCard, draftViewOf, GAP_IDS, gapWords } from './assessment.js'
import type { Stale } from './stale.js'
import { stepsOf } from './steps.js'

/**
 * F5b TASK 6: THE ASSESSMENT'S CARD (the design's §2, step 1). *[Start]* drafts it in the person's
 * session; our agent suggests what only they can say (Task 5); they check and change each answer,
 * saved as they type; and *[Send it to the Manifest team]* sends the draft they read with **exactly
 * the answers on screen**, every gap answered (FE-46 (ii), Rich). Recording fakes throughout
 * (ORIENTATION §7: assert what was sent).
 */
const w = words.goingLive.assessment
const TZ = 'America/Vancouver'
const NOW = new Date('2026-10-05T19:00:00.000Z')
const PROJECT: Schemas['Project'] = {
  ...fixtures.PROJECT,
  name: 'Reading responses',
  slug: 'reading-responses',
  launchedAt: null,
}
const GENERATED = '2026-10-03T16:30:00.000Z'
const DRAFT = fixtures.assessmentDraft(GENERATED)
const GAPS = DRAFT.sections.flatMap((section) =>
  section.gaps.map((gap) => ({ ...gap, section: section.id })),
)
type PA = Schemas['PrivacyAssessment']
const DRAFTED: PA = {
  ...fixtures.PRIVACY_ASSESSMENT,
  state: 'draft',
  reviewer: null,
  approvedAt: null,
  externalTicketRef: null,
  sentAt: null,
  sentBy: null,
  gapAnswers: null,
  submittedAt: null,
  submittedBy: null,
  draft: DRAFT,
}
const UNMET = {
  ...fixtures.LAUNCH_READINESS,
  items: fixtures.LAUNCH_READINESS.items.map((i) =>
    i.id === 'privacy-assessment' || i.id === 'iam-registration'
      ? { ...i, state: 'unmet' as const, since: null }
      : i,
  ),
}
const stepFor = (record: PA | null) =>
  stepsOf({
    records: {
      ...fixtures.LAUNCH_RECORDS,
      privacyAssessment: record,
      stagingRegistration: null,
      iamRegistration: null,
    },
    readiness: UNMET,
    now: NOW,
    timeZone: TZ,
  })[0]
const SUGGESTION = 'Each student’s name and the responses they post.'
const rowsOf = (over: Partial<Record<string, Partial<AnswerRow>>> = {}): AnswerRow[] =>
  GAPS.map((gap, i) => ({
    key: gap.id,
    section: gap.section,
    ask: gap.text,
    suggested: i === 0 ? SUGGESTION : null,
    answer: null,
    editedBy: null,
    updatedAt: GENERATED,
    ...over[gap.id],
  }))
const SUGGESTED: AssessmentView = {
  suggesting: false,
  suggested: true,
  answers: rowsOf(),
}
const TOKEN_ID = 'a0000000-0000-4000-8000-00000000000d'
const SECRET = 'mft_a00000000000400080000000000000d_secret'

const refused = (status: number, code: string) =>
  new ManifestApiError(status, { error: { code, message: 'x' } } as never, 'test')

function fakes(
  options: {
    view?: () => Promise<AssessmentView>
    draft?: () => Promise<PA>
    send?: () => Promise<PA>
    suggest?: () => Promise<AnswerRow[]>
    mint?: () => Promise<never>
    save?: () => Promise<void>
  } = {},
) {
  const calls: [string, ...unknown[]][] = []
  const platform = {
    draftPrivacyAssessment: (...args: unknown[]) => {
      calls.push(['draftPrivacyAssessment', ...args])
      return options.draft?.() ?? Promise.resolve(DRAFTED)
    },
    sendPrivacyAssessment: (...args: unknown[]) => {
      calls.push(['sendPrivacyAssessment', ...args])
      return options.send?.() ?? Promise.resolve({ ...DRAFTED, state: 'sent' })
    },
    mintToken: (...args: unknown[]) => {
      calls.push(['mintToken', ...args])
      return (
        options.mint?.() ??
        Promise.resolve({
          secret: SECRET,
          token: { ...fixtures.TOKEN, id: TOKEN_ID },
        })
      )
    },
    revokeToken: (...args: unknown[]) => {
      calls.push(['revokeToken', ...args])
      return Promise.resolve({ ...fixtures.TOKEN, id: TOKEN_ID })
    },
  } as unknown as Platform
  const ours = {
    assessment: (...args: unknown[]) => {
      calls.push(['assessment', ...args])
      return options.view?.() ?? Promise.resolve(SUGGESTED)
    },
    suggest: (...args: unknown[]) => {
      calls.push(['suggest', ...args])
      return options.suggest?.() ?? Promise.resolve(rowsOf())
    },
    saveAnswer: (...args: unknown[]) => {
      calls.push(['saveAnswer', ...args])
      return options.save?.() ?? Promise.resolve()
    },
  } as unknown as Ours
  const called = (name: string) =>
    calls.filter((c) => c[0] === name).map((c) => c.slice(1))
  return { platform, ours, called }
}

const reports: Record<string, unknown>[] = []
beforeEach(() => {
  reports.length = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/problems')
        reports.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
      return new Response(null, { status: 204 })
    }),
  )
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function show(
  record: PA | null,
  f = fakes(),
  handlers: { onChanged?: () => void } = {},
  stale: Stale = null,
) {
  const expire = vi.fn()
  const onChanged = handlers.onChanged ?? vi.fn()
  const view = render(
    <AssessmentCard
      step={stepFor(record)}
      platform={f.platform}
      ours={f.ours}
      project={PROJECT}
      stale={stale}
      expire={expire}
      onChanged={onChanged}
    />,
  )
  return { ...view, ...f, expire, onChanged }
}
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
const fields = () => screen.queryAllByRole('textbox') as HTMLTextAreaElement[]
const sendButton = () => screen.queryByRole('button', { name: w.send })
/** The card's words with every closed disclosure's body left out (its summary kept). */
function openText(container: HTMLElement): string {
  const copy = container.cloneNode(true) as HTMLElement
  for (const details of copy.querySelectorAll('details:not([open])'))
    for (const child of [...details.children])
      if (child.tagName !== 'SUMMARY') child.remove()
  return [...copy.querySelectorAll('*')]
    .flatMap((el) => [...el.childNodes])
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent)
    .join(' ')
}

describe('draftViewOf: what our agent is handed of the draft (Decision 7)', () => {
  it('each section’s id and title, its facts’ sentences, and its gaps by id: never a label or a source', () => {
    const view = draftViewOf(DRAFT)
    expect(view.generatedAt).toBe(GENERATED)
    expect(view.sections.map((s) => s.id)).toEqual(DRAFT.sections.map((s) => s.id))
    expect(view.sections[0]).toEqual({
      id: 'collected',
      title: DRAFT.sections[0]!.title,
      facts: DRAFT.sections[0]!.facts.map((f) => f.value),
      gaps: DRAFT.sections[0]!.gaps.map((g) => ({ key: g.id, ask: g.text })),
    })
    // A fact's sentence alone: no label, no source (the shape, and a source no sentence holds).
    for (const section of view.sections)
      expect(Object.keys(section).sort()).toEqual(['facts', 'gaps', 'id', 'title'])
    const all = JSON.stringify(view)
    expect(all).not.toContain('manifest.yaml: auth.attributes')
  })

  it('the commit it was drawn from, so our agent reads the app as it was drafted (minors m158)', () => {
    expect(draftViewOf(DRAFT).fromCommit).toBe(DRAFT.fromCommit)
    expect(DRAFT.fromCommit).toMatch(/^[0-9a-f]{40}$/)
  })
})

describe('gapWords: each gap asked in our words, keyed on its id (FE-46; the design’s §2, FE-9)', () => {
  it('every id the platform names has ours, in plain words; one we do not know, or a draft’s from before ids, has none', () => {
    expect(GAP_IDS).toEqual([
      'collected.app-data',
      'stored.staging-cover',
      'flows.classification',
      'flows.unknown-model',
      'retention.removal',
      'retention.declare',
      'retention.disposal',
      'accountable.platform-contact',
      'accountable.breach',
      'hosting.production',
      'hosting.offshore-ai',
      'hosting.repository',
    ])
    for (const id of GAP_IDS) {
      const said = gapWords(id)
      expect(said, id).toMatch(/\?$/)
      expect(machineryIn(said ?? ''), id).toEqual([])
      expect(said, id).not.toMatch(/manifest\.yaml|GitHub|database/i)
    }
    expect(gapWords('flows.0')).toBeNull()
    expect(gapWords('collected.something-new')).toBeNull()
  })
})

describe('nothing on file: [Start]', () => {
  it('drafts it once in their session, mints our agent’s token, and hands it the draft read; the page reads again', async () => {
    const s = show(
      null,
      fakes({
        view: () => Promise.resolve({ suggesting: false, suggested: false, answers: [] }),
      }),
    )
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: w.start }))
    expect(await screen.findByText(w.drafting)).toBeTruthy()
    await screen.findAllByRole('textbox')
    await settle()
    expect(s.called('draftPrivacyAssessment')).toEqual([[PROJECT.id, expect.any(String)]])
    expect(s.called('mintToken')).toEqual([[PROJECT.id, SUGGESTING, expect.any(String)]])
    expect(s.called('suggest')).toEqual([
      [PROJECT.id, { token: SECRET, tokenId: TOKEN_ID, draft: draftViewOf(DRAFT) }],
    ])
    expect(s.onChanged).toHaveBeenCalled()
    expect(SUGGESTING).toEqual({
      name: 'Privacy answers',
      capabilities: ['project:read', 'agent:session'],
      expiresInDays: 1,
    })
  })

  it('a draft that fails: in our words, with a reference; nothing minted or suggested, and Start again', async () => {
    const s = show(
      null,
      fakes({ draft: () => Promise.reject(refused(503, 'SOURCE_UNREACHABLE')) }),
    )
    fireEvent.click(screen.getByRole('button', { name: w.start }))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(w.couldntStart)
    expect(reports).toHaveLength(1)
    expect(alert.textContent).toContain(String(reports[0]!['reference']))
    expect(s.called('mintToken')).toEqual([])
    expect(s.called('suggest')).toEqual([])
    expect(screen.getByRole('button', { name: w.start })).toBeTruthy()
  })

  it('a switched-off app: said as F6 says it, never a problem', async () => {
    show(null, fakes({ draft: () => Promise.reject(refused(409, 'PROJECT_ARCHIVED')) }))
    fireEvent.click(screen.getByRole('button', { name: w.start }))
    expect((await screen.findByRole('alert')).textContent).toContain(
      words.refused.archived(PROJECT.name),
    )
    expect(reports).toEqual([])
  })

  it('signed out: the shell’s', async () => {
    const s = show(
      null,
      fakes({ draft: () => Promise.reject(refused(401, 'UNAUTHENTICATED')) }),
    )
    fireEvent.click(screen.getByRole('button', { name: w.start }))
    await settle()
    expect(s.expire).toHaveBeenCalled()
  })
})

describe('drafted: what Manifest filled in, and what only they can say', () => {
  it('reads what is kept, once, and never asks our agent again; the facts behind a closed disclosure; a field per gap in our words', async () => {
    const s = show(DRAFTED)
    await screen.findAllByRole('textbox')
    await settle()
    expect(s.called('assessment')).toEqual([[PROJECT.id, GENERATED]])
    expect(s.called('suggest')).toEqual([])
    expect(s.called('mintToken')).toEqual([])
    expect(screen.getByText(w.filledIn)).toBeTruthy()
    const details = s.container.querySelector('details')!
    expect(details.open).toBe(false)
    expect(details.querySelector('summary')?.textContent).toContain(w.whatFilledIn)
    for (const section of DRAFT.sections) {
      expect(details.textContent).toContain(section.title)
      for (const fact of section.facts) expect(details.textContent).toContain(fact.value)
    }
    // Never a source: what Manifest read is said, never where it read it.
    expect(details.textContent).not.toContain('manifest.yaml: auth.attributes')
    expect(details.textContent).not.toContain('Manifest’s environments')
    expect(screen.getByText(w.onlyYou)).toBeTruthy()
    expect(fields().map((f) => f.labels?.[0]?.textContent)).toEqual(
      GAPS.map((gap) => gapWords(gap.id)),
    )
  })

  it('a field holding its suggestion says so; one with none is empty and says what to do', async () => {
    // What is kept arrives after the fields are drawn (m172: under load it always may).
    show(
      DRAFTED,
      fakes({
        view: () =>
          new Promise<AssessmentView>((resolve) =>
            setTimeout(() => resolve(SUGGESTED), 200),
          ),
      }),
    )
    // The fields are drawn at once; what is kept fills them when it arrives (m172).
    await screen.findByDisplayValue(SUGGESTION)
    const [first, second] = screen.getAllByRole('textbox')
    expect((first as HTMLTextAreaElement).value).toBe(SUGGESTION)
    expect(first!.getAttribute('aria-describedby')).toBeTruthy()
    const hint = (field: HTMLElement) =>
      field
        .getAttribute('aria-describedby')!
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent)
        .join(' ')
    expect(hint(first!)).toContain(w.suggested)
    expect((second as HTMLTextAreaElement).value).toBe('')
    expect(hint(second!)).toContain(w.noSuggestion)
  })

  it('an answer they kept shows over the suggestion, and says nothing of it', async () => {
    show(
      DRAFTED,
      fakes({
        view: () =>
          Promise.resolve({
            ...SUGGESTED,
            answers: rowsOf({ 'collected.app-data': { answer: 'Names only.' } }),
          }),
      }),
    )
    const [first] = await screen.findAllByRole('textbox')
    expect((first as HTMLTextAreaElement).value).toBe('Names only.')
    expect(first!.closest('.mf-field')?.textContent).not.toContain(w.suggested)
  })

  it('a gap whose id we do not know is asked in the platform’s own sentence', async () => {
    const odd = {
      ...DRAFT,
      sections: [
        {
          ...DRAFT.sections[0]!,
          gaps: [{ id: 'collected.0', text: 'Their own words.' }],
        },
      ],
    }
    show(
      { ...DRAFTED, draft: odd },
      fakes({
        view: () =>
          Promise.resolve({
            suggesting: false,
            suggested: true,
            answers: [
              {
                key: 'collected.0',
                section: 'collected',
                ask: 'Their own words.',
                suggested: null,
                answer: null,
                editedBy: null,
                updatedAt: GENERATED,
              },
            ],
          }),
      }),
    )
    const [only] = await screen.findAllByRole('textbox')
    expect((only as HTMLTextAreaElement).labels?.[0]?.textContent).toBe(
      'Their own words.',
    )
  })

  it('our agent at work: working words, then read again every 2 s until it has answered', async () => {
    let view: AssessmentView = { suggesting: true, suggested: false, answers: rowsOf({}) }
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const s = show(DRAFTED, fakes({ view: () => Promise.resolve(view) }))
    // Testing Library's findBy… drains with a setTimeout, faked here: the fake clock flushes instead.
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(screen.getByText(w.suggesting)).toBeTruthy()
    await act(() => vi.advanceTimersByTimeAsync(1_900))
    expect(s.called('assessment')).toHaveLength(1)
    view = SUGGESTED
    await act(() => vi.advanceTimersByTimeAsync(200))
    expect(s.called('assessment')).toHaveLength(2)
    vi.useRealTimers()
    await settle()
    expect(screen.queryByText(w.suggesting)).toBeNull()
    expect(fields()[0]!.value).toBe(SUGGESTION)
    expect(s.called('suggest')).toEqual([])
  })

  // A8's 7100 WALK (F5b sitting 5): the page runs React's development build on the laptop, so
  // StrictMode reads what is kept twice as the card mounts. The second read came while our agent's
  // own request was still minting its token, nothing held yet, and said "We couldn't suggest
  // answers just now" for the ~18 s the real model took. The mock answers at once, so only 7100
  // showed it.
  it('in StrictMode, while its own request is still on its way: our agent at work, never "couldn’t suggest", asked once', async () => {
    let answer: (rows: AnswerRow[]) => void = () => undefined
    const f = fakes({
      view: () => Promise.resolve({ suggesting: false, suggested: false, answers: [] }),
      suggest: () =>
        new Promise<AnswerRow[]>((resolve) => {
          answer = resolve
        }),
    })
    render(
      <AssessmentCard
        step={stepFor(DRAFTED)}
        platform={f.platform}
        ours={f.ours}
        project={PROJECT}
        stale={null}
        expire={vi.fn()}
        onChanged={vi.fn()}
      />,
      { reactStrictMode: true },
    )
    await settle()
    await settle()
    expect(screen.queryByText(w.couldntSuggest)).toBeNull()
    expect(screen.getByText(w.suggesting)).toBeTruthy()
    expect(f.called('suggest')).toHaveLength(1)
    answer(rowsOf())
    await settle()
    expect(screen.queryByText(w.suggesting)).toBeNull()
    expect(fields()[0]!.value).toBe(SUGGESTION)
  })

  it('a draft our agent never saw (drafted elsewhere): suggested once, never twice', async () => {
    const s = show(
      DRAFTED,
      fakes({
        view: () => Promise.resolve({ suggesting: false, suggested: false, answers: [] }),
      }),
    )
    await screen.findAllByRole('textbox')
    await settle()
    expect(s.called('mintToken')).toHaveLength(1)
    expect(s.called('suggest')).toHaveLength(1)
    s.rerender(
      <AssessmentCard
        step={stepFor(DRAFTED)}
        platform={s.platform}
        ours={s.ours}
        project={PROJECT}
        stale={null}
        expire={s.expire}
        onChanged={s.onChanged}
      />,
    )
    await settle()
    expect(s.called('suggest')).toHaveLength(1)
  })

  it('our agent failed before (its gaps kept, nothing suggested): said, with Try again; the fields still theirs to fill', async () => {
    const s = show(
      DRAFTED,
      fakes({
        view: () =>
          Promise.resolve({ suggesting: false, suggested: false, answers: rowsOf({}) }),
      }),
    )
    expect(await screen.findByText(w.couldntSuggest)).toBeTruthy()
    expect(s.called('suggest')).toEqual([])
    fireEvent.change(fields()[1]!, { target: { value: 'Asked them.' } })
    expect(fields()[1]!.value).toBe('Asked them.')
    fireEvent.click(screen.getByRole('button', { name: w.tryAgain }))
    await settle()
    expect(s.called('mintToken')).toHaveLength(1)
    expect(s.called('suggest')).toHaveLength(1)
    // What they typed stays: a suggestion never replaces their words.
    expect(fields()[1]!.value).toBe('Asked them.')
  })

  it('our agent failing now: said with a reference, Try again, and the fields usable', async () => {
    show(
      DRAFTED,
      fakes({
        view: () => Promise.resolve({ suggesting: false, suggested: false, answers: [] }),
        suggest: () => Promise.reject(new OurRefusal('MODEL_UNREACHABLE', 502)),
      }),
    )
    expect(await screen.findByText(w.couldntSuggest)).toBeTruthy()
    expect(reports).toHaveLength(1)
    expect(screen.getByRole('button', { name: w.tryAgain })).toBeTruthy()
    expect(fields()).toHaveLength(GAPS.length)
  })

  it('m154: a spent month says whose allowance and when it comes back: no reference, no Try again, the fields theirs', async () => {
    const resets = '2026-11-01T07:00:00.000Z'
    show(
      DRAFTED,
      fakes({
        view: () => Promise.resolve({ suggesting: false, suggested: false, answers: [] }),
        suggest: () =>
          Promise.reject(
            new OurRefusal('MODEL_BUDGET_EXHAUSTED', 409, null, {
              monthlyUsd: 10,
              resetsAt: resets,
            }),
          ),
      }),
    )
    expect(
      await screen.findByText(
        w.monthSpent('$10.00', whenWords(new Date(resets), undefined)),
      ),
    ).toBeTruthy()
    expect(screen.queryByText(w.couldntSuggest)).toBeNull()
    expect(screen.queryByRole('button', { name: w.tryAgain })).toBeNull()
    expect(reports).toEqual([])
    expect(fields()).toHaveLength(GAPS.length)
  })

  it('m154: a spent month whose amount and reset our server could not say: this month’s, the first of next month', async () => {
    show(
      DRAFTED,
      fakes({
        view: () => Promise.resolve({ suggesting: false, suggested: false, answers: [] }),
        suggest: () =>
          Promise.reject(
            new OurRefusal('MODEL_BUDGET_EXHAUSTED', 409, null, {
              monthlyUsd: null,
              resetsAt: null,
            }),
          ),
      }),
    )
    expect(
      await screen.findByText(
        w.monthSpent(null, whenWords(monthResetsAt(new Date()), undefined)),
      ),
    ).toBeTruthy()
    expect(reports).toEqual([])
  })

  it('m154: no model the app may use is one we write with: Manifest’s to put right; no reference, no Try again', async () => {
    show(
      DRAFTED,
      fakes({
        view: () => Promise.resolve({ suggesting: false, suggested: false, answers: [] }),
        suggest: () => Promise.reject(new OurRefusal('SUGGEST_MODEL_NONE', 409)),
      }),
    )
    expect(await screen.findByText(w.noModel)).toBeTruthy()
    expect(screen.queryByRole('button', { name: w.tryAgain })).toBeNull()
    expect(reports).toEqual([])
    // Our agent's suggestions will not come: an empty answer is said as one (m155).
    expect(screen.getByText(w.everyQuestion)).toBeTruthy()
  })

  it.each([
    [
      'the platform’s or the gateway’s MODEL_NOT_AVAILABLE, passed on',
      new OurRefusal('MODEL_NOT_AVAILABLE', 502),
    ],
    [
      'a budget refusal that names no allowance (a session’s cap, not the month)',
      new OurRefusal('MODEL_BUDGET_EXHAUSTED', 409),
    ],
  ])(
    'the review of m154: %s is a failure as before: said, reported, and Try again',
    async (_, refusal) => {
      show(
        DRAFTED,
        fakes({
          view: () =>
            Promise.resolve({ suggesting: false, suggested: false, answers: [] }),
          suggest: () => Promise.reject(refusal),
        }),
      )
      expect(await screen.findByText(w.couldntSuggest)).toBeTruthy()
      expect(reports).toHaveLength(1)
      expect(screen.getByRole('button', { name: w.tryAgain })).toBeTruthy()
      expect(screen.queryByText(w.noModel)).toBeNull()
    },
  )

  it('someone not kept on the app yet (404 on what is kept): our agent is asked, whose request reads them in; never a failure (minors m152)', async () => {
    let first = true
    const s = show(
      DRAFTED,
      fakes({
        view: () =>
          first
            ? ((first = false), Promise.reject(new OurRefusal('NOT_FOUND', 404)))
            : Promise.resolve(SUGGESTED),
      }),
    )
    await screen.findAllByRole('textbox')
    await settle()
    expect(s.called('suggest')).toHaveLength(1)
    expect(fields()[0]!.value).toBe(SUGGESTION)
    expect(screen.queryByText(w.couldntSuggest)).toBeNull()
    expect(reports).toEqual([])
  })

  it('the same in StrictMode, both first reads refused 404: our agent at work, never "couldn’t suggest", nothing reported (the review’s I1)', async () => {
    let answer: (rows: AnswerRow[]) => void = () => undefined
    let reads = 0
    const f = fakes({
      view: () =>
        ++reads <= 2
          ? Promise.reject(new OurRefusal('NOT_FOUND', 404))
          : Promise.resolve(SUGGESTED),
      suggest: () =>
        new Promise<AnswerRow[]>((resolve) => {
          answer = resolve
        }),
    })
    render(
      <AssessmentCard
        step={stepFor(DRAFTED)}
        platform={f.platform}
        ours={f.ours}
        project={PROJECT}
        stale={null}
        expire={vi.fn()}
        onChanged={vi.fn()}
      />,
      { reactStrictMode: true },
    )
    await settle()
    await settle()
    expect(reads).toBe(2)
    expect(screen.queryByText(w.couldntSuggest)).toBeNull()
    expect(screen.getByText(w.suggesting)).toBeTruthy()
    expect(f.called('suggest')).toHaveLength(1)
    expect(reports).toEqual([])
    answer(rowsOf())
    await settle()
    expect(fields()[0]!.value).toBe(SUGGESTION)
  })

  it('our agent already at it from another tab (409 SUGGESTING): read again until it has answered', async () => {
    let view: AssessmentView = { suggesting: false, suggested: false, answers: [] }
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const s = show(
      DRAFTED,
      fakes({
        view: () => Promise.resolve(view),
        suggest: () => Promise.reject(new OurRefusal('SUGGESTING', 409)),
      }),
    )
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(screen.getByText(w.suggesting)).toBeTruthy()
    view = SUGGESTED
    await act(() => vi.advanceTimersByTimeAsync(2_000))
    vi.useRealTimers()
    await settle()
    expect(fields()[0]!.value).toBe(SUGGESTION)
    expect(s.called('suggest')).toHaveLength(1)
  })
})

/** MINORS m157: our agent's token is its request's alone (our server ends its session before it answers). */
describe('our agent’s token, revoked once its request answers (minors m157)', () => {
  const NONE: AssessmentView = { suggesting: false, suggested: false, answers: [] }
  it.each([
    ['answered', () => Promise.resolve(rowsOf())],
    ['failed', () => Promise.reject(new OurRefusal('MODEL_UNREACHABLE', 502))],
    [
      'at it already elsewhere (409 SUGGESTING): minted, never used',
      () => Promise.reject(new OurRefusal('SUGGESTING', 409)),
    ],
  ] as const)('%s: the token it was handed is revoked, once', async (_, suggest) => {
    const s = show(DRAFTED, fakes({ view: () => Promise.resolve(NONE), suggest }))
    await settle()
    await settle()
    expect(s.called('suggest')).toHaveLength(1)
    expect(s.called('revokeToken')).toEqual([[TOKEN_ID, expect.any(String)]])
  })

  // The review's I2: cut by our own deadline, or the edge's empty 5xx: our server may still be at
  // work on that token (its reads, the model, ending the session), so it is left to its day.
  it.each([
    ['cut by our deadline', new OurRefusal('UNREACHABLE', null)],
    ['the edge’s empty 502', new OurRefusal('UNREACHABLE', 502)],
  ])('%s: never revoked, as our server may still be using it', async (_, refusal) => {
    const s = show(
      DRAFTED,
      fakes({
        view: () => Promise.resolve(NONE),
        suggest: () => Promise.reject(refusal),
      }),
    )
    await screen.findByText(w.couldntSuggest)
    expect(s.called('suggest')).toHaveLength(1)
    expect(s.called('revokeToken')).toEqual([])
  })

  it('a token that was never minted: nothing to revoke', async () => {
    const s = show(
      DRAFTED,
      fakes({
        view: () => Promise.resolve(NONE),
        mint: () => Promise.reject(refused(503, 'PLATFORM_UNAVAILABLE')),
      }),
    )
    await screen.findByText(w.couldntSuggest)
    expect(s.called('revokeToken')).toEqual([])
  })
})

describe('typing saves (Decision 11)', () => {
  it('one save a second after the last keystroke, and one when they leave the field', async () => {
    const s = show(DRAFTED)
    await screen.findAllByRole('textbox')
    await settle()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const field = fields()[1]!
    fireEvent.change(field, { target: { value: 'Ask' } })
    await act(() => vi.advanceTimersByTimeAsync(500))
    fireEvent.change(field, { target: { value: 'Asked them.' } })
    await act(() => vi.advanceTimersByTimeAsync(999))
    expect(s.called('saveAnswer')).toEqual([])
    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(s.called('saveAnswer')).toEqual([
      [PROJECT.id, { draft: GENERATED, key: GAPS[1]!.id, answer: 'Asked them.' }],
    ])
    fireEvent.change(field, { target: { value: 'Asked them twice.' } })
    fireEvent.blur(field)
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(s.called('saveAnswer')).toHaveLength(2)
    await act(() => vi.advanceTimersByTimeAsync(2_000))
    expect(s.called('saveAnswer')).toHaveLength(2)
  })

  // MINORS m153: a save refused (our agent's route not yet holding the draft: 404) is never lost.
  const refusedOnce = () => {
    let failing = true
    return {
      save: () =>
        failing
          ? ((failing = false), Promise.reject(new OurRefusal('NOT_FOUND', 404)))
          : Promise.resolve(),
    }
  }
  const saved = (s: ReturnType<typeof show>) =>
    s.called('saveAnswer').map(([, body]) => (body as { answer: string }).answer)

  it('a save refused is tried again as they leave the field, then not again (minors m153)', async () => {
    const s = show(DRAFTED, fakes(refusedOnce()))
    await screen.findAllByRole('textbox')
    await settle()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const field = fields()[1]!
    fireEvent.change(field, { target: { value: 'Asked them.' } })
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(saved(s)).toEqual(['Asked them.'])
    fireEvent.blur(field)
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(saved(s)).toEqual(['Asked them.', 'Asked them.'])
    fireEvent.blur(field)
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(saved(s)).toHaveLength(2)
  })

  it('a save refused is tried again at the next read, while our agent is at it (minors m153)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const s = show(
      DRAFTED,
      fakes({
        ...refusedOnce(),
        view: () =>
          Promise.resolve({ suggesting: true, suggested: false, answers: rowsOf() }),
      }),
    )
    await act(() => vi.advanceTimersByTimeAsync(0))
    fireEvent.change(fields()[1]!, { target: { value: 'Asked them.' } })
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(saved(s)).toEqual(['Asked them.'])
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(s.called('assessment')).toHaveLength(2)
    expect(saved(s)).toEqual(['Asked them.', 'Asked them.'])
  })

  it('a save refused while our agent’s first request is on its way is tried again when it answers (minors m153)', async () => {
    let answer!: () => void
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const s = show(
      DRAFTED,
      fakes({
        ...refusedOnce(),
        view: () => Promise.resolve({ suggesting: false, suggested: false, answers: [] }),
        suggest: () =>
          new Promise<AnswerRow[]>((resolve) => (answer = () => resolve(rowsOf()))),
      }),
    )
    await act(() => vi.advanceTimersByTimeAsync(0))
    fireEvent.change(fields()[1]!, { target: { value: 'Asked them.' } })
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(saved(s)).toEqual(['Asked them.'])
    await act(async () => answer())
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(saved(s)).toEqual(['Asked them.', 'Asked them.'])
  })

  it('newer words typed while a save was refused are what is saved next, never the older (minors m153)', async () => {
    let refuse!: () => void
    let first = true
    const s = show(
      DRAFTED,
      fakes({
        save: () =>
          first
            ? ((first = false),
              new Promise<void>(
                (_, reject) => (refuse = () => reject(new OurRefusal('NOT_FOUND', 404))),
              ))
            : Promise.resolve(),
      }),
    )
    await screen.findAllByRole('textbox')
    await settle()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const field = fields()[1]!
    fireEvent.change(field, { target: { value: 'Asked them.' } })
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    fireEvent.change(field, { target: { value: 'Asked them twice.' } })
    await act(async () => refuse())
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(saved(s)).toEqual(['Asked them.', 'Asked them twice.'])
  })

  it('an older save refused after a newer one was kept is never saved again over it (the review’s Minor 4)', async () => {
    let refuse!: () => void
    let first = true
    const s = show(
      DRAFTED,
      fakes({
        save: () =>
          first
            ? ((first = false),
              new Promise<void>(
                (_, reject) => (refuse = () => reject(new OurRefusal('NOT_FOUND', 404))),
              ))
            : Promise.resolve(),
      }),
    )
    await screen.findAllByRole('textbox')
    await settle()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const field = fields()[1]!
    fireEvent.change(field, { target: { value: 'Asked them.' } })
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    fireEvent.change(field, { target: { value: 'Asked them twice.' } })
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(saved(s)).toEqual(['Asked them.', 'Asked them twice.'])
    await act(async () => refuse())
    fireEvent.blur(field)
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(saved(s)).toEqual(['Asked them.', 'Asked them twice.'])
  })

  it('a paste over the platform’s bound is kept whole and counted, never cut, never saved, and holds the send', async () => {
    const s = show(DRAFTED)
    await screen.findAllByRole('textbox')
    for (const field of fields())
      fireEvent.change(field, { target: { value: 'An answer.' } })
    const long = 'x'.repeat(2_001)
    fireEvent.change(fields()[0]!, { target: { value: long } })
    expect(fields()[0]!.value).toBe(long)
    expect(fields()[0]!.getAttribute('maxlength')).toBeNull()
    expect((sendButton() as HTMLButtonElement).disabled).toBe(true)
    fireEvent.blur(fields()[0]!)
    await settle()
    expect(
      s.called('saveAnswer').map(([, body]) => (body as { key: string }).key),
    ).not.toContain(GAPS[0]!.id)
  })
})

describe('[Send it to the Manifest team]', () => {
  const answerAll = () =>
    fields().forEach((field, i) =>
      i === 0
        ? undefined
        : fireEvent.change(field, { target: { value: ` Answer ${i}. ` } }),
    )

  it('held, and said why, while any question has no answer (FE-46 (ii): every gap answered)', async () => {
    show(DRAFTED)
    // Said once our agent's answers are in, which is after the fields are drawn.
    await screen.findByText(w.everyQuestion)
    expect((sendButton() as HTMLButtonElement).disabled).toBe(true)
    answerAll()
    expect((sendButton() as HTMLButtonElement).disabled).toBe(false)
    expect(screen.queryByText(w.everyQuestion)).toBeNull()
  })

  it('while our agent is still at it, the fields empty: nothing said of answers yet (minors m155)', async () => {
    show(
      DRAFTED,
      fakes({
        view: () => Promise.resolve({ suggesting: false, suggested: false, answers: [] }),
        suggest: () => new Promise<never>(() => undefined),
      }),
    )
    await screen.findByText(w.suggesting)
    expect(screen.queryByText(w.everyQuestion)).toBeNull()
    expect((sendButton() as HTMLButtonElement).disabled).toBe(true)
  })

  it('our agent failed: theirs to write, so why is said at once (minors m155)', async () => {
    show(
      DRAFTED,
      fakes({
        view: () => Promise.resolve({ suggesting: false, suggested: false, answers: [] }),
        suggest: () => Promise.reject(new OurRefusal('MODEL_UNREACHABLE', 502)),
      }),
    )
    await screen.findByText(w.couldntSuggest)
    expect(screen.getByText(w.everyQuestion)).toBeTruthy()
  })

  it('once suggestions are in, each field still empty is marked, and described by why (minors m155)', async () => {
    show(DRAFTED)
    await screen.findAllByRole('textbox')
    await settle()
    const why = screen.getByText(w.everyQuestion)
    const marked = (field: HTMLTextAreaElement) =>
      field.getAttribute('aria-invalid') === 'true' &&
      (field.getAttribute('aria-describedby') ?? '').split(' ').includes(why.id)
    expect(why.id).not.toBe('')
    expect(fields().map(marked)).toEqual(GAPS.map((_, i) => i !== 0))
    fireEvent.change(fields()[1]!, { target: { value: 'Asked them.' } })
    expect(marked(fields()[1]!)).toBe(false)
  })

  it('sends the draft read and exactly the answers on screen, in the draft’s order, a fresh key each press; the page reads again', async () => {
    const s = show(DRAFTED)
    await screen.findAllByRole('textbox')
    answerAll()
    fireEvent.click(sendButton()!)
    expect(await screen.findByText(w.sending)).toBeTruthy()
    await settle()
    const expected = {
      draftGeneratedAt: GENERATED,
      answers: GAPS.map((gap, i) => ({
        gapId: gap.id,
        answer: i === 0 ? SUGGESTION : `Answer ${i}.`,
      })),
    }
    expect(s.called('sendPrivacyAssessment')).toEqual([
      [PROJECT.id, expected, expect.any(String)],
    ])
    expect(s.onChanged).toHaveBeenCalled()
    fireEvent.click(sendButton()!)
    await settle()
    const keys = s.called('sendPrivacyAssessment').map((c) => c[2])
    expect(keys).toHaveLength(2)
    expect(keys[0]).not.toBe(keys[1])
  })

  it('a suggestion they changed is sent as they changed it, never as suggested', async () => {
    const s = show(DRAFTED)
    await screen.findAllByRole('textbox')
    answerAll()
    fireEvent.change(fields()[0]!, { target: { value: 'Names only, nothing else.' } })
    fireEvent.click(sendButton()!)
    await settle()
    const [[, body]] = s.called('sendPrivacyAssessment') as [
      [string, { answers: { answer: string }[] }],
    ]
    expect(body.answers[0]!.answer).toBe('Names only, nothing else.')
  })

  it('drafted again elsewhere (409 LAUNCH_DRAFT_CHANGED): said, and the page reads again', async () => {
    const s = show(
      DRAFTED,
      fakes({ send: () => Promise.reject(refused(409, 'LAUNCH_DRAFT_CHANGED')) }),
    )
    await screen.findAllByRole('textbox')
    answerAll()
    fireEvent.click(sendButton()!)
    expect(await screen.findByText(w.draftedAgain)).toBeTruthy()
    expect(s.onChanged).toHaveBeenCalled()
    expect(reports).toEqual([])
  })

  it.each(['LAUNCH_RECORD_SUBMITTED', 'LAUNCH_TRANSITION_INVALID'])(
    'sent from elsewhere (409 %s): the page reads again, and its reading says so',
    async (code) => {
      const s = show(DRAFTED, fakes({ send: () => Promise.reject(refused(409, code)) }))
      await screen.findAllByRole('textbox')
      answerAll()
      fireEvent.click(sendButton()!)
      await settle()
      expect(s.onChanged).toHaveBeenCalled()
      expect(screen.queryByRole('alert')).toBeNull()
      expect(reports).toEqual([])
    },
  )

  it('anything else: in our words, with a reference, and every answer kept', async () => {
    show(DRAFTED, fakes({ send: () => Promise.reject(refused(500, 'INTERNAL')) }))
    await screen.findAllByRole('textbox')
    answerAll()
    fireEvent.click(sendButton()!)
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(w.couldntSend)
    expect(alert.textContent).toContain(String(reports[0]!['reference']))
    expect(fields()[3]!.value).toBe(' Answer 3. ')
  })

  it('a switched-off app: said as F6 says it, never a problem', async () => {
    show(DRAFTED, fakes({ send: () => Promise.reject(refused(409, 'PROJECT_ARCHIVED')) }))
    await screen.findAllByRole('textbox')
    answerAll()
    fireEvent.click(sendButton()!)
    expect((await screen.findByRole('alert')).textContent).toContain(
      words.refused.archived(PROJECT.name),
    )
    expect(reports).toEqual([])
  })

  it('signed out: the shell’s', async () => {
    const s = show(
      DRAFTED,
      fakes({ send: () => Promise.reject(refused(401, 'UNAUTHENTICATED')) }),
    )
    await screen.findAllByRole('textbox')
    answerAll()
    fireEvent.click(sendButton()!)
    await settle()
    expect(s.expire).toHaveBeenCalled()
  })

  it('no machinery on the card, the closed disclosures left out', async () => {
    const s = show(DRAFTED)
    await screen.findAllByRole('textbox')
    expect(machineryIn(openText(s.container))).toEqual([])
  })
})

/**
 * THE NEXT READING (the review's I1 and I2): the page reads again after every press, and the card is
 * drawn again from that reading's step, as `going-live.tsx` draws it.
 */
describe('the next reading, after a press', () => {
  const SENT: PA = {
    ...DRAFTED,
    state: 'sent',
    sentAt: '2026-10-04T17:00:00.000Z',
    sentBy: { id: 'u-1', displayName: 'Instructor One' },
    gapAnswers: fixtures.ASSESSMENT_ANSWERS_SENT,
  }
  const again = (s: ReturnType<typeof show>, record: PA | null) =>
    s.rerender(
      <AssessmentCard
        step={stepFor(record)}
        platform={s.platform}
        ours={s.ours}
        project={PROJECT}
        stale={null}
        expire={s.expire}
        onChanged={s.onChanged}
      />,
    )
  const answerEvery = () =>
    fields().forEach((field, i) =>
      i === 0
        ? undefined
        : fireEvent.change(field, { target: { value: `Answer ${i}.` } }),
    )

  it('[Start], then [Send]: the sent step draws what they sent, and no form is left behind (I1)', async () => {
    const s = show(
      null,
      fakes({
        view: () => Promise.resolve({ suggesting: false, suggested: false, answers: [] }),
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: w.start }))
    await screen.findAllByRole('textbox')
    await settle()
    answerEvery()
    fireEvent.click(sendButton()!)
    await settle()
    expect(s.called('sendPrivacyAssessment')).toHaveLength(1)
    again(s, SENT)
    await settle()
    expect(fields()).toEqual([])
    expect(sendButton()).toBeNull()
    expect(s.container.querySelector('details summary')?.textContent).toContain(
      w.whatYouSent,
    )
  })

  it('sent from elsewhere while it was open (409 LAUNCH_TRANSITION_INVALID): the sent step, no form (I1)', async () => {
    const s = show(
      null,
      fakes({
        view: () => Promise.resolve({ suggesting: false, suggested: false, answers: [] }),
        send: () => Promise.reject(refused(409, 'LAUNCH_TRANSITION_INVALID')),
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: w.start }))
    await screen.findAllByRole('textbox')
    await settle()
    answerEvery()
    fireEvent.click(sendButton()!)
    await settle()
    again(s, SENT)
    await settle()
    expect(fields()).toEqual([])
    expect(sendButton()).toBeNull()
  })

  it('drafted again elsewhere (409 LAUNCH_DRAFT_CHANGED): the words stay with the new draft the page reads, and it is read for (I2)', async () => {
    const s = show(
      DRAFTED,
      fakes({ send: () => Promise.reject(refused(409, 'LAUNCH_DRAFT_CHANGED')) }),
    )
    await screen.findAllByRole('textbox')
    await settle()
    answerEvery()
    fireEvent.click(sendButton()!)
    expect(await screen.findByText(w.draftedAgain)).toBeTruthy()
    const NEWER = '2026-10-04T09:00:00.000Z'
    again(s, { ...DRAFTED, draft: fixtures.assessmentDraft(NEWER) })
    await screen.findAllByRole('textbox')
    await settle()
    expect(screen.getByText(w.draftedAgain)).toBeTruthy()
    expect(s.called('assessment').at(-1)).toEqual([PROJECT.id, NEWER])
  })

  // THE WHOLE-BRANCH REVIEW'S I2 (F5b sitting 5): a tab left open while the record went on. Sent back
  // by the Privacy Office after it went to UBC: theirs to start again (Task 2), never the draft this
  // card made before, offered for sending with no stale check.
  const BACK: PA = {
    ...SENT,
    state: 'draft',
    submittedAt: '2026-10-05T16:00:00.000Z',
    submittedBy: { id: 'u-9', displayName: 'Operator One' },
    updatedAt: '2026-10-05T18:00:00.000Z',
  }

  it('[Start], [Send], then sent back while the tab stayed open: [Start] again, never the old draft’s fields (the whole-branch review’s I2)', async () => {
    const s = show(
      null,
      fakes({
        view: () => Promise.resolve({ suggesting: false, suggested: false, answers: [] }),
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: w.start }))
    await screen.findAllByRole('textbox')
    await settle()
    answerEvery()
    fireEvent.click(sendButton()!)
    await settle()
    again(s, SENT)
    await settle()
    expect(stepFor(BACK).kind).toBe('sent-back')
    again(s, BACK)
    await settle()
    expect(fields()).toEqual([])
    expect(sendButton()).toBeNull()
    expect(screen.getByRole('button', { name: w.start })).toBeTruthy()
  })

  it('the same when the page never read it sent (a hidden tab reads only when shown again): [Start], never the old draft (I2)', async () => {
    const s = show(
      null,
      fakes({
        view: () => Promise.resolve({ suggesting: false, suggested: false, answers: [] }),
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: w.start }))
    await screen.findAllByRole('textbox')
    await settle()
    // The reading has the draft: the platform stamped the record as it drafted it.
    again(s, { ...DRAFTED, updatedAt: GENERATED })
    await settle()
    answerEvery()
    fireEvent.click(sendButton()!)
    await settle()
    expect(s.called('sendPrivacyAssessment')).toHaveLength(1)
    again(s, BACK)
    await settle()
    expect(fields()).toEqual([])
    expect(sendButton()).toBeNull()
    expect(screen.getByRole('button', { name: w.start })).toBeTruthy()
  })

  // THE WHOLE-BRANCH REVIEW'S I3: sent from another tab while this one offers [Start] or [Draft it
  // again] (Review Focus 1): said in our words while the reading stands as it was, and read again;
  // never a fault, never reported. The registration card's `READ_AGAIN`, the same words.
  const moved = words.goingLive.registration.refused.moved
  it('[Start] refused 409 LAUNCH_RECORD_SUBMITTED: why is said while the reading stands, the page reads again, nothing reported (I3)', async () => {
    const s = show(
      null,
      fakes({ draft: () => Promise.reject(refused(409, 'LAUNCH_RECORD_SUBMITTED')) }),
    )
    fireEvent.click(screen.getByRole('button', { name: w.start }))
    await settle()
    expect(s.onChanged).toHaveBeenCalledTimes(1)
    again(s, null)
    await settle()
    expect(screen.getByText(moved)).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(reports).toEqual([])
    again(s, SENT)
    await settle()
    expect(screen.queryByText(moved)).toBeNull()
  })

  it('[Draft it again] refused 409 LAUNCH_RECORD_SUBMITTED: the same (I3)', async () => {
    const s = show(
      DRAFTED,
      fakes({ draft: () => Promise.reject(refused(409, 'LAUNCH_RECORD_SUBMITTED')) }),
      {},
      'changed',
    )
    fireEvent.click(
      screen.getByRole('button', { name: words.goingLive.stale.draftAgain }),
    )
    await settle()
    expect(s.onChanged).toHaveBeenCalledTimes(1)
    expect(screen.getByText(moved)).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(reports).toEqual([])
  })

  // THE WHOLE-BRANCH REVIEW'S M5: "drafted again a moment ago" is someone else's draft; their own
  // [Draft it again] is theirs, and no longer says it.
  it('their own [Draft it again] after a draft made elsewhere: “drafted again” is no longer said (M5)', async () => {
    const NEWER = '2026-10-04T09:00:00.000Z'
    const NEWEST = '2026-10-05T18:30:00.000Z'
    const s = show(
      DRAFTED,
      fakes({
        send: () => Promise.reject(refused(409, 'LAUNCH_DRAFT_CHANGED')),
        draft: () =>
          Promise.resolve({ ...DRAFTED, draft: fixtures.assessmentDraft(NEWEST) }),
      }),
    )
    await screen.findAllByRole('textbox')
    await settle()
    answerEvery()
    fireEvent.click(sendButton()!)
    expect(await screen.findByText(w.draftedAgain)).toBeTruthy()
    // The page reads the draft made elsewhere, from a version since gone from trying-out.
    s.rerender(
      <AssessmentCard
        step={stepFor({ ...DRAFTED, draft: fixtures.assessmentDraft(NEWER) })}
        platform={s.platform}
        ours={s.ours}
        project={PROJECT}
        stale="changed"
        expire={s.expire}
        onChanged={s.onChanged}
      />,
    )
    await settle()
    fireEvent.click(
      screen.getByRole('button', { name: words.goingLive.stale.draftAgain }),
    )
    await screen.findAllByRole('textbox')
    await settle()
    expect(screen.queryByText(w.draftedAgain)).toBeNull()
  })
})

describe('sent: what they sent, read back from the record (FE-46 keeps it)', () => {
  it('no field and no send; a closed disclosure holds each answer under its question', async () => {
    const sent: PA = {
      ...DRAFTED,
      state: 'sent',
      sentAt: '2026-10-04T17:00:00.000Z',
      sentBy: { id: 'u-1', displayName: 'Instructor One' },
      gapAnswers: fixtures.ASSESSMENT_ANSWERS_SENT,
    }
    const s = show(sent)
    await settle()
    expect(fields()).toEqual([])
    expect(sendButton()).toBeNull()
    expect(s.called('assessment')).toEqual([])
    const details = s.container.querySelector('details')!
    expect(details.open).toBe(false)
    expect(details.querySelector('summary')?.textContent).toContain(w.whatYouSent)
    for (const { gapId, answer } of fixtures.ASSESSMENT_ANSWERS_SENT) {
      expect(details.textContent).toContain(answer)
      expect(details.textContent).toContain(gapWords(gapId) ?? '')
    }
    expect(machineryIn(openText(s.container))).toEqual([])
  })
})

describe('sent back by the Privacy Office: Start drafts it again', () => {
  it('the step says why; [Start] drafts afresh', async () => {
    const back: PA = {
      ...DRAFTED,
      sentAt: '2026-09-18T16:45:00.000Z',
      submittedAt: '2026-09-18T19:00:00.000Z',
      draft: fixtures.assessmentDraft('2026-09-18T09:00:00.000Z'),
    }
    const s = show(back)
    expect(stepFor(back).kind).toBe('sent-back')
    fireEvent.click(screen.getByRole('button', { name: w.start }))
    await settle()
    expect(s.called('draftPrivacyAssessment')).toHaveLength(1)
    expect(within(s.container).queryAllByRole('textbox').length).toBeGreaterThan(0)
  })
})

/**
 * F5b TASK 7: THE ASSESSMENT'S CARD GAINS `changed` (Decision 12): a draft drawn from a version no
 * longer on trying-out is drafted again, never sent; the new draft is theirs to check and send.
 */
describe('a draft drawn from a version no longer on trying-out (Task 7, Decision 12)', () => {
  const st = words.goingLive.stale

  it('says so, with [Draft it again] and no fields or send', async () => {
    show(DRAFTED, fakes(), {}, 'changed')
    expect(screen.getByText(st.changed)).toBeTruthy()
    expect(screen.queryByRole('button', { name: w.send })).toBeNull()
    expect(fields()).toEqual([])
    expect(screen.getByRole('button', { name: st.draftAgain })).toBeTruthy()
  })

  it('[Draft it again] drafts it in their session, then the new draft is theirs to check and send', async () => {
    const NEWER = fixtures.assessmentDraft('2026-10-05T18:00:00.000Z')
    const s = show(
      DRAFTED,
      fakes({ draft: () => Promise.resolve({ ...DRAFTED, draft: NEWER }) }),
      {},
      'changed',
    )
    await act(async () => screen.getByRole('button', { name: st.draftAgain }).click())
    await settle()
    expect(s.called('draftPrivacyAssessment')).toEqual([[PROJECT.id, expect.any(String)]])
    expect(s.onChanged).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(st.changed)).toBeNull()
    expect(await screen.findAllByRole('textbox')).toHaveLength(GAPS.length)
  })

  it('any other staleness is not the assessment’s: its draft stands', async () => {
    for (const stale of ['before-approval', 'nothing-on-trying-out', null] as const) {
      show(DRAFTED, fakes(), {}, stale)
      expect(screen.queryByText(st.changed)).toBeNull()
      expect(await screen.findAllByRole('textbox')).toHaveLength(GAPS.length)
      cleanup()
    }
  })
})

/**
 * MINORS m151: EVERY PRESS GIVES WAY TO A WORKING CHIP, so the focus falls to the page. A press
 * that fails gives it back to its own button (only if it was lost: m4's rule); a draft it drew
 * takes it to the draft's own first sentence, read on from there. Our agent failing by itself,
 * with nobody pressing, takes nobody's focus.
 */
describe('the focus after a press (minors m151)', () => {
  const st = words.goingLive.stale
  const pressFocused = async (button: HTMLElement) => {
    button.focus()
    await act(async () => button.click())
    await settle()
  }
  const button = (name: string) => screen.getByRole('button', { name })

  it('[Start] that fails: back on [Start], the alert still saying why', async () => {
    show(null, fakes({ draft: () => Promise.reject(refused(503, 'SOURCE_UNREACHABLE')) }))
    await pressFocused(button(w.start))
    expect(screen.getByRole('alert').textContent).toContain(w.couldntStart)
    expect(document.activeElement).toBe(button(w.start))
  })

  it('[Start] that draws a draft: on its first sentence, never the page', async () => {
    show(null)
    await pressFocused(button(w.start))
    expect(document.activeElement).toBe(screen.getByText(w.filledIn))
  })

  it('[Draft it again] that fails: back on it; that draws a draft: on its first sentence', async () => {
    let fail = true
    const NEWER = fixtures.assessmentDraft('2026-10-05T18:00:00.000Z')
    show(
      DRAFTED,
      fakes({
        draft: () =>
          fail
            ? Promise.reject(refused(503, 'SOURCE_UNREACHABLE'))
            : Promise.resolve({ ...DRAFTED, draft: NEWER }),
      }),
      {},
      'changed',
    )
    await pressFocused(button(st.draftAgain))
    expect(document.activeElement).toBe(button(st.draftAgain))
    fail = false
    await pressFocused(button(st.draftAgain))
    expect(document.activeElement).toBe(screen.getByText(w.filledIn))
  })

  it('[Send it to the Manifest team] that fails: back on it, every answer kept', async () => {
    show(DRAFTED, fakes({ send: () => Promise.reject(refused(500, 'INTERNAL')) }))
    await screen.findAllByRole('textbox')
    fields().forEach((field, i) =>
      i === 0
        ? undefined
        : fireEvent.change(field, { target: { value: `Answer ${i}.` } }),
    )
    await pressFocused(button(w.send))
    expect(screen.getByRole('alert').textContent).toContain(w.couldntSend)
    expect(document.activeElement).toBe(button(w.send))
  })

  it('[Try again] that fails: back on it; our agent failing by itself first took nobody’s focus', async () => {
    show(
      DRAFTED,
      fakes({
        view: () => Promise.resolve({ suggesting: false, suggested: false, answers: [] }),
        suggest: () => Promise.reject(new OurRefusal('MODEL_UNREACHABLE', 502)),
      }),
    )
    await screen.findByText(w.couldntSuggest)
    await settle()
    expect(document.activeElement).toBe(document.body)
    await pressFocused(button(w.tryAgain))
    expect(await screen.findByText(w.couldntSuggest)).toBeTruthy()
    expect(document.activeElement).toBe(button(w.tryAgain))
  })
})
