// @vitest-environment jsdom
import { ManifestApiError, type Schemas } from '@manifest/contract'
import { fixtures } from '@manifest/mock'
import type {
  BuildStep,
  Conversation,
  Intake,
  Needs,
  Progress,
  RoundView,
  Said,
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
import { mintRequest } from '../making/token.js'
import { DETAIL_READ_MS } from './building.js'

/**
 * MOMENT 6, WATCHING IT GET BUILT (F3 Task 11), through the whole App: layout C, with our API
 * and the stream stood in for, and every frame said by hand. Each press is seen reaching our
 * server by what it SENT; each frame is seen changing the page. The words are the
 * walk-through's, Rich's, and ours where neither had any (words.ts marks them).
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
  state: 'building',
  description: "A page where students post a response to the week's reading.",
  createdAt: '2026-09-28T16:00:00.000Z',
  updatedAt: '2026-09-28T16:00:00.000Z',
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
const DRAFT = 'https://reading-responses.sandbox.manifest.internal'
const KEYS: BuildStep[] = ['pages', 'holds', 'build', 'draft', 'answers']

type StepView = RoundView['steps'][number]
/** A round working on its pages: every other step to come. */
function round(
  patch: Partial<RoundView> = {},
  steps: Partial<Record<BuildStep, Partial<StepView>>> = {},
): RoundView {
  return {
    round: 1,
    status: 'working',
    line: null,
    messageWaiting: false,
    steps: KEYS.map((key) => ({
      key,
      state: key === 'pages' ? 'now' : 'next',
      tries: 0,
      note: null,
      changed: null,
      exact: null,
      ...steps[key],
    })),
    needs: null,
    reference: null,
    questions: [],
    draft: null,
    cost: { conversationUsd: null, monthLeftUsd: null, resetsAt: null },
    stopped: null,
    sensitive: null,
    forgotten: false,
    ...patch,
  }
}
/** Every step done: the round is over. */
const ALL_DONE = Object.fromEntries(KEYS.map((key) => [key, { state: 'done' as const }]))

class FakeSource implements StreamSource {
  readyState = 0
  onmessage: ((event: MessageEvent<string>) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  close() {
    this.readyState = 2
  }
}

const never = () => new Promise<never>(() => undefined)

/** What each call of ours refuses, by its name and how many times it has been called. */
type Refusals = Partial<Record<string, (n: number) => unknown>>

function stage(
  refusals: Refusals = {},
  options: {
    members?: Schemas['MemberList']
    /** F6b Task 14: what `getLaunchRecords` answers, each time it is asked (`n` from 1). */
    records?: (n: number) => Promise<Schemas['LaunchRecords']>
    /** F6b Task 14: what production's draft and send answer. */
    draft?: () => Promise<Schemas['IamRegistration']>
    send?: () => Promise<Schemas['IamRegistration']>
  } = {},
) {
  const sources: FakeSource[] = []
  const calls: [string, ...unknown[]][] = []
  const counts: Record<string, number> = {}
  let mints = 0
  const platform: Platform = {
    getMe: () => Promise.resolve(ME),
    listProjects: () => Promise.resolve([]),
    getProject: never,
    getRelease: never,
    listEnvironments: never,
    listInstances: never,
    listIncidents: never,
    startIntakeSession: never,
    endIntakeSession: never,
    checkSlug: never,
    listBlueprints: never,
    createProject: never,
    mintToken: (projectId, body, key) => {
      calls.push(['mintToken', projectId, body, key])
      mints++
      const trouble = refusals['mintToken']?.(mints)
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
    getLaunchRecords: (projectId) => {
      calls.push(['getLaunchRecords', projectId])
      const n = calls.filter((c) => c[0] === 'getLaunchRecords').length
      return options.records === undefined ? never() : options.records(n)
    },
    getApproval: never,
    requestApproval: never,
    draftPrivacyAssessment: never,
    sendPrivacyAssessment: never,
    draftIamRegistration: (projectId, environment, key) => {
      calls.push(['draftIamRegistration', projectId, environment, key])
      return options.draft === undefined ? never() : options.draft()
    },
    sendIamRegistration: (projectId, environment, body, key) => {
      calls.push(['sendIamRegistration', projectId, environment, body, key])
      return options.send === undefined ? never() : options.send()
    },
    getBuild: never,
    getSpec: never,
    getEnvironment: never,
    listMembers:
      options.members === undefined
        ? never
        : () => Promise.resolve(options.members ?? []),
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
    watchProject: () => ({ ready: never(), close: () => undefined }),
  }
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args])
      counts[name] = (counts[name] ?? 0) + 1
      const refused = refusals[name]?.(counts[name])
      return refused === undefined ? Promise.resolve() : Promise.reject(refused)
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
    view: RoundView | null,
    conversation: Partial<Conversation & { byName: string }> = {},
    thread: Said[] = [],
  ) =>
    say({
      kind: 'state',
      conversation: { ...CONVERSATION, byName: ME.displayName, ...conversation },
      intake: INTAKE,
      plan: null,
      round: view,
      thread,
      piece: null,
      line: null,
      mockups: null,
    })
  const called = (name: string) =>
    calls.filter((c) => c[0] === name).map((c) => c.slice(1))
  return { platform, ours, say, state, called, calls, sources }
}

