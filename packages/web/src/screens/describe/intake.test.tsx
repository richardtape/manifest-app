// @vitest-environment jsdom
import { ManifestApiError, type Schemas } from '@manifest/contract'
import type { Conversation, Intake, Progress } from '@manifest-app/server/progress'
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
import { WATCH_NAME } from '../keeping/watch.js'
import { rememberMadeProject } from './memory.js'

/** The reference's line, the reference kept whole in an element of its own (minors m6). */
const referenceLine = (reference: string) => (_: string, element: Element | null) =>
  element?.textContent === words.reference.line(reference) &&
  element.querySelector('.support-ref__code')?.textContent === reference

/**
 * MOMENTS 3 AND 4 (F2 Task 7), through the whole App: the platform, our API and the stream
 * stood in for, so every press can be seen reaching the right place, and every frame seen
 * changing the page. The words are the walk-through's, and Rich's for the limits.
 */
const ME: Schemas['Me'] = {
  id: '11111111-1111-4111-8111-111111111111',
  puid: 'ins000001',
  displayName: 'Instructor One',
  email: 'instructor@example.test',
  role: 'member',
  mayBuild: true,
}
const WORDS =
  "A page where students post a response to the week's reading. About 200 students."
const CONVERSATION: Conversation = {
  id: 'c-1',
  personId: ME.id,
  projectId: null,
  title: 'First build',
  state: 'describing',
  description: WORDS,
  createdAt: '2026-09-27T20:00:00.000Z',
  updatedAt: '2026-09-27T20:00:00.000Z',
}
const NOTHING_YET: Intake = {
  round: null,
  understood: null,
  answers: {},
  skipped: [],
  asked: [],
  stories: null,
  names: null,
  namesAsked: 0,
  blueprint: null,
  project: null,
  looks: null,
  asksLooks: false,
}
const Q = [
  {
    id: 'q1',
    ask: 'Can a student change a response after posting it?',
    choices: ['Yes', 'No'],
  },
  { id: 'q2', ask: 'Should a TA see everything you see?', choices: null },
]
const UNDERSTOOD = {
  questions: Q,
  restatement: "A page where your students post a response to the week's reading.",
  audience: {
    scale: 'class' as const,
    burst: 'synchronised' as const,
    from: 'About 200 students',
  },
  cannot: ['send marks to Canvas'],
}
const NAMES = [
  { name: 'Reading responses', slug: 'reading-responses' },
  { name: 'Weekly responses', slug: 'weekly-responses' },
  { name: 'Seminar reading log', slug: 'seminar-reading-log' },
]
const STARTED: Schemas['IntakeSessionStarted'] = {
  session: {
    id: '3c0d6b2e-51f4-4a8e-9d7a-2b6f0c1e4a90',
    model: 'default-chat',
    capUsd: 0.25,
    expiresAt: '2026-09-28T04:10:00.000Z',
    state: 'active',
    endedAt: null,
    createdAt: '2026-09-28T03:40:00.000Z',
  },
  key: 'sk-example-not-a-real-key',
  baseUrl: 'http://127.0.0.1:7106/v1',
}
const BLUEPRINT = {
  ref: 'node-ts-mongo@1',
  name: 'node-ts-mongo',
  majorVersion: 1,
  language: 'javascript',
  defaultPort: 3000,
  healthPath: '/healthz',
  schemaVersions: [1],
  provides: { services: ['mongodb'], authProviders: ['cwl' as const], ai: true },
  starters: [],
}
const refused = (status: number, code: string) =>
  new ManifestApiError(
    status,
    { error: { code, message: 'sha256:9b2c machinery' } } as never,
    'test',
  )

class FakeSource implements StreamSource {
  readyState = 0
  onmessage: ((event: MessageEvent<string>) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  close() {
    this.readyState = 2
  }
}

/** What the platform made, as a counting fake keyed by Idempotency-Key: a replay answers the first. */
const madeProject = (n: number, body: Schemas['CreateProjectRequest']) =>
  ({
    id: `22222222-2222-4222-8222-${String(n).padStart(12, '0')}`,
    slug: body.slug,
    name: body.name ?? body.slug,
    blueprint: body.blueprint,
  }) as Schemas['CreatedProject']

/** One subscription to a project's stream: the test says each event, then that it is ready. */
type Watch = {
  projectId: string
  onEvent: (event: { type: string }) => void
  ready: () => void
  fail: () => void
  closed: boolean
}

/** A stage: the platform, our API and the stream, each recording what reached it. */
function stage(
  options: {
    start?: () => Promise<Schemas['IntakeSessionStarted']>
    taken?: string[]
    /** Before the counting fake answers: throw to refuse; `landed` says whether the create happened. */
    create?: (n: number) => { landed: boolean; error: unknown } | undefined
    mint?: (n: number) => unknown
  } = {},
) {
  const sources: FakeSource[] = []
  const calls: [string, ...unknown[]][] = []
  const taken = new Set(options.taken ?? [])
  /** Projects made, by the key that made them: how many there really are. */
  const projects = new Map<string, Schemas['CreatedProject']>()
  const watches: Watch[] = []
  let creates = 0
  let mints = 0
  const platform: Platform = {
    getMe: () => Promise.resolve(ME),
    listProjects: () => Promise.resolve([]),
    getProject: () => new Promise(() => undefined),
    getRelease: () => new Promise(() => undefined),
    listEnvironments: () => new Promise(() => undefined),
    listInstances: () => new Promise(() => undefined),
    listIncidents: () => new Promise(() => undefined),
    startIntakeSession: (key) => {
      calls.push(['startIntakeSession', key])
      return options.start?.() ?? Promise.resolve(STARTED)
    },
    endIntakeSession: (id) => {
      calls.push(['endIntakeSession', id])
      return Promise.resolve({ ...STARTED.session, state: 'ended' as const })
    },
    checkSlug: (slug) => {
      calls.push(['checkSlug', slug])
      return Promise.resolve(
        taken.has(slug)
          ? {
              slug,
              available: false,
              reasons: [
                {
                  code: 'SLUG_TAKEN',
                  message: 'a project already has this name',
                  hint: 'Pick another name, or ask its owner to add you.',
                },
              ],
            }
          : { slug, available: true },
      )
    },
    listBlueprints: () => Promise.resolve([BLUEPRINT]),
    createProject: (body, key) => {
      calls.push(['createProject', body, key])
      creates++
      const trouble = options.create?.(creates)
      if (trouble?.landed !== false && !projects.has(key))
        projects.set(key, madeProject(projects.size + 1, body))
      if (trouble !== undefined) return Promise.reject(trouble.error)
      return Promise.resolve(projects.get(key)!)
    },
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
    deploy: () => new Promise(() => undefined),
    listAppSecrets: () => new Promise(() => undefined),
    setAppSecret: () => new Promise(() => undefined),
    runRehearsal: () => new Promise<never>(() => undefined),
    runLoadRehearsal: () => new Promise<never>(() => undefined),
    getLoadRehearsal: () => new Promise<never>(() => undefined),
    listLoadRehearsals: () => new Promise<never>(() => undefined),
    getLaunchReadiness: () => new Promise(() => undefined),
    getLaunchRecords: () => new Promise(() => undefined),
    getApproval: () => new Promise(() => undefined),
    requestApproval: () => new Promise(() => undefined),
    draftPrivacyAssessment: () => new Promise(() => undefined),
    sendPrivacyAssessment: () => new Promise(() => undefined),
    draftIamRegistration: () => new Promise(() => undefined),
    sendIamRegistration: () => new Promise(() => undefined),
    getBuild: () => new Promise(() => undefined),
    getSpec: () => new Promise(() => undefined),
    getEnvironment: () => new Promise(() => undefined),
    listMembers: () => new Promise(() => undefined),
    revokeToken: (tokenId) => {
      calls.push(['revokeToken', tokenId])
      return new Promise(() => undefined)
    },
    addMember: () => new Promise(() => undefined),
    removeMember: () => new Promise(() => undefined),
    listTokens: () => new Promise(() => undefined),
    listPendingActions: () => new Promise(() => undefined),
    confirmPendingAction: () => new Promise(() => undefined),
    rejectPendingAction: () => new Promise(() => undefined),
    archiveProject: () => new Promise(() => undefined),
    restoreProject: () => new Promise(() => undefined),
    deleteProject: () => new Promise(() => undefined),
    watchProject: (projectId, onEvent) => {
      calls.push(['watchProject', projectId])
      let ready!: () => void
      let fail!: () => void
      const settled = new Promise<void>((resolve, reject) => {
        ready = resolve
        fail = () => reject(new Error('closed before ready'))
      })
      settled.catch(() => undefined)
      const watch: Watch = {
        projectId,
        onEvent: onEvent as Watch['onEvent'],
        ready,
        fail,
        closed: false,
      }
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
    startConversation: (description) => {
      calls.push(['startConversation', description])
      return Promise.resolve({ ...CONVERSATION, description })
    },
    readConversation: (id) => Promise.resolve({ ...CONVERSATION, id }),
    handIntakeKey: record('handIntakeKey') as Ours['handIntakeKey'],
    intake: record('intake') as Ours['intake'],
    stories: record('stories') as Ours['stories'],
    storiesWrong: record('storiesWrong') as Ours['storiesWrong'],
    names: record('names') as Ours['names'],
    looks: record('looks') as Ours['looks'],
    showMockups: () => new Promise<never>(() => undefined),
    skipMockups: () => new Promise<never>(() => undefined),
    chooseMockup: () => new Promise<never>(() => undefined),
    resumeMockups: () => new Promise<never>(() => undefined),
    changeMockup: () => new Promise<never>(() => undefined),
    mockupPage: () => new Promise<never>(() => undefined),
    blueprint: record('blueprint') as Ours['blueprint'],
    handProject: record('handProject') as Ours['handProject'],
    plan: record('plan') as Ours['plan'],
    correct: record('correct') as Ours['correct'],
    agree: record('agree') as Ours['agree'],
    build: record('build') as Ours['build'],
    message: record('message') as Ours['message'],
    answer: record('answer') as Ours['answer'],
    stop: record('stop') as Ours['stop'],
    startChange: () => new Promise(() => undefined),
    conversationsOn: () => new Promise(() => undefined),
    conversationFor: () => new Promise(() => undefined),
    askedSecrets: () => new Promise(() => undefined),
    fixFor: () => new Promise(() => undefined),
    agreedRows: () => new Promise(() => undefined),
    fixForDryRun: () => Promise.resolve(null),
    fixForOutage: () => Promise.resolve(null),
    fixForLoadRehearsal: () => Promise.resolve(null),
    changeForRefusal: () => new Promise(() => undefined),
    changeForAttribute: () => new Promise(() => undefined),
    // F6 Task 8: the Keeping watch is asked about after Make it; it never answers unless a test says.
    keeping: (projectId) => {
      calls.push(['keeping', projectId])
      return new Promise(() => undefined)
    },
    handWatch: (projectId, handed) => {
      calls.push(['handWatch', projectId, handed])
      return Promise.resolve({ kept: 'new' as const })
    },
    minted: () => new Promise(() => undefined),
    theirAgents: () => new Promise(() => undefined),
    keepAgent: () => new Promise(() => undefined),
    leave: () => new Promise(() => undefined),
    needs: () => new Promise(() => undefined),
    since: () => new Promise(() => undefined),
    history: () => new Promise(() => undefined),
    forget: () => new Promise(() => undefined),
    suggest: () => new Promise(() => undefined),
    assessment: () => new Promise(() => undefined),
    saveAnswer: () => new Promise(() => undefined),
    events: () => {
      const source = new FakeSource()
      sources.push(source)
      return source
    },
  }
  /** The stream says something. */
  const say = (frame: Progress) =>
    act(() => {
      const source = sources.at(-1)!
      source.readyState = 1
      source.onmessage?.(new MessageEvent('message', { data: JSON.stringify(frame) }))
    })
  const state = (patch: Partial<Conversation>, intake: Partial<Intake> = {}) =>
    say({
      kind: 'state',
      conversation: { ...CONVERSATION, ...patch, byName: ME.displayName },
      intake: { ...NOTHING_YET, ...intake },
      plan: null,
      round: null,
      thread: [],
      piece: null,
      line: null,
      mockups: null,
    })
  const called = (name: string) =>
    calls.filter((c) => c[0] === name).map((c) => c.slice(1))
  return { platform, ours, say, state, called, calls, sources, projects, watches }
}

const reports: Record<string, unknown>[] = []
beforeEach(() => {
  reports.length = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/problems') {
        const report = JSON.parse(String(init?.body)) as Record<string, unknown>
        // Our server's own rule for a report's operation (api/problems.ts): one refused is lost.
        if (
          report['operation'] !== null &&
          !/^[a-z][A-Za-z0-9]{0,63}$/.test(String(report['operation']))
        )
          return new Response(JSON.stringify({ error: { code: 'PROBLEM_INVALID' } }), {
            status: 400,
          })
        reports.push(report)
      }
      return new Response(null, { status: 204 })
    }),
  )
  sessionStorage.clear()
  window.history.pushState({}, '', '/new')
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
    // Hostnames are allowed, in mono (C3).
    .replace(/[a-z0-9-]+\.manifest\.internal/g, '')

