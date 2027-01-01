// @vitest-environment jsdom
import { ManifestApiError, type Schemas } from '@manifest/contract'
import type {
  Conversation,
  Intake,
  PlanView,
  Progress,
} from '@manifest-app/server/progress'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../app.js'
import { OurRefusal, type Ours, type StreamSource } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { words } from '../../words.js'
import { machineryIn } from '../machinery.js'

/** The reference's line, the reference kept whole in an element of its own (minors m6). */
const referenceLine = (reference: string) => (_: string, element: Element | null) =>
  element?.textContent === words.reference.line(reference) &&
  element.querySelector('.support-ref__code')?.textContent === reference

/**
 * MOMENT 5 (F2 Task 9), through the whole App: the plan written, corrected and agreed, with
 * our API and the stream stood in for, so every press can be seen reaching our server and
 * every frame seen changing the page. The words are the walk-through's, and Rich's.
 */
const ME: Schemas['Me'] = {
  id: '11111111-1111-4111-8111-111111111111',
  puid: 'ins000001',
  displayName: 'Instructor One',
  email: 'instructor@example.test',
  role: 'member',
  mayBuild: true,
}
const PROJECT = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Reading responses',
  slug: 'reading-responses',
  blueprint: 'node-ts-mongo@1',
}
const CONVERSATION: Conversation = {
  id: 'c-1',
  personId: ME.id,
  projectId: PROJECT.id,
  title: 'First build',
  state: 'making',
  description: "A page where students post a response to the week's reading.",
  createdAt: '2026-09-27T20:00:00.000Z',
  updatedAt: '2026-09-27T20:00:00.000Z',
}
const INTAKE: Intake = {
  round: 1,
  understood: null,
  answers: {},
  skipped: [],
  asked: [],
  stories: null,
  names: null,
  namesAsked: 0,
  blueprint: null,
  project: PROJECT,
  looks: null,
  asksLooks: false,
}
const PLAN: PlanView = {
  studentsSee: 'One page listing the weeks.',
  youSee: 'Every response for a week on one page.',
  itKeeps: 'The text students write, their name, and when they posted it.',
  whoGetsIn: "Anyone with a CWL can sign in. We can't limit it to your class yet.",
  ai: 'None. You didn’t ask for it.',
  assumed: ['Twelve weeks, matching a standard term'],
  onlyYouKnow: [
    { id: 'late', ask: 'Is a late post still a post, or does it close at the deadline?' },
    { id: 'ta', ask: 'Should a TA see everything you see?' },
  ],
  changed: [],
}

class FakeSource implements StreamSource {
  readyState = 0
  onmessage: ((event: MessageEvent<string>) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  close() {
    this.readyState = 2
  }
}

const never = () => new Promise<never>(() => undefined)

function stage(options: { mint?: (n: number) => unknown } = {}) {
  const sources: FakeSource[] = []
  const calls: [string, ...unknown[]][] = []
  const watches: { ready: () => void; fail: () => void; closed: boolean }[] = []
  let mints = 0
  const platform: Platform = {
    getMe: () => Promise.resolve(ME),
    listProjects: () => Promise.resolve([]),
    getProject: never,
    getRelease: never,
    listEnvironments: never,
    listInstances: never,
    listIncidents: never,
    startIntakeSession: () => {
      calls.push(['startIntakeSession'])
      return never()
    },
    endIntakeSession: never,
    checkSlug: never,
    listBlueprints: never,
    createProject: never,
    mintToken: (projectId, body, key) => {
      calls.push(['mintToken', projectId, body, key])
      mints++
      const trouble = options.mint?.(mints)
      if (trouble !== undefined) return Promise.reject(trouble)
      return Promise.resolve({
        token: { id: `t-${mints}` },
        secret: `mft_test_${mints}`,
      } as Schemas['MintedToken'])
    },
    deploy: never,
    listAppSecrets: never,
    setAppSecret: never,
    runRehearsal: () => new Promise<never>(() => undefined),
    runLoadRehearsal: () => new Promise<never>(() => undefined),
    getLoadRehearsal: () => new Promise<never>(() => undefined),
    listLoadRehearsals: () => new Promise<never>(() => undefined),
    getLaunchReadiness: never,
    getLaunchRecords: never,
    getApproval: never,
    requestApproval: never,
    draftPrivacyAssessment: never,
    sendPrivacyAssessment: never,
    draftIamRegistration: never,
    sendIamRegistration: never,
    getBuild: never,
    getSpec: never,
    getEnvironment: never,
    listMembers: never,
    revokeToken: never,
    addMember: never,
    removeMember: never,
    listTokens: never,
    listPendingActions: never,
    confirmPendingAction: never,
    rejectPendingAction: never,
    archiveProject: never,
    restoreProject: never,
    deleteProject: never,
    watchProject: (projectId) => {
      calls.push(['watchProject', projectId])
      let ready!: () => void
      let fail!: () => void
      const settled = new Promise<void>((resolve, reject) => {
        ready = resolve
        fail = () => reject(new Error('closed'))
      })
      settled.catch(() => undefined)
      const watch = { ready, fail, closed: false }
      watches.push(watch)
      return { ready: settled, close: () => void (watch.closed = true) }
    },
  }
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args])
      return Promise.resolve()
    }
  const ours: Ours = {
    startConversation: never,
    readConversation: never,
    handIntakeKey: never,
    intake: never,
    stories: never,
    storiesWrong: never,
    looks: never,
    showMockups: never,
    skipMockups: never,
    chooseMockup: never,
    resumeMockups: never,
    changeMockup: never,
    mockupPage: never,
    names: never,
    blueprint: never,
    handProject: record('handProject') as Ours['handProject'],
    plan: record('plan') as Ours['plan'],
    correct: record('correct') as Ours['correct'],
    agree: record('agree') as Ours['agree'],
    build: record('build') as Ours['build'],
    message: record('message') as Ours['message'],
    answer: record('answer') as Ours['answer'],
    stop: record('stop') as Ours['stop'],
    startChange: never,
    conversationsOn: never,
    conversationFor: never,
    askedSecrets: never,
    fixFor: never,
    agreedRows: never,
    fixForDryRun: () => Promise.resolve(null),
    fixForOutage: () => Promise.resolve(null),
    fixForLoadRehearsal: () => Promise.resolve(null),
    changeForRefusal: never,
    changeForAttribute: never,
    keeping: never,
    handWatch: never,
    minted: never,
    theirAgents: never,
    keepAgent: never,
    leave: never,
    needs: never,
    since: never,
    history: never,
    forget: never,
    suggest: never,
    assessment: never,
    saveAnswer: never,
    events: () => {
      const source = new FakeSource()
      sources.push(source)
      return source
    },
  }
  const say = (frame: Progress) =>
    act(() => {
      const source = sources.at(-1)!
      source.readyState = 1
      source.onmessage?.(new MessageEvent('message', { data: JSON.stringify(frame) }))
    })
  const state = (
    conversation: Partial<Conversation>,
    plan: { version: number; plan: PlanView; smaller?: boolean } | null = null,
  ) =>
    say({
      kind: 'state',
      conversation: { ...CONVERSATION, ...conversation, byName: ME.displayName },
      intake: INTAKE,
      plan: plan === null ? null : { smaller: false, ...plan },
      round: null,
      thread: [],
      piece: null,
      line: null,
      mockups: null,
    })
  const called = (name: string) =>
    calls.filter((c) => c[0] === name).map((c) => c.slice(1))
  return { platform, ours, say, state, called, sources, watches }
}