const reports: Record<string, unknown>[] = []
beforeEach(() => {
  reports.length = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/problems') {
        const report = JSON.parse(String(init?.body)) as Record<string, unknown>
        // Our server's own rules for a report (api/problems.ts): a refused one is lost.
        if (!/^[A-Z][A-Z0-9_]{0,63}$/.test(String(report['code'])))
          return new Response(null, { status: 400 })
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

async function open(s: ReturnType<typeof stage>) {
  render(
    <App
      platform={s.platform}
      ours={s.ours}
      timeZone="America/Vancouver"
      now={() => new Date('2026-09-28T16:30:00Z')}
    />,
  )
  await waitFor(() => expect(s.sources).toHaveLength(1))
}
const press = (button: HTMLElement) =>
  act(async () => {
    fireEvent.click(button)
  })
const button = (name: string) => screen.getByRole('button', { name })
const noButton = (name: string) =>
  expect(screen.queryByRole('button', { name })).toBeNull()
const stepItem = (text: string) => screen.getByText(text).closest('li')!
const referenceIn = (element: HTMLElement) =>
  /quote ([0-9A-F]{4}-[0-9A-F]{4})\./.exec(element.textContent ?? '')?.[1]
/** A disclosure by its summary's words. */
const disclosure = (summary: string | RegExp) =>
  screen.getByText(summary, { selector: 'summary' }).closest('details')!

/**
 * THE WORDS A PERSON READS: the page's text without hostnames (mono, allowed on screen) and
 * without the bodies of disclosures still shut (machine text on purpose, behind a deliberate
 * act, C3's rule for it).
 */
function wordsShown(): string {
  const copy = document.body.cloneNode(true) as HTMLElement
  copy.querySelectorAll('.mono').forEach((mono) => mono.remove())
  copy.querySelectorAll('details:not([open])').forEach((details) =>
    [...details.children].forEach((child) => {
      if (child.tagName !== 'SUMMARY') child.remove()
    }),
  )
  const texts: string[] = []
  const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode())
    texts.push(node.nodeValue ?? '')
  return texts.join(' ')
}

describe('the conversation past Yes, build that, routed (Decision 12)', () => {
  it.each([
    ['building', round()],
    ['paused', round({ status: 'paused' })],
    ['built', round({ status: 'done' }, ALL_DONE)],
    ['agreed', null],
  ] as const)('%s is the building screen, never the fallback', async (state, view) => {
    const s = stage()
    await open(s)
    s.state(view, { state })
    expect(screen.getByRole('heading', { name: PROJECT.name })).toBeTruthy()
    for (const key of KEYS)
      expect(screen.getByText(words.building.steps[key])).toBeTruthy()
    expect(screen.queryByText(words.refused.body)).toBeNull()
  })

  it('agreed, before the round’s first frame: every step to come, and working', async () => {
    const s = stage()
    await open(s)
    s.state(null, { state: 'agreed' })
    for (const key of KEYS)
      expect(stepItem(words.building.steps[key]).className).toContain('mf-step--next')
    expect(screen.getByText(words.building.chip.working)).toBeTruthy()
    expect(screen.queryByText('Agreed. Building it arrives next.')).toBeNull()
  })

  it('a state no screen draws says so with a reference, and the reference is reported', async () => {
    const s = stage()
    await open(s)
    s.state(null, { state: 'failed' })
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(words.refused.body)).toBeTruthy()
    const reference = referenceIn(notice)
    expect(reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    await waitFor(() =>
      expect(reports).toEqual([
        expect.objectContaining({
          reference,
          code: 'STATE_NOT_DRAWN',
          operation: 'failed',
        }),
      ]),
    )
  })
})

describe('a state from a newer server', () => {
  it('is said with a reference, reported with its name camel-cased, as our server takes one', async () => {
    const s = stage()
    await open(s)
    s.state(null, { state: 'handed-over' as Conversation['state'] })
    const notice = await screen.findByRole('alert')
    const reference = referenceIn(notice)
    await waitFor(() =>
      expect(reports).toEqual([
        expect.objectContaining({
          reference,
          code: 'STATE_NOT_DRAWN',
          operation: 'handedOver',
        }),
      ]),
    )
  })
})

describe('the steps, each ticking on its own signal', () => {
  it('follow the frames: the line under the step at work, a note and its second try, What changed once done', async () => {
    const s = stage()
    await open(s)
    s.state(round({ line: 'Writing the page students post on.' }))
    const pages = stepItem(words.building.steps.pages)
    expect(pages.className).toContain('mf-step--now')
    expect(pages.querySelector('[aria-live="polite"]')?.textContent).toBe(
      'Writing the page students post on.',
    )
    expect(stepItem(words.building.steps.build).className).toContain('mf-step--next')

    s.state(
      round(
        { line: 'Building it again.' },
        {
          pages: {
            state: 'done',
            changed: 'Students post on a weekly page.',
            exact: [
              'One page listing the weeks.',
              'public/weeks.html',
              'The rule about who sees what.',
              'server.js',
            ],
          },
          holds: { state: 'done', exact: [] },
          build: { state: 'now', tries: 1, note: 'A piece it depends on was missing' },
        },
      ),
    )
    const build = stepItem('Building it (second try)')
    expect(build.className).toContain('mf-step--now')
    expect(within(build).getByText('A piece it depends on was missing')).toBeTruthy()
    // After the pages, the line is ours (Rich), never the lead's.
    expect(build.querySelector('[aria-live="polite"]')?.textContent).toBe(
      words.building.stepLine.build,
    )
    // The line is under the step at work, and nowhere else.
    expect(document.querySelectorAll('.mf-step [aria-live]')).toHaveLength(1)

    const done = stepItem(words.building.steps.pages)
    expect(done.className).toContain('mf-step--done')
    const changed = within(done).getByText(words.building.whatChanged, {
      selector: 'summary',
    })
    const what = changed.closest('details')!
    expect(what.open).toBe(false)
    expect(within(what).getByText('Students post on a weekly page.')).toBeTruthy()
    const exact = within(what).getByText(words.building.exactChanges, { exact: false })
    expect(exact.textContent).toBe(`${words.building.exactChanges} · 4 lines`)
    expect(exact.closest('details')!.querySelector('.mf-inverse')).not.toBeNull()
    // Nothing missing from the pages: the check that holds has nothing to disclose.
    expect(stepItem(words.building.steps.holds).querySelector('details')).toBeNull()
  })

  it('a try that failed keeps the platform’s own words behind its disclosure, shut, on the inverse surface', async () => {
    const s = stage()
    await open(s)
    s.state(
      round(
        {},
        {
          pages: { state: 'done' },
          holds: { state: 'done' },
          build: {
            state: 'now',
            tries: 2,
            note: 'A piece it depends on was missing',
            exact: ['npm error missing: marked@14.1.0\nnpm error code 1', 'exit 1'],
          },
        },
      ),
    )
    const build = stepItem('Building it (third try)')
    const exact = within(build).getByText(words.building.exactWords, { exact: false })
    expect(exact.textContent).toBe(`${words.building.exactWords} · 3 lines`)
    const details = exact.closest('details')!
    expect(details.open).toBe(false)
    expect(details.querySelector('.mf-inverse .mf-log')?.textContent).toContain(
      'npm error missing: marked@14.1.0',
    )
  })

  it('says they can leave while it works; once done, what is true, never "It works"', async () => {
    const s = stage()
    await open(s)
    s.state(round())
    expect(screen.getByText(words.building.leave)).toBeTruthy()
    s.state(round({ status: 'done' }, ALL_DONE), { state: 'built' })
    expect(screen.queryByText(words.building.leave)).toBeNull()
    expect(screen.getByText(words.building.startedAndAnswered)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/it works/i)
  })

  it('the draft address is a link, in mono; while a draft attempt fails, what is serving sits beside it', async () => {
    const s = stage()
    await open(s)
    s.state(round({ draft: { address: DRAFT, serving: true, lastAttempt: null } }))
    const link = screen.getByRole('link', {
      name: 'reading-responses.sandbox.manifest.internal',
    })
    expect(link.getAttribute('href')).toBe(DRAFT)
    expect(link.className).toContain('mono')
    expect(screen.queryByText(words.building.facts.attempt)).toBeNull()

    s.state(round({ draft: { address: DRAFT, serving: true, lastAttempt: 'failed' } }))
    expect(screen.getByText(words.building.facts.serving)).toBeTruthy()
    expect(screen.getByText(words.building.facts.servingLastGood)).toBeTruthy()
    expect(screen.getByText(words.building.facts.attempt)).toBeTruthy()
    expect(screen.getByText(words.building.facts.attemptFailed)).toBeTruthy()

    s.state(round({ draft: { address: DRAFT, serving: false, lastAttempt: 'failed' } }))
    expect(screen.getByText(words.building.facts.servingNothing)).toBeTruthy()
    expect(screen.queryByText(words.building.facts.servingLastGood)).toBeNull()
  })
})

describe('the cost, always visible (Rich)', () => {
  it.each([
    [{ conversationUsd: 0.4, monthLeftUsd: 9.6 }, '$0.40 so far · $9.60 left this month'],
    [{ conversationUsd: null, monthLeftUsd: 9.6 }, '$9.60 left this month'],
    [{ conversationUsd: 0.4, monthLeftUsd: null }, '$0.40 so far'],
    [{ conversationUsd: 0, monthLeftUsd: 10 }, '$0 so far · $10 left this month'],
  ])('the line for %o', async (cost, line) => {
    const s = stage()
    await open(s)
    s.state(round({ cost: { ...cost, resetsAt: null } }))
    expect(screen.getByText(line)).toBeTruthy()
  })

  it('with neither figure read yet, no line at all', async () => {
    const s = stage()
    await open(s)
    s.state(round())
    expect(screen.getByText(words.building.stopNote)).toBeTruthy()
    expect(screen.queryByText(/so far|left this month/)).toBeNull()
  })
})

/** Each card: the round's needs, its words, whether it is a problem, its buttons and what each sends. */
const CARDS: [
  string,
  Needs,
  string,
  boolean,
  [label: string, route: string, sent: unknown[]][],
][] = [
  [
    'three failed builds, a version serving',
    { kind: 'tries', step: 'build', servingBefore: true },
    words.building.needs.tries('build', true),
    true,
    [
      [words.building.tryDifferent, 'build', ['c-1', 'different']],
      [words.building.stopHere, 'stop', ['c-1']],
    ],
  ],
  [
    'three failed drafts, nothing serving',
    { kind: 'tries', step: 'draft', servingBefore: false },
    words.building.needs.tries('draft', false),
    true,
    [[words.building.tryDifferent, 'build', ['c-1', 'different']]],
  ],
  [
    'the checkpoint',
    { kind: 'checkpoint', capUsd: 2, monthLeftUsd: 10 },
    'This piece of work has used what we allow in one go. Carry on? It can use up to $2 more of the $10 you have this month.',
    false,
    [
      [words.building.carryOn, 'build', ['c-1']],
      [words.building.stopHere, 'stop', ['c-1']],
    ],
  ],
  [
    'the checkpoint, the month unread',
    { kind: 'checkpoint', capUsd: 2, monthLeftUsd: null },
    'This piece of work has used what we allow in one go. Carry on? It can use up to $2 more.',
    false,
    [[words.building.carryOn, 'build', ['c-1']]],
  ],
  [
    'the model we were using withdrawn (FE-36; Rich: stop and ask first; the U1 adoption: no cause we cannot know)',
    { kind: 'withdrawn' },
    'The model we were using is no longer allowed to work on your app. Carry on continues with the on-campus model.',
    false,
    [
      [words.building.carryOn, 'build', ['c-1']],
      [words.building.stopHere, 'stop', ['c-1']],
    ],
  ],
  [
    'the month spent',
    { kind: 'month', resetsAt: '2026-10-01T00:00:00.000Z' },
    words.building.needs.month('5pm on 30 September'),
    true,
    [[words.building.stopHere, 'stop', ['c-1']]],
  ],
  [
    'the month spent, its reset unknown',
    { kind: 'month', resetsAt: null },
    words.building.needs.month('5pm on 30 September'),
    true,
    [[words.building.stopHere, 'stop', ['c-1']]],
  ],
  [
    'someone else changed it',
    { kind: 'conflict' },
    words.building.needs.conflict,
    true,
    [
      [words.building.tryAgain, 'build', ['c-1']],
      [words.building.stopHere, 'stop', ['c-1']],
    ],
  ],
  [
    'too many moves',
    { kind: 'moves' },
    words.building.needs.moves,
    true,
    [
      [words.building.carryOn, 'build', ['c-1']],
      [words.building.stopHere, 'stop', ['c-1']],
    ],
  ],
  [
    'Manifest unreachable',
    { kind: 'unreachable', what: 'platform' },
    words.building.needs.unreachable.platform,
    true,
    [
      [words.building.carryOn, 'build', ['c-1']],
      [words.building.stopHere, 'stop', ['c-1']],
    ],
  ],
  [
    'the model unreachable',
    { kind: 'unreachable', what: 'model' },
    words.building.needs.unreachable.model,
    true,
    [
      [words.building.carryOn, 'build', ['c-1']],
      [words.building.stopHere, 'stop', ['c-1']],
    ],
  ],
  [
    'neither model reached, and we carry on by ourselves (Rich, 2026-12-21): only Stop here',
    { kind: 'unreachable', what: 'model', resumes: true },
    "Our models can't be reached just now, so we've paused. Nothing is lost, and we'll carry on when they're back.",
    true,
    [[words.building.stopHere, 'stop', ['c-1']]],
  ],
  [
    'Manifest unreachable, and we carry on by ourselves (Rich, 2026-12-30): only Stop here',
    { kind: 'unreachable', what: 'platform', resumes: true },
    "We can't reach Manifest just now. Nothing is lost.",
    true,
    [[words.building.stopHere, 'stop', ['c-1']]],
  ],
  [
    'in line for a room, and we start by ourselves (Rich, 2026-12-30): only Stop here',
    { kind: 'line', place: 2 },
    "We're building a few other apps just now. Yours is in line, and will start by itself.",
    false,
    [[words.building.stopHere, 'stop', ['c-1']]],
  ],
  [
    'no room to be had just now, and we go on trying (Rich, 2026-12-30): only Stop here',
    { kind: 'rooms' },
    "We can't start work on your app just now. We'll keep trying, so there's nothing you need to do.",
    false,
    [[words.building.stopHere, 'stop', ['c-1']]],
  ],
  [
    'the model stopped answering (F5 Decision 14)',
    { kind: 'stalled', why: 'quiet', smaller: false },
    'Our model stopped answering before it finished. Nothing is lost.',
    true,
    [
      [words.building.carryOn, 'build', ['c-1']],
      [words.building.stopHere, 'stop', ['c-1']],
    ],
  ],
  [
    'the model went on too long (F5 Decision 14)',
    { kind: 'stalled', why: 'ceiling', smaller: false },
    "Our model's answer went on far longer than any should, so we stopped it. Nothing is lost.",
    true,
    [
      [words.building.carryOn, 'build', ['c-1']],
      [words.building.stopHere, 'stop', ['c-1']],
    ],
  ],
  [
    'the smaller model stopped (the slower model, quiet)',
    { kind: 'stalled', why: 'quiet', smaller: true },
    "The smaller model we're using just now stopped before it finished. Nothing is lost. Carry on now, or come back later: our usual one may be back.",
    true,
    [
      [words.building.carryOn, 'build', ['c-1']],
      [words.building.stopHere, 'stop', ['c-1']],
    ],
  ],
  [
    'the smaller model stopped (the slower model, ceiling)',
    { kind: 'stalled', why: 'ceiling', smaller: true },
    "The smaller model we're using just now stopped before it finished. Nothing is lost. Carry on now, or come back later: our usual one may be back.",
    true,
    [
      [words.building.carryOn, 'build', ['c-1']],
      [words.building.stopHere, 'stop', ['c-1']],
    ],
  ],
  [
    'waiting on an administrator',
    { kind: 'refused', code: 'MODEL_NOT_AVAILABLE' },
    words.building.needs.waitingOnAdmin,
    true,
    [
      [words.building.carryOn, 'build', ['c-1']],
      [words.building.stopHere, 'stop', ['c-1']],
    ],
  ],
  [
    'no model we build with (m140): Manifest’s, never an administrator’s',
    { kind: 'refused', code: 'BUILD_MODEL_NONE' },
    words.building.needs.noModel,
    true,
    [
      [words.building.carryOn, 'build', ['c-1']],
      [words.building.stopHere, 'stop', ['c-1']],
    ],
  ],
  [
    "sign-in refused on Manifest's side (FE-37)",
    { kind: 'refused', code: 'SIGN_IN_REFUSED' },
    words.building.needs.signInRefused,
    true,
    [
      [words.building.carryOn, 'build', ['c-1']],
      [words.building.stopHere, 'stop', ['c-1']],
    ],
  ],
  [
    'a refusal we do not name',
    { kind: 'refused', code: 'INTERNAL' },
    words.refused.body,
    true,
    [
      [words.building.carryOn, 'build', ['c-1']],
      [words.building.stopHere, 'stop', ['c-1']],
    ],
  ],
]

describe('an app on the on-campus model by choice (the slower model, Review Focus 4)', () => {
  it('says its own sentence, and never the fallback’s or the smaller model’s', async () => {
    const s = stage()
    await open(s)
    s.state(
      round({
        status: 'needs-you',
        needs: { kind: 'stalled', why: 'quiet', smaller: false },
        reference: '0000-0C01',
      }),
      {},
      [{ kind: 'campus', round: 1, at: '2026-09-28T16:00:00.000Z' }],
    )
    expect(screen.getByText(words.building.campus)).toBeTruthy()
    expect(screen.getByText(words.stalled.quiet)).toBeTruthy()
    expect(screen.queryByText(words.building.fallback)).toBeNull()
    expect(screen.queryByText(/The smaller model we're using/)).toBeNull()
  })
})

describe('neither model reached (Rich, 2026-12-21)', () => {
  it('is a wait on the model, with no Carry on; and an open page carries on by itself after our server restarts', async () => {
    const s = stage()
    await open(s)
    s.state(
      round({
        status: 'needs-you',
        needs: { kind: 'unreachable', what: 'model', resumes: true },
        reference: '0000-0C01',
      }),
    )
    expect(screen.getByText(words.building.chip.waitingOn.model)).toBeTruthy()
    noButton(words.building.carryOn)
    expect(machineryIn(document.body.textContent ?? '')).toEqual([])
    // What our server says after a restart: it holds no token (`interruptedOnBoot`).
    s.state(round({ status: 'needs-you', needs: { kind: 'token' } }))
    await waitFor(() => expect(s.called('build')).toEqual([['c-1']]))
    expect(s.called('mintToken')).toHaveLength(1)
  })
})

describe('Manifest not reached, and we go on by ourselves (Rich, 2026-12-30)', () => {
  it('is a wait on Manifest, never on a model, with no Carry on; and the open page renews a token that our restart forgot', async () => {
    const s = stage()
    await open(s)
    s.state(
      round({
        status: 'needs-you',
        needs: { kind: 'unreachable', what: 'platform', resumes: true },
        reference: '0000-0C01',
      }),
    )
    expect(screen.getByText(words.building.chip.waitingOn.platform)).toBeTruthy()
    expect(screen.getByText(words.building.needs.unreachable.platform)).toBeTruthy()
    expect(screen.queryByText(words.paused)).toBeNull()
    noButton(words.building.carryOn)
    expect(machineryIn(document.body.textContent ?? '')).toEqual([])
    s.state(round({ status: 'needs-you', needs: { kind: 'token' } }))
    await waitFor(() => expect(s.called('build')).toEqual([['c-1']]))
  })
})

describe('waiting for a room (Rich, 2026-12-30)', () => {
  const WAITS: [Needs, string][] = [
    [{ kind: 'line', place: 7 }, words.building.needs.line],
    [{ kind: 'rooms' }, words.building.needs.rooms],
  ]

  it.each(WAITS)(
    '%j is a wait on Manifest, never on a model, with no place, no reference and no Carry on',
    async (needs, said) => {
      const s = stage()
      await open(s)
      s.state(round({ status: 'needs-you', needs }))
      expect(screen.getByText(said)).toBeTruthy()
      expect(screen.getByText(words.building.chip.waitingOn.platform)).toBeTruthy()
      noButton(words.building.carryOn)
      const text = document.body.textContent ?? ''
      expect(text).not.toContain('7')
      expect(text).not.toContain(words.paused)
      expect(machineryIn(text)).toEqual([])
      expect(reports).toEqual([])
      // There is a room: the page says that we work.
      s.state(round({ status: 'working', needs: null }))
      expect(screen.queryByText(said)).toBeNull()
      expect(screen.getByText(words.building.chip.working)).toBeTruthy()
    },
  )

  it.each(WAITS)(
    '%j: an open page goes on by itself after our server restarts; one opened later offers Carry on',
    async (needs) => {
      const token = round({ status: 'needs-you', needs: { kind: 'token' } })
      const s = stage()
      await open(s)
      s.state(round({ status: 'needs-you', needs }))
      s.state(token)
      await waitFor(() => expect(s.called('build')).toEqual([['c-1']]))
      expect(s.called('mintToken')).toHaveLength(1)
      cleanup()
      const later = stage()
      await open(later)
      later.state(token)
      expect(screen.getByText(words.building.needs.interrupted)).toBeTruthy()
      expect(later.called('build')).toEqual([])
      expect(button(words.building.carryOn)).toBeTruthy()
    },
  )
})

describe('what a round needs of them: one card each', () => {
  it.each(CARDS)(
    '%s: its words, its reference if a problem, and its buttons',
    async (_, needs, said, problem, buttons) => {
      for (const [label, route, sent] of [...buttons, [null, null, null] as const]) {
        const s = stage()
        await open(s)
        s.state(
          round(
            { status: 'needs-you', needs, reference: '0000-0C01' },
            { pages: { state: 'halted' } },
          ),
        )
        const card = screen.getByText(said).closest('.mf-card') as HTMLElement
        expect(card).not.toBeNull()
        expect(referenceIn(card) ?? null).toBe(problem ? '0000-0C01' : null)
        for (const [name] of buttons)
          expect(within(card).getByRole('button', { name })).toBeTruthy()
        if (label !== null) {
          await press(within(card).getByRole('button', { name: label }))
          expect(s.called(route)).toEqual([sent])
        }
        cleanup()
      }
    },
  )

  it('M10: a need this page does not know (a newer server) draws a card with a reference, reported, and its buttons, never nothing', async () => {
    const s = stage()
    await open(s)
    s.state(
      round(
        {
          status: 'needs-you',
          needs: { kind: 'handed-over' } as unknown as Needs,
          reference: null,
        },
        { pages: { state: 'halted' } },
      ),
    )
    const card = (await screen.findByText(words.refused.body)).closest(
      '.mf-card',
    ) as HTMLElement
    const reference = referenceIn(card)
    expect(reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    await waitFor(() =>
      expect(reports).toEqual([
        expect.objectContaining({
          reference,
          code: 'NEEDS_NOT_DRAWN',
          operation: 'handedOver',
        }),
      ]),
    )
    expect(
      within(card).getByRole('button', { name: words.building.carryOn }),
    ).toBeTruthy()
    expect(
      within(card).getByRole('button', { name: words.building.stopHere }),
    ).toBeTruthy()
  })

  it('M10: a need this page does not know, with a reference the server recorded: that reference, and no second report', async () => {
    const s = stage()
    await open(s)
    s.state(
      round(
        {
          status: 'needs-you',
          needs: { kind: 'handed-over' } as unknown as Needs,
          reference: '0000-0C02',
        },
        { pages: { state: 'halted' } },
      ),
    )
    const card = (await screen.findByText(words.refused.body)).closest(
      '.mf-card',
    ) as HTMLElement
    expect(referenceIn(card)).toBe('0000-0C02')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(reports).toEqual([])
  })

  it('the chip names who has it: Manifest, the model, or them', async () => {
    const s = stage()
    await open(s)
    s.state(
      round({ status: 'needs-you', needs: { kind: 'unreachable', what: 'platform' } }),
    )
    expect(screen.getByText(words.building.chip.waitingOn.platform)).toBeTruthy()
    s.state(round({ status: 'needs-you', needs: { kind: 'unreachable', what: 'model' } }))
    expect(screen.getByText(words.building.chip.waitingOn.model)).toBeTruthy()
    // FE-37: a sign-in the IdP refuses is Manifest's to put right, never theirs.
    s.state(
      round({ status: 'needs-you', needs: { kind: 'refused', code: 'SIGN_IN_REFUSED' } }),
    )
    expect(screen.getByText(words.building.chip.waitingOn.platform)).toBeTruthy()
    // m140: no model we build with is Manifest's too, never an administrator's.
    s.state(
      round({
        status: 'needs-you',
        needs: { kind: 'refused', code: 'BUILD_MODEL_NONE' },
      }),
    )
    expect(screen.getByText(words.building.chip.waitingOn.platform)).toBeTruthy()
    s.state(round({ status: 'needs-you', needs: { kind: 'moves' } }))
    expect(screen.getByText(words.building.chip.needsYou)).toBeTruthy()
  })

  it('a thing we cannot add, once built: said with its reference, the lead’s own words in it', async () => {
    const s = stage()
    await open(s)
    s.state(
      round(
        {
          status: 'done',
          needs: { kind: 'cannot', what: 'sending marks to Canvas' },
          reference: '0000-0C02',
        },
        ALL_DONE,
      ),
      { state: 'built' },
    )
    const card = screen
      .getByText(words.building.needs.cannot('sending marks to Canvas'))
      .closest('.mf-card') as HTMLElement
    expect(referenceIn(card)).toBe('0000-0C02')
    expect(
      within(card)
        .queryAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([words.reference.copy])
  })

  it('stopped: nothing is lost, and Carry on sends {}', async () => {
    const s = stage()
    await open(s)
    s.state(round({ status: 'stopped' }, { pages: { state: 'next' } }))
    expect(screen.getByText(words.building.needs.stopped)).toBeTruthy()
    expect(screen.getByText(words.building.chip.stopped)).toBeTruthy()
    // Nothing keeps going: the permission to leave would not be true.
    expect(screen.queryByText(words.building.leave)).toBeNull()
    noButton(words.building.stop)
    await press(button(words.building.carryOn))
    expect(s.called('build')).toEqual([['c-1']])
  })

  it('interrupted by a restart: said with a reference of its own, reported, and Carry on sends {}', async () => {
    const s = stage()
    await open(s)
    s.state(round({ status: 'interrupted' }, { pages: { state: 'halted' } }))
    const card = screen
      .getByText(words.building.needs.interrupted)
      .closest('.mf-card') as HTMLElement
    const reference = referenceIn(card)
    await waitFor(() =>
      expect(reports).toEqual([
        expect.objectContaining({ reference, code: 'ROUND_INTERRUPTED' }),
      ]),
    )
    await press(within(card).getByRole('button', { name: words.building.carryOn }))
    expect(s.called('build')).toEqual([['c-1']])
  })

  it('interrupted only because a restart forgot its token while it waited its turn: no reference, nothing reported, Carry on as ever (m12)', async () => {
    const s = stage()
    await open(s)
    s.state(
      round({ status: 'interrupted', forgotten: true }, { pages: { state: 'halted' } }),
    )
    const card = screen
      .getByText(words.building.needs.interrupted)
      .closest('.mf-card') as HTMLElement
    expect(card.textContent).not.toMatch(/quote/)
    await press(within(card).getByRole('button', { name: words.building.carryOn }))
    expect(s.called('build')).toEqual([['c-1']])
    expect(reports).toEqual([])
  })

  it('interrupted, it can be stopped here: a round that holds the app is never kept by a card with no Stop (F4 review I1)', async () => {
    const s = stage()
    await open(s)
    s.state(round({ status: 'interrupted' }, { pages: { state: 'halted' } }))
    const card = screen
      .getByText(words.building.needs.interrupted)
      .closest('.mf-card') as HTMLElement
    await press(within(card).getByRole('button', { name: words.building.stopHere }))
    expect(s.called('stop')).toEqual([['c-1']])
  })
})

describe('a token our server no longer holds (F2 handOverToken), without a word', () => {
  it('Carry on answered TOKEN_MISSING: a token minted, handed over, and Carry on pressed again', async () => {
    const s = stage({
      build: (n) => (n === 1 ? new OurRefusal('TOKEN_MISSING', 409) : undefined),
    })
    await open(s)
    s.state(round({ status: 'stopped' }, { pages: { state: 'next' } }))
    await press(button(words.building.carryOn))
    await waitFor(() => expect(s.called('build')).toHaveLength(2))
    expect(s.calls.map((c) => c[0])).toEqual([
      'build',
      'mintToken',
      'handProject',
      'build',
    ])
    expect(s.called('mintToken')[0]!.slice(0, 2)).toEqual([
      PROJECT.id,
      mintRequest(CONVERSATION.title),
    ])
    expect(s.called('handProject')).toEqual([
      ['c-1', { projectId: PROJECT.id, token: 'mft_test_1', tokenId: 't-1' }],
    ])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('switched off meanwhile (F6 Task 11): the new token refused PROJECT_ARCHIVED is said in words, switch it back on first; no reference, no Try again', async () => {
    const s = stage({
      build: (n) => (n === 1 ? new OurRefusal('TOKEN_MISSING', 409) : undefined),
      mintToken: () =>
        new ManifestApiError(
          409,
          { error: { code: 'PROJECT_ARCHIVED', message: 'x' } } as never,
          'test',
        ),
    })
    await open(s)
    s.state(round({ status: 'stopped' }, { pages: { state: 'next' } }))
    await press(button(words.building.carryOn))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe(words.refused.archived(PROJECT.name))
    expect(within(alert).queryByRole('button')).toBeNull()
    expect(s.called('handProject')).toEqual([])
  })

  it('needs: token, while the page watched: minted, handed over, and carried on, with no card', async () => {
    const s = stage()
    await open(s)
    s.state(round({ status: 'working' }))
    s.state(round({ status: 'needs-you', needs: { kind: 'token' } }))
    await waitFor(() => expect(s.called('build')).toEqual([['c-1']]))
    expect(s.calls.map((c) => c[0])).toEqual(['mintToken', 'handProject', 'build'])
    expect(document.querySelectorAll('.mf-card')).toHaveLength(0)
    // The same frame again, while that is under way, and once it is done: once, and unsaid.
    s.state(round({ status: 'needs-you', needs: { kind: 'token' } }))
    await act(async () => undefined)
    s.state(round({ status: 'needs-you', needs: { kind: 'token' } }))
    await act(async () => undefined)
    expect(s.called('mintToken')).toHaveLength(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a token refused again straight after: said, with a reference, and Carry on tries once more', async () => {
    const s = stage()
    await open(s)
    s.state(round({ status: 'working' }))
    s.state(round({ status: 'needs-you', needs: { kind: 'token' } }))
    await waitFor(() => expect(s.called('build')).toHaveLength(1))
    s.state(round({ status: 'working' }))
    s.state(round({ status: 'needs-you', needs: { kind: 'token' } }))
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(words.building.couldntPress)).toBeTruthy()
    expect(referenceIn(notice)).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    expect(s.called('mintToken')).toHaveLength(1)
    await press(within(notice).getByRole('button', { name: words.building.tryAgain }))
    await waitFor(() => expect(s.called('mintToken')).toHaveLength(2))
  })

  it('a new token that may do no more: what the page says of any refusal, no word of a token; and another is minted only at their press, one for each', async () => {
    // Our server has dropped the refused one: so each press after it finds none held.
    const s = stage({
      build: (n) =>
        n === 2 || n === 4 ? new OurRefusal('TOKEN_MISSING', 409) : undefined,
    })
    await open(s)
    s.state(round({ status: 'working' }))
    s.state(round({ status: 'needs-you', needs: { kind: 'token' } }))
    await waitFor(() => expect(s.called('build')).toHaveLength(1))
    s.state(round({ status: 'working' }))
    const refused = round({
      ...{ status: 'needs-you', reference: '1234-ABCD' },
      needs: { kind: 'refused', code: 'FORBIDDEN' },
    })
    for (const minted of [1, 2]) {
      s.state(refused)
      const card = document.querySelector<HTMLElement>('.mf-card')!
      expect(within(card).getByText(words.refused.body)).toBeTruthy()
      expect(document.body.textContent).not.toMatch(/token|room|FORBIDDEN/i)
      await act(async () => undefined)
      expect(s.called('mintToken')).toHaveLength(minted)
      await press(within(card).getByRole('button', { name: words.building.carryOn }))
      await waitFor(() => expect(s.called('build')).toHaveLength(1 + 2 * minted))
      expect(s.called('mintToken')).toHaveLength(minted + 1)
      expect(screen.queryByRole('alert')).toBeNull()
      s.state(round({ status: 'working' }))
    }
  })

  it('minors m46 (Rich\'s "Interrupted card"): opened on a round already at needs: token, nothing is minted until a press; the interrupted card, unreported, and its Carry on hands one over', async () => {
    const s = stage({
      build: (n) => (n === 1 ? new OurRefusal('TOKEN_MISSING', 409) : undefined),
    })
    await open(s)
    s.state(round({ status: 'needs-you', needs: { kind: 'token' } }))
    expect(await screen.findByText(words.building.needs.interrupted)).toBeTruthy()
    await act(async () => undefined)
    expect(s.calls).toEqual([])
    // A refused token is no problem of ours: nothing reported, no reference (m12's card).
    expect(referenceIn(document.body)).toBeUndefined()
    expect(screen.getByText(words.building.chip.needsYou)).toBeTruthy()
    await press(button(words.building.carryOn))
    await waitFor(() =>
      expect(s.calls.map((c) => c[0])).toEqual([
        'build',
        'mintToken',
        'handProject',
        'build',
      ]),
    )
  })

  it('m46’s review: a token their own press handed over, refused again straight after, is said, never renewed again unasked', async () => {
    const s = stage({
      build: (n) => (n === 1 ? new OurRefusal('TOKEN_MISSING', 409) : undefined),
    })
    await open(s)
    s.state(round({ status: 'needs-you', needs: { kind: 'token' } }))
    await press(await screen.findByRole('button', { name: words.building.carryOn }))
    await waitFor(() => expect(s.called('build')).toHaveLength(2))
    s.state(round({ status: 'working' }))
    s.state(round({ status: 'needs-you', needs: { kind: 'token' } }))
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(words.building.couldntPress)).toBeTruthy()
    expect(s.called('mintToken')).toHaveLength(1)
  })
})

describe('questions, inline, as needs-you cards', () => {
  const QUESTION = {
    id: 'q-1',
    ask: 'Should a TA see everything you see?',
    default: "We've built it so only you can.",
    answer: null,
    answered: false,
    secret: false,
  }

  it('one with our default: the ask, what we went on with, and an answer that posts /answers', async () => {
    const s = stage()
    await open(s)
    s.state(round({ questions: [QUESTION] }))
    expect(
      screen.getByText(words.building.question.meanwhile(QUESTION.default)),
    ).toBeTruthy()
    const field = screen.getByLabelText(QUESTION.ask) as HTMLInputElement
    expect(field.type).toBe('text')
    fireEvent.change(field, { target: { value: 'Yes, the TA too.' } })
    await press(button(words.building.question.answer))
    expect(s.called('answer')).toEqual([['c-1', 'q-1', 'Yes, the TA too.']])
    expect(field.value).toBe('')
  })

  it('one the work cannot pass: paused, waiting for them, and waiting, not failing', async () => {
    const s = stage()
    await open(s)
    s.state(round({ status: 'paused', questions: [{ ...QUESTION, default: null }] }), {
      state: 'paused',
    })
    expect(screen.getByText(words.building.chip.paused)).toBeTruthy()
    expect(screen.getByText(words.building.question.waiting)).toBeTruthy()
  })

  it('an answered question asks no more', async () => {
    const s = stage()
    await open(s)
    s.state(
      round({
        questions: [
          { ...QUESTION, answer: 'Yes.', answered: true },
          { ...QUESTION, id: 'q-2', ask: 'How many weeks?' },
        ],
      }),
    )
    expect(screen.getByLabelText('How many weeks?')).toBeTruthy()
    expect(screen.queryByLabelText(QUESTION.ask)).toBeNull()
  })

  it('a secret: a password field that says its least before it is sent, and never keeps the value on the page', async () => {
    const s = stage()
    await open(s)
    const secret = {
      ...QUESTION,
      id: 'q-2',
      ask: 'The key the app uses to reach the library catalogue',
      default: null,
      secret: true,
    }
    s.state(round({ status: 'paused', questions: [secret] }), { state: 'paused' })
    const field = screen.getByLabelText(secret.ask) as HTMLInputElement
    expect(field.type).toBe('password')
    fireEvent.change(field, { target: { value: 'abc' } })
    expect(screen.getByText(words.building.question.secretShort)).toBeTruthy()
    expect((button(words.building.question.answer) as HTMLButtonElement).disabled).toBe(
      true,
    )
    fireEvent.change(field, { target: { value: 'cat-key-123456' } })
    await press(button(words.building.question.answer))
    expect(s.called('answer')).toEqual([['c-1', 'q-2', 'cat-key-123456']])
    expect(document.documentElement.outerHTML).not.toContain('cat-key-123456')
    for (const input of document.querySelectorAll('input'))
      expect(input.value).not.toContain('cat-key-123456')
  })

  it('a secret answered with no token held (a restart): one handed over, and the answer sent again', async () => {
    const s = stage({
      answer: (n) => (n === 1 ? new OurRefusal('TOKEN_MISSING', 409) : undefined),
    })
    await open(s)
    const secret = { ...QUESTION, default: null, secret: true }
    s.state(round({ status: 'paused', questions: [secret] }), { state: 'paused' })
    fireEvent.change(screen.getByLabelText(secret.ask), {
      target: { value: 'cat-key-123456' },
    })
    await press(button(words.building.question.answer))
    await waitFor(() => expect(s.called('answer')).toHaveLength(2))
    expect(s.calls.map((c) => c[0])).toEqual([
      'answer',
      'mintToken',
      'handProject',
      'answer',
    ])
    expect(document.documentElement.outerHTML).not.toContain('cat-key-123456')
  })
})

describe('their messages, at any time', () => {
  it('the box posts /messages and empties; the frame then says "Got it, after this step." under the step at work', async () => {
    const s = stage()
    await open(s)
    s.state(round({ line: 'Writing the page students post on.' }))
    const box = screen.getByLabelText(
      words.building.thread.messageLabel,
    ) as HTMLInputElement
    fireEvent.change(box, { target: { value: 'Also add a word count.' } })
    await press(button(words.building.thread.send))
    expect(s.called('message')).toEqual([['c-1', 'Also add a word count.']])
    expect(box.value).toBe('')
    s.state(round({ line: 'Writing the page students post on.', messageWaiting: true }))
    const pages = stepItem(words.building.steps.pages)
    expect(pages.querySelector('[aria-live="polite"]')?.textContent).toBe(
      words.building.gotIt,
    )
  })

  it('over 500 characters: the count says so, and Send waits', async () => {
    const s = stage()
    await open(s)
    s.state(round())
    fireEvent.change(screen.getByLabelText(words.building.thread.messageLabel), {
      target: { value: 'x'.repeat(501) },
    })
    expect(screen.getByText(words.limits.over('501', '500'))).toBeTruthy()
    expect((button(words.building.thread.send) as HTMLButtonElement).disabled).toBe(true)
  })

  it('a blank message is never sent', async () => {
    const s = stage()
    await open(s)
    s.state(round())
    fireEvent.change(screen.getByLabelText(words.building.thread.messageLabel), {
      target: { value: '   ' },
    })
    expect((button(words.building.thread.send) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('Stop', () => {
  it('posts /stop, and says what is still true', async () => {
    const s = stage()
    await open(s)
    s.state(round())
    expect(screen.getByText(words.building.stopNote)).toBeTruthy()
    await press(button(words.building.stop))
    expect(s.called('stop')).toEqual([['c-1']])
  })

  it('a Stop our server refused: said, with a reference reported as the stop, and Try again stops again', async () => {
    const s = stage({
      stop: (n) => (n === 1 ? new OurRefusal('INTERNAL', 500) : undefined),
    })
    await open(s)
    s.state(round())
    await press(button(words.building.stop))
    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(words.building.couldntPress)).toBeTruthy()
    const reference = referenceIn(notice)
    await waitFor(() =>
      expect(reports).toEqual([
        expect.objectContaining({
          reference,
          code: 'INTERNAL',
          operation: 'stop',
          status: 500,
        }),
      ]),
    )
    await press(within(notice).getByRole('button', { name: words.building.tryAgain }))
    expect(s.called('stop')).toHaveLength(2)
  })

  it('Carry on while the stopped work finishes (CONVERSATION_BUSY): said plainly, and Try again presses again', async () => {
    const s = stage({
      build: (n) => (n === 1 ? new OurRefusal('CONVERSATION_BUSY', 409) : undefined),
    })
    await open(s)
    s.state(round({ status: 'stopped' }, { pages: { state: 'next' } }))
    await press(button(words.building.carryOn))
    expect(await screen.findByText(words.building.busy)).toBeTruthy()
    expect(reports).toEqual([])
    await press(button(words.building.tryAgain))
    expect(s.called('build')).toEqual([['c-1'], ['c-1']])
  })

  it('a session that ends while they press: signed out, as everywhere', async () => {
    const s = stage({ stop: () => new OurRefusal('UNAUTHENTICATED', 401) })
    await open(s)
    s.state(round())
    await press(button(words.building.stop))
    expect(await screen.findByText(words.expired.body)).toBeTruthy()
  })
})

describe('the conversation, on the left', () => {
  it('their words; their messages and answers; our sentences; an earlier round folded, with What changed', async () => {
    const s = stage()
    await open(s)
    const thread: Said[] = [
      {
        kind: 'explained',
        round: 1,
        step: 'build',
        sentence:
          "The first build didn't take. We fixed a missing piece and built it again.",
        at: '2026-09-28T16:05:00.000Z',
      },
      { kind: 'fallback', round: 1, at: '2026-09-28T16:06:00.000Z' },
      { kind: 'campus', round: 1, at: '2026-09-28T16:07:00.000Z' },
      { kind: 'carried', round: 1, at: '2026-09-28T16:08:00.000Z' },
      {
        kind: 'built',
        round: 1,
        changed: 'One page listing the weeks. The rule about who sees what',
        cannot: 'sending marks to Canvas',
        at: '2026-09-28T16:12:00.000Z',
      },
      { kind: 'own-ai', round: 1, at: '2026-09-28T16:12:00.000Z' },
      {
        kind: 'message',
        round: 2,
        text: 'Also add a word count.',
        at: '2026-09-28T16:20:00.000Z',
      },
      {
        kind: 'answer',
        round: 2,
        ask: 'Should a TA see everything you see?',
        text: 'Yes, the TA too.',
        at: '2026-09-28T16:21:00.000Z',
      },
      {
        kind: 'answer',
        round: 2,
        ask: 'The key the app uses to reach the library catalogue',
        text: null,
        at: '2026-09-28T16:22:00.000Z',
      },
    ]
    s.state(round({ round: 2 }), {}, thread)
    const talk = screen.getByRole('region', { name: words.building.thread.label })
    expect(within(talk).getByText(CONVERSATION.description)).toBeTruthy()
    expect(
      within(talk).getByText(
        "The first build didn't take. We fixed a missing piece and built it again.",
      ),
    ).toBeTruthy()
    expect(within(talk).getByText(words.building.fallback)).toBeTruthy()
    expect(within(talk).getByText(words.building.campus)).toBeTruthy()
    // Rich, 2026-12-23: an app that uses AI, once it is built.
    expect(
      within(talk).getByText(
        "This app uses AI. Try it out, and if its answers aren't good enough, ask us for a larger model. It costs more to run.",
      ),
    ).toBeTruthy()
    // Rich, 2026-09-29: the platform withdrew the session, and we carried on by ourselves.
    expect(
      within(talk).getByText(
        'The model we were using was stopped part-way, then allowed again. We carried on.',
      ),
    ).toBeTruthy()
    // 16:12 UTC is 9:12am in Vancouver.
    expect(
      within(talk).getByText(words.building.thread.built('28 Sep, 9:12am')),
    ).toBeTruthy()
    const folded = within(talk).getByText(words.building.whatChanged, {
      selector: 'summary',
    })
    const what = folded.closest('details')!
    expect(what.open).toBe(false)
    expect(within(what).getByText(/One page listing the weeks/)).toBeTruthy()
    expect(
      within(what).getByText(words.building.needs.cannot('sending marks to Canvas')),
    ).toBeTruthy()
    expect(within(talk).getByText('Also add a word count.')).toBeTruthy()
    expect(within(talk).getByText('Should a TA see everything you see?')).toBeTruthy()
    expect(within(talk).getByText('Yes, the TA too.')).toBeTruthy()
    expect(within(talk).getByText(words.building.thread.secretGiven)).toBeTruthy()
    // Whose words, in words: never colour alone.
    expect(
      within(talk).getAllByText(words.building.thread.you).length,
    ).toBeGreaterThanOrEqual(3)
  })
})

describe('built (Decision 16)', () => {
  it('every step done, the round folded, and a change arriving next', async () => {
    const s = stage()
    await open(s)
    s.state(
      round(
        {
          status: 'done',
          draft: { address: DRAFT, serving: true, lastAttempt: 'healthy' },
        },
        ALL_DONE,
      ),
      { state: 'built' },
      [
        {
          kind: 'built',
          round: 1,
          changed: 'One page listing the weeks',
          cannot: null,
          at: '2026-09-28T16:12:00.000Z',
        },
      ],
    )
    for (const key of KEYS)
      expect(stepItem(words.building.steps[key]).className).toContain('mf-step--done')
    expect(screen.getByText(words.building.chip.built)).toBeTruthy()
    expect(screen.getByText(words.building.thread.built('28 Sep, 9:12am'))).toBeTruthy()
    // F4 Task 9: once built, the box is open again, and a message is the next change.
    expect(screen.getByLabelText('What should change next?')).toBeTruthy()
    expect(screen.queryByLabelText(words.building.thread.messageLabel)).toBeNull()
    noButton(words.building.stop)
  })

  it('the work ends: "Ready on your draft address.", [Try it] opening the Preview’s draft, and [Put this version on trying-out] (F4 Task 10)', async () => {
    const s = stage()
    const serving = {
      id: 'i-1',
      environmentId: 'e-sandbox',
      releaseId: 'r-1',
      kind: 'web' as const,
      state: 'healthy' as const,
      lastSeenAt: null,
    }
    s.platform.listEnvironments = () =>
      Promise.resolve([
        { id: 'e-sandbox', kind: 'sandbox', instance: serving },
        { id: 'e-staging', kind: 'staging', instance: null },
      ] as Schemas['EnvironmentList'])
    await open(s)
    s.state(
      round(
        {
          status: 'done',
          draft: { address: DRAFT, serving: true, lastAttempt: 'healthy' },
        },
        ALL_DONE,
      ),
      { state: 'built' },
    )
    const work = screen.getByRole('region', { name: words.building.workLabel })
    expect(within(work).getByText(words.building.startedAndAnswered)).toBeTruthy()
    expect(within(work).getByText(words.tryingOut.ready)).toBeTruthy()
    const tryIt = within(work).getByRole('link', { name: words.tryingOut.tryIt })
    expect(tryIt.getAttribute('href')).toBe(`/apps/${PROJECT.slug}/preview`)
    expect(
      await within(work).findByRole('button', { name: words.tryingOut.put }),
    ).toBeTruthy()
    expect(machineryIn(wordsShown())).toEqual([])
  })

  it('while it works, the work does not end: no [Try it], no trying-out', async () => {
    const s = stage()
    await open(s)
    s.state(round())
    expect(screen.queryByText(words.tryingOut.ready)).toBeNull()
    expect(screen.queryByRole('link', { name: words.tryingOut.tryIt })).toBeNull()
  })

  it('a question we went on with is said as what we went with, never an answer our server would refuse once built', async () => {
    const s = stage()
    await open(s)
    const question = {
      id: 'q-1',
      ask: 'How many students should the count of who has not posted assume?',
      default: "We'll show the number of responses received.",
      answer: null,
      answered: false,
      secret: false,
    }
    s.state(
      round(
        {
          status: 'done',
          draft: { address: DRAFT, serving: true, lastAttempt: 'healthy' },
          questions: [question],
        },
        ALL_DONE,
      ),
      { state: 'built' },
    )
    const talk = screen.getByRole('region', { name: words.building.thread.label })
    expect(within(talk).getByText(question.ask)).toBeTruthy()
    expect(
      within(talk).getByText(words.building.question.wentWith(question.default)),
    ).toBeTruthy()
    expect(screen.queryByLabelText(question.ask)).toBeNull()
    noButton(words.building.question.answer)
    expect(
      within(talk).queryByText(words.building.question.meanwhile(question.default)),
    ).toBeNull()
  })
})

describe('Reconnecting… (the page’s stream reopening)', () => {
  it('said quietly while the stream is down, and gone at its next frame', async () => {
    const s = stage()
    await open(s)
    s.state(round())
    act(() => {
      s.sources[0]!.readyState = 0
      s.sources[0]!.onerror?.(new Event('error'))
    })
    expect(screen.getByText(words.building.reconnecting).getAttribute('role')).toBe(
      'status',
    )
    s.state(round())
    expect(screen.queryByText(words.building.reconnecting)).toBeNull()
  })
})

describe('no machinery shown, and never "It works" (C3)', () => {
  it('a round at its busiest: a failed draft, the platform’s words, a question, the cost, the address', async () => {
    const s = stage()
    await open(s)
    s.state(
      round(
        {
          status: 'working',
          line: 'Putting it on your draft address again.',
          draft: { address: DRAFT, serving: true, lastAttempt: 'failed' },
          cost: { conversationUsd: 0.4, monthLeftUsd: 9.6, resetsAt: null },
          questions: [
            {
              id: 'q-1',
              ask: 'Should a TA see everything you see?',
              default: "We've built it so only you can.",
              answer: null,
              answered: false,
              secret: false,
            },
          ],
        },
        {
          pages: {
            state: 'done',
            changed: 'One page listing the weeks',
            exact: ['public/weeks.html'],
          },
          holds: { state: 'done', exact: [] },
          build: { state: 'done' },
          draft: {
            state: 'now',
            tries: 1,
            note: 'It stopped as it started',
            exact: [
              'Error [ERR_MODULE_NOT_FOUND]: Cannot find module',
              'readiness probe failed: the instance is not healthy in the sandbox environment',
            ],
          },
        },
      ),
      {},
      [
        {
          kind: 'explained',
          round: 1,
          step: 'draft',
          sentence: 'It stopped as it started. We are putting it back together.',
          at: '2026-09-28T16:05:00.000Z',
        },
      ],
    )
    // Drawn: the line, the two facts, the question, the cost, and the platform's words shut away.
    expect(screen.getByText(words.building.stepLine.draft)).toBeTruthy()
    expect(screen.queryByText('Putting it on your draft address again.')).toBeNull()
    expect(screen.getByText(words.building.facts.attemptFailed)).toBeTruthy()
    expect(screen.getByLabelText('Should a TA see everything you see?')).toBeTruthy()
    expect(screen.getByText('$0.40 so far · $9.60 left this month')).toBeTruthy()
    expect(disclosure(new RegExp(words.building.exactWords)).textContent).toContain(
      'ERR_MODULE_NOT_FOUND',
    )
    expect(machineryIn(wordsShown())).toEqual([])
    expect(document.body.textContent).not.toMatch(/it works/i)
  })
})

/**
 * RICH'S F3 DECISIONS (2026-09-28), ON THE BUILDING SCREEN (F4 Task 3): the line under each step
 * after the pages is ours; a Stop he chose is still, not red; What changed is one account a
 * round, the commits' own behind the disclosure with their files.
 */
describe("Rich's F3 decisions", () => {
  const LEADS = 'Students can save private answers, and you can review and post them.'
  const AFTER = ['holds', 'build', 'draft', 'answers'] as const

  it.each([...AFTER])('under %s, the line is ours, never the lead’s', async (key) => {
    const s = stage()
    await open(s)
    const steps = Object.fromEntries(
      KEYS.map((k) => [
        k,
        {
          state:
            KEYS.indexOf(k) < KEYS.indexOf(key)
              ? ('done' as const)
              : k === key
                ? ('now' as const)
                : ('next' as const),
        },
      ]),
    )
    s.state(round({ line: LEADS }, steps))
    const live = document.querySelectorAll('.mf-step [aria-live="polite"]')
    expect(live).toHaveLength(1)
    expect(live[0]!.closest('li')).toBe(stepItem(words.building.steps[key]))
    expect(live[0]!.textContent).toBe(words.building.stepLine[key])
    expect(document.body.textContent).not.toContain(LEADS)
  })

  it('under Writing the pages, the line is the lead’s own', async () => {
    const s = stage()
    await open(s)
    s.state(round({ line: 'Writing the page students post on.' }))
    expect(
      stepItem(words.building.steps.pages).querySelector('[aria-live="polite"]')
        ?.textContent,
    ).toBe('Writing the page students post on.')
  })

  it('a Stop they chose is still: no step in red, the chip not yet and still, the card not red, and Carry on', async () => {
    const s = stage()
    await open(s)
    s.state(
      round(
        { status: 'stopped', line: LEADS },
        { pages: { state: 'done' }, holds: { state: 'done' }, build: { state: 'next' } },
      ),
    )
    expect(document.querySelector('.mf-step--halted')).toBeNull()
    expect(document.querySelector('.mf-step--now')).toBeNull()
    const chip = screen.getByText(words.building.chip.stopped)
    expect(words.building.chip.stopped).toBe('Stopped. Nothing is lost.')
    expect(chip.className).toContain('mf-is-notyet')
    expect(chip.querySelector('.mf-pulse')).toBeNull()
    expect(document.querySelector('.mf-card--attention')).toBeNull()
    expect(document.querySelector('[class*="mf-is-attention"]')).toBeNull()
    expect(button(words.building.carryOn)).toBeTruthy()
    // Stopped, nothing is moving: no line under any step.
    expect(document.querySelectorAll('.mf-step [aria-live]')).toHaveLength(0)
  })

  it("What changed is the round's one sentence, the same folded in the thread; each commit's account is behind the disclosure with its files", async () => {
    const s = stage()
    await open(s)
    const ACCOUNT = 'Students post on a weekly page, and only you see every response.'
    s.state(
      round(
        { status: 'done' },
        {
          ...ALL_DONE,
          pages: {
            state: 'done',
            changed: ACCOUNT,
            exact: [
              'One page listing the weeks.',
              'public/weeks.html',
              'The rule about who sees what.',
              'config/staff.json',
            ],
          },
        },
      ),
      { state: 'built' },
      [
        {
          kind: 'built',
          round: 1,
          changed: ACCOUNT,
          cannot: null,
          at: '2026-09-28T16:12:00.000Z',
        },
      ],
    )
    const pages = stepItem(words.building.steps.pages)
    const what = within(pages)
      .getByText(words.building.whatChanged, { selector: 'summary' })
      .closest('details')!
    expect(what.querySelector('.building__changed')?.textContent).toBe(ACCOUNT)
    const exact = within(what)
      .getByText(words.building.exactChanges, { exact: false })
      .closest('details')!
    expect(exact.querySelector('.mf-log')?.textContent).toContain(
      'The rule about who sees what.',
    )
    const talk = screen.getByRole('region', { name: words.building.thread.label })
    const folded = within(talk)
      .getByText(words.building.whatChanged, { selector: 'summary' })
      .closest('details')!
    expect(folded.querySelector('p')?.textContent).toBe(ACCOUNT)
  })

  it('while it writes, the commits so far are the exact changes, never the exact words', async () => {
    const s = stage()
    await open(s)
    s.state(
      round(
        { line: 'Writing the page students post on.' },
        {
          pages: {
            state: 'now',
            exact: ['One page listing the weeks.', 'public/weeks.html'],
          },
        },
      ),
    )
    const pages = stepItem(words.building.steps.pages)
    expect(
      within(pages).getByText(words.building.exactChanges, { exact: false }).textContent,
    ).toBe(`${words.building.exactChanges} · 2 lines`)
    expect(
      within(pages).queryByText(words.building.exactWords, { exact: false }),
    ).toBeNull()
  })

  it('a conflict is no try: Writing the pages is never "(second try)"', async () => {
    const s = stage()
    await open(s)
    s.state(round({}, { pages: { state: 'now', tries: 0 } }))
    expect(stepItem(words.building.steps.pages).textContent).not.toMatch(/try\)/)
  })
})

/**
 * THE RAIL'S PROJECT SECTION ON A CONVERSATION (F4 Task 5, Decision 1): once the conversation's
 * project exists, the rail names it and offers its four pages (F5 Task 5, Decision 2).
 */
describe("the rail's project section, on a conversation", () => {
  const nav = () => screen.getByRole('navigation', { name: 'Manifest' })

  it('shows once its project exists: the name and its four pages; Start something new stays current', async () => {
    const s = stage()
    await open(s)
    s.state(round())
    await waitFor(() =>
      expect(nav().querySelector('.mf-rail__over')?.textContent).toBe(PROJECT.name),
    )
    const r = words.preview.rail
    for (const [name, path] of [
      [r.overview, ''],
      [r.preview, '/preview'],
      [r.conversations, '/conversations'],
      [r.goingLive, '/going-live'],
    ] as const)
      expect(within(nav()).getByRole('link', { name }).getAttribute('href')).toBe(
        `/apps/${PROJECT.slug}${path}`,
      )
    expect(nav().querySelector('[aria-current="page"]')?.textContent).toBe(
      words.shell.startNew,
    )
  })

  it('not before it has one', async () => {
    const s = stage()
    await open(s)
    s.say({
      kind: 'state',
      conversation: {
        ...CONVERSATION,
        projectId: null,
        state: 'naming',
        byName: ME.displayName,
      },
      intake: { ...INTAKE, project: null },
      plan: null,
      round: null,
      thread: [],
      piece: null,
      line: null,
      mockups: null,
    })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(nav().querySelector('.mf-rail__over')).toBeNull()
  })
})

/**
 * F6b TASK 7 (D3, Review Focus 2): ANOTHER PERSON'S CONVERSATION ON THE APP, read by a member. They
 * see every frame, read-only: who started it and that only they act; no message box, no answer, no
 * Carry on; an owner sees [Stop] and nothing else of theirs. Our server says `404` to any other
 * press made by hand (its own tests).
 */
describe('another person’s conversation, read by a member (F6b Task 7)', () => {
  const SAM = { id: 'c0000000-0000-4000-8000-000000000001', name: 'Sam Helper' }
  const ALEX = { id: 'c0000000-0000-4000-8000-000000000002', name: 'Alex Owner' }
  const t = words.together
  const member = (
    userId: string,
    role: Schemas['Member']['role'],
  ): Schemas['Member'] => ({
    userId,
    puid: `puid-${userId.slice(-4)}`,
    cwlLogin: null,
    displayName: userId === ME.id ? ME.displayName : SAM.name,
    email: 'someone@ubc.ca',
    role,
  })
  const AS_HELPER = [member(ME.id, 'collaborator'), member(SAM.id, 'owner')]
  const AS_OWNER = [member(ME.id, 'owner'), member(SAM.id, 'collaborator')]
  const sams = { personId: SAM.id, byName: SAM.name }
  const question = {
    id: 'q-1',
    ask: 'When does it close?',
    default: null,
    answer: null,
    answered: false,
    secret: false,
  }

  it('working, read by a helper: who started it, only they act; no box, no Stop, and a question only they answer', async () => {
    const s = stage({}, { members: AS_HELPER })
    await open(s)
    s.state(round({ questions: [question] }), sams)
    expect(await screen.findByText(t.started(SAM.name))).toBeTruthy()
    expect(screen.getByText(t.onlyThey(SAM.name))).toBeTruthy()
    expect(screen.getByText(question.ask)).toBeTruthy()
    expect(screen.queryByRole('textbox')).toBeNull()
    noButton(words.building.question.answer)
    noButton(words.building.thread.send)
    noButton(words.building.stop)
    expect(machineryIn(wordsShown())).toEqual([])
  })

  it('paused or needing them: the chip and the thread say whose it is, never "you"', async () => {
    const s = stage({}, { members: AS_OWNER })
    await open(s)
    s.state(round({ status: 'paused', questions: [question] }), sams)
    expect(await screen.findByText(t.paused(SAM.name))).toBeTruthy()
    expect(screen.getByText(t.asked(SAM.name))).toBeTruthy()
    expect(screen.queryByText(words.building.chip.paused)).toBeNull()
    expect(screen.queryByText(words.building.thread.asked)).toBeNull()
    s.state(
      round({
        status: 'needs-you',
        needs: { kind: 'checkpoint', capUsd: 2, monthLeftUsd: 10 },
      }),
      sams,
    )
    expect(await screen.findByText(t.needs(SAM.name))).toBeTruthy()
    expect(screen.queryByText(words.building.chip.needsYou)).toBeNull()
  })

  it.each([
    [
      'needing them',
      round({
        status: 'needs-you',
        needs: { kind: 'checkpoint', capUsd: 2, monthLeftUsd: 10 },
      }),
    ],
    ['stopped', round({ status: 'stopped' })],
    ['interrupted', round({ status: 'interrupted' })],
  ])(
    '%s, read by a helper: no Carry on, no Try a different way, no Stop here',
    async (_, view) => {
      const s = stage({}, { members: AS_HELPER })
      await open(s)
      s.state(view, sams)
      await screen.findByText(t.started(SAM.name))
      noButton(words.building.carryOn)
      noButton(words.building.tryDifferent)
      noButton(words.building.stopHere)
    },
  )

  it('read by an owner: [Stop] while it works, and nothing else of theirs; pressed, it reaches our server', async () => {
    const s = stage({}, { members: AS_OWNER })
    await open(s)
    s.state(round(), sams)
    await press(await screen.findByRole('button', { name: words.building.stop }))
    expect(s.called('stop')).toEqual([['c-1']])
    expect(screen.queryByRole('textbox')).toBeNull()
    noButton(words.building.carryOn)
  })

  it('a frame adding a question or a card while it is open adds no control', async () => {
    const s = stage({}, { members: AS_HELPER })
    await open(s)
    s.state(round(), sams)
    await screen.findByText(t.started(SAM.name))
    s.state(
      round({
        status: 'needs-you',
        needs: { kind: 'checkpoint', capUsd: 2, monthLeftUsd: 10 },
        questions: [question],
      }),
      sams,
    )
    expect(await screen.findByText(t.onlyThey(SAM.name))).toBeTruthy()
    expect(screen.queryByRole('textbox')).toBeNull()
    noButton(words.building.carryOn)
  })

  it('its token refused: a member mints nothing for it (only its person’s page hands one over)', async () => {
    const s = stage({}, { members: AS_OWNER })
    await open(s)
    s.state(round({ status: 'needs-you', needs: { kind: 'token' } }), sams)
    await screen.findByText(t.started(SAM.name))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(s.called('mintToken')).toEqual([])
    // m90: it waits on its person's page to hand one over: theirs, never working.
    expect(screen.getByText(t.needs(SAM.name))).toBeTruthy()
    expect(screen.getByText(t.waitsFor(SAM.name))).toBeTruthy()
    expect(screen.queryByText(words.building.chip.working)).toBeNull()
    expect(s.called('handProject')).toEqual([])
  })

  it('an owner’s Stop answered TOKEN_MISSING mints nothing for another’s conversation: said as not done (minors m96)', async () => {
    const s = stage(
      { stop: () => new OurRefusal('TOKEN_MISSING', 409) },
      { members: AS_OWNER },
    )
    await open(s)
    s.state(round(), sams)
    await press(await screen.findByRole('button', { name: words.building.stop }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(s.called('mintToken')).toEqual([])
    expect(s.called('handProject')).toEqual([])
    expect(s.called('stop')).toHaveLength(1)
  })

  it('their own, stopped by an owner: "Stopped by Alex Owner.", and Carry on is still theirs', async () => {
    const s = stage({}, { members: AS_HELPER })
    await open(s)
    s.state(round({ status: 'stopped', stopped: { by: ALEX, why: 'stopped' } }))
    expect(await screen.findByText(t.stoppedBy(ALEX.name))).toBeTruthy()
    expect(button(words.building.carryOn)).toBeTruthy()
  })

  it('their own Stop says nobody stopped it', async () => {
    const s = stage({}, { members: AS_HELPER })
    await open(s)
    s.state(
      round({
        status: 'stopped',
        stopped: { by: { id: ME.id, name: ME.displayName }, why: 'stopped' },
      }),
    )
    await screen.findByRole('button', { name: words.building.carryOn })
    expect(screen.queryByText(t.stoppedBy(ME.displayName))).toBeNull()
  })

  it('their messages and answers are theirs by name, never "You" (the review’s I1)', async () => {
    const s = stage({}, { members: AS_HELPER })
    await open(s)
    s.state(round(), sams, [
      { kind: 'message', round: 1, text: 'Bigger, please.', at: '2026-09-28T16:10:00Z' },
      {
        kind: 'answer',
        round: 1,
        ask: 'When does it close?',
        text: 'At the deadline.',
        at: '2026-09-28T16:11:00Z',
      },
    ])
    await screen.findByText('Bigger, please.')
    expect(screen.getAllByText(SAM.name).length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByText(words.building.thread.you)).toBeNull()
  })

  it('built, a question left unanswered: what we went with, never "Only Sam can answer this." (the review’s I2)', async () => {
    const s = stage({}, { members: AS_HELPER })
    await open(s)
    s.state(
      round(
        { status: 'done', questions: [{ ...question, default: 'At the deadline' }] },
        ALL_DONE,
      ),
      { ...sams, state: 'built' },
    )
    await screen.findByText(t.started(SAM.name))
    expect(
      screen.getByText(words.building.question.wentWith('At the deadline')),
    ).toBeTruthy()
    expect(screen.queryByText(t.onlyThey(SAM.name))).toBeNull()
  })

  it.each([
    ['the checkpoint', { kind: 'checkpoint' as const, capUsd: 2, monthLeftUsd: 9.6 }],
    ['the month spent', { kind: 'month' as const, resetsAt: null }],
    ['the model withdrawn', { kind: 'withdrawn' as const }],
  ])(
    '%s, read by a colleague: whose wait it is, never their allowance or a press they lack (the review’s I1)',
    async (_, needs) => {
      const s = stage({}, { members: AS_HELPER })
      await open(s)
      s.state(
        round({
          status: 'needs-you',
          needs,
          cost: { conversationUsd: 0.4, monthLeftUsd: 9.6, resetsAt: null },
        }),
        sams,
      )
      expect(await screen.findByText(t.waitsFor(SAM.name))).toBeTruthy()
      expect(wordsShown()).not.toMatch(/you have this month|Your AI allowance|Carry on/)
      expect(wordsShown()).not.toMatch(/left this month/)
    },
  )

  it.each([
    [
      'in line for a room',
      { kind: 'line' as const, place: 2 },
      words.building.needs.line,
    ],
    ['no room to be had', { kind: 'rooms' as const }, words.building.needs.rooms],
  ])(
    '%s: another owner reads that it waits on us, never on its person, and may stop it; a helper may not',
    async (_, needs, said) => {
      for (const [members, stops] of [
        [AS_OWNER, 1],
        [AS_HELPER, 0],
      ] as const) {
        const s = stage({}, { members })
        await open(s)
        s.state(round({ status: 'needs-you', needs }), sams)
        await screen.findByText(t.started(SAM.name))
        expect(screen.getByText(said)).toBeTruthy()
        expect(screen.getByText(words.building.chip.waitingOn.platform)).toBeTruthy()
        expect(screen.queryByText(t.waitsFor(SAM.name))).toBeNull()
        noButton(words.building.carryOn)
        await waitFor(() =>
          expect(
            screen.queryAllByRole('button', { name: words.building.stopHere }),
          ).toHaveLength(stops),
        )
        cleanup()
      }
    },
  )

  it('its person taken off the app: said so, to whoever reads it, and nothing to press', async () => {
    const s = stage({}, { members: AS_OWNER })
    await open(s)
    s.state(round({ status: 'stopped', stopped: { by: SAM, why: 'removed' } }), sams)
    expect(await screen.findByText(t.removed(SAM.name, PROJECT.name))).toBeTruthy()
    noButton(words.building.carryOn)
    // m88: whose it was, and no more: nobody can answer it or carry it on now.
    expect(screen.getByText(t.startedAlone(SAM.name))).toBeTruthy()
    expect(screen.queryByText(t.started(SAM.name))).toBeNull()
  })
})

describe('the kind of change, on a launched app (F6b Task 8, Decision 8)', () => {
  const LOOK_AT_REACH =
    "This change needs a Manifest administrator's look before it reaches your students, because it changes what it can reach."
  const STRAIGHT = "Once you've tried it, this can go straight to your students."
  const built = (sensitive: string[] | null) =>
    round(
      {
        status: 'done',
        sensitive,
        draft: { address: DRAFT, serving: true, lastAttempt: 'healthy' },
      },
      ALL_DONE,
    )

  it('says it as soon as a commit names a field, while the work goes on, and nothing before one does', async () => {
    const s = stage()
    await open(s)
    s.state(round({ sensitive: [] }))
    const work = screen.getByRole('region', { name: words.building.workLabel })
    expect(within(work).queryByText(STRAIGHT)).toBeNull()
    expect(within(work).queryByText(/administrator's look/)).toBeNull()

    s.state(round({ sensitive: ['egress.allow'] }))
    expect(await within(work).findByText(LOOK_AT_REACH)).toBeTruthy()
    expect(machineryIn(wordsShown())).toEqual([])
  })

  it('says it again at the round\'s end, beside "Ready on your draft address.", once', async () => {
    const s = stage()
    await open(s)
    s.state(built(['egress.allow']), { state: 'built' })
    const work = screen.getByRole('region', { name: words.building.workLabel })
    expect(
      await within(work).findByText(`Ready on your draft address. ${LOOK_AT_REACH}`),
    ).toBeTruthy()
    expect(within(work).getAllByText(/administrator's look/)).toHaveLength(1)
  })

  it('a round that changed nothing sensitive says it can go straight to the students, at its end only', async () => {
    const s = stage()
    await open(s)
    s.state(built([]), { state: 'built' })
    const work = screen.getByRole('region', { name: words.building.workLabel })
    expect(
      await within(work).findByText(`Ready on your draft address. ${STRAIGHT}`),
    ).toBeTruthy()
    expect(machineryIn(wordsShown())).toEqual([])
  })

  it('a round our server says began before launch (null) says nothing of it, working or built', async () => {
    const s = stage()
    await open(s)
    s.state(round({ sensitive: null }))
    s.state(built(null), { state: 'built' })
    const work = screen.getByRole('region', { name: words.building.workLabel })
    expect(await within(work).findByText(words.tryingOut.ready)).toBeTruthy()
    expect(within(work).queryByText(/administrator's look/)).toBeNull()
    expect(within(work).queryByText(/straight to your students/)).toBeNull()
  })

  it('a stopped round says nothing of it: it reaches nobody (the review’s I1)', async () => {
    const s = stage()
    await open(s)
    s.state(round({ status: 'stopped', sensitive: ['egress.allow'] }), {
      state: 'building',
    })
    const work = screen.getByRole('region', { name: words.building.workLabel })
    expect(await within(work).findByText(words.building.needs.stopped)).toBeTruthy()
    expect(within(work).queryByText(/administrator's look/)).toBeNull()
  })
})

describe('a new detail about the people who sign in (F6b Task 9, Decision 9)', () => {
  const NEEDS_SN =
    'This change needs their last name from UBC’s identity team, and they must agree to share it first. That may take several days.'
  const CANT_ASK = "Manifest can't ask for it for you yet."
  const LEAVE_OUT = 'Leave it out'
  const SEEDED =
    'Leave their last name out of ‘First build’: UBC’s identity team hasn’t agreed to share it.'
  const stuck = (details: string[]) =>
    round(
      { status: 'needs-you', needs: { kind: 'detail', details } },
      { pages: { state: 'done' }, holds: { state: 'done' }, build: { state: 'halted' } },
    )
  const started = (s: ReturnType<typeof stage>, refused?: unknown) => {
    s.ours.startChange = (projectId, body) => {
      s.calls.push(['startChange', projectId, body])
      return refused === undefined
        ? Promise.resolve({ ...CONVERSATION, id: 'c-2', state: 'planning' })
        : Promise.reject(refused)
    }
  }

  it('says which detail, and that UBC’s identity team must agree first; while where it has got to is read, [Leave it out] and [Stop here] alone (F6b Task 14)', async () => {
    const s = stage()
    await open(s)
    s.state(stuck(['sn']), { state: 'paused' })
    const work = screen.getByRole('region', { name: words.building.workLabel })
    expect(await within(work).findByText(NEEDS_SN)).toBeTruthy()
    // FE-47 landed (Task 14): nothing says we can't ask any more.
    expect(within(work).queryByText(CANT_ASK)).toBeNull()
    expect(
      within(work)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([LEAVE_OUT, words.building.stopHere])
    // F4 Decision 5: a card of a round that holds its app offers Stop here too (the review's I3).
    expect(within(work).queryByText(/Ask for it/)).toBeNull()
    expect(machineryIn(wordsShown())).toEqual([])
  })

  it('[Stop here] stops the stuck one alone, and frees the app (the review’s I3)', async () => {
    const s = stage()
    await open(s)
    s.state(stuck(['sn']), { state: 'paused' })
    await press(await screen.findByRole('button', { name: words.building.stopHere }))
    expect(s.called('stop')).toEqual([['c-1']])
    expect(s.called('mintToken')).toEqual([])
  })

  it('two details joined; one we do not know, or none read, in general words', async () => {
    const s = stage()
    await open(s)
    s.state(stuck(['givenName', 'sn']), { state: 'paused' })
    expect(
      await screen.findByText(
        'This change needs their first name and their last name from UBC’s identity team, and they must agree to share it first. That may take several days.',
      ),
    ).toBeTruthy()
    s.state(stuck([]), { state: 'paused' })
    expect(
      await screen.findByText(
        'This change needs a new detail about the people who sign in from UBC’s identity team, and they must agree to share it first. That may take several days.',
      ),
    ).toBeTruthy()
  })

  it('[Leave it out]: a token named for the change, the change started with our words and its id, then the stuck one stopped, then the new conversation', async () => {
    const s = stage()
    started(s)
    await open(s)
    s.state(stuck(['sn']), { state: 'paused' })
    await press(await screen.findByRole('button', { name: LEAVE_OUT }))
    await waitFor(() =>
      expect(window.location.pathname).toBe(`/apps/${PROJECT.slug}/conversations/c-2`),
    )
    const [[projectId, minted]] = s.called('mintToken') as [
      [string, Schemas['MintTokenRequest']],
    ]
    expect(projectId).toBe(PROJECT.id)
    expect(minted.name).toBe(`Changing — ${SEEDED}`.slice(0, 64))
    expect(s.called('startChange')).toEqual([
      [PROJECT.id, { words: SEEDED, token: 'mft_test_1', tokenId: 't-1' }],
    ])
    expect(s.called('stop')).toEqual([['c-1']])
    const order = s.calls.map((c) => c[0])
    expect(order.indexOf('mintToken')).toBeLessThan(order.indexOf('startChange'))
    expect(order.indexOf('startChange')).toBeLessThan(order.indexOf('stop'))
  })

  it('a change that would not start is said with its reference, and the stuck one is left as it was', async () => {
    const s = stage()
    started(s, new OurRefusal('CONVERSATION_INVALID', 400))
    await open(s)
    s.state(stuck(['sn']), { state: 'paused' })
    await press(await screen.findByRole('button', { name: LEAVE_OUT }))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(
      'We couldn’t start that change just now. Nothing has changed.',
    )
    expect(referenceIn(alert)).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    expect(s.called('stop')).toEqual([])
    expect(window.location.pathname).toBe('/new/c-1')
  })

  it('minors m106: the focus follows the press, onto “Starting that change…” while it starts, never lost to the page', async () => {
    const s = stage()
    s.ours.startChange = () => new Promise(() => undefined)
    await open(s)
    s.state(stuck(['sn']), { state: 'paused' })
    await press(await screen.findByRole('button', { name: LEAVE_OUT }))
    const starting = await screen.findByText(words.building.detail.leavingOut)
    expect(document.activeElement).toBe(starting.closest('[role="status"]'))
    expect(document.activeElement).not.toBe(document.body)
  })

  it('minors m106: a change that would not start gives the focus back to [Leave it out]', async () => {
    const s = stage()
    started(s, new OurRefusal('CONVERSATION_INVALID', 400))
    await open(s)
    s.state(stuck(['sn']), { state: 'paused' })
    await press(await screen.findByRole('button', { name: LEAVE_OUT }))
    await screen.findByRole('alert')
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: LEAVE_OUT }),
      ),
    )
  })

  it("another member's: it waits on its person, and nothing is theirs to press", async () => {
    const SAM = 'c0000000-0000-4000-8000-000000000001'
    const s = stage(
      {},
      {
        members: [
          {
            userId: ME.id,
            puid: 'puid-me',
            cwlLogin: null,
            displayName: ME.displayName,
            email: 'me@ubc.ca',
            role: 'collaborator',
          },
          {
            userId: SAM,
            puid: 'puid-sam',
            cwlLogin: null,
            displayName: 'Sam Helper',
            email: 'sam@ubc.ca',
            role: 'owner',
          },
        ],
      },
    )
    await open(s)
    s.state(stuck(['sn']), { state: 'paused', personId: SAM, byName: 'Sam Helper' })
    expect(await screen.findByText(words.together.waitsFor('Sam Helper'))).toBeTruthy()
    noButton(LEAVE_OUT)
  })
})

describe('a new detail asked for through the Manifest team (F6b Task 14, FE-47)', () => {
  const NEEDS =
    'This change needs whether they’re a student or staff from UBC’s identity team, and they must agree to share it first. That may take several days.'
  const ASK = 'Ask UBC’s identity team'
  const LEAVE_OUT = 'Leave it out'
  const AFFILIATION = 'eduPersonAffiliation'
  const stuck = (details: string[] = [AFFILIATION]) =>
    round(
      { status: 'needs-you', needs: { kind: 'detail', details } },
      { pages: { state: 'done' }, holds: { state: 'done' }, build: { state: 'halted' } },
    )
  /** The mock's launched records, production's registration patched (`active`, registered 15 September). */
  const records =
    (over: Partial<Schemas['IamRegistration']> = {}) =>
    () =>
      Promise.resolve({
        ...fixtures.LAUNCH_RECORDS,
        iamRegistration: { ...fixtures.IAM_REGISTRATION, ...over },
      })
  const work = () => screen.getByRole('region', { name: words.building.workLabel })
  const buttons = () =>
    within(work())
      .getAllByRole('button')
      .map((b) => b.textContent)
  const chip = () => work().querySelector('.building__state .mf-chip')!
  const card = () => work().querySelector('.building__needs .mf-card')!
  /** Never moment 8's press, nor the console's name for it (D14.6). */
  const notMomentEight = () => {
    expect(
      within(work()).queryByText(/Ask for it|Ask for a change|Asking for it/),
    ).toBeNull()
    expect(machineryIn(wordsShown())).toEqual([])
  }

  it('nothing asked yet: the need, [Ask UBC’s identity team], [Leave it out], [Stop here]; the records read once, in their session', async () => {
    const s = stage({}, { records: records() })
    await open(s)
    s.state(stuck(), { state: 'paused' })
    expect(await within(work()).findByRole('button', { name: ASK })).toBeTruthy()
    expect(within(work()).getByText(NEEDS)).toBeTruthy()
    expect(buttons()).toEqual([ASK, LEAVE_OUT, words.building.stopHere])
    expect(chip().textContent).toBe(words.building.chip.needsYou)
    expect(s.called('getLaunchRecords')).toEqual([[PROJECT.id]])
    notMomentEight()
  })

  it('with the Manifest team: since the send, how long, and where it goes next; waiting, and nothing to ask', async () => {
    const s = stage(
      {},
      {
        records: records({
          state: 'sent',
          sentFrom: 'active',
          sentAt: '2026-09-27T17:15:00.000Z',
          requestedAttributes: [
            ...fixtures.IAM_REGISTRATION.registeredAttributes,
            AFFILIATION,
          ],
        }),
      },
    )
    await open(s)
    s.state(stuck(), { state: 'paused' })
    expect(
      await within(work()).findByText(
        'With the Manifest team · sent 27 September · waiting 1 day',
      ),
    ).toBeTruthy()
    expect(within(work()).getByText(NEEDS)).toBeTruthy()
    expect(
      within(work()).getByText('They send it on to UBC’s identity team.'),
    ).toBeTruthy()
    expect(buttons()).toEqual([LEAVE_OUT, words.building.stopHere])
    expect(chip().textContent).toBe('Waiting on the Manifest team')
    expect(chip().classList.contains('mf-is-waiting')).toBe(true)
    expect(card().classList.contains('mf-card--waiting')).toBe(true)
    notMomentEight()
  })

  it('m177 (FE-60): another request with the Manifest team, not for this detail: said so, and when this one can be asked; still waiting, nothing to ask', async () => {
    const s = stage(
      {},
      {
        records: records({
          state: 'sent',
          sentFrom: 'active',
          sentAt: '2026-09-27T17:15:00.000Z',
          // A change that asks UBC for nothing new (m179's kind): not this card's detail.
          requestedAttributes: ['givenName', 'mail', 'ubcEduCwlPuid'],
        }),
      },
    )
    await open(s)
    s.state(stuck(), { state: 'paused' })
    expect(
      await within(work()).findByText(
        'Another request is with the Manifest team · sent 27 September · waiting 1 day',
      ),
    ).toBeTruthy()
    expect(within(work()).getByText(NEEDS)).toBeTruthy()
    expect(
      within(work()).getByText('This one can be asked for once that’s answered.'),
    ).toBeTruthy()
    expect(
      within(work()).queryByText('They send it on to UBC’s identity team.'),
    ).toBeNull()
    expect(buttons()).toEqual([LEAVE_OUT, words.building.stopHere])
    expect(chip().textContent).toBe('Waiting on the Manifest team')
    expect(card().classList.contains('mf-card--waiting')).toBe(true)
    notMomentEight()
  })

  it('filed with UBC’s identity team: since it went, and how long; waiting on them', async () => {
    const s = stage(
      {},
      {
        records: records({
          state: 'change_requested',
          changeRequestedFrom: 'active',
          sentAt: '2026-09-25T17:15:00.000Z',
          submittedAt: '2026-09-26T19:00:00.000Z',
        }),
      },
    )
    await open(s)
    s.state(stuck(), { state: 'paused' })
    expect(
      await within(work()).findByText(
        'With UBC’s identity team · since 26 September · waiting 2 days',
      ),
    ).toBeTruthy()
    expect(buttons()).toEqual([LEAVE_OUT, words.building.stopHere])
    expect(chip().textContent).toBe('Waiting on UBC’s identity team')
    notMomentEight()
  })

  it('the walk: every card of it draws its buttons with no warning from React (a list without keys)', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      for (const over of [
        {},
        {
          registeredAttributes: [
            ...fixtures.IAM_REGISTRATION.registeredAttributes,
            AFFILIATION,
          ],
        },
      ]) {
        const s = stage({}, { records: records(over) })
        await open(s)
        s.state(stuck(), { state: 'paused' })
        await within(work()).findByRole('button', { name: words.building.stopHere })
        await waitFor(() => expect(s.called('getLaunchRecords')).toHaveLength(1))
        cleanup()
      }
      expect(
        errors.mock.calls.filter((call) => String(call[0]).includes('unique "key"')),
      ).toEqual([])
    } finally {
      errors.mockRestore()
    }
  })

  it('agreed: UBC registers it, so we can carry on; [Carry on] builds again', async () => {
    const s = stage(
      {},
      {
        records: records({
          registeredAttributes: [
            ...fixtures.IAM_REGISTRATION.registeredAttributes,
            AFFILIATION,
          ],
          registeredAt: '2026-09-28T15:00:00.000Z',
          sentAt: '2026-09-25T17:15:00.000Z',
        }),
      },
    )
    await open(s)
    s.state(stuck(), { state: 'paused' })
    expect(
      await within(work()).findByText('UBC’s identity team agreed. We can carry on.'),
    ).toBeTruthy()
    expect(within(work()).queryByText(NEEDS)).toBeNull()
    expect(buttons()).toEqual([words.building.carryOn, words.building.stopHere])
    await press(button(words.building.carryOn))
    expect(s.called('build')).toEqual([['c-1']])
    notMomentEight()
  })

  it('the review’s I5: a hand-back before this conversation began is not said', async () => {
    const s = stage({}, { records: records({ sentAt: '2026-09-25T17:15:00.000Z' }) })
    await open(s)
    s.state(stuck(), { state: 'paused' })
    expect(await within(work()).findByRole('button', { name: ASK })).toBeTruthy()
    expect(within(work()).queryByText('The Manifest team handed it back.')).toBeNull()
  })

  it('handed back by the Manifest team: said so, and theirs to ask again', async () => {
    // Sent after this conversation began (16:00), live again with nothing new registered.
    const s = stage({}, { records: records({ sentAt: '2026-09-28T16:10:00.000Z' }) })
    await open(s)
    s.state(stuck(), { state: 'paused' })
    expect(
      await within(work()).findByText('The Manifest team handed it back.'),
    ).toBeTruthy()
    expect(within(work()).getByText('They’ll be in touch about why.')).toBeTruthy()
    expect(buttons()).toEqual([ASK, LEAVE_OUT, words.building.stopHere])
    notMomentEight()
  })

  it('UBC’s identity team asked about it: said so, and theirs to ask again', async () => {
    const s = stage(
      {},
      {
        records: records({ state: 'change_requested', changeRequestedFrom: 'submitted' }),
      },
    )
    await open(s)
    s.state(stuck(), { state: 'paused' })
    expect(
      await within(work()).findByText('UBC’s identity team asked about it.'),
    ).toBeTruthy()
    expect(
      within(work()).getByText(
        'The Manifest team will be in touch with what they asked.',
      ),
    ).toBeTruthy()
    expect(buttons()).toEqual([ASK, LEAVE_OUT, words.building.stopHere])
  })

  it('a read that fails is theirs to ask, and nothing more is said', async () => {
    const s = stage(
      {},
      {
        records: () =>
          Promise.reject(
            new ManifestApiError(
              500,
              { error: { code: 'INTERNAL', message: 'no' } } as never,
              'getLaunchRecords',
            ),
          ),
      },
    )
    await open(s)
    s.state(stuck(), { state: 'paused' })
    expect(await within(work()).findByRole('button', { name: ASK })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  describe('[Ask UBC’s identity team] (D14.1)', () => {
    const LIVE = fixtures.IAM_REGISTRATION
    const GENERATED = '2026-09-28T16:31:00.000Z'
    const attribute = (name: string) => ({
      name,
      oid: 'urn:oid:1',
      purpose: 'p',
      usedAt: [],
      justification: 'j',
      unused: false,
    })
    /** Production's change, drafted from the live registration: its package asks for these. */
    const drafted = (names: string[]) => () =>
      Promise.resolve({
        ...LIVE,
        package: {
          ...LIVE.package!,
          generatedAt: GENERATED,
          attributes: names.map(attribute),
        },
      })
    const WITH_IT = [...LIVE.registeredAttributes, AFFILIATION]
    const sent = {
      state: 'sent' as const,
      sentFrom: 'active' as const,
      sentAt: GENERATED,
    }
    /** The first read: nothing asked; every read after it: as `after`. */
    const then = (after: Partial<Schemas['IamRegistration']>) => (n: number) =>
      records(n === 1 ? {} : after)()
    const refused = (status: number, code: string) => () =>
      Promise.reject(
        new ManifestApiError(status, { error: { code, message: 'x' } } as never, 'test'),
      )

    it('drafts production’s change, then sends that draft to the Manifest team, each with its own key; then reads again, and waits', async () => {
      const s = stage(
        {},
        {
          records: then(sent),
          draft: drafted(WITH_IT),
          send: () => Promise.resolve({ ...LIVE, ...sent }),
        },
      )
      await open(s)
      s.state(stuck(), { state: 'paused' })
      await press(await within(work()).findByRole('button', { name: ASK }))
      expect(
        await within(work()).findByText(
          'With the Manifest team · sent 28 September · waiting since today',
        ),
      ).toBeTruthy()
      const [[projectId, environment, draftKey]] = s.called('draftIamRegistration') as [
        [string, string, string],
      ]
      expect([projectId, environment]).toEqual([PROJECT.id, 'production'])
      const [[, sentTo, body, sendKey]] = s.called('sendIamRegistration') as [
        [string, string, unknown, string],
      ]
      expect([sentTo, body]).toEqual(['production', { draftGeneratedAt: GENERATED }])
      expect(draftKey).toMatch(/^[0-9a-f-]{36}$/)
      expect(sendKey).toMatch(/^[0-9a-f-]{36}$/)
      expect(sendKey).not.toBe(draftKey)
      expect(s.called('getLaunchRecords')).toHaveLength(2)
      const order = s.calls.map((c) => c[0])
      expect(order.indexOf('draftIamRegistration')).toBeLessThan(
        order.indexOf('sendIamRegistration'),
      )
      expect(chip().textContent).toBe('Waiting on the Manifest team')
      notMomentEight()
    })

    it('while it sends: its working words, the focus on them (m106’s pattern)', async () => {
      const s = stage({}, { records: records(), draft: drafted(WITH_IT) })
      await open(s)
      s.state(stuck(), { state: 'paused' })
      await press(await within(work()).findByRole('button', { name: ASK }))
      const sending = await within(work()).findByText('Sending it to the Manifest team…')
      expect(document.activeElement).toBe(sending.closest('[role="status"]'))
      notMomentEight()
    })

    /**
     * MINORS m181: a refusal A6's card has words for is said in those words, the records read again,
     * never "We couldn't send it…" with a reference and a Try again that fails the same way.
     */
    it.each([
      ['the draft', 'LAUNCH_NOT_CWL', words.goingLive.registration.refused.notCwl],
      ['the send', 'LAUNCH_NOT_CWL', words.goingLive.registration.refused.notCwl],
      ['the send', 'LAUNCH_DRAFT_STALE', words.goingLive.stale.beforeApproval],
      [
        'the send',
        'LAUNCH_PIA_NOT_APPROVED',
        words.goingLive.registration.refused.piaNumber,
      ],
      [
        'the send',
        'LAUNCH_STAGING_NOT_REGISTERED',
        words.goingLive.registration.refused.tryingOutFirst,
      ],
      ['the send', 'LAUNCH_DRAFT_REQUIRED', words.goingLive.registration.refused.moved],
    ])(
      '%s refused %s: its own words, read again, nothing to report and nothing to try again (minors m181)',
      async (which, code, said) => {
        const s = stage(
          {},
          {
            records: records(),
            draft: which === 'the draft' ? refused(409, code) : drafted(WITH_IT),
            send: refused(409, code),
          },
        )
        await open(s)
        s.state(stuck(), { state: 'paused' })
        await press(await within(work()).findByRole('button', { name: ASK }))
        const alert = await screen.findByRole('alert')
        expect(alert.textContent).toContain(said)
        expect(alert.textContent).not.toContain(words.building.detail.couldntAsk)
        expect(referenceIn(alert)).toBeUndefined()
        expect(within(alert).queryByRole('button')).toBeNull()
        await waitFor(() => expect(s.called('getLaunchRecords')).toHaveLength(2))
      },
    )

    /**
     * MINORS m175: a page left open reads where the ask has got to on a slow clock while the card
     * waits, so the Manifest team filing it, handing it back or UBC agreeing is seen without a
     * reload; a slow read that fails keeps what the card said.
     */
    it('a page left open sees the Manifest team file it, on the slow clock; a read that fails between keeps the card (minors m175)', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
      try {
        const filed = {
          state: 'change_requested' as const,
          changeRequestedFrom: 'active' as const,
          sentAt: GENERATED,
          submittedAt: '2026-09-29T19:00:00.000Z',
        }
        const s = stage(
          {},
          {
            records: (n: number) =>
              n === 2
                ? refused(503, 'PLATFORM_UNAVAILABLE')()
                : records(n === 1 ? sent : filed)(),
          },
        )
        await open(s)
        s.state(stuck(), { state: 'paused' })
        expect(
          await within(work()).findByText(/^With the Manifest team · sent 28 September/),
        ).toBeTruthy()
        await act(() => vi.advanceTimersByTimeAsync(DETAIL_READ_MS))
        await waitFor(() => expect(s.called('getLaunchRecords')).toHaveLength(2))
        expect(
          within(work()).getByText(/^With the Manifest team · sent 28 September/),
        ).toBeTruthy()
        await act(() => vi.advanceTimersByTimeAsync(DETAIL_READ_MS))
        expect(
          await within(work()).findByText(
            /^With UBC’s identity team · since 29 September/,
          ),
        ).toBeTruthy()
        expect(chip().textContent).toBe('Waiting on UBC’s identity team')
      } finally {
        vi.useRealTimers()
      }
    })

    it('a slow read begun before a press, answering after it, never draws over the press’s own (the review’s Minor 5)', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
      try {
        let late: () => void = () => undefined
        const s = stage(
          {},
          {
            records: (n: number) =>
              n === 2
                ? new Promise<Schemas['LaunchRecords']>((resolve) => {
                    late = () => void records()().then(resolve)
                  })
                : records(n === 1 ? {} : sent)(),
            draft: drafted(WITH_IT),
            send: () => Promise.resolve({ ...LIVE, ...sent }),
          },
        )
        await open(s)
        s.state(stuck(), { state: 'paused' })
        await within(work()).findByRole('button', { name: ASK })
        await act(() => vi.advanceTimersByTimeAsync(DETAIL_READ_MS))
        expect(s.called('getLaunchRecords')).toHaveLength(2)
        await press(button(ASK))
        const waits = /^With the Manifest team · sent 28 September/
        expect(await within(work()).findByText(waits)).toBeTruthy()
        await act(async () => late())
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 0))
        })
        expect(within(work()).getByText(waits)).toBeTruthy()
        expect(within(work()).queryByRole('button', { name: ASK })).toBeNull()
      } finally {
        vi.useRealTimers()
      }
    })

    it('the slow clock stops once the card is gone (minors m175)', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
      try {
        const s = stage({}, { records: then(sent) })
        await open(s)
        s.state(stuck(), { state: 'paused' })
        await within(work()).findByRole('button', { name: ASK })
        s.state(round({ status: 'working' }), { state: 'building' })
        await act(() => vi.advanceTimersByTimeAsync(3 * DETAIL_READ_MS))
        expect(s.called('getLaunchRecords')).toHaveLength(1)
      } finally {
        vi.useRealTimers()
      }
    })

    it.each([
      ['the draft', 'LAUNCH_RECORD_SUBMITTED'],
      ['the send', 'LAUNCH_TRANSITION_INVALID'],
      ['the send', 'LAUNCH_CHANGE_EMPTY'],
    ])(
      '%s refused %s: it moved somewhere else; read again, and said so, with nothing to report',
      async (which, code) => {
        const s = stage(
          {},
          {
            records: then(sent),
            draft: which === 'the draft' ? refused(409, code) : drafted(WITH_IT),
            send: refused(409, code),
          },
        )
        await open(s)
        s.state(stuck(), { state: 'paused' })
        await press(await within(work()).findByRole('button', { name: ASK }))
        const alert = await screen.findByRole('alert')
        expect(alert.textContent).toContain(
          'This changed a moment ago, somewhere else, so nothing was sent.',
        )
        expect(referenceIn(alert)).toBeUndefined()
        expect(
          await within(work()).findByText(/^With the Manifest team · sent 28 September/),
        ).toBeTruthy()
        expect(s.called('sendIamRegistration')).toHaveLength(
          which === 'the draft' ? 0 : 1,
        )
      },
    )

    it('another refusal: said with its reference and Try again, the card as it was, the focus back on its first button', async () => {
      const s = stage({}, { records: records(), draft: refused(500, 'INTERNAL') })
      await open(s)
      s.state(stuck(), { state: 'paused' })
      await press(await within(work()).findByRole('button', { name: ASK }))
      const alert = await screen.findByRole('alert')
      expect(alert.textContent).toContain(
        'We couldn’t send it to the Manifest team just now. Nothing has changed.',
      )
      expect(referenceIn(alert)).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
      await waitFor(() => expect(document.activeElement).toBe(button(ASK)))
      await press(within(alert).getByRole('button', { name: words.building.tryAgain }))
      expect(s.called('draftIamRegistration')).toHaveLength(2)
      expect(s.called('sendIamRegistration')).toEqual([])
    })

    it('signed out while it sends: the page’s own', async () => {
      const s = stage({}, { records: records(), draft: refused(401, 'UNAUTHENTICATED') })
      await open(s)
      s.state(stuck(), { state: 'paused' })
      await press(await within(work()).findByRole('button', { name: ASK }))
      expect(await screen.findByText(words.expired.body)).toBeTruthy()
    })

    it('the review’s I1: a draft asking for nothing new, while UBC still does not share what the card names, sends nothing and claims nothing: read again, and said', async () => {
      const s = stage(
        {},
        { records: records(), draft: drafted([...LIVE.registeredAttributes]) },
      )
      await open(s)
      s.state(stuck(), { state: 'paused' })
      await press(await within(work()).findByRole('button', { name: ASK }))
      const alert = await screen.findByRole('alert')
      expect(alert.textContent).toContain(
        'This changed a moment ago, somewhere else, so nothing was sent.',
      )
      expect(s.called('sendIamRegistration')).toEqual([])
      expect(
        within(work()).queryByText('UBC’s identity team agreed. We can carry on.'),
      ).toBeNull()
      expect(buttons()).toEqual([ASK, LEAVE_OUT, words.building.stopHere])
      await waitFor(() => expect(s.called('getLaunchRecords')).toHaveLength(2))
    })

    it('a draft asking for nothing new, UBC sharing it now: nothing sent, and we can carry on', async () => {
      const s = stage(
        {},
        {
          records: records(),
          draft: () =>
            drafted([...LIVE.registeredAttributes])().then((one) => ({
              ...one,
              registeredAttributes: WITH_IT,
            })),
        },
      )
      await open(s)
      s.state(stuck(), { state: 'paused' })
      await press(await within(work()).findByRole('button', { name: ASK }))
      expect(
        await within(work()).findByText('UBC’s identity team agreed. We can carry on.'),
      ).toBeTruthy()
      expect(s.called('sendIamRegistration')).toEqual([])
      expect(buttons()).toEqual([words.building.carryOn, words.building.stopHere])
    })

    it('a draft asking for a detail the card did not name sends nothing: the card names the draft’s, says so, and the next press sends it', async () => {
      const s = stage(
        {},
        {
          records: then(sent),
          draft: drafted([...WITH_IT, 'eduPersonPrincipalName']),
          send: () => Promise.resolve({ ...LIVE, ...sent }),
        },
      )
      await open(s)
      s.state(stuck(), { state: 'paused' })
      await press(await within(work()).findByRole('button', { name: ASK }))
      const alert = await screen.findByRole('alert')
      expect(alert.textContent).toContain(
        'What it needs from UBC’s identity team has changed, so nothing was sent. Read it again, then ask.',
      )
      expect(s.called('sendIamRegistration')).toEqual([])
      expect(
        within(work()).getByText(
          'This change needs whether they’re a student or staff and a new detail about the people who sign in from UBC’s identity team, and they must agree to share it first. That may take several days.',
        ),
      ).toBeTruthy()
      await press(button(ASK))
      await waitFor(() => expect(s.called('sendIamRegistration')).toHaveLength(1))
    })

    it.each([
      [
        'stops asking for a registered detail',
        { attributes: [...WITH_IT.filter((name) => name !== 'sn')].map(attribute) },
        'It also stops asking UBC’s identity team for their last name.',
      ],
      [
        'moves where people come back to after signing in',
        { attributes: WITH_IT.map(attribute), acsUrl: `${LIVE.acsUrl}/moved` },
        'It also changes where people come back to after they sign in or out.',
      ],
    ])(
      'm179: a draft that also %s sends nothing: the card names it, says so, and the next press sends it',
      async (_, patch, also) => {
        const s = stage(
          {},
          {
            records: then(sent),
            draft: () =>
              Promise.resolve({
                ...LIVE,
                package: { ...LIVE.package!, generatedAt: GENERATED, ...patch },
              }),
            send: () => Promise.resolve({ ...LIVE, ...sent }),
          },
        )
        await open(s)
        s.state(stuck(), { state: 'paused' })
        expect(within(work()).queryByText(also)).toBeNull()
        await press(await within(work()).findByRole('button', { name: ASK }))
        const alert = await screen.findByRole('alert')
        expect(alert.textContent).toContain(
          'What it needs from UBC’s identity team has changed, so nothing was sent. Read it again, then ask.',
        )
        expect(s.called('sendIamRegistration')).toEqual([])
        expect(within(work()).getByText(also)).toBeTruthy()
        await press(button(ASK))
        await waitFor(() => expect(s.called('sendIamRegistration')).toHaveLength(1))
      },
    )

    it('the review’s I2 and m10: the draft’s list is the card’s for this stop alone; [Leave it out] leaves out what the card names', async () => {
      const s = stage(
        {},
        { records: records(), draft: drafted([...WITH_IT, 'eduPersonPrincipalName']) },
      )
      s.ours.startChange = (projectId, body) => {
        s.calls.push(['startChange', projectId, body])
        return new Promise(() => undefined)
      }
      await open(s)
      s.state(stuck(), { state: 'paused' })
      await press(await within(work()).findByRole('button', { name: ASK }))
      await screen.findByRole('alert')
      await press(button(LEAVE_OUT))
      await waitFor(() => expect(s.called('startChange')).toHaveLength(1))
      const [[, body]] = s.called('startChange') as [[string, { words: string }]]
      expect(body.words).toBe(
        'Leave whether they’re a student or staff and a new detail about the people who sign in out of ‘First build’: UBC’s identity team hasn’t agreed to share it.',
      )
      // The same round carried on, then stopped for something else: that card, never the detail's.
      s.state(round({ status: 'working' }), { state: 'building' })
      s.state(round({ status: 'needs-you', needs: { kind: 'moves' } }), {
        state: 'paused',
      })
      expect(await within(work()).findByText(words.building.needs.moves)).toBeTruthy()
      expect(within(work()).queryByText(/from UBC’s identity team/)).toBeNull()
    })

    it('the review’s I3: after the send, its working words stay until the reading after it lands; then the wait, the focus on its first button', async () => {
      let land: (records: Schemas['LaunchRecords']) => void = () => undefined
      const s = stage(
        {},
        {
          records: (n) =>
            n === 1
              ? records()()
              : new Promise((resolve) => {
                  land = resolve
                }),
          draft: drafted(WITH_IT),
          send: () => Promise.resolve({ ...LIVE, ...sent }),
        },
      )
      await open(s)
      s.state(stuck(), { state: 'paused' })
      await press(await within(work()).findByRole('button', { name: ASK }))
      await waitFor(() => expect(s.called('getLaunchRecords')).toHaveLength(2))
      expect(within(work()).getByText('Sending it to the Manifest team…')).toBeTruthy()
      noButton(ASK)
      await act(async () => {
        land(await records(sent)())
      })
      expect(
        await within(work()).findByText(/^With the Manifest team · sent 28 September/),
      ).toBeTruthy()
      await waitFor(() => expect(document.activeElement).toBe(button(LEAVE_OUT)))
    })

    it('no detail we could read: any new one the draft asks for is sent', async () => {
      const s = stage(
        {},
        {
          records: then(sent),
          draft: drafted(WITH_IT),
          send: () => Promise.resolve({ ...LIVE, ...sent }),
        },
      )
      await open(s)
      s.state(stuck([]), { state: 'paused' })
      await press(await within(work()).findByRole('button', { name: ASK }))
      await waitFor(() => expect(s.called('sendIamRegistration')).toHaveLength(1))
    })
  })

  it("another member's, with the Manifest team: the wait in words, and nothing of theirs to press", async () => {
    const SAM = 'c0000000-0000-4000-8000-000000000001'
    const s = stage(
      {},
      {
        members: [
          {
            userId: ME.id,
            puid: 'puid-me',
            cwlLogin: null,
            displayName: ME.displayName,
            email: 'me@ubc.ca',
            role: 'collaborator',
          },
          {
            userId: SAM,
            puid: 'puid-sam',
            cwlLogin: null,
            displayName: 'Sam Helper',
            email: 'sam@ubc.ca',
            role: 'owner',
          },
        ],
        records: records({
          state: 'sent',
          sentFrom: 'active',
          sentAt: '2026-09-28T15:15:00.000Z',
        }),
      },
    )
    await open(s)
    s.state(stuck(), { state: 'paused', personId: SAM, byName: 'Sam Helper' })
    expect(
      await within(work()).findByText(
        'With the Manifest team · sent 28 September · waiting since today',
      ),
    ).toBeTruthy()
    noButton(ASK)
    noButton(LEAVE_OUT)
    expect(chip().textContent).toBe('Waiting on the Manifest team')
    // The review's m9: nothing of theirs to press, so no empty row of buttons.
    expect(card().querySelector('.describe__actions')).toBeNull()
  })
})