async function describeAndCarryOn(s: ReturnType<typeof stage>) {
  render(<App platform={s.platform} ours={s.ours} />)
  const box = await screen.findByLabelText(words.describe.label)
  fireEvent.change(box, { target: { value: WORDS } })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: words.describe.carryOn }))
  })
}

describe('Describe it (moment 3)', () => {
  it('says what to do, in the walk-through’s words, and Carry on waits for words', async () => {
    const s = stage()
    render(<App platform={s.platform} ours={s.ours} />)
    expect(
      await screen.findByRole('heading', { name: words.describe.title }),
    ).toBeTruthy()
    for (const line of [
      words.describe.lead,
      words.describe.hint,
      words.describe.asideTitle,
      words.describe.aside,
    ])
      expect(screen.getByText(line)).toBeTruthy()
    expect(
      (screen.getByRole('button', { name: words.describe.carryOn }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
    expect(document.title).toBe(words.describe.tab)
    expect(machineryIn(text())).toEqual([])
    // No conversation yet, so no stream is opened.
    expect(s.sources).toHaveLength(0)
  })

  it('Carry on: the conversation, then the intake in their session, its key handed over, then round 1; working, "Reading it"', async () => {
    const s = stage()
    await describeAndCarryOn(s)
    expect(s.called('startConversation')).toEqual([[WORDS]])
    await waitFor(() => expect(s.called('intake')).toEqual([['c-1', {}]]))
    expect(window.location.pathname).toBe('/new/c-1')
    expect(s.called('startIntakeSession')[0]![0]).toMatch(/^[0-9a-f-]{36}$/)
    expect(s.called('handIntakeKey')).toEqual([
      [
        'c-1',
        {
          key: STARTED.key,
          baseUrl: STARTED.baseUrl,
          model: 'default-chat',
          expiresAt: STARTED.session.expiresAt,
        },
      ],
    ])
    s.state({})
    expect(screen.getByText(words.steps.understanding)).toBeTruthy()
    expect(screen.queryByRole('button', { name: words.describe.carryOn })).toBeNull()
  })
})

describe('how much we read at once, said before it is sent (deferred Minor, Rich: say the limits)', () => {
  const carryOn = () =>
    screen.getByRole('button', { name: words.describe.carryOn }) as HTMLButtonElement

  it('their words: a quiet count near 40,000; past it, said, their text kept whole, and Carry on waits', async () => {
    const s = stage()
    render(<App platform={s.platform} ours={s.ours} />)
    const box = (await screen.findByLabelText(
      words.describe.label,
    )) as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: 'x'.repeat(35_999) } })
    expect(screen.queryByText(/of 40,000 characters/)).toBeNull()
    fireEvent.change(box, { target: { value: 'x'.repeat(39_700) } })
    expect(screen.getByText(words.limits.count('39,700', '40,000'))).toBeTruthy()
    expect(box.getAttribute('aria-describedby')).toBe('describe-words-count')
    expect(carryOn().disabled).toBe(false)
    fireEvent.change(box, { target: { value: 'x'.repeat(40_200) } })
    expect(screen.getByText(words.limits.over('40,200', '40,000'))).toBeTruthy()
    expect(box.value).toHaveLength(40_200)
    expect(carryOn().disabled).toBe(true)
    expect(s.called('startConversation')).toEqual([])
  })

  it('an answer typed to a question: past 500, said, and Carry on waits', async () => {
    const s = stage()
    await describeAndCarryOn(s)
    s.state({ state: 'questions' }, { round: 1, understood: UNDERSTOOD })
    fireEvent.change(screen.getByLabelText(Q[1]!.ask), {
      target: { value: 'x'.repeat(501) },
    })
    expect(screen.getByText(words.limits.over('501', '500'))).toBeTruthy()
    expect(carryOn().disabled).toBe(true)
  })
})

describe('the follow-up questions (moment 3)', () => {
  // Its first frame is already `questions`, with no steps before it: a stream that connected
  // late. The press made on Describe is over, and the page is never left working.
  it('shows each with its choices or its field; Carry on sends the answers by question; That’s enough sends what was typed', async () => {
    const s = stage()
    await describeAndCarryOn(s)
    s.state({ state: 'questions' }, { round: 1, understood: UNDERSTOOD })
    expect(
      screen.getByRole('heading', { name: words.describe.questionsTitle }),
    ).toBeTruthy()
    const q1 = screen.getByRole('radiogroup', { name: Q[0]!.ask })
    fireEvent.click(within(q1).getByLabelText('No'))
    fireEvent.change(screen.getByLabelText(Q[1]!.ask), {
      target: { value: 'Only the TA' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: words.describe.carryOn }))
    })
    expect(s.called('intake').at(-1)).toEqual([
      'c-1',
      { round: 1, answers: { q1: 'No', q2: 'Only the TA' } },
    ])
    expect(screen.getByText(words.steps.understanding)).toBeTruthy()

    // Round 2 appears only because our server asked one, after its step, as the server sends it.
    s.say({ kind: 'step', step: 'understanding', state: 'now' })
    s.say({ kind: 'step', step: 'understanding', state: 'done' })
    s.state(
      { state: 'questions' },
      {
        round: 2,
        understood: {
          ...UNDERSTOOD,
          questions: [
            { id: 'q3', ask: 'Does each week open on a set date?', choices: null },
          ],
        },
      },
    )
    expect(screen.getByLabelText('Does each week open on a set date?')).toBeTruthy()
    expect(screen.queryByText(Q[0]!.ask)).toBeNull()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: words.describe.enough }))
    })
    expect(s.called('intake').at(-1)).toEqual([
      'c-1',
      { round: 2, enough: true, answers: {} },
    ])
    expect(machineryIn(text())).toEqual([])
  })
})