const reports: Record<string, unknown>[] = []
beforeEach(() => {
  reports.length = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/problems') {
        const report = JSON.parse(String(init?.body)) as Record<string, unknown>
        // Our server's own rule for a report's operation (api/problems.ts).
        if (
          report['operation'] !== null &&
          !/^[a-z][A-Za-z0-9]{0,63}$/.test(String(report['operation']))
        )
          return new Response(null, { status: 400 })
        reports.push(report)
      }
      return new Response(null, { status: 204 })
    }),
  )
  window.history.pushState({}, '', '/new/c-1')
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const text = () =>
  [...document.body.querySelectorAll('*')]
    .flatMap((el) =>
      [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? ''),
    )
    .join(' ')

async function open(s: ReturnType<typeof stage>, now = new Date('2026-09-27T20:00:00Z')) {
  render(
    <App
      platform={s.platform}
      ours={s.ours}
      timeZone="America/Vancouver"
      now={() => now}
    />,
  )
  await waitFor(() => expect(s.sources).toHaveLength(1))
}
const press = (button: HTMLElement) =>
  act(async () => {
    fireEvent.click(button)
  })
const referenceIn = (notice: HTMLElement) =>
  /quote ([0-9A-F]{4}-[0-9A-F]{4})\./.exec(notice.textContent ?? '')?.[1]
const step = (text: string) => screen.getByText(text).closest('li')!.className

/** The words Rich approved, 2026-12-21, whole. */
const WRITING =
  "Our usual model can't be reached just now, so a smaller one is writing this. It may take a few minutes."
const WROTE =
  "A smaller model wrote this plan, because our usual one couldn't be reached. Read it a little more closely than you would."
const STOPPED =
  "The smaller model we're using just now stopped before it finished. Nothing is lost. Try again now, or come back later: our usual one may be back."