describe('the list, before its name', () => {
  const LISTED: NonNullable<Intake['stories']> = {
    version: 1,
    list: (['students', 'you', 'edges'] as const).map((about, n) => ({
      id: `S${n + 1}`,
      about,
      text: `Line ${n + 1}.`,
      from: 'their words',
      instead: null,
    })),
    changed: [],
    removed: [],
    cannot: [],
    couldNot: [],
    agreed: false,
    again: false,
    sent: null,
  }
  const NONE = { changed: {}, removed: [], added: [] }
  const listed = async (s: ReturnType<typeof stage>) => {
    await describeAndCarryOn(s)
    s.state(
      { state: 'stories' },
      { round: 1, understood: { ...UNDERSTOOD, questions: [] }, stories: LISTED },
    )
  }
  const pressed = (name: string) =>
    act(async () => void fireEvent.click(screen.getByRole('button', { name })))
  const failing = (s: ReturnType<typeof stage>, code: string, reference: string) => {
    s.say({ kind: 'step', step: 'stories', state: 'now' })
    s.say({ kind: 'step', step: 'stories', state: 'halted' })
    s.say({ kind: 'refusal', code, reference })
  }

  it('the working words while it is written', async () => {
    const s = stage()
    await describeAndCarryOn(s)
    s.state({})
    s.say({ kind: 'step', step: 'understanding', state: 'done' })
    s.say({ kind: 'step', step: 'stories', state: 'now' })
    expect(screen.getByText('Writing down what we understood')).toBeTruthy()
    expect(screen.queryByText(words.steps.understanding)).toBeNull()
  })

  it('yes sends the version read, and its name comes next, with no "What we understood"', async () => {
    const s = stage()
    await listed(s)
    await pressed(words.stories.yes)
    expect(s.called('stories')).toEqual([['c-1', { version: 1, ...NONE }]])
    s.state(
      { state: 'naming' },
      { round: 1, understood: UNDERSTOOD, stories: { ...LISTED, agreed: true } },
    )
    expect(
      await screen.findByRole('heading', { level: 1, name: words.nameIt.callTitle }),
    ).toBeTruthy()
    expect(screen.queryByText(words.nameIt.understoodTitle)).toBeNull()
    expect(screen.queryByText(words.nameIt.notIt)).toBeNull()
  })

  it('that’s not it sends their words; the round it opens thanks them', async () => {
    const s = stage()
    await listed(s)
    await pressed(words.stories.notIt)
    fireEvent.change(screen.getByLabelText(words.stories.ownWords), {
      target: { value: 'For my TAs.' },
    })
    await pressed(words.describe.carryOn)
    expect(s.called('storiesWrong')).toEqual([
      ['c-1', { version: 1, words: 'For my TAs.', ...NONE }],
    ])
    s.state({ state: 'questions' }, { round: 2, understood: UNDERSTOOD, stories: LISTED })
    expect(
      screen.getByRole('heading', { name: words.describe.questionsAgain }),
    ).toBeTruthy()
  })

  it('a key ended while they read it is renewed, and the same press made again, without a word', async () => {
    const s = stage()
    await listed(s)
    await pressed(words.stories.yes)
    failing(s, 'INTAKE_KEY_EXPIRED', '0000-00E1')
    await waitFor(() => expect(s.called('stories')).toHaveLength(2))
    expect(s.called('handIntakeKey')).toHaveLength(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a failure is said with its reference, and Try again makes the same press', async () => {
    const s = stage()
    await listed(s)
    await pressed(words.stories.yes)
    failing(s, 'MODEL_UNREACHABLE', '0000-00E2')
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(referenceLine('0000-00E2'))).toBeTruthy()
    await pressed(words.describe.tryAgain)
    expect(s.called('stories')).toHaveLength(2)
  })

  it('another window’s press meets an ended key: this window, whose own was answered, says nothing for them', async () => {
    const s = stage()
    await listed(s)
    await pressed(words.stories.yes)
    s.say({ kind: 'step', step: 'stories', state: 'now' })
    s.say({ kind: 'step', step: 'stories', state: 'done' })
    s.state(
      { state: 'stories' },
      { round: 1, understood: UNDERSTOOD, stories: { ...LISTED, version: 2 } },
    )
    const keys = s.called('handIntakeKey').length
    s.say({ kind: 'step', step: 'understanding', state: 'now' })
    s.say({ kind: 'step', step: 'understanding', state: 'halted' })
    s.say({ kind: 'refusal', code: 'INTAKE_KEY_EXPIRED', reference: '0000-00E4' })
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))))
    expect(s.called('stories')).toHaveLength(1)
    expect(s.called('handIntakeKey')).toHaveLength(keys)
    // And Try again, pressed here, has nothing of this window's to make again.
    await pressed(words.describe.tryAgain)
    expect(s.called('stories')).toHaveLength(1)
    expect(s.called('storiesWrong')).toEqual([])
  })

  it('nor when its own press failed first, on the same list', async () => {
    const s = stage()
    await listed(s)
    await pressed(words.stories.yes)
    failing(s, 'MODEL_UNREACHABLE', '0000-00E5')
    failing(s, 'INTAKE_KEY_EXPIRED', '0000-00E6')
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))))
    expect(s.called('stories')).toHaveLength(1)
  })

  it('a notice about a list that has moved on goes with it', async () => {
    const s = stage()
    await listed(s)
    failing(s, 'MODEL_UNREACHABLE', '0000-00E7')
    expect(await screen.findByRole('alert')).toBeTruthy()
    s.state(
      { state: 'stories' },
      { round: 1, understood: UNDERSTOOD, stories: { ...LISTED, version: 2 } },
    )
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })

  it('after a reload, Try again makes the press that was sent, and no key is spent for it', async () => {
    window.history.pushState({}, '', '/new/c-1')
    const s = stage()
    render(<App platform={s.platform} ours={s.ours} />)
    await waitFor(() => expect(s.sources).toHaveLength(1))
    s.state(
      { state: 'stories' },
      {
        round: 1,
        understood: UNDERSTOOD,
        stories: { ...LISTED, sent: { words: 'For my TAs.', edits: NONE } },
      },
    )
    failing(s, 'MODEL_STALLED', '0000-00E8')
    await screen.findByRole('alert')
    await pressed(words.describe.tryAgain)
    expect(s.called('storiesWrong')).toEqual([
      ['c-1', { version: 1, words: 'For my TAs.', ...NONE }],
    ])
    expect(s.called('intake')).toEqual([])
    expect(s.called('startIntakeSession')).toEqual([])
  })

  it('and for a round of questions, the answers that were sent', async () => {
    window.history.pushState({}, '', '/new/c-1')
    const s = stage()
    render(<App platform={s.platform} ours={s.ours} />)
    await waitFor(() => expect(s.sources).toHaveLength(1))
    s.state(
      { state: 'questions' },
      {
        round: 1,
        understood: UNDERSTOOD,
        asked: [{ ask: Q[0]!.ask, answer: 'No', usual: '' }],
      },
    )
    failing(s, 'MODEL_STALLED', '0000-00E9')
    await screen.findByRole('alert')
    await pressed(words.describe.tryAgain)
    expect(s.called('intake')).toEqual([['c-1', { round: 1, answers: { q1: 'No' } }]])
    expect(s.called('startIntakeSession')).toEqual([])
  })

  it('the day’s limit met once they have answered offers a name of their own, and never skips for them', async () => {
    const limit = refused(409, 'INTAKE_DAILY_LIMIT_REACHED')
    let starts = 0
    const s = stage({
      start: () => (++starts === 1 ? Promise.resolve(STARTED) : Promise.reject(limit)),
    })
    await describeAndCarryOn(s)
    s.state({ state: 'questions' }, { round: 1, understood: UNDERSTOOD })
    fireEvent.change(screen.getByLabelText(Q[1]!.ask), { target: { value: 'Sam' } })
    await pressed(words.describe.carryOn)
    failing(s, 'INTAKE_KEY_EXPIRED', '0000-00EA')
    const notice = await screen.findByRole('alert')
    expect(notice.textContent).toMatch(/as many new apps today as one person can/)
    expect(s.called('intake').filter((c) => 'skip' in (c[1] as object))).toEqual([])
    expect((screen.getByLabelText(Q[1]!.ask) as HTMLInputElement).value).toBe('Sam')
    expect(
      within(notice).getByRole('button', { name: words.describe.nameItYourself }),
    ).toBeTruthy()
  })

  it('answers that came too late for their round are no failure: the next round is on screen', async () => {
    const s = stage()
    s.ours.intake = (_id, body) =>
      'round' in body
        ? Promise.reject(new OurRefusal('QUESTIONS_CHANGED', 409))
        : Promise.resolve()
    await describeAndCarryOn(s)
    s.state({ state: 'questions' }, { round: 1, understood: UNDERSTOOD })
    await pressed(words.describe.carryOn)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(reports).toEqual([])
    expect(screen.getByRole('button', { name: words.describe.carryOn })).toBeTruthy()
  })

  it('a limit met at the list says so and offers a name of their own, and never throws the list away by itself', async () => {
    const s = stage()
    await listed(s)
    await pressed(words.stories.yes)
    failing(s, 'MODEL_NOT_AVAILABLE', '0000-00E3')
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(words.describe.waitingOnAdmin)).toBeTruthy()
    expect(s.called('intake').filter((c) => 'skip' in (c[1] as object))).toEqual([])
    expect(screen.getByText('Line 1.')).toBeTruthy()
    await pressed(words.describe.nameItYourself)
    expect(s.called('intake').at(-1)).toEqual(['c-1', { skip: true }])
  })

  it('a list another window moved on is said by the list, never as a failure of ours', async () => {
    const s = stage()
    s.ours.stories = () => Promise.reject(new OurRefusal('STORIES_CHANGED', 409))
    await listed(s)
    await pressed(words.stories.yes)
    expect(screen.getByRole('alert').textContent).toBe(words.stories.changedElsewhere)
    expect(screen.getByRole('button', { name: words.stories.yes })).toBeTruthy()
    expect(reports).toEqual([])
  })
})

describe('the intake refused at the start (Rich’s words: whose limit, and when it resets)', () => {
  it('FE-29: the day’s limit says the platform’s own reset, never our copy of its rule', async () => {
    // A reset at :17 past an hour: our rule (the next midnight in Vancouver) never says that.
    const at = new Date(Date.now() + 3 * 3_600_000)
    at.setUTCMinutes(17, 0, 0)
    const error = new ManifestApiError(
      409,
      {
        error: {
          code: 'INTAKE_DAILY_LIMIT_REACHED',
          message: 'sha256:9b2c machinery',
          requestId: '1f758a00-2575-409b-bf48-dfbc4218b118',
          limit: { scope: 'person', period: 'day', resetsAt: at.toISOString(), count: 5 },
        },
      } as never,
      'test',
    )
    const s = stage({ start: () => Promise.reject(error) })
    await describeAndCarryOn(s)
    await waitFor(() => expect(s.called('intake')).toEqual([['c-1', { skip: true }]]))
    s.state({ state: 'naming' })
    const notice = await screen.findByRole('alert')
    expect(notice.textContent).toMatch(/That resets at \d{1,2}:17(am|pm)\./)
    expect(notice.textContent).not.toContain('midnight')
  })

  it('BUILDING_NOT_OPEN (they may no longer build, D7): nothing said, reported or skipped here, as the shell follows', async () => {
    const s = stage({ start: () => Promise.reject(refused(403, 'BUILDING_NOT_OPEN')) })
    await describeAndCarryOn(s)
    await waitFor(() => expect(s.called('startIntakeSession')).toHaveLength(1))
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(s.called('intake')).toEqual([])
    expect(reports).toEqual([])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    ['INTAKE_DAILY_LIMIT_REACHED', 409, words.describe.pausedToday('midnight')],
    [
      'INTAKE_BUDGET_EXHAUSTED',
      409,
      /paused for everyone until .* on .*, when this month's allowance resets/,
    ],
    ['INTAKE_MODEL_UNAVAILABLE', 503, words.describe.waitingOnAdmin],
    ['AI_CATALOGUE_DISABLED', 503, words.describe.waitingOnAdmin],
  ] as const)(
    '%s: said, with its reference, reported, and on to Name it with no names asked',
    async (code, status, said) => {
      const s = stage({ start: () => Promise.reject(refused(status, code)) })
      await describeAndCarryOn(s)
      await waitFor(() => expect(s.called('intake')).toEqual([['c-1', { skip: true }]]))
      expect(s.called('handIntakeKey')).toEqual([])
      s.state({ state: 'naming' })
      const notice = await screen.findByRole('alert')
      expect(within(notice).getByText(said as string | RegExp)).toBeTruthy()
      const reference = /quote ([0-9A-F]{4}-[0-9A-F]{4})\./.exec(
        notice.textContent ?? '',
      )?.[1]
      expect(reference).toBeDefined()
      expect(reports).toContainEqual(
        expect.objectContaining({
          reference,
          code,
          operation: 'startIntakeSession',
          status,
        }),
      )
      // No names are asked for: Something else, alone.
      expect(s.called('names')).toEqual([])
      await waitFor(() =>
        expect(screen.getByLabelText(words.nameIt.somethingElse)).toBeTruthy(),
      )
      expect(
        (screen.getByLabelText(words.nameIt.somethingElse) as HTMLInputElement).checked,
      ).toBe(true)
      expect(machineryIn(text())).toEqual([])
      expect(text()).not.toContain('sha256')
    },
  )

  it('a gateway that did not answer may be tried again, or named by hand; nothing is skipped for them', async () => {
    let tries = 0
    const s = stage({
      start: () =>
        ++tries === 1
          ? Promise.reject(refused(503, 'AI_BACKEND_UNAVAILABLE'))
          : Promise.resolve(STARTED),
    })
    await describeAndCarryOn(s)
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(words.describe.couldntRead)).toBeTruthy()
    expect(s.called('intake')).toEqual([])
    await act(async () => {
      fireEvent.click(
        within(notice).getByRole('button', { name: words.describe.tryAgain }),
      )
    })
    await waitFor(() => expect(s.called('intake')).toEqual([['c-1', {}]]))
    expect(s.called('startIntakeSession')).toHaveLength(2)
  })
})

describe('our own server refuses the handover', () => {
  it('said, with its reference, and the report lands: its operation is one our server takes', async () => {
    const s = stage()
    s.ours.handIntakeKey = () => Promise.reject(new OurRefusal('INTAKE_KEY_INVALID', 400))
    await describeAndCarryOn(s)
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(words.refused.body)).toBeTruthy()
    const reference = /quote ([0-9A-F]{4}-[0-9A-F]{4})\./.exec(
      notice.textContent ?? '',
    )?.[1]
    await waitFor(() =>
      expect(reports).toContainEqual(
        expect.objectContaining({ reference, code: 'INTAKE_KEY_INVALID', status: 400 }),
      ),
    )
  })
})

describe('a refusal on the stream', () => {
  it('a bad answer: "We couldn\'t read that just now", with the reference the server recorded; Try again reads again', async () => {
    const s = stage()
    await describeAndCarryOn(s)
    s.state({})
    s.say({ kind: 'step', step: 'understanding', state: 'halted' })
    s.say({ kind: 'refusal', code: 'MODEL_ANSWER_INVALID', reference: '7F3A-9C21' })
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(words.describe.couldntRead)).toBeTruthy()
    expect(within(notice).getByText(referenceLine('7F3A-9C21'))).toBeTruthy()
    await act(async () => {
      fireEvent.click(
        within(notice).getByRole('button', { name: words.describe.tryAgain }),
      )
    })
    await waitFor(() => expect(s.called('intake')).toHaveLength(2))
  })

  it.each([
    ['MODEL_STALLED', 'Our model stopped answering before it finished. Nothing is lost.'],
    [
      'MODEL_TOO_LONG',
      "Our model's answer went on far longer than any should, so we stopped it. Nothing is lost.",
    ],
  ])(
    'a stall (%s, F5 Decision 14): its own words, the reference the server recorded; Try again reads again, or they name it',
    async (code, said) => {
      const s = stage()
      await describeAndCarryOn(s)
      s.state({})
      s.say({ kind: 'step', step: 'understanding', state: 'halted' })
      s.say({ kind: 'refusal', code, reference: '7F3A-9C22' })
      const notice = await screen.findByRole('alert')
      expect(within(notice).getByText(said)).toBeTruthy()
      expect(within(notice).getByText(referenceLine('7F3A-9C22'))).toBeTruthy()
      expect(
        within(notice).getByRole('button', { name: words.describe.nameItYourself }),
      ).toBeTruthy()
      await act(async () => {
        fireEvent.click(
          within(notice).getByRole('button', { name: words.describe.tryAgain }),
        )
      })
      await waitFor(() => expect(s.called('intake')).toHaveLength(2))
    },
  )

  it('a key lost to a restart (Review Focus 5): a new intake session, handed over, and the step again, without a word; twice, it is said', async () => {
    const s = stage()
    await describeAndCarryOn(s)
    s.state({})
    s.say({ kind: 'step', step: 'understanding', state: 'halted' })
    s.say({ kind: 'refusal', code: 'INTAKE_KEY_MISSING', reference: '0000-0001' })
    await waitFor(() => expect(s.called('intake')).toHaveLength(2))
    expect(s.called('handIntakeKey')).toHaveLength(2)
    expect(screen.queryByRole('alert')).toBeNull()
    s.say({ kind: 'refusal', code: 'INTAKE_KEY_MISSING', reference: '0000-0002' })
    expect((await screen.findByRole('alert')).textContent).toContain(
      words.describe.couldntRead,
    )
  })

  it('"Name it yourself" goes on to naming, and no names are asked for after it', async () => {
    const s = stage()
    await describeAndCarryOn(s)
    s.state({})
    s.say({ kind: 'refusal', code: 'MODEL_UNREACHABLE', reference: '0000-0003' })
    await act(async () => {
      fireEvent.click(
        await screen.findByRole('button', { name: words.describe.nameItYourself }),
      )
    })
    expect(s.called('intake').at(-1)).toEqual(['c-1', { skip: true }])
    s.state({ state: 'naming' })
    await waitFor(() =>
      expect(screen.getByLabelText(words.nameIt.somethingElse)).toBeTruthy(),
    )
    expect(s.called('names')).toEqual([])
  })
})