describe('a smaller model writing the plan (the slower model, Task 2)', () => {
  const writing = (smaller: boolean): Progress => ({
    kind: 'step',
    step: 'writing',
    state: 'now',
    ...(smaller ? { smaller } : {}),
  })
  const none = () => {
    for (const sentence of [WRITING, WROTE, STOPPED])
      expect(screen.queryByText(sentence)).toBeNull()
  }

  it('the first sentence while it is written, the second once it is, and never on the usual model', async () => {
    const s = stage()
    await open(s)
    s.state({ state: 'planning' })
    s.say(writing(false))
    none()
    s.say(writing(true))
    expect(screen.getByRole('status').textContent).toBe(WRITING)
    expect(machineryIn(text())).toEqual([])
    // Still at work: the step has not begun again.
    expect(step(words.steps.writing)).toContain('mf-step--now')
    s.say({ kind: 'step', step: 'writing', state: 'done' })
    s.state({ state: 'plan-ready' }, { version: 1, plan: PLAN, smaller: true })
    expect(screen.queryByText(WRITING)).toBeNull()
    expect(screen.getByText(WROTE)).toBeTruthy()
    expect(machineryIn(text())).toEqual([])
    // Corrected by the usual one: gone, while it is written and after.
    s.state({ state: 'planning' }, { version: 1, plan: PLAN, smaller: true })
    s.say(writing(false))
    none()
    s.state({ state: 'plan-ready' }, { version: 2, plan: PLAN, smaller: false })
    none()
  })

  it('after a reload the plan still says it, and to another member', async () => {
    for (const personId of [ME.id, '99999999-9999-4999-8999-999999999999']) {
      const s = stage()
      await open(s)
      s.state(
        { state: 'plan-ready', personId },
        { version: 1, plan: PLAN, smaller: true },
      )
      expect(screen.getByText(WROTE)).toBeTruthy()
      cleanup()
    }
  })

  it.each(['MODEL_STALLED', 'MODEL_TOO_LONG'])(
    'stopped on it (%s): its own card, with Try again; on the usual model, today’s',
    async (code) => {
      const s = stage()
      await open(s)
      s.state({ state: 'planning' })
      s.say({ kind: 'refusal', code, reference: '0000-0C01', smaller: true })
      const card = screen.getByRole('alert')
      expect(within(card).getByText(STOPPED)).toBeTruthy()
      expect(machineryIn(text())).toEqual([])
      await press(within(card).getByRole('button', { name: 'Try again' }))
      expect(s.called('plan')).toEqual([['c-1']])
      s.say({ kind: 'refusal', code, reference: '0000-0C02' })
      none()
      expect(screen.getByRole('alert')).toBeTruthy()
    },
  )

  it('any other refusal keeps its own words', async () => {
    const s = stage()
    await open(s)
    s.state({ state: 'planning' })
    s.say({
      kind: 'refusal',
      code: 'MODEL_UNREACHABLE',
      reference: '0000-0C01',
      smaller: true,
    })
    none()
    expect(screen.getByText(words.plan.couldntWrite)).toBeTruthy()
  })
})

/** Rich's, 2026-12-21, whole. */
const PAUSED =
  "Our models can't be reached just now, so we've paused. Nothing is lost, and we'll carry on when they're back."

describe('neither model can be reached while the plan is written (Rich, 2026-12-21)', () => {
  const waits: Progress = {
    kind: 'step',
    step: 'writing',
    state: 'waiting',
    reference: '0000-0C01',
  }
  const noCarryOn = () =>
    expect(screen.queryByRole('button', { name: words.describe.carryOn })).toBeNull()

  it('his sentence, a wait and not a problem, its reference, and nothing to press; gone once a model writes', async () => {
    const s = stage()
    await open(s)
    s.state({ state: 'planning' })
    s.say(waits)
    const card = screen.getByText(PAUSED).closest('.mf-card') as HTMLElement
    expect(card.className).toContain('waiting')
    expect(referenceIn(card)).toBe('0000-0C01')
    expect(screen.queryAllByRole('button', { name: /Carry on|Try again|Stop/ })).toEqual(
      [],
    )
    expect(step(words.steps.writing)).toContain('mf-step--next')
    expect(machineryIn(text())).toEqual([])
    s.say({ kind: 'step', step: 'writing', state: 'now' })
    expect(screen.queryByText(PAUSED)).toBeNull()
    expect(step(words.steps.writing)).toContain('mf-step--now')
  })

  it('our server restarted, on a page that saw the wait: it carries on by itself, once', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const s = stage()
      render(
        <App
          platform={s.platform}
          ours={s.ours}
          timeZone="America/Vancouver"
          now={() => new Date()}
        />,
      )
      await act(() => vi.advanceTimersByTimeAsync(0))
      s.state({ state: 'planning' })
      s.say(waits)
      const again = () =>
        act(() => {
          const source = s.sources.at(-1)!
          source.readyState = 0
          source.onerror?.(new Event('error'))
        })
      // Only the connection: the server still waits, and says so at once.
      again()
      s.state({ state: 'planning' })
      await act(() => vi.advanceTimersByTimeAsync(500))
      s.say(waits)
      await act(() => vi.advanceTimersByTimeAsync(10_000))
      expect(s.called('plan')).toEqual([])
      // A restart: it waits no more.
      again()
      s.state({ state: 'planning' })
      await act(() => vi.advanceTimersByTimeAsync(10_000))
      expect(s.called('plan')).toEqual([['c-1']])
    } finally {
      vi.useRealTimers()
    }
  })

  it('a page opened after a restart presses nothing: Carry on is theirs', async () => {
    const s = stage()
    await open(s)
    s.state({ state: 'planning' })
    await new Promise((resolve) => setTimeout(resolve, 2_500))
    expect(s.called('plan')).toEqual([])
    expect(screen.getByRole('button', { name: words.describe.carryOn })).toBeTruthy()
  })

  it('another member reads the wait, with nothing to press', async () => {
    const s = stage()
    await open(s)
    s.state({ state: 'planning', personId: '99999999-9999-4999-8999-999999999999' })
    s.say(waits)
    expect(screen.getByText(PAUSED)).toBeTruthy()
    noCarryOn()
  })
})

describe('from Make it to the plan (moment 4 → 5)', () => {
  it('once Making it’s replay is done, the plan is asked for, once', async () => {
    const s = stage()
    await open(s)
    s.state({ state: 'making' })
    await waitFor(() => expect(s.watches).toHaveLength(1))
    expect(s.called('plan')).toEqual([])
    await act(async () => s.watches[0]!.ready())
    await waitFor(() => expect(s.called('plan')).toEqual([['c-1']]))
    s.state({ state: 'making' })
    expect(s.called('plan')).toHaveLength(1)
  })

  it('a stream that could not be opened never holds the plan up', async () => {
    const s = stage()
    await open(s)
    s.state({ state: 'making' })
    await waitFor(() => expect(s.watches).toHaveLength(1))
    await act(async () => s.watches[0]!.fail())
    await waitFor(() => expect(s.called('plan')).toEqual([['c-1']]))
  })
})