describe('Name it (moment 4, before Make it)', () => {
  async function naming(s: ReturnType<typeof stage>, intake: Partial<Intake> = {}) {
    await describeAndCarryOn(s)
    s.state({ state: 'naming' }, { round: 1, understood: UNDERSTOOD, ...intake })
  }

  it('what we understood, as their words; what we can’t do; and That’s not it back to their words', async () => {
    const s = stage()
    await naming(s)
    expect(
      screen.getByRole('heading', { name: words.nameIt.understoodTitle }),
    ).toBeTruthy()
    expect(screen.getByText(UNDERSTOOD.restatement)).toBeTruthy()
    expect(screen.getByText(words.nameIt.cannotOne('send marks to Canvas'))).toBeTruthy()
    const notIt = screen.getByRole('link', { name: words.nameIt.notIt })
    expect(notIt.getAttribute('href')).toBe('/new?from=c-1')
  })

  it('asks for names on arrival, and the blueprint once they have settled (our server does one piece of work at a time: the final review’s Important 6); shows only the names whose address is free, each with it in mono', async () => {
    const s = stage({ taken: ['weekly-responses'] })
    await naming(s)
    await waitFor(() => expect(s.called('names')).toEqual([['c-1', []]]))
    s.say({ kind: 'step', step: 'naming', state: 'now' })
    await act(async () => undefined)
    expect(s.called('blueprint')).toEqual([])
    s.say({ kind: 'step', step: 'naming', state: 'done' })
    s.state(
      { state: 'naming' },
      { round: 1, understood: UNDERSTOOD, names: NAMES, namesAsked: 1 },
    )
    await waitFor(() => expect(screen.getByLabelText(/Reading responses/)).toBeTruthy())
    await waitFor(() => expect(s.called('blueprint')).toEqual([['c-1', [BLUEPRINT]]]))
    expect(screen.queryByText('Weekly responses')).toBeNull()
    expect(screen.getByText('seminar-reading-log.manifest.internal')).toBeTruthy()
    expect(
      s
        .called('checkSlug')
        .map((c) => c[0])
        .sort(),
    ).toEqual(NAMES.map((n) => n.slug).sort())
    // A later frame (the blueprint's) neither checks again nor asks again.
    s.state(
      { state: 'naming' },
      {
        round: 1,
        understood: UNDERSTOOD,
        names: NAMES,
        namesAsked: 1,
        blueprint: { blueprint: 'node-ts-mongo@1', starter: null, why: 'x' },
      },
    )
    expect(s.called('checkSlug')).toHaveLength(3)
    expect(s.called('names')).toHaveLength(1)
  })

  it('Important 6, found by the walk: a quick model’s naming frames arriving in one render still let the blueprint be asked', async () => {
    const s = stage()
    await naming(s)
    await waitFor(() => expect(s.called('names')).toHaveLength(1))
    // now, done and the names, delivered together, as a fast model's are.
    act(() => {
      const source = s.sources.at(-1)!
      source.readyState = 1
      for (const frame of [
        { kind: 'step', step: 'naming', state: 'now' },
        { kind: 'step', step: 'naming', state: 'done' },
        {
          kind: 'state',
          conversation: { ...CONVERSATION, state: 'naming' },
          intake: {
            ...NOTHING_YET,
            round: 1,
            understood: UNDERSTOOD,
            names: NAMES,
            namesAsked: 1,
          },
          plan: null,
        },
      ])
        source.onmessage?.(new MessageEvent('message', { data: JSON.stringify(frame) }))
    })
    await waitFor(() => expect(screen.getByLabelText(/Reading responses/)).toBeTruthy())
    await waitFor(() => expect(s.called('blueprint')).toEqual([['c-1', [BLUEPRINT]]]))
  })

  /** The name radios that are checked: none, before they choose. */
  const checkedNames = () =>
    screen
      .getAllByRole('radio')
      .filter((r) => (r as HTMLInputElement).name === 'name-it-name')
      .filter((r) => (r as HTMLInputElement).checked)

  it("W8 (W5's finding 3): the naming step's end before its names (as our server sends them) is still names on their way: nothing chosen, then the names offered with none chosen", async () => {
    const s = stage()
    await naming(s)
    await waitFor(() => expect(s.called('names')).toHaveLength(1))
    s.say({ kind: 'step', step: 'naming', state: 'now' })
    // As our server sends them (work.ts): the step's end, then the state with its names.
    s.say({ kind: 'step', step: 'naming', state: 'done' })
    expect(screen.getByText(words.steps.naming)).toBeTruthy()
    expect(screen.queryByLabelText(words.nameIt.somethingElse)).toBeNull()
    expect(screen.queryByLabelText(words.nameIt.nameLabel)).toBeNull()
    s.state(
      { state: 'naming' },
      { round: 1, understood: UNDERSTOOD, names: NAMES, namesAsked: 1 },
    )
    await waitFor(() => expect(screen.getByLabelText(/Reading responses/)).toBeTruthy())
    expect(checkedNames()).toEqual([])
    expect(screen.queryByLabelText(words.nameIt.nameLabel)).toBeNull()
  })

  /** The stream reconnects while names are thought of (Important 3's shape), and the work goes on. */
  async function reconnectedWhileNaming(s: ReturnType<typeof stage>) {
    await naming(s)
    await waitFor(() => expect(s.called('names')).toHaveLength(1))
    s.say({ kind: 'step', step: 'naming', state: 'now' })
    act(() => {
      const source = s.sources.at(-1)!
      source.readyState = 0
      source.onerror?.(new Event('error'))
    })
    s.state({ state: 'naming' }, { round: 1, understood: UNDERSTOOD })
    await waitFor(() =>
      expect(
        (screen.getByLabelText(words.nameIt.somethingElse) as HTMLInputElement).checked,
      ).toBe(true),
    )
  }

  it('W8: Something else, chosen for them while nothing was on its way, gives way when names arrive after all', async () => {
    const s = stage()
    await reconnectedWhileNaming(s)
    s.say({ kind: 'step', step: 'naming', state: 'done' })
    s.state(
      { state: 'naming' },
      { round: 1, understood: UNDERSTOOD, names: NAMES, namesAsked: 1 },
    )
    await waitFor(() => expect(screen.getByLabelText(/Reading responses/)).toBeTruthy())
    expect(checkedNames()).toEqual([])
    expect(screen.queryByLabelText(words.nameIt.nameLabel)).toBeNull()
  })

  it('W8: names arriving in one render with the step’s end (a quick model’s) are offered with none chosen', async () => {
    const s = stage()
    await naming(s)
    await waitFor(() => expect(s.called('names')).toHaveLength(1))
    act(() => {
      const source = s.sources.at(-1)!
      source.readyState = 1
      for (const frame of [
        { kind: 'step', step: 'naming', state: 'now' },
        { kind: 'step', step: 'naming', state: 'done' },
        {
          kind: 'state',
          conversation: { ...CONVERSATION, state: 'naming' },
          intake: {
            ...NOTHING_YET,
            round: 1,
            understood: UNDERSTOOD,
            names: NAMES,
            namesAsked: 1,
          },
          plan: null,
        },
      ])
        source.onmessage?.(new MessageEvent('message', { data: JSON.stringify(frame) }))
    })
    await waitFor(() => expect(screen.getByLabelText(/Reading responses/)).toBeTruthy())
    expect(checkedNames()).toEqual([])
    expect(screen.queryByLabelText(words.nameIt.nameLabel)).toBeNull()
  })

  it('W8: a name they typed while nothing was offered keeps Something else, and their words, when the names arrive', async () => {
    const s = stage()
    await reconnectedWhileNaming(s)
    fireEvent.change(await screen.findByLabelText(words.nameIt.nameLabel), {
      target: { value: 'My reading board' },
    })
    s.say({ kind: 'step', step: 'naming', state: 'done' })
    s.state(
      { state: 'naming' },
      { round: 1, understood: UNDERSTOOD, names: NAMES, namesAsked: 1 },
    )
    await waitFor(() => expect(screen.getByLabelText(/Reading responses/)).toBeTruthy())
    expect(
      (screen.getByLabelText(words.nameIt.somethingElse) as HTMLInputElement).checked,
    ).toBe(true)
    expect(
      (screen.getByLabelText(words.nameIt.nameLabel) as HTMLInputElement).value,
    ).toBe('My reading board')
  })

  it('Important 3: a restart while names are thought of never leaves "Thinking of names": Something else is offered', async () => {
    const s = stage()
    await naming(s)
    await waitFor(() => expect(s.called('names')).toHaveLength(1))
    s.say({ kind: 'step', step: 'naming', state: 'now' })
    expect(screen.getByText(words.steps.naming)).toBeTruthy()
    // Our server restarts; the browser reconnects by itself, and nothing is at work any more.
    act(() => {
      const source = s.sources.at(-1)!
      source.readyState = 0
      source.onerror?.(new Event('error'))
    })
    s.state({ state: 'naming' }, { round: 1, understood: UNDERSTOOD })
    await waitFor(() => expect(screen.queryByText(words.steps.naming)).toBeNull())
    expect(
      (screen.getByLabelText(words.nameIt.somethingElse) as HTMLInputElement).checked,
    ).toBe(true)
  })

  it('Important 3: names refused on the stream: said, and Something else is there to choose', async () => {
    const s = stage()
    await naming(s)
    await waitFor(() => expect(s.called('names')).toHaveLength(1))
    s.say({ kind: 'step', step: 'naming', state: 'now' })
    s.say({ kind: 'step', step: 'naming', state: 'halted' })
    s.say({ kind: 'refusal', code: 'MODEL_UNREACHABLE', reference: '0000-00C1' })
    expect((await screen.findByRole('alert')).textContent).toContain(
      words.describe.couldntRead,
    )
    await waitFor(() => expect(screen.queryByText(words.steps.naming)).toBeNull())
    expect(screen.getByLabelText(words.nameIt.somethingElse)).toBeTruthy()
  })

  it('Review Focus 3: every suggestion taken asks once more, naming them; taken again, Something else alone, and focused', async () => {
    const all = NAMES.map((n) => n.slug)
    const s = stage({
      taken: [...all, 'response-board', 'reading-circle', 'week-by-week'],
    })
    await naming(s)
    s.state(
      { state: 'naming' },
      { round: 1, understood: UNDERSTOOD, names: NAMES, namesAsked: 1 },
    )
    await waitFor(() => expect(s.called('names').at(-1)).toEqual(['c-1', all]))
    const more = [
      { name: 'Response board', slug: 'response-board' },
      { name: 'Reading circle', slug: 'reading-circle' },
      { name: 'Week by week', slug: 'week-by-week' },
    ]
    s.state(
      { state: 'naming' },
      { round: 1, understood: UNDERSTOOD, names: more, namesAsked: 2 },
    )
    await waitFor(() =>
      expect(
        (screen.getByLabelText(words.nameIt.somethingElse) as HTMLInputElement).checked,
      ).toBe(true),
    )
    expect(
      screen
        .getAllByRole('radio', { checked: false })
        .filter((r) => (r as HTMLInputElement).name === 'name-it-name'),
    ).toHaveLength(0)
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText(words.nameIt.nameLabel)),
    )
    expect(s.called('names')).toHaveLength(2)
  })

  it('who it is for and how they turn up, guessed, and said so', async () => {
    const s = stage()
    await naming(s)
    expect(
      (
        screen.getByLabelText(
          new RegExp(words.nameIt.scale.class.title),
        ) as HTMLInputElement
      ).checked,
    ).toBe(true)
    expect(
      (
        screen.getByLabelText(
          new RegExp(words.nameIt.burst.synchronised.title),
        ) as HTMLInputElement
      ).checked,
    ).toBe(true)
    expect(screen.getByText(words.nameIt.guessedFrom('About 200 students'))).toBeTruthy()
    for (const line of [
      words.nameIt.worthKnowing,
      words.nameIt.footer,
      words.nameIt.whyLabel,
    ])
      expect(screen.getByText(line)).toBeTruthy()
    expect(machineryIn(text())).toEqual([])
  })

  it('Something else: its address comes from the name, checked as it settles; the platform’s own words when it is taken', async () => {
    const s = stage({ taken: ['mock-app'] })
    await naming(s, { names: [], namesAsked: 2 })
    fireEvent.click(await screen.findByLabelText(words.nameIt.somethingElse))
    fireEvent.change(screen.getByLabelText(words.nameIt.nameLabel), {
      target: { value: 'Mock app' },
    })
    expect(
      await screen.findByText('a project already has this name', {}, { timeout: 2000 }),
    ).toBeTruthy()
    expect(
      screen.getByText('Pick another name, or ask its owner to add you.'),
    ).toBeTruthy()
    fireEvent.change(screen.getByLabelText(words.nameIt.nameLabel), {
      target: { value: 'Reading log' },
    })
    expect(
      await screen.findByText(
        words.nameIt.addressFree('reading-log.manifest.internal'),
        {},
        { timeout: 2000 },
      ),
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: words.nameIt.changeAddress }))
    const address = screen.getByLabelText(words.nameIt.addressLabel) as HTMLInputElement
    expect(address.value).toBe('reading-log')
    expect(address.className).toContain('mf-field__input--mono')
  })

  it('an address we could not check: said under it, with a reference and Try again, never a silent Make it (deferred Minor, Rich: fix it)', async () => {
    const s = stage()
    const check = s.platform.checkSlug
    let failures = 1
    s.platform.checkSlug = (slug) => {
      if (failures-- > 0) return Promise.reject(new TypeError('Failed to fetch'))
      return check(slug)
    }
    await naming(s, {
      names: [],
      namesAsked: 2,
      blueprint: { blueprint: 'node-ts-mongo@1', starter: null, why: 'x' },
    })
    fireEvent.click(await screen.findByLabelText(words.nameIt.somethingElse))
    fireEvent.change(screen.getByLabelText(words.nameIt.nameLabel), {
      target: { value: 'Reading log' },
    })
    const said = await screen.findByText(words.nameIt.couldntCheck, {}, { timeout: 2000 })
    const field = said.closest('.mf-field') as HTMLElement
    const reference = /quote ([0-9A-F]{4}-[0-9A-F]{4})\./.exec(
      field.textContent ?? '',
    )?.[1]
    expect(reference).toBeDefined()
    // Kept whole at 375 (minors m6): never broken at its hyphen.
    expect(field.querySelector('.support-ref__code')?.textContent).toBe(reference)
    expect(reports).toContainEqual(
      expect.objectContaining({ reference, code: 'UNREACHABLE', operation: 'checkSlug' }),
    )
    const make = screen.getByRole('button', {
      name: words.nameIt.makeIt,
    }) as HTMLButtonElement
    expect(make.disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: words.nameIt.checkAgain }))
    expect(
      await screen.findByText(words.nameIt.addressFree('reading-log.manifest.internal')),
    ).toBeTruthy()
    expect(screen.queryByText(words.nameIt.couldntCheck)).toBeNull()
  })

  it('Make it waits for a name, a free address and both answers; pressed, it ends the intake session', async () => {
    const s = stage()
    await naming(s)
    s.state(
      { state: 'naming' },
      {
        round: 1,
        understood: UNDERSTOOD,
        names: NAMES,
        namesAsked: 1,
        blueprint: { blueprint: 'node-ts-mongo@1', starter: null, why: 'x' },
      },
    )
    const make = screen.getByRole('button', {
      name: words.nameIt.makeIt,
    }) as HTMLButtonElement
    expect(make.disabled).toBe(true)
    fireEvent.click(await screen.findByLabelText(/Reading responses/))
    expect(make.disabled).toBe(false)
    await act(async () => {
      fireEvent.click(make)
    })
    expect(s.called('endIntakeSession')).toEqual([[STARTED.session.id]])
    expect(screen.getByText(words.making.yours('Reading responses'))).toBeTruthy()
  })
})

describe('Carry on refused by our server because they may no longer build (D7, FE-39)', () => {
  it('no alert and no report: Carry on is theirs again, as the shell follows', async () => {
    const s = stage()
    s.ours.startConversation = () =>
      Promise.reject(new OurRefusal('BUILDING_NOT_OPEN', 403))
    await describeAndCarryOn(s)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(reports).toEqual([])
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('button', { name: words.describe.carryOn })).toBeTruthy()
  })
})

describe('Make it (moment 4’s end, F2 Task 8)', () => {
  const NINE = [
    'agent:room',
    'agent:session',
    'build:create',
    'output:read',
    'project:read',
    'release:create',
    'release:deploy',
    'secret:write',
    'source:write',
  ]
  const CHOSEN = { blueprint: 'node-ts-mongo@1', starter: 'proof-app', why: 'x' }

  async function readyToMake(s: ReturnType<typeof stage>, intake: Partial<Intake> = {}) {
    await describeAndCarryOn(s)
    s.state(
      { state: 'naming' },
      {
        round: 1,
        understood: UNDERSTOOD,
        names: NAMES,
        namesAsked: 1,
        blueprint: CHOSEN,
        ...intake,
      },
    )
    fireEvent.click(await screen.findByLabelText(/Reading responses/))
    return screen.getByRole('button', { name: words.nameIt.makeIt })
  }
  const press = (button: HTMLElement) =>
    act(async () => {
      fireEvent.click(button)
    })
  const referenceIn = (notice: HTMLElement) =>
    /quote ([0-9A-F]{4}-[0-9A-F]{4})\./.exec(notice.textContent ?? '')?.[1]

  it('in the person’s session: the project, with what they chose and the blueprint the agent chose; then the conversation’s token; then the handover', async () => {
    const s = stage()
    const make = await readyToMake(s)
    fireEvent.change(screen.getByLabelText(words.nameIt.whyLabel), {
      target: { value: 'Two hundred students post the night before.' },
    })
    await press(make)
    await waitFor(() => expect(s.called('handProject')).toHaveLength(1))

    const [[body, key]] = s.called('createProject') as [
      [Schemas['CreateProjectRequest'], string],
    ]
    expect(body).toEqual({
      slug: 'reading-responses',
      name: 'Reading responses',
      blueprint: 'node-ts-mongo@1',
      starter: 'proof-app',
      audience: {
        scale: 'class',
        burst: 'synchronised',
        justification: 'Two hundred students post the night before.',
      },
    })
    expect(key).toMatch(/^[0-9a-f-]{36}$/)
    const project = [...s.projects.values()][0]!
    const [[projectId, mint, mintKey]] = s.called('mintToken') as [
      [string, Schemas['MintTokenRequest'], string],
    ]
    expect(projectId).toBe(project.id)
    expect(mint.name).toBe('Building — First build')
    expect([...mint.capabilities].sort()).toEqual(NINE)
    expect(mint.expiresInDays).toBe(7)
    expect(mintKey).not.toBe(key)
    expect(s.called('handProject')).toEqual([
      ['c-1', { projectId: project.id, token: 'mft_test_1', tokenId: 't-1' }],
    ])
    expect(s.called('endIntakeSession')).toEqual([[STARTED.session.id]])
  })

  /** The box, by its whole label; null when it is not there. */
  const looksBox = () =>
    screen.queryByRole('textbox', {
      name: 'Anything in mind for how it looks? (optional)',
    }) as HTMLTextAreaElement | null
  const type = (value: string) => fireEvent.change(looksBox()!, { target: { value } })
  /** The page as it is after a reload, at the same conversation in the same state. */
  async function reloaded(s: ReturnType<typeof stage>, intake: Partial<Intake> = {}) {
    const before = s.sources.length
    cleanup()
    render(<App platform={s.platform} ours={s.ours} />)
    await waitFor(() => expect(s.sources.length).toBeGreaterThan(before))
    s.state(
      { state: 'naming' },
      {
        ...{ round: 1, understood: UNDERSTOOD, names: NAMES, namesAsked: 1 },
        ...{ blueprint: CHOSEN, asksLooks: true, ...intake },
      },
    )
  }
  const THEIRS = 'Calm and dark, like a cinema.'

  it('how it looks: the approved words, a real box of several lines with its help tied to it, above Worth knowing now', async () => {
    const s = stage()
    await readyToMake(s, { asksLooks: true })
    const box = looksBox()!
    expect([box.tagName, box.value]).toEqual(['TEXTAREA', ''])
    const help = document.getElementById(box.getAttribute('aria-describedby')!)!
    expect(help.textContent).toBe(
      "A colour, a mood, a site you like, or something you don't want.",
    )
    const next = screen.getByText(words.nameIt.worthKnowingTitle)
    expect(box.compareDocumentPosition(next)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('how it looks: for somebody who will have no mock-ups, no box, and nothing sent', async () => {
    const s = stage()
    const make = await readyToMake(s)
    expect(looksBox()).toBeNull()
    await press(make)
    await waitFor(() => expect(s.called('handProject')).toHaveLength(1))
    expect(s.called('looks')).toEqual([])
  })

  it('how it looks: opens with what we found, and what they make of it is sent before the project is made', async () => {
    const s = stage()
    const make = await readyToMake(s, { asksLooks: true, looks: THEIRS })
    expect(looksBox()!.value).toBe(THEIRS)
    type('Bright. ')
    let taken!: () => void
    s.ours.looks = (id, text) => {
      s.calls.push(['looks', id, text])
      return new Promise((resolve) => (taken = resolve))
    }
    await press(make)
    await act(() => new Promise((next) => setTimeout(next, 30)))
    expect([...s.called('createProject'), ...s.called('handProject')]).toEqual([])
    expect(s.called('looks')).toEqual([['c-1', 'Bright. ']])
    await act(async () => taken())
    await waitFor(() => expect(s.called('handProject')).toHaveLength(1))
    expect(s.called('createProject')).toHaveLength(1)
    expect(s.called('looks')).toHaveLength(1)
  })

  it('how it looks: left as we found it, or empty as it was, it is not sent: our server has it', async () => {
    for (const looks of [THEIRS, null]) {
      const s = stage()
      const make = await readyToMake(s, { asksLooks: true, looks })
      await press(make)
      await waitFor(() => expect(s.called('handProject')).toHaveLength(1))
      expect(s.called('looks')).toEqual([])
      cleanup()
      sessionStorage.clear()
      window.history.pushState({}, '', '/new')
    }
  })

  it('how it looks: what they typed is there after a reload, and a box they emptied stays empty', async () => {
    const s = stage()
    await readyToMake(s, { asksLooks: true, looks: THEIRS })
    type('Bright.')
    await reloaded(s, { looks: THEIRS })
    await waitFor(() => expect(looksBox()!.value).toBe('Bright.'))
    type('')
    await reloaded(s, { looks: THEIRS })
    await waitFor(() => expect(looksBox()!.value).toBe(''))
    fireEvent.click(await screen.findByLabelText(/Reading responses/))
    await press(screen.getByRole('button', { name: words.nameIt.makeIt }))
    await waitFor(() => expect(s.called('handProject')).toHaveLength(1))
    expect(s.called('looks')).toEqual([['c-1', '']])
  })

  it('how it looks: one that fails to be sent stops nothing and says nothing; it is reported, and sent once more before the handover', async () => {
    const s = stage()
    const fails = (times: number) => {
      let sends = 0
      s.ours.looks = (id, text) => {
        s.calls.push(['looks', id, text])
        return (sends += 1) > times
          ? Promise.resolve()
          : Promise.reject(new OurRefusal('UNREACHABLE', null))
      }
    }
    fails(9)
    const make = await readyToMake(s, { asksLooks: true })
    type('Bright.')
    await press(make)
    await waitFor(() => expect(s.called('handProject')).toHaveLength(1))
    expect(s.called('looks')).toHaveLength(2)
    const order = s.calls.map((c) => c[0])
    expect(order.lastIndexOf('looks')).toBeLessThan(order.indexOf('handProject'))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(reports.map((r) => [r['code'], r['operation']])).toEqual([
      ['UNREACHABLE', 'sendLooks'],
      ['UNREACHABLE', 'sendLooks'],
    ])
    expect(JSON.stringify(reports)).not.toContain('Bright')
  })

  it('how it looks: past our limit it says so, and Make it waits', async () => {
    const s = stage()
    const make = (await readyToMake(s, { asksLooks: true })) as HTMLButtonElement
    expect(make.disabled).toBe(false)
    type('x'.repeat(501))
    expect(make.disabled).toBe(true)
    const said = looksBox()!
      .getAttribute('aria-describedby')!
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent)
    expect(said).toEqual([
      "A colour, a mood, a site you like, or something you don't want.",
      words.limits.over('501', '500'),
    ])
  })

  it('F6 Task 8: once the conversation’s token is handed over, the app’s Keeping watch is minted and handed over too', async () => {
    const s = stage()
    s.ours.keeping = (projectId) => {
      s.calls.push(['keeping', projectId])
      return Promise.resolve({ watching: false, until: null, tokenId: null, mine: false })
    }
    const make = await readyToMake(s)
    await press(make)
    await waitFor(() => expect(s.called('handWatch')).toHaveLength(1))
    const project = [...s.projects.values()][0]!
    expect(s.called('keeping')).toEqual([[project.id]])
    const mints = s.called('mintToken') as [string, Schemas['MintTokenRequest'], string][]
    expect(mints.map(([, body]) => body.name)).toEqual([
      'Building — First build',
      WATCH_NAME,
    ])
    expect(s.called('handWatch')).toEqual([
      [project.id, { token: 'mft_test_2', tokenId: 't-2', expiresAt: undefined }],
    ])
    // The conversation's own handover came first, and was never held for the watch.
    const order = s.calls.map((c) => c[0])
    expect(order.indexOf('handProject')).toBeLessThan(order.indexOf('keeping'))
  })

  it('F6 Task 8: a watch that cannot be minted never stops Make it, and says nothing', async () => {
    const s = stage()
    s.ours.keeping = () => Promise.reject(new Error('UNREACHABLE'))
    const make = await readyToMake(s)
    await press(make)
    await waitFor(() => expect(s.called('handProject')).toHaveLength(1))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(s.called('handWatch')).toEqual([])
    expect(
      screen.queryByText(words.making.madeNotStarted('Reading responses')),
    ).toBeNull()
  })

  it('D3, found on the real platform: Make it waits for the blueprint agent, and makes the project with its choice, never the list’s first', async () => {
    const s = stage()
    const FIXTURE = { ...BLUEPRINT, ref: 'fixture-node@1', name: 'fixture-node' }
    s.platform.listBlueprints = () => Promise.resolve([FIXTURE, BLUEPRINT])
    const make = await readyToMake(s, { blueprint: null })
    await waitFor(() => expect(s.called('blueprint')).toHaveLength(1))
    s.say({ kind: 'step', step: 'blueprint', state: 'now' })
    await press(make)
    // Making, but not made: the agent is still choosing, and its intake key is still in use.
    expect(screen.getByText(words.making.yours('Reading responses'))).toBeTruthy()
    expect(s.called('createProject')).toEqual([])
    expect(s.called('endIntakeSession')).toEqual([])
    s.say({ kind: 'step', step: 'blueprint', state: 'done' })
    s.state(
      { state: 'naming' },
      {
        round: 1,
        understood: UNDERSTOOD,
        names: NAMES,
        namesAsked: 1,
        blueprint: CHOSEN,
      },
    )
    await waitFor(() => expect(s.called('createProject')).toHaveLength(1))
    const [[body]] = s.called('createProject') as [[Schemas['CreateProjectRequest']]]
    expect([body.blueprint, body.starter]).toEqual(['node-ts-mongo@1', 'proof-app'])
    expect(s.called('endIntakeSession')).toHaveLength(1)
  })

  it('found on the real platform: a blueprint the agent could not choose falls back to the first with CWL sign-in, never a fixture without it', async () => {
    const s = stage()
    const FIXTURE = {
      ...BLUEPRINT,
      ref: 'fixture-node@1',
      name: 'fixture-node',
      provides: { ...BLUEPRINT.provides, authProviders: ['none' as const] },
    }
    s.platform.listBlueprints = () => Promise.resolve([FIXTURE, BLUEPRINT])
    const make = await readyToMake(s, { blueprint: null })
    await waitFor(() => expect(s.called('blueprint')).toHaveLength(1))
    s.say({ kind: 'step', step: 'blueprint', state: 'now' })
    s.say({ kind: 'step', step: 'blueprint', state: 'halted' })
    await press(make)
    await waitFor(() => expect(s.called('createProject')).toHaveLength(1))
    const [[body]] = s.called('createProject') as [[Schemas['CreateProjectRequest']]]
    expect(body.blueprint).toBe('node-ts-mongo@1')
  })

  it('a blueprint the agent could not choose (its step halted) is the list’s first, from its skeleton; an empty why is not sent', async () => {
    const s = stage()
    const make = await readyToMake(s, { blueprint: null })
    await waitFor(() => expect(s.called('blueprint')).toHaveLength(1))
    s.say({ kind: 'step', step: 'blueprint', state: 'now' })
    s.say({ kind: 'step', step: 'blueprint', state: 'halted' })
    await press(make)
    await waitFor(() => expect(s.called('createProject')).toHaveLength(1))
    const [[body]] = s.called('createProject') as [[Schemas['CreateProjectRequest']]]
    expect(body.blueprint).toBe(BLUEPRINT.ref)
    expect('starter' in body).toBe(false)
    expect(body.audience).toEqual({ scale: 'class', burst: 'synchronised' })
  })

  it('Review Focus 4: a double press sends one Idempotency-Key, and makes one project and one token', async () => {
    const s = stage()
    const make = await readyToMake(s)
    await act(async () => {
      fireEvent.click(make)
      fireEvent.click(make)
    })
    await waitFor(() => expect(s.called('handProject')).toHaveLength(1))
    const keys = new Set(s.called('createProject').map((c) => c[1]))
    expect(keys.size).toBe(1)
    expect(s.projects.size).toBe(1)
    expect(s.called('mintToken')).toHaveLength(1)
  })

  it('createProject refused BUILDING_NOT_OPEN (D7): nothing said or reported here, as the shell follows', async () => {
    const s = stage({
      create: () => ({ landed: false, error: refused(403, 'BUILDING_NOT_OPEN') }),
    })
    await press(await readyToMake(s))
    await waitFor(() => expect(s.called('createProject')).toHaveLength(1))
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(reports).toEqual([])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('Review Focus 4: a create that landed but never answered is tried again with the same key, and answered, not repeated', async () => {
    const s = stage({
      create: (n) =>
        n === 1 ? { landed: true, error: new TypeError('Failed to fetch') } : undefined,
    })
    await press(await readyToMake(s))
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(words.making.couldntMake)).toBeTruthy()
    const reference = referenceIn(notice)
    expect(reports).toContainEqual(
      expect.objectContaining({
        reference,
        code: 'UNREACHABLE',
        operation: 'createProject',
      }),
    )
    expect(s.called('mintToken')).toEqual([])
    await press(within(notice).getByRole('button', { name: words.describe.tryAgain }))
    await waitFor(() => expect(s.called('handProject')).toHaveLength(1))
    const [first, second] = s.called('createProject')
    expect(second![1]).toBe(first![1])
    expect(s.projects.size).toBe(1)
  })

  it('Review Focus 4: made, but the token did not mint, twice: said, with Start building, which mints with a new key and hands over', async () => {
    const s = stage({
      mint: (n) =>
        n <= 2 ? new ManifestApiError(500, undefined, 'mintToken') : undefined,
    })
    await press(await readyToMake(s))
    const notice = await screen.findByRole('alert')
    expect(
      within(notice).getByText(words.making.madeNotStarted('Reading responses')),
    ).toBeTruthy()
    expect(reports).toContainEqual(
      expect.objectContaining({
        reference: referenceIn(notice),
        operation: 'mintToken',
        status: 500,
      }),
    )
    expect(s.called('mintToken')).toHaveLength(2)
    expect(s.called('handProject')).toEqual([])
    await press(within(notice).getByRole('button', { name: words.making.startBuilding }))
    await waitFor(() => expect(s.called('handProject')).toHaveLength(1))
    const keys = s.called('mintToken').map((c) => c[2])
    expect(new Set(keys).size).toBe(3)
    expect(s.called('createProject')).toHaveLength(1)
    expect(s.called('handProject')[0]![1]).toMatchObject({ token: 'mft_test_3' })
  })

  it('Start building that fails again says so again, with a new reference', async () => {
    const s = stage({
      mint: (n) =>
        n <= 4 ? new ManifestApiError(500, undefined, 'mintToken') : undefined,
    })
    await press(await readyToMake(s))
    const first = await screen.findByRole('alert')
    const before = referenceIn(first)
    // Each start of work tries its mint twice by itself.
    await press(within(first).getByRole('button', { name: words.making.startBuilding }))
    await waitFor(() => expect(s.called('mintToken')).toHaveLength(4))
    const again = await screen.findByRole('alert')
    expect(
      within(again).getByText(words.making.madeNotStarted('Reading responses')),
    ).toBeTruthy()
    await waitFor(() => expect(referenceIn(again)).not.toBe(before))
    await press(within(again).getByRole('button', { name: words.making.startBuilding }))
    await waitFor(() => expect(s.called('handProject')).toHaveLength(1))
  })

  it('our server refusing the token: the same, and Start building mints again', async () => {
    const s = stage()
    const hand = s.ours.handProject
    let refusals = 1
    s.ours.handProject = (...args) =>
      refusals-- > 0
        ? Promise.reject(new OurRefusal('TOKEN_NOT_FOR_PROJECT', 400))
        : hand(...args)
    await press(await readyToMake(s))
    const notice = await screen.findByRole('alert')
    expect(
      within(notice).getByText(words.making.madeNotStarted('Reading responses')),
    ).toBeTruthy()
    expect(s.called('mintToken')).toHaveLength(1)
    await press(within(notice).getByRole('button', { name: words.making.startBuilding }))
    await waitFor(() => expect(s.called('mintToken')).toHaveLength(2))
    expect(s.called('createProject')).toHaveLength(1)
  })

  it('another window made it first (409 PROJECT_MISMATCH): said so, nothing to press, nothing minted again, and the project forgotten (deferred Minor, Rich: the first wins)', async () => {
    const s = stage()
    s.ours.handProject = () => Promise.reject(new OurRefusal('PROJECT_MISMATCH', 409))
    await press(await readyToMake(s))
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(words.making.madeElsewhere)).toBeTruthy()
    expect(within(notice).queryByRole('button')).toBeNull()
    expect(s.called('mintToken')).toHaveLength(1)
    // Not a fault of ours: nothing reported. And a reload never offers to start this one.
    expect(reports).toEqual([])
    expect(sessionStorage.getItem('manifest-app.made.c-1')).toBeNull()
  })

  it.each([
    ['SLUG_TAKEN', 'a project already has this name'],
    ['SLUG_RESERVED', 'chem is UBC’s course subject code for Chemistry'],
    ['SLUG_INVALID', 'an address is lower case letters, digits and hyphens'],
  ])(
    '%s at create time (a race): back to Name it, the platform’s words under the address, nothing minted',
    async (code, message) => {
      const s = stage({
        create: (n) =>
          n === 1
            ? {
                landed: false,
                error: new ManifestApiError(
                  409,
                  { error: { code, message } } as never,
                  'x',
                ),
              }
            : undefined,
      })
      await press(await readyToMake(s))
      const address = (await screen.findByLabelText(
        words.nameIt.addressLabel,
      )) as HTMLInputElement
      expect(address.value).toBe('reading-responses')
      expect(screen.getByText(message)).toBeTruthy()
      expect(s.called('mintToken')).toEqual([])
      // A new address is a new request, with its own key.
      fireEvent.change(address, { target: { value: 'reading-responses-2' } })
      await waitFor(
        () =>
          expect(
            (
              screen.getByRole('button', {
                name: words.nameIt.makeIt,
              }) as HTMLButtonElement
            ).disabled,
          ).toBe(false),
        { timeout: 2000 },
      )
      await press(screen.getByRole('button', { name: words.nameIt.makeIt }))
      await waitFor(() => expect(s.called('createProject')).toHaveLength(2))
      const [first, second] = s.called('createProject')
      expect(second![1]).not.toBe(first![1])
      expect((second![0] as { slug: string }).slug).toBe('reading-responses-2')
    },
  )

  it('no blueprint to be had: said, reported as the list it could not read, and nothing made', async () => {
    const s = stage()
    s.platform.listBlueprints = () =>
      Promise.reject(new ManifestApiError(500, undefined, 'listBlueprints'))
    await press(await readyToMake(s, { blueprint: null }))
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(words.making.couldntMake)).toBeTruthy()
    expect(reports).toContainEqual(
      expect.objectContaining({
        reference: referenceIn(notice),
        operation: 'listBlueprints',
        status: 500,
      }),
    )
    expect(s.called('createProject')).toEqual([])
  })

  it('signed out at create time: the signed-out notice, and nothing made', async () => {
    const s = stage({
      create: () => ({
        landed: false,
        error: new ManifestApiError(401, undefined, 'createProject'),
      }),
    })
    await press(await readyToMake(s))
    expect(await screen.findByText(words.expired.body)).toBeTruthy()
    expect(s.called('mintToken')).toEqual([])
  })

  it('a reload after the project was made, before the handover: it carries on by itself, minting and handing over, never making another', async () => {
    const s = stage()
    rememberMadeProject('c-1', { id: 'p-made', name: 'Reading responses' })
    await describeAndCarryOn(s)
    s.state(
      { state: 'naming' },
      {
        round: 1,
        understood: UNDERSTOOD,
        names: NAMES,
        namesAsked: 1,
        blueprint: CHOSEN,
      },
    )
    await waitFor(() =>
      expect(s.called('handProject')).toEqual([
        ['c-1', { projectId: 'p-made', token: 'mft_test_1', tokenId: 't-1' }],
      ]),
    )
    expect(s.called('createProject')).toEqual([])
  })

  it('handed over (making): three lines, each ticking on its real event from the project’s stream, and the stream closed once its replay is done', async () => {
    const s = stage()
    await describeAndCarryOn(s)
    const project = {
      id: '22222222-2222-4222-8222-000000000001',
      name: 'Reading responses',
      slug: 'reading-responses',
      blueprint: 'node-ts-mongo@1',
    }
    s.state(
      { state: 'making', projectId: project.id },
      { round: 1, understood: UNDERSTOOD, project },
    )
    await waitFor(() => expect(s.called('watchProject')).toEqual([[project.id]]))
    const watch = s.watches[0]!
    const line = (text: string) => screen.getByText(text).closest('li')!.className
    const yours = words.making.yours('Reading responses')
    expect(line(yours)).toContain('mf-step--now')
    act(() => watch.onEvent({ type: 'project.created' }))
    expect(line(yours)).toContain('mf-step--done')
    expect(line(words.making.startingPoint)).toContain('mf-step--now')
    act(() => {
      watch.onEvent({ type: 'repository.seeded' })
      watch.onEvent({ type: 'spec.validated' })
    })
    for (const text of [yours, words.making.startingPoint, words.making.addresses])
      expect(line(text)).toContain('mf-step--done')
    expect(watch.closed).toBe(false)
    await act(async () => watch.ready())
    expect(watch.closed).toBe(true)
    expect(machineryIn(text())).toEqual([])
  })
})

describe('That’s not it (moment 4 → 3): their words back', () => {
  it('Describe comes back with the words they wrote, to change', async () => {
    const s = stage()
    window.history.pushState({}, '', '/new?from=c-1')
    render(<App platform={s.platform} ours={s.ours} />)
    await waitFor(() =>
      expect(
        (screen.getByLabelText(words.describe.label) as HTMLTextAreaElement).value,
      ).toBe(WORDS),
    )
  })
})

describe('the final review’s findings on moments 3 and 4', () => {
  const limitAfterFirst = () => {
    let starts = 0
    return {
      start: () =>
        ++starts === 1
          ? Promise.resolve(STARTED)
          : Promise.reject(refused(409, 'INTAKE_DAILY_LIMIT_REACHED')),
      starts: () => starts,
    }
  }
  const skips = (s: ReturnType<typeof stage>) =>
    s.called('intake').filter((c) => JSON.stringify(c[1]) === '{"skip":true}')

  it('Important 5: the blueprint, refused for want of a key, renews nothing: the person never sees it (Make it falls back)', async () => {
    const limit = limitAfterFirst()
    const s = stage({ start: limit.start })
    await describeAndCarryOn(s)
    s.state(
      { state: 'naming' },
      { round: 1, understood: UNDERSTOOD, names: NAMES, namesAsked: 1 },
    )
    s.say({ kind: 'step', step: 'blueprint', state: 'now' })
    s.say({ kind: 'step', step: 'blueprint', state: 'halted' })
    s.say({ kind: 'refusal', code: 'INTAKE_KEY_MISSING', reference: '0000-00D1' })
    await act(async () => undefined)
    expect(limit.starts()).toBe(1)
    expect(skips(s)).toEqual([])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('Important 5: a limit met while naming keeps Rich’s words, and never posts a skip from naming', async () => {
    const limit = limitAfterFirst()
    const s = stage({ start: limit.start })
    await describeAndCarryOn(s)
    s.state({ state: 'naming' }, { round: 1, understood: UNDERSTOOD })
    s.say({ kind: 'step', step: 'naming', state: 'now' })
    s.say({ kind: 'step', step: 'naming', state: 'halted' })
    s.say({ kind: 'refusal', code: 'INTAKE_KEY_MISSING', reference: '0000-00D2' })
    const notice = await screen.findByRole('alert')
    await waitFor(() => expect(limit.starts()).toBe(2))
    expect(notice.textContent).toMatch(/as many new apps today as one person can/)
    expect(skips(s)).toEqual([])
    expect(screen.queryByText(words.refused.body)).toBeNull()
  })

  it('Important 9: a key is renewed once per failure: after a step is done, a later expiry renews again, without a word', async () => {
    const s = stage()
    await describeAndCarryOn(s)
    s.state({})
    s.say({ kind: 'step', step: 'understanding', state: 'halted' })
    s.say({ kind: 'refusal', code: 'INTAKE_KEY_MISSING', reference: '0000-00D3' })
    await waitFor(() => expect(s.called('handIntakeKey')).toHaveLength(2))
    s.say({ kind: 'step', step: 'understanding', state: 'now' })
    s.say({ kind: 'step', step: 'understanding', state: 'done' })
    s.state({ state: 'questions' }, { round: 1, understood: UNDERSTOOD })
    // Their own press: only then is a key renewed for it (another window's is another's).
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: words.describe.carryOn }))
    })
    s.say({ kind: 'step', step: 'understanding', state: 'halted' })
    s.say({ kind: 'refusal', code: 'INTAKE_KEY_EXPIRED', reference: '0000-00D4' })
    await waitFor(() => expect(s.called('handIntakeKey')).toHaveLength(3))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('Important 8: Start something new, from a conversation, starts clean: no words, no notice, names suggested again', async () => {
    const s = stage()
    await describeAndCarryOn(s)
    s.state({})
    s.say({ kind: 'refusal', code: 'MODEL_UNREACHABLE', reference: '0000-00D5' })
    await act(async () => {
      fireEvent.click(
        await screen.findByRole('button', { name: words.describe.nameItYourself }),
      )
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: words.shell.startNew }))
    })
    expect(window.location.pathname).toBe('/new')
    expect(
      (screen.getByLabelText(words.describe.label) as HTMLTextAreaElement).value,
    ).toBe('')
    expect(screen.queryByRole('alert')).toBeNull()
    // The next conversation is suggested names: "Name it yourself" was the last one's.
    s.ours.startConversation = (description) =>
      Promise.resolve({ ...CONVERSATION, id: 'c-2', description })
    fireEvent.change(screen.getByLabelText(words.describe.label), {
      target: { value: WORDS },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: words.describe.carryOn }))
    })
    await waitFor(() => expect(window.location.pathname).toBe('/new/c-2'))
    s.state({ id: 'c-2', state: 'naming' }, { round: 1, understood: UNDERSTOOD })
    await waitFor(() => expect(s.called('names')).toContainEqual(['c-2', []]))
  })

  it('Important 10: a conversation that is not theirs, or not there, says so, never a blank page', async () => {
    const s = stage()
    s.ours.readConversation = () => Promise.reject(new OurRefusal('NOT_FOUND', 404))
    window.history.pushState({}, '', '/new/c-gone')
    render(<App platform={s.platform} ours={s.ours} />)
    expect(await screen.findByText(words.notFound.body, { exact: false })).toBeTruthy()
    const main = document.getElementById('main')!
    expect(within(main).getByRole('link', { name: words.notFound.link })).toBeTruthy()
  })
})

describe('Decision 11 on F1’s notice', () => {
  it('a read that failed shows a reference, reports it once, and Copy is a real button', async () => {
    const s = stage()
    s.platform.listProjects = () => Promise.reject(refused(500, 'INTERNAL'))
    window.history.pushState({}, '', '/')
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    render(<App platform={s.platform} ours={s.ours} />)
    const notice = await screen.findByRole('alert')
    const reference = /quote ([0-9A-F]{4}-[0-9A-F]{4})\./.exec(
      notice.textContent ?? '',
    )?.[1]
    expect(reference).toBeDefined()
    await waitFor(() =>
      expect(reports).toContainEqual(
        expect.objectContaining({ reference, code: 'INTERNAL', status: 500 }),
      ),
    )
    expect(new Set(reports.map((r) => r['reference'])).size).toBe(1)
    expect(
      within(notice).getByRole('button', { name: words.reference.copy }),
    ).toBeTruthy()
  })
})