describe('the plan being written (moment 5’s wait)', () => {
  it('two steps, each ticking on its real completion, and nothing to press meanwhile', async () => {
    const s = stage()
    await open(s)
    s.state({ state: 'planning' })
    s.say({ kind: 'step', step: 'reading', state: 'now' })
    expect(screen.getByRole('heading', { name: PROJECT.name })).toBeTruthy()
    expect(step(words.steps.reading)).toContain('mf-step--now')
    expect(step(words.steps.writing)).toContain('mf-step--next')
    s.say({ kind: 'step', step: 'reading', state: 'done' })
    s.say({ kind: 'step', step: 'writing', state: 'now' })
    expect(step(words.steps.reading)).toContain('mf-step--done')
    expect(step(words.steps.writing)).toContain('mf-step--now')
    expect(screen.queryByRole('button', { name: words.describe.carryOn })).toBeNull()
    expect(machineryIn(text())).toEqual([])
  })

  it('Review Focus 5: nothing at work after a restart is Carry on, never a working state; our server has no token, so one is minted and handed over, and the plan asked again', async () => {
    const s = stage()
    const plans: string[] = []
    s.ours.plan = (id) => {
      plans.push(id)
      return plans.length === 1
        ? Promise.reject(new OurRefusal('TOKEN_MISSING', 409))
        : Promise.resolve()
    }
    await open(s)
    s.state({ state: 'planning' })
    expect(document.querySelector('.mf-step--now')).toBeNull()
    await press(screen.getByRole('button', { name: words.describe.carryOn }))
    await waitFor(() => expect(plans).toHaveLength(2))
    const [[projectId, mint, key]] = s.called('mintToken') as [
      [string, Schemas['MintTokenRequest'], string],
    ]
    expect(projectId).toBe(PROJECT.id)
    expect(mint.capabilities).toContain('agent:session')
    expect(key).toMatch(/^[0-9a-f-]{36}$/)
    expect(s.called('handProject')).toEqual([
      ['c-1', { projectId: PROJECT.id, token: 'mft_test_1', tokenId: 't-1' }],
    ])
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('switched off meanwhile (F6 Task 11)', () => {
  it('a new token refused PROJECT_ARCHIVED: said in words, switch it back on first; no reference, no button', async () => {
    const s = stage({
      mint: () =>
        new ManifestApiError(
          409,
          { error: { code: 'PROJECT_ARCHIVED', message: 'x' } } as never,
          'test',
        ),
    })
    s.ours.plan = () => Promise.reject(new OurRefusal('TOKEN_MISSING', 409))
    await open(s)
    s.state({ state: 'planning' })
    await press(screen.getByRole('button', { name: words.describe.carryOn }))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe(words.refused.archived(PROJECT.name))
    expect(within(alert).queryByRole('button')).toBeNull()
  })
})

describe('the plan (moment 5)', () => {
  async function planReady(s: ReturnType<typeof stage>, plan: PlanView = PLAN) {
    await open(s)
    s.state({ state: 'plan-ready' }, { version: 1, plan })
  }

  it('Here’s what we’d build: the name at the top, five rows, what we assumed, what only they know with a field each, and saying yes', async () => {
    const s = stage()
    await planReady(s)
    expect(screen.getByRole('heading', { name: PROJECT.name })).toBeTruthy()
    expect(screen.getByRole('heading', { name: words.plan.title })).toBeTruthy()
    expect(screen.getByText(words.plan.lead)).toBeTruthy()
    for (const [row, label] of Object.entries(words.plan.rows))
      expect(screen.getByText(label).closest('.plan__row')?.textContent).toContain(
        PLAN[row as keyof typeof words.plan.rows],
      )
    expect(screen.getByText(PLAN.assumed[0]!)).toBeTruthy()
    expect(screen.getByText(words.plan.onlyYouKnow(2))).toBeTruthy()
    for (const q of PLAN.onlyYouKnow) expect(screen.getByLabelText(q.ask)).toBeTruthy()
    expect(screen.getByText(words.plan.yesTitle)).toBeTruthy()
    expect(screen.getByText(words.plan.yesBody)).toBeTruthy()
    expect(screen.getByRole('button', { name: words.plan.yes })).toBeTruthy()
    expect(screen.getByRole('button', { name: words.plan.notQuite })).toBeTruthy()
    expect(screen.queryByText(words.plan.changed)).toBeNull()
    expect(machineryIn(text())).toEqual([])
  })

  it('Not quite: one sentence, sent; the plan comes back with the changed row marked, and only it', async () => {
    const s = stage()
    await planReady(s)
    await press(screen.getByRole('button', { name: words.plan.notQuite }))
    fireEvent.change(screen.getByLabelText(words.plan.correctionLabel), {
      target: { value: 'My TA should see everything too.' },
    })
    await press(screen.getByRole('button', { name: words.describe.carryOn }))
    expect(s.called('correct')).toEqual([['c-1', 'My TA should see everything too.']])
    s.state({ state: 'planning' }, { version: 1, plan: PLAN })
    s.say({ kind: 'step', step: 'reading', state: 'now' })
    expect(step(words.steps.reading)).toContain('mf-step--now')
    s.state(
      { state: 'plan-ready' },
      {
        version: 2,
        plan: {
          ...PLAN,
          youSee: 'Every response, and your TA too.',
          changed: ['youSee'],
        },
      },
    )
    const marked = [...document.querySelectorAll('.plan__row')].filter((row) =>
      row.textContent?.includes(words.plan.changed),
    )
    expect(marked.map((row) => row.textContent)).toEqual([
      expect.stringContaining(words.plan.rows.youSee),
    ])
  })

  const DETAIL = [
    '### Screens',
    '',
    'Two of them.',
    '',
    '- The list of weeks',
    '  - with the newest first',
    '- One week',
    '',
    '1. Post',
    '2. Read',
    '',
    '#### When something fails',
    '',
    '<script>alert(1)</script> <img src=x onerror=alert(2)>',
    '',
    '```',
    '## not a heading',
    '```',
  ].join('\n')
  const whole = () => screen.queryByRole('button', { name: 'Read the whole plan' })

  it('Read the whole plan opens the detail beneath the five parts, and shuts it', async () => {
    const s = stage()
    await planReady(s, { ...PLAN, detail: DETAIL })
    const button = whole()!
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('heading', { name: 'Screens' })).toBeNull()
    await press(button)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    const detail = document.getElementById(button.getAttribute('aria-controls')!)!
    expect(
      within(detail)
        .getAllByRole('heading')
        .map((h) => `${h.tagName} ${h.textContent}`),
    ).toEqual(['H3 Screens', 'H4 When something fails'])
    expect(
      [...detail.querySelectorAll('ul, ol')].map((list) => [
        list.tagName,
        [...list.children].map((item) => item.firstChild?.textContent),
      ]),
    ).toEqual([
      ['UL', ['The list of weeks', 'One week']],
      ['UL', ['with the newest first']],
      ['OL', ['Post', 'Read']],
    ])
    expect(detail.textContent).toContain('## not a heading')
    await press(button)
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('heading', { name: 'Screens' })).toBeNull()
  })

  it('what looks like markup in the detail is shown as words, never run', async () => {
    const s = stage()
    await planReady(s, { ...PLAN, detail: DETAIL })
    await press(whole()!)
    expect(document.querySelector('.plan__detail script, .plan__detail img')).toBeNull()
    expect(
      screen.getByText('<script>alert(1)</script> <img src=x onerror=alert(2)>'),
    ).toBeTruthy()
  })

  it('a code fence is closed only by the marker that opened it, and keeps how far each line is in', async () => {
    const s = stage()
    const detail = [
      '```',
      'Week 1',
      '    Post, then read',
      '~~~',
      '## still inside',
      '```',
      '### After',
      '~~~~',
      '~~~',
      '```',
      '~~~~',
      '- an item',
    ].join('\n')
    await planReady(s, { ...PLAN, detail })
    await press(whole()!)
    const shown = document.querySelector('.plan__detail')!
    expect(
      [...shown.children].map((child) => [child.tagName, child.textContent]),
    ).toEqual([
      ['P', 'Week 1\n    Post, then read\n~~~\n## still inside'],
      ['H3', 'After'],
      ['P', '~~~\n```'],
      ['UL', 'an item'],
    ])
    expect([...shown.querySelectorAll('p')].map((p) => p.className)).toEqual([
      'plan__fence',
      'plan__fence',
    ])
  })

  it('a plan from before there was any detail has no button', async () => {
    const s = stage()
    await planReady(s)
    expect(whole()).toBeNull()
  })

  it('a plan from the list asks nothing, and shows its lines only when a correction changed one', async () => {
    const s = stage()
    const stories = [
      ['S1', 'Post one response a week.'],
      ['S2', 'A student can change a response until the seminar starts.'],
    ].map(([id, text]) => ({
      id: id!,
      about: 'students' as const,
      text: text!,
      from: text!,
      instead: null,
    }))
    const plan = { ...PLAN, onlyYouKnow: [], stories }
    await planReady(s, { ...plan, storyMarks: { changed: [], removed: [] } })
    expect(screen.queryByText('This also changes what you agreed')).toBeNull()
    s.state(
      { state: 'plan-ready' },
      {
        version: 2,
        plan: {
          ...plan,
          storyMarks: { changed: ['S2'], removed: ['A late response is accepted.'] },
        },
      },
    )
    const said = screen
      .getByRole('heading', { name: 'This also changes what you agreed' })
      .closest('section')!
    expect(
      [...said.querySelectorAll('li')].map((li) => li.textContent?.replace(/\s+/g, ' ')),
    ).toEqual([
      'Changed A student can change a response until the seminar starts.',
      'Taken out A late response is accepted.',
    ])
    // Above the five parts, which it is about.
    expect(
      said.compareDocumentPosition(document.querySelector('.plan__rows')!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(machineryIn(text())).toEqual([])
  })

  it('too long to keep: said in its own words, with what they can do, and nothing to try again', async () => {
    const s = stage()
    await planReady(s)
    await press(screen.getByRole('button', { name: words.plan.yes }))
    s.say({ kind: 'step', step: 'agreeing', state: 'halted' })
    s.say({ kind: 'refusal', code: 'PLAN_TOO_LONG', reference: '0000-00A9' })
    const notice = await screen.findByRole('alert')
    expect(notice.textContent).toBe(words.plan.tooLong)
    expect(within(notice).queryByRole('button')).toBeNull()
    expect(screen.getByRole('button', { name: words.plan.notQuite })).toBeTruthy()
    expect(machineryIn(text())).toEqual([])
  })

  it('a correction past 500 characters: said, and it waits to be sent (deferred Minor, Rich: say the limits)', async () => {
    const s = stage()
    await planReady(s)
    await press(screen.getByRole('button', { name: words.plan.notQuite }))
    fireEvent.change(screen.getByLabelText(words.plan.correctionLabel), {
      target: { value: 'x'.repeat(501) },
    })
    expect(screen.getByText(words.limits.over('501', '500'))).toBeTruthy()
    const send = screen.getByRole('button', {
      name: words.describe.carryOn,
    }) as HTMLButtonElement
    expect(send.disabled).toBe(true)
  })

  it('an answer to what only they know past 500 characters: said, and Yes waits (deferred Minor, Rich: say the limits)', async () => {
    const s = stage()
    await planReady(s)
    fireEvent.change(screen.getByLabelText(PLAN.onlyYouKnow[0]!.ask), {
      target: { value: 'x'.repeat(501) },
    })
    expect(screen.getByText(words.limits.over('501', '500'))).toBeTruthy()
    const yes = screen.getByRole('button', { name: words.plan.yes }) as HTMLButtonElement
    expect(yes.disabled).toBe(true)
    expect(s.called('agree')).toEqual([])
  })

  it('Yes, build that: their answers go with it; saving, then agreed, which is the building screen (F3)', async () => {
    const s = stage()
    await planReady(s)
    fireEvent.change(screen.getByLabelText(PLAN.onlyYouKnow[0]!.ask), {
      target: { value: 'It closes at the deadline.' },
    })
    await press(screen.getByRole('button', { name: words.plan.yes }))
    expect(s.called('agree')).toEqual([
      ['c-1', { version: 1, answers: { late: 'It closes at the deadline.' } }],
    ])
    s.say({ kind: 'step', step: 'agreeing', state: 'now' })
    expect(screen.getByText(words.steps.agreeing)).toBeTruthy()
    expect(screen.queryByRole('button', { name: words.plan.yes })).toBeNull()
    s.say({ kind: 'step', step: 'agreeing', state: 'done' })
    s.state({ state: 'agreed' }, { version: 1, plan: PLAN })
    // The round starts at once (F3 Decision 11): its steps, and no "arrives next".
    expect(screen.getByText(words.building.steps.pages)).toBeTruthy()
    expect(screen.queryByText(/arrives next/)).toBeNull()
  })

  it('a commit refused: said, with its reference, and Try again sends the same answers', async () => {
    const s = stage()
    await planReady(s)
    fireEvent.change(screen.getByLabelText(PLAN.onlyYouKnow[1]!.ask), {
      target: { value: 'Yes' },
    })
    await press(screen.getByRole('button', { name: words.plan.yes }))
    s.say({ kind: 'step', step: 'agreeing', state: 'halted' })
    s.say({ kind: 'refusal', code: 'SOURCE_CONFLICT', reference: '0000-00A1' })
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(words.plan.couldntSave)).toBeTruthy()
    expect(within(notice).getByText(referenceLine('0000-00A1'))).toBeTruthy()
    await press(within(notice).getByRole('button', { name: words.describe.tryAgain }))
    expect(s.called('agree')).toEqual([
      ['c-1', { version: 1, answers: { ta: 'Yes' } }],
      ['c-1', { version: 1, answers: { ta: 'Yes' } }],
    ])
  })

  it('a window behind (409 PLAN_CHANGED): says the plan changed in another window, never a fault; nothing reported, nothing to press but Yes again, on the plan the stream brings (deferred Minor, Rich: fix it)', async () => {
    const s = stage()
    const record = s.ours.agree
    let refusals = 1
    s.ours.agree = (...args) =>
      record(...args).then(() =>
        refusals-- > 0 ? Promise.reject(new OurRefusal('PLAN_CHANGED', 409)) : undefined,
      )
    await planReady(s)
    await press(screen.getByRole('button', { name: words.plan.yes }))
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(words.plan.changedElsewhere)).toBeTruthy()
    expect(within(notice).queryByRole('button')).toBeNull()
    expect(reports).toEqual([])
    // The stream brings the latest; Yes agrees to that one.
    s.state(
      { state: 'plan-ready' },
      { version: 2, plan: { ...PLAN, changed: ['youSee'] } },
    )
    await press(screen.getByRole('button', { name: words.plan.yes }))
    expect(s.called('agree').map((c) => (c[1] as { version: number }).version)).toEqual([
      1, 2,
    ])
  })
})

describe('found on the real platform', () => {
  it('the plan asked while other work finishes is asked again once it has, without a word', async () => {
    const s = stage()
    const plans: string[] = []
    s.ours.plan = (id) => {
      plans.push(id)
      return plans.length === 1
        ? Promise.reject(new OurRefusal('CONVERSATION_BUSY', 409))
        : Promise.resolve()
    }
    await open(s)
    s.state({ state: 'making' })
    s.say({ kind: 'step', step: 'blueprint', state: 'now' })
    await waitFor(() => expect(s.watches).toHaveLength(1))
    await act(async () => s.watches[0]!.ready())
    await waitFor(() => expect(plans).toHaveLength(1))
    expect(screen.queryByRole('alert')).toBeNull()
    s.say({ kind: 'step', step: 'blueprint', state: 'done' })
    await waitFor(() => expect(plans).toHaveLength(2))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('the final review’s findings on the plan', () => {
  it('Critical 1: a correction our server refused is tried again as a correction, never agreed', async () => {
    const s = stage()
    let refusals = 1
    const correct = s.ours.correct
    s.ours.correct = (...args) =>
      refusals-- > 0
        ? Promise.reject(new OurRefusal('UNREACHABLE', null))
        : correct(...args)
    await open(s)
    s.state({ state: 'plan-ready' }, { version: 1, plan: PLAN })
    await press(screen.getByRole('button', { name: words.plan.notQuite }))
    fireEvent.change(screen.getByLabelText(words.plan.correctionLabel), {
      target: { value: 'My TA should see everything too.' },
    })
    await press(screen.getByRole('button', { name: words.describe.carryOn }))
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(words.plan.couldntWrite)).toBeTruthy()
    await press(within(notice).getByRole('button', { name: words.describe.carryOn }))
    expect(s.called('agree')).toEqual([])
    expect(s.called('correct')).toEqual([['c-1', 'My TA should see everything too.']])
  })

  it('Important 4: only the questions the plan now asks are answered, whatever was typed for an earlier version', async () => {
    const s = stage()
    await open(s)
    s.state({ state: 'plan-ready' }, { version: 1, plan: PLAN })
    fireEvent.change(screen.getByLabelText(PLAN.onlyYouKnow[1]!.ask), {
      target: { value: 'Yes' },
    })
    s.state(
      { state: 'plan-ready' },
      {
        version: 2,
        plan: { ...PLAN, onlyYouKnow: [PLAN.onlyYouKnow[0]!], changed: ['youSee'] },
      },
    )
    fireEvent.change(screen.getByLabelText(PLAN.onlyYouKnow[0]!.ask), {
      target: { value: 'It closes.' },
    })
    await press(screen.getByRole('button', { name: words.plan.yes }))
    expect(s.called('agree')).toEqual([
      ['c-1', { version: 2, answers: { late: 'It closes.' } }],
    ])
  })

  it('found on the real platform: an answer belongs to the question it was typed for, even when a correction asks another under the same id', async () => {
    const s = stage()
    await open(s)
    s.state({ state: 'plan-ready' }, { version: 1, plan: PLAN })
    fireEvent.change(screen.getByLabelText(PLAN.onlyYouKnow[0]!.ask), {
      target: { value: 'It closes at the deadline.' },
    })
    const other = 'Do you need your TA to see everything, names and answers?'
    s.state(
      { state: 'plan-ready' },
      {
        version: 2,
        plan: {
          ...PLAN,
          onlyYouKnow: [{ id: 'late', ask: other }, PLAN.onlyYouKnow[1]!],
          changed: ['youSee'],
        },
      },
    )
    expect((screen.getByLabelText(other) as HTMLInputElement).value).toBe('')
    await press(screen.getByRole('button', { name: words.plan.yes }))
    expect(s.called('agree')).toEqual([['c-1', { version: 2, answers: {} }]])
  })

  it('Important 9: a token is renewed once per failure, not once per page: after a step is done, a later refusal renews again', async () => {
    const s = stage()
    await open(s)
    s.state({ state: 'planning' })
    s.say({ kind: 'step', step: 'reading', state: 'halted' })
    s.say({ kind: 'refusal', code: 'TOKEN_REFUSED', reference: '0000-00B1' })
    await waitFor(() => expect(s.called('plan')).toHaveLength(1))
    s.say({ kind: 'step', step: 'reading', state: 'now' })
    s.say({ kind: 'step', step: 'reading', state: 'done' })
    s.say({ kind: 'step', step: 'writing', state: 'now' })
    s.say({ kind: 'step', step: 'writing', state: 'halted' })
    s.say({ kind: 'refusal', code: 'TOKEN_REFUSED', reference: '0000-00B2' })
    await waitFor(() => expect(s.called('plan')).toHaveLength(2))
    expect(s.called('mintToken')).toHaveLength(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('Important 9: a step done long ago is not progress: two refusals with nothing done between them are said, never a loop of renewals', async () => {
    const s = stage()
    await open(s)
    s.state({ state: 'planning' })
    // The first plan was written: both steps are done on this connection.
    s.say({ kind: 'step', step: 'reading', state: 'now' })
    s.say({ kind: 'step', step: 'reading', state: 'done' })
    s.say({ kind: 'step', step: 'writing', state: 'now' })
    s.say({ kind: 'step', step: 'writing', state: 'done' })
    // A correction's reading fails, is renewed, and fails again at once.
    s.say({ kind: 'step', step: 'reading', state: 'now' })
    s.say({ kind: 'step', step: 'reading', state: 'halted' })
    s.say({ kind: 'refusal', code: 'TOKEN_REFUSED', reference: '0000-00B3' })
    await waitFor(() => expect(s.called('plan')).toHaveLength(1))
    s.say({ kind: 'step', step: 'reading', state: 'now' })
    s.say({ kind: 'step', step: 'reading', state: 'halted' })
    s.say({ kind: 'refusal', code: 'TOKEN_REFUSED', reference: '0000-00B4' })
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(words.plan.couldntWrite)).toBeTruthy()
    expect(s.called('mintToken')).toHaveLength(1)
  })
})

describe('refusals while the plan is written (Rich’s words)', () => {
  async function refused(frame: Extract<Progress, { kind: 'refusal' }>) {
    const s = stage()
    await open(s)
    s.state({ state: 'planning' })
    s.say({ kind: 'step', step: 'reading', state: 'halted' })
    s.say(frame)
    return { s, notice: await screen.findByRole('alert') }
  }

  it('the allowance used up: whose it is, how much, and when it resets in their own time; needs you', async () => {
    const { s, notice } = await refused({
      kind: 'refusal',
      code: 'MODEL_BUDGET_EXHAUSTED',
      reference: '0000-0001',
      allowance: { monthlyUsd: 10, resetsAt: '2026-10-01T00:00:00.000Z' },
    })
    expect(
      within(notice).getByText(
        "You've used your $10.00 AI allowance for this month. It resets at 5pm on 30 September. Nothing is lost; this plan will be here.",
      ),
    ).toBeTruthy()
    expect(within(notice).getByText(referenceLine('0000-0001'))).toBeTruthy()
    // The plan's refusal is the plan's: moment 3's key renewal never hears it.
    expect(s.called('startIntakeSession')).toEqual([])
  })

  it('an allowance with no reset yet resets by the contract’s rule: the first of the month, UTC', async () => {
    const { notice } = await refused({
      kind: 'refusal',
      code: 'MODEL_BUDGET_EXHAUSTED',
      reference: '0000-0002',
      allowance: { monthlyUsd: 25, resetsAt: null },
    })
    expect(notice.textContent).toContain(
      "You've used your $25.00 AI allowance for this month. It resets at 5pm on 30 September.",
    )
  })

  it.each([
    ['MODEL_NOT_AVAILABLE', words.plan.waitingOnAdmin, 'carryOn'],
    ['MODEL_GATEWAY_REFUSED', words.plan.waitingOnAdmin, 'carryOn'],
    // A1: our own refusal (no model we write plans with is offered), which no administrator holds.
    [
      'PLAN_MODEL_NONE',
      "We can't write plans for this app yet: none of the AI it may use is one we write plans with. That's Manifest's to put right, not yours. Nothing is lost.",
      'carryOn',
    ],
    ['MODEL_UNREACHABLE', words.plan.couldntWrite, 'carryOn'],
    ['MODEL_ANSWER_INVALID', words.plan.didntComeOut, 'tryAgain'],
    // F5 Decision 14: a stall's own words, with Try again.
    [
      'MODEL_STALLED',
      'Our model stopped answering before it finished. Nothing is lost.',
      'tryAgain',
    ],
    [
      'MODEL_TOO_LONG',
      "Our model's answer went on far longer than any should, so we stopped it. Nothing is lost.",
      'tryAgain',
    ],
    ['INTERNAL', words.refused.body, 'carryOn'],
  ] as const)(
    '%s is said, with its reference; its button writes the plan again',
    async (code, said, button) => {
      const { s, notice } = await refused({
        kind: 'refusal',
        code,
        reference: '0000-0003',
      })
      expect(within(notice).getByText(said)).toBeTruthy()
      await press(within(notice).getByRole('button', { name: words.describe[button] }))
      expect(s.called('plan')).toEqual([['c-1']])
    },
  )

  it('a token refused is renewed once without a word, and the plan written again; twice, it is said', async () => {
    const s = stage()
    await open(s)
    s.state({ state: 'planning' })
    s.say({ kind: 'step', step: 'reading', state: 'halted' })
    s.say({ kind: 'refusal', code: 'TOKEN_REFUSED', reference: '0000-0004' })
    await waitFor(() => expect(s.called('plan')).toEqual([['c-1']]))
    expect(s.called('mintToken')).toHaveLength(1)
    expect(s.called('handProject')).toHaveLength(1)
    expect(screen.queryByRole('alert')).toBeNull()
    s.say({ kind: 'refusal', code: 'TOKEN_REFUSED', reference: '0000-0005' })
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(words.plan.couldntWrite)).toBeTruthy()
    expect(s.called('mintToken')).toHaveLength(1)
  })
})

describe('a refusal from moments 3 and 4', () => {
  it('is theirs: the plan screen never reads one that came before it', async () => {
    const s = stage()
    await open(s)
    s.state({ state: 'naming', projectId: null })
    s.say({ kind: 'refusal', code: 'MODEL_NOT_AVAILABLE', reference: '0000-0009' })
    s.state({ state: 'making' })
    await waitFor(() => expect(s.watches).toHaveLength(1))
    expect(screen.queryByText(words.plan.waitingOnAdmin)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('what our own server refuses', () => {
  it('the plan asked for and our server unreachable: said, with a reference, reported as the plan', async () => {
    const s = stage()
    s.ours.plan = () => Promise.reject(new OurRefusal('UNREACHABLE', null))
    await open(s)
    s.state({ state: 'planning' })
    await press(screen.getByRole('button', { name: words.describe.carryOn }))
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(words.plan.couldntWrite)).toBeTruthy()
    expect(reports).toContainEqual(
      expect.objectContaining({
        reference: referenceIn(notice),
        code: 'UNREACHABLE',
        operation: 'plan',
      }),
    )
  })

  it('signed out: the signed-out notice', async () => {
    const s = stage()
    s.ours.plan = () => Promise.reject(new OurRefusal('UNAUTHENTICATED', 401))
    await open(s)
    s.state({ state: 'planning' })
    await press(screen.getByRole('button', { name: words.describe.carryOn }))
    expect(await screen.findByText(words.expired.body)).toBeTruthy()
  })
})
