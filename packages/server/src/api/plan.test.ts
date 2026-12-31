import { OURS_FOR_EVERYBODY } from '../builders/choice.js'
import { HAS_IT, NO_AI, PRIVATE, THERE } from '../agents/larger.js'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { buildServer } from '../app.js'
import { planMarkdown, readPlanMarkdown } from '../agents/plan.js'
import { storiesMarkdown, type Story } from '../agents/stories.js'
import type { Rounds } from '../build/rounds.js'
import { pretend } from '../build/testing/pretend.js'
import { buildersOf } from '../builders/index.js'
import { readConfig, type Config } from '../config.js'
import {
  CAPABLE_MODEL,
  ModelError,
  openAiCompatible,
  type Hearing,
  type Model,
} from '../model/client.js'
import { createLastHeard } from '../model/last-heard.js'
import { scripted } from '../model/scripted.js'
import { shaped } from '../model/scripted.testing.js'
import type { AgentSessions } from '../platform/agent-sessions.js'
import type { Authoring } from '../platform/authoring.js'
import type { DraftOutput } from '../platform/instances.js'
import type { Guided, Optional } from '../platform/optional.js'
import {
  GUIDE,
  LIVE,
  LOCK_MARK,
  packageWith,
  PLAIN,
  COMPONENTS,
  SIGNIN,
} from '../platform/optional.testing.js'
import { createConversationTokens, type Projects } from '../platform/project.js'
import { PlatformRefusal } from '../platform/refusal.js'
import { openStore, type Store } from '../store/db.js'
import { dumpAll, scratchDir } from '../store/testing.js'
import { createHub, stateFrame, type Hub } from './events.js'
import type { Progress } from './progress.js'
import { chipOf } from './apps.js'
import { lineOf } from './line-state.js'
import { ALICE, AS_ALICE, BOB, fakeControlPlane } from './testing.js'

const builderNamed = buildersOf('tests', 'rooms')

/**
 * MOMENT 5 ON OUR SERVER (F2 Task 9): the plan written on the person's agent session, with the
 * conversation's token; corrected; agreed, and committed as docs/plan.md. The platform is a
 * set of recording fakes: the mock answers its examples whatever is asked (M2), so only a
 * fake can show what was sent.
 */
const ORIGIN = 'https://app.manifest.internal'
const GATEWAY = 'http://127.0.0.1:7106/v1'
const TOKEN = 'mft_test_x_the_conversations_token'
const KEY = 'sk-test-y-the-sessions-key'
const PROJECT = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Reading responses',
  slug: 'reading-responses',
  blueprint: 'node-ts-mongo@1',
}
const WORDS =
  "A page where students post a response to the week's reading. About 200 students."
const PLAN = {
  studentsSee: 'One page listing the weeks.',
  youSee: 'Every response for a week on one page.',
  itKeeps: 'The text students write, their name, and when they posted it.',
  whoGetsIn: 'Anyone with a CWL can sign in.',
  studentsSignIn: true,
  ai: 'None.',
  assumed: ['Twelve weeks, matching a standard term'],
  onlyYouKnow: [
    { id: 'late', ask: 'Is a late post still a post, or does it close at the deadline?' },
  ],
  detail: '### One week\n\nStudents post, then read.',
}
const CORRECTED = {
  ...PLAN,
  youSee: 'Every response for a week on one page. Your TA too.',
}
/** docs/plan.md as F2 committed it: the agreement a change starts from. */
const AGREED_FILE = planMarkdown(
  PROJECT.name,
  { ...PLAN, changed: [] },
  { late: 'It closes at the deadline.' },
)

let platform: Awaited<ReturnType<typeof fakeControlPlane>>
beforeAll(async () => {
  platform = await fakeControlPlane()
})
afterAll(() => platform.close())

const cleanups: (() => Promise<unknown> | void)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

type Call = [string, ...unknown[]]

/** The platform, as fakes that record every call and answer as told. */
function fakes(
  options: {
    budget?: () => Promise<Awaited<ReturnType<AgentSessions['budget']>>>
    start?: () => Promise<Awaited<ReturnType<AgentSessions['start']>>>
    pack?: () => Promise<string>
    /** The pieces an app may be given (better apps, Task 7); none, by default. */
    optional?: Optional[]
    /** The guides of the pieces every new app has (Task 8); none, by default. */
    installed?: Guided[]
    /** The app's package.json as the tree holds it, each time it is read. */
    packageFile?: (n: number) => string | null
    commit?: () => Promise<Awaited<ReturnType<Authoring['commitPlan']>>>
    /** manifest.yaml as the tree holds it: an app with no AI, by default. */
    manifestFile?: () => Promise<string | null>
    /** docs/plan.md as the tree holds it (F4 Task 7): F2's, agreed, by default. */
    planFile?: () => Promise<string | null>
    /** docs/stories.md as the tree holds it; none, by default: an app from before there was a list. */
    listFile?: () => Promise<string | null>
    /** A1: what the draft printed last; nothing read, by default. */
    printed?: () => Promise<Awaited<ReturnType<DraftOutput['sandboxOutput']>>>
    /** Each reading of the tree, before it answers (its nth): may throw. */
    treeRead?: (n: number) => void
  } = {},
) {
  const calls: Call[] = []
  let sessions = 0
  const agentSessions: AgentSessions = {
    budget: (token) => {
      calls.push(['budget', token])
      return (
        options.budget?.() ??
        Promise.resolve({
          monthlyUsd: 10,
          remainingUsd: 9.35,
          resetsAt: '2026-10-01T00:00:00.000Z',
        })
      )
    },
    start: (token, projectId, name) => {
      calls.push(['start', token, projectId, name])
      sessions++
      return (
        options.start?.() ??
        Promise.resolve({
          sessionId: `session-${sessions}`,
          key: KEY,
          baseUrl: GATEWAY,
          models: ['default-chat', 'default-embed'],
          expiresAt: '2026-09-28T05:00:00.000Z',
          capUsd: 2,
        })
      )
    },
    list: () => Promise.resolve([]),
    end: (token, sessionId) => {
      calls.push(['end', token, sessionId])
      return Promise.resolve()
    },
  }
  const projects: Projects = {
    read: (token, projectId) => {
      calls.push(['read', token, projectId])
      return Promise.resolve(PROJECT)
    },
    launched: () => Promise.resolve(false),
    knowledgePack: (token, blueprint) => {
      calls.push(['knowledgePack', token, blueprint])
      return (
        options.pack?.() ?? Promise.resolve('## AGENTS.md\n\nHow it is built.')
      ).then((text) => ({
        text,
        optional: options.optional ?? [],
        installed: options.installed ?? [],
      }))
    },
  }
  let packageReads = 0
  let treeReads = 0
  const authoring: Authoring = {
    readPackage: (token, projectId, ref) => {
      calls.push(['readPackage', token, projectId, ref])
      const text = options.packageFile?.(++packageReads)
      return Promise.resolve(text === undefined ? JSON.stringify(PLAIN) : text)
    },
    readManifest: (token, projectId, ref) => {
      calls.push(['readManifest', token, projectId, ref])
      return (
        options.manifestFile?.() ??
        Promise.resolve('manifest: 1\ndata:\n  classification: low\n')
      )
    },
    tree: async (token, projectId) => {
      calls.push(['tree', token, projectId])
      options.treeRead?.(++treeReads)
      return {
        commitSha: 'a'.repeat(40),
        paths: [
          'package.json',
          ...(options.listFile === undefined ? [] : ['docs/stories.md']),
        ],
      }
    },
    readPlan: (token, projectId, ref) => {
      calls.push(['readPlan', token, projectId, ref])
      return options.planFile?.() ?? Promise.resolve(AGREED_FILE)
    },
    readStories: (token, projectId, ref) => {
      calls.push(['readStories', token, projectId, ref])
      return options.listFile?.() ?? Promise.resolve(null)
    },
    // The plan's text, as every test here reads it; every file sent beside it, by its path.
    commitPlan: (token, projectId, baseCommit, files, message) => {
      const [plan] = files
      calls.push(['commitPlan', token, projectId, baseCommit, plan?.content, message])
      calls.push(['committed', files])
      return (
        options.commit?.() ??
        Promise.resolve({
          commitSha: 'c'.repeat(40),
          sent: [
            { dryRun: true, baseCommit, paths: ['docs/plan.md'] },
            { dryRun: false, baseCommit, paths: ['docs/plan.md'] },
          ],
        })
      )
    },
  }
  const instances: DraftOutput = {
    sandboxOutput: (token, projectId, lines) => {
      calls.push(['sandboxOutput', token, projectId, lines])
      return options.printed?.() ?? Promise.resolve(null)
    },
  }
  const named = (name: string) =>
    calls.filter((c) => c[0] === name).map((c) => c.slice(1))
  return { calls, named, agentSessions, projects, authoring, instances }
}

async function setUp(
  model: Model = scripted({ plan: [PLAN] }),
  options: Parameters<typeof fakes>[0] = {},
  file?: string,
  /** Config's plan model: `default-chat`, named, unless a test asks for another (W8: the default). */
  planModel = 'default-chat',
  /** A model that is heard, as the gateway's is: its headers, then its answer. */
  hearing?: (heard: Hearing) => Model,
  /** What this server last heard, as `main.ts` gives it. */
  fellBack?: (model: string) => boolean,
  /** How long before each try of our own, and how long we go on. */
  again?: { againMs: number[]; awayMs: number },
  /** Whose apps which builder makes, as Config has it: ours for everybody, by default. */
  building: Partial<Config> = {},
) {
  let where = file
  if (where === undefined) {
    const { dir, remove } = scratchDir()
    cleanups.push(remove)
    where = join(dir, 'app.sqlite')
  }
  const store: Store = openStore(where)
  const hub: Hub = createHub()
  const tokens = createConversationTokens()
  const platformFakes = fakes(options)
  const keys: string[] = []
  /** The model each plan was asked of, by name (A1: chosen from the session's list). */
  const asked: string[] = []
  // F3 Decision 11: agree starts round 1. The round is Task 8's, tested there; here, what it was handed.
  const roundsStarted: { conversationId: string; state: string; token: string }[] = []
  const rounds: Rounds = {
    start: (conversation, token) => {
      platformFakes.calls.push(['roundStarted', conversation.id])
      roundsStarted.push({
        conversationId: conversation.id,
        state: conversation.state,
        token,
      })
    },
    carryOn: () => undefined,
    setAside: () => undefined,
    withoutToken: () => undefined,
    message: () => undefined,
    answer: () => 'unknown',
    stop: () => undefined,
    interruptedOnBoot: () => undefined,
  }
  const config: Config = {
    mode: 'edge',
    port: 7105,
    origin: ORIGIN,
    platformOrigin: platform.origin,
    sessionOrigin: platform.origin,
    modelGateway: GATEWAY,
    planModel,
    smtpUrl: 'smtp://127.0.0.1:7111',
    mailFrom: 'Manifest <manifest@app.manifest.internal>',
    builderChoice: OURS_FOR_EVERYBODY,
    piPlace: 'rooms',
    ...building,
  }
  const app = buildServer(config, () => undefined, {
    store,
    hub,
    tokens,
    projects: platformFakes.projects,
    sessions: platformFakes.agentSessions,
    authoring: platformFakes.authoring,
    instances: platformFakes.instances,
    planModel: (key, name, heard = {}) => {
      keys.push(key)
      asked.push(name)
      return hearing?.(heard) ?? model
    },
    rounds: () => rounds,
    // pi, as far as a plan is concerned: a builder that wants no detail.
    builderNamed: (name) =>
      name === 'pi'
        ? pretend(() => ({ kind: 'stopped' }), {
            is: { name, wantsDetail: false, asksOnly: CAPABLE_MODEL },
          }).builder
        : builderNamed(name),
    ...(fellBack === undefined ? {} : { fellBack }),
    ...(again === undefined ? {} : { again }),
  })
  cleanups.push(
    () => app.close(),
    () => store.close(),
  )
  return {
    app,
    store,
    hub,
    tokens,
    file: where,
    keys,
    asked,
    roundsStarted,
    ...platformFakes,
  }
}

type Setup = Awaited<ReturnType<typeof setUp>>

/** A conversation whose project is made and whose token is ours: moment 4 is over. */
function made(s: Setup) {
  s.store.rememberPerson(ALICE)
  const conversation = s.store.createConversation(ALICE.id, WORDS)
  s.store.addMessage(conversation.id, 'we', {
    kind: 'understood',
    round: 1,
    understood: {
      questions: [],
      restatement: "A page where your students post a response to the week's reading.",
      audience: { scale: 'class', burst: 'synchronised', from: 'About 200 students' },
      cannot: [],
    },
  })
  s.store.addMessage(conversation.id, 'we', { kind: 'project', project: PROJECT })
  s.store.setState(conversation.id, 'making', { projectId: PROJECT.id })
  s.tokens.put(conversation.id, TOKEN)
  return conversation
}

/** POST a route, and wait for the stream's answer: the next state that is not planning, or a refusal. */
async function post(
  s: Setup,
  id: string,
  route: string,
  body: unknown = {},
  headers: Record<string, string> = {},
) {
  const frames: Progress[] = []
  let settled!: () => void
  const done = new Promise<void>((resolve) => (settled = resolve))
  const unsubscribe = s.hub.subscribe(id, (frame) => {
    frames.push(frame)
    if (
      frame.kind === 'refusal' ||
      (frame.kind === 'state' &&
        !['planning', 'making'].includes(frame.conversation.state))
    )
      settled()
  })
  const response = await s.app.inject({
    method: 'POST',
    url: `/api/conversations/${id}/${route}`,
    headers: {
      cookie: AS_ALICE,
      origin: ORIGIN,
      'content-type': 'application/json',
      ...headers,
    },
    payload: JSON.stringify(body),
  })
  if (response.statusCode === 202)
    await Promise.race([
      done,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`no answer: ${JSON.stringify(frames)}`)), 2000),
      ),
    ])
  unsubscribe()
  const states = frames.filter((f) => f.kind === 'state')
  const last = states.at(-1)
  return {
    status: response.statusCode,
    body: response.body === '' ? undefined : (response.json() as unknown),
    frames,
    state: last?.kind === 'state' ? last : undefined,
    refusal: frames.find((f) => f.kind === 'refusal'),
  }
}

const never = (): Model => ({ complete: () => new Promise(() => undefined) })

const RECEIVED = { chars: 40, firstWordMs: 5, ms: 90, longestQuietMs: 20 }

/**
 * THE GATEWAY, HEARD: each call's headers say whether the fallback answers it, then it answers
 * (`answers`, in turn: an Error is thrown), as `openAiCompatible` hears LiteLLM.
 */
function gatewayModel(calls: { fallback: boolean; answer: unknown }[]) {
  let n = 0
  return (heard: Hearing): Model => ({
    async complete(_agent, schema) {
      const call = calls[n++]
      if (call === undefined) throw new Error('no more answers')
      heard.onHeaders?.({ fallback: call.fallback })
      const answer = await (typeof call.answer === 'function'
        ? (call.answer as () => Promise<unknown>)()
        : call.answer)
      if (answer instanceof Error) throw answer
      heard.onAnswer?.({
        model: 'default-chat-large',
        fallback: call.fallback,
        usage: { in: 100, out: 10 },
        received: RECEIVED,
      })
      return schema.parse(answer)
    },
  })
}
const heardSetUp = (calls: { fallback: boolean; answer: unknown }[]) =>
  setUp(never(), {}, undefined, 'default-chat', gatewayModel(calls))

describe('a plan a smaller model writes says so (the slower model, Task 2)', () => {
  /** What any page that opens the conversation now is told first: whoever reads it, whenever. */
  const opened = (s: Setup, id: string) => {
    const frame = stateFrame(s.store, s.store.conversationById(id)!, s.hub.busy)
    return frame.kind === 'state' ? frame.plan : undefined
  }

  it('while it is written, before a word of it has come, and to a page that opens meanwhile', async () => {
    let finish!: (plan: unknown) => void
    const writing = new Promise<unknown>((resolve) => (finish = resolve))
    const s = await heardSetUp([{ fallback: true, answer: () => writing }])
    const { id } = made(s)
    const answered = post(s, id, 'plan')
    const NOW = { kind: 'step', step: 'writing', state: 'now', smaller: true }
    await vi.waitFor(() => expect(s.hub.working(id)).toEqual([NOW]))
    finish(PLAN)
    const { frames, state } = await answered
    expect(frames).toContainEqual(NOW)
    // Written: the step says nothing more, and the plan says it from here.
    expect(s.hub.working(id)).toEqual([])
    expect(frames).toContainEqual({ kind: 'step', step: 'writing', state: 'done' })
    expect(state?.plan).toMatchObject({ version: 1, smaller: true })
    // A reload, or another member: read from the store alone.
    expect(opened(s, id)).toMatchObject({ version: 1, smaller: true })
  })

  it('the usual model: no frame and no plan says it; a correction it writes takes it away', async () => {
    const s = await heardSetUp([
      { fallback: true, answer: PLAN },
      { fallback: false, answer: CORRECTED },
    ])
    const { id } = made(s)
    await post(s, id, 'plan')
    expect(opened(s, id)).toMatchObject({ version: 1, smaller: true })
    const corrected = await post(s, id, 'plan/correction', {
      correction: 'My TA should see everything too.',
    })
    expect(corrected.state?.plan).toMatchObject({ version: 2, smaller: false })
    expect(corrected.frames.filter((f) => f.kind === 'step' && f.smaller)).toEqual([])
    expect(opened(s, id)).toMatchObject({ version: 2, smaller: false })
  })

  it('answered twice, the smaller one refused and the usual one used: the plan is the usual one’s, and the step stops saying it', async () => {
    const s = await setUp(never(), {}, undefined, 'default-chat', (heard) => ({
      async complete(_agent, schema) {
        heard.onHeaders?.({ fallback: true })
        heard.onHeaders?.({ fallback: false })
        return schema.parse(PLAN)
      },
    }))
    const { id } = made(s)
    const { frames, state } = await post(s, id, 'plan')
    const writing = frames.filter((f) => f.kind === 'step' && f.step === 'writing')
    expect(
      writing.map((f) => f.kind === 'step' && [f.state, f.smaller === true]),
    ).toEqual([
      ['now', false],
      ['now', true],
      ['now', false],
      ['done', false],
    ])
    expect(state?.plan).toMatchObject({ smaller: false })
  })

  it('stopped on it: the refusal says so; stopped with no headers, it does not', async () => {
    const stall = (fallback: boolean | null) =>
      new ModelError('MODEL_STALLED', null, RECEIVED, null, null, null, fallback)
    const s = await heardSetUp([
      { fallback: true, answer: stall(true) },
      { fallback: false, answer: stall(false) },
      { fallback: false, answer: stall(null) },
    ])
    const { id } = made(s)
    expect((await post(s, id, 'plan')).refusal).toEqual({
      kind: 'refusal',
      code: 'MODEL_STALLED',
      reference: expect.any(String),
      smaller: true,
    })
    for (let i = 0; i < 2; i++)
      expect((await post(s, id, 'plan')).refusal).toEqual({
        kind: 'refusal',
        code: 'MODEL_STALLED',
        reference: expect.any(String),
      })
  })

  /** Two plans on one server that remembers, `minutes` apart; the second's words are held. */
  async function second(
    minutes: number,
    calls: { first: boolean; then: boolean },
    models = ['default-chat-large', 'default-embed'],
  ) {
    let at = Date.parse('2026-12-21T22:49:00.000Z')
    const last = createLastHeard(() => at)
    const asks = [calls.first, calls.then]
    let begin!: () => void
    const held = new Promise<void>((resolve) => (begin = resolve))
    let n = 0
    const s = await setUp(
      never(),
      offering(models),
      undefined,
      'default-chat-large',
      (heard) => ({
        async complete(_agent, schema) {
          const call = n++
          // The gateway's headers come only with its first word (measured: 44 to 54 s).
          if (call === 1) await held
          last.heard(s.asked.at(-1)!, asks[call]!)
          heard.onHeaders?.({ fallback: asks[call]! })
          return schema.parse(PLAN)
        },
      }),
      last.fellBack,
    )
    await post(s, made(s).id, 'plan')
    at += minutes * 60_000
    const { id } = made(s)
    const answered = post(s, id, 'plan')
    await vi.waitFor(() => expect(n).toBe(2))
    const meanwhile = s.hub.working(id)
    begin()
    return { meanwhile, after: await answered }
  }
  const SMALLER = { kind: 'step', step: 'writing', state: 'now', smaller: true }
  const PLAIN = { kind: 'step', step: 'writing', state: 'now' }

  it('the next plan begun is told at its start, before any answer, while the last one heard fell back', async () => {
    const { meanwhile, after } = await second(9, { first: true, then: true })
    expect(meanwhile).toEqual([SMALLER])
    expect(after.state?.plan).toMatchObject({ smaller: true })
    // Said once: the headers that agree say nothing more.
    expect(after.frames.filter((f) => f.kind === 'step' && f.smaller)).toHaveLength(1)
  })

  it('and if the usual model answers after all, the step stops saying it, and the plan never does', async () => {
    const { meanwhile, after } = await second(1, { first: true, then: false })
    expect(meanwhile).toEqual([SMALLER])
    expect(after.frames.filter((f) => f.kind === 'step').slice(-2)).toEqual([
      PLAIN,
      { kind: 'step', step: 'writing', state: 'done' },
    ])
    expect(after.state?.plan).toMatchObject({ smaller: false })
  })

  it.each([
    ['one usual answer since', 1, { first: false, then: false }, undefined],
    ['eleven minutes since', 11, { first: true, then: false }, undefined],
    [
      'an app on the on-campus model by choice',
      1,
      { first: true, then: false },
      ['default-chat-onprem', 'default-embed'],
    ],
  ] as const)('%s: nothing said at the start', async (_, minutes, calls, models) => {
    const { meanwhile } = await second(minutes, calls, models && [...models])
    expect(meanwhile).toEqual([PLAIN])
  })

  it('an app planned on the on-campus model by choice is no fallback: never said', async () => {
    const s = await setUp(
      never(),
      offering(['default-chat-onprem', 'default-embed']),
      undefined,
      'default-chat-large',
      gatewayModel([{ fallback: false, answer: PLAN }]),
    )
    const { id } = made(s)
    const { frames, state } = await post(s, id, 'plan')
    expect(s.asked).toEqual(['default-chat-onprem'])
    expect(state?.plan).toMatchObject({ smaller: false })
    expect(JSON.stringify(frames)).not.toContain('"smaller":true')
  })
})

describe('planning is traced under its conversation (the slower model, Task 1)', () => {
  it('a whole call, and a stalled one, each with whether the fallback answered', async () => {
    const s = await heardSetUp([
      {
        fallback: true,
        answer: new ModelError('MODEL_STALLED', null, RECEIVED, null, null, null, true),
      },
      { fallback: false, answer: PLAN },
    ])
    const { id } = made(s)
    expect((await post(s, id, 'plan')).refusal).toMatchObject({ code: 'MODEL_STALLED' })
    expect((await post(s, id, 'plan')).state?.conversation.state).toBe('plan-ready')
    expect(s.store.listTrace(id).map((t) => t.entry)).toEqual([
      {
        kind: 'model',
        agent: 'plan',
        asked: 'default-chat',
        answered: null,
        fallback: true,
        usage: null,
        received: RECEIVED,
        stalled: 'quiet',
      },
      {
        kind: 'model',
        agent: 'plan',
        asked: 'default-chat',
        answered: 'default-chat-large',
        fallback: false,
        usage: { in: 100, out: 10 },
        received: RECEIVED,
      },
    ])
  })
})

/** A session on our gateway that offers `models`, and nothing else changed. */
const offering = (models: string[]) => ({
  start: () =>
    Promise.resolve({
      sessionId: 'session-1',
      key: KEY,
      baseUrl: GATEWAY,
      models,
      expiresAt: '2026-09-28T05:00:00.000Z',
      capUsd: 2,
    }),
})

describe('POST /api/conversations/:id/plan: written on the person’s agent session (moment 5)', () => {
  it('with the conversation’s token: the budget, a session named after the conversation, the pack and the files, the plan on its key, and the session ended', async () => {
    const s = await setUp()
    const conversation = made(s)
    const answer = await post(s, conversation.id, 'plan')
    expect(answer.status).toBe(202)
    expect(s.calls.map((c) => c[0])).toEqual([
      'budget',
      'start',
      'knowledgePack',
      'tree',
      'end',
    ])
    expect(s.named('budget')).toEqual([[TOKEN]])
    expect(s.named('start')).toEqual([[TOKEN, PROJECT.id, 'First build']])
    expect(s.named('knowledgePack')).toEqual([[TOKEN, PROJECT.blueprint]])
    expect(s.named('tree')).toEqual([[TOKEN, PROJECT.id]])
    expect(s.named('end')).toEqual([[TOKEN, 'session-1']])
    expect(s.keys).toEqual([KEY])
    expect(answer.frames.filter((f) => f.kind === 'step')).toEqual([
      { kind: 'step', step: 'reading', state: 'now' },
      { kind: 'step', step: 'reading', state: 'done' },
      { kind: 'step', step: 'writing', state: 'now' },
      { kind: 'step', step: 'writing', state: 'done' },
    ])
    expect(answer.state).toMatchObject({
      conversation: { state: 'plan-ready' },
      plan: { version: 1, plan: { ...PLAN, changed: [] } },
    })
  })

  it('is working at once: the conversation is planning before the answer is sent', async () => {
    const s = await setUp(never())
    const conversation = made(s)
    const answer = await s.app.inject({
      method: 'POST',
      url: `/api/conversations/${conversation.id}/plan`,
      headers: { cookie: AS_ALICE, origin: ORIGIN },
    })
    expect(answer.statusCode).toBe(202)
    expect(s.store.getConversation(conversation.id, ALICE.id)?.state).toBe('planning')
    expect(s.hub.working(conversation.id)).toHaveLength(1)
  })

  it('a session never outlives its step: a plan that comes back wrong twice ends it, halts the step, and is refused with a reference', async () => {
    const bad = { ...PLAN, onlyYouKnow: [{ id: 'x', ask: 'Late posts' }] }
    const s = await setUp(scripted({ plan: [bad, bad] }))
    const conversation = made(s)
    const answer = await post(s, conversation.id, 'plan')
    expect(s.named('end')).toEqual([[TOKEN, 'session-1']])
    expect(answer.frames).toContainEqual({
      kind: 'step',
      step: 'writing',
      state: 'halted',
    })
    expect(answer.refusal).toEqual({
      kind: 'refusal',
      code: 'MODEL_ANSWER_INVALID',
      reference: expect.stringMatching(/^[0-9A-F]{4}-[0-9A-F]{4}$/),
    })
    expect(dumpAll(s.file)['problems']).toContain(
      (answer.refusal as { reference: string }).reference,
    )
    expect(s.store.getConversation(conversation.id, ALICE.id)?.state).toBe('planning')
  })

  it('and a pack that cannot be read ends it too', async () => {
    const s = await setUp(undefined, {
      pack: () => Promise.reject(new PlatformRefusal('PLATFORM_UNAVAILABLE', null)),
    })
    const conversation = made(s)
    const answer = await post(s, conversation.id, 'plan')
    expect(answer.refusal).toMatchObject({ code: 'PLATFORM_UNAVAILABLE' })
    expect(answer.frames).toContainEqual({
      kind: 'step',
      step: 'reading',
      state: 'halted',
    })
    expect(s.named('end')).toEqual([[TOKEN, 'session-1']])
  })

  it("FE-30: the platform's request id is kept in the refusal's problem row, never sent to the page", async () => {
    const ID = '1f758a00-2575-409b-bf48-dfbc4218b118'
    const s = await setUp(undefined, {
      pack: () => Promise.reject(new PlatformRefusal('FORBIDDEN', 403, ID)),
    })
    const conversation = made(s)
    const answer = await post(s, conversation.id, 'plan')
    const { reference } = answer.refusal as { reference: string }
    expect(JSON.parse(dumpAll(s.file)['problems']!)).toEqual([
      expect.objectContaining({ reference, code: 'FORBIDDEN', platform_request_id: ID }),
    ])
    expect(JSON.stringify(answer.frames)).not.toContain(ID)
  })

  it('the allowance used up (remainingUsd 0): needs you, whose it is and when it resets, and no session started', async () => {
    const s = await setUp(undefined, {
      budget: () =>
        Promise.resolve({
          monthlyUsd: 10,
          remainingUsd: 0,
          resetsAt: '2026-10-01T00:00:00.000Z',
        }),
    })
    const conversation = made(s)
    const answer = await post(s, conversation.id, 'plan')
    expect(answer.refusal).toMatchObject({
      code: 'MODEL_BUDGET_EXHAUSTED',
      allowance: { monthlyUsd: 10, resetsAt: '2026-10-01T00:00:00.000Z' },
    })
    expect(s.named('start')).toEqual([])
  })

  it('AGENT_BUDGET_EXHAUSTED at the start (a budget read seconds stale) is the same needs you', async () => {
    const s = await setUp(undefined, {
      start: () => Promise.reject(new ModelError('MODEL_BUDGET_EXHAUSTED', 409)),
    })
    const conversation = made(s)
    const answer = await post(s, conversation.id, 'plan')
    expect(answer.refusal).toMatchObject({
      code: 'MODEL_BUDGET_EXHAUSTED',
      allowance: { monthlyUsd: 10, resetsAt: '2026-10-01T00:00:00.000Z' },
    })
  })

  it("m126: the start's refusal states its limit: the allowance is the platform's fresher word, not the read before", async () => {
    const s = await setUp(undefined, {
      start: () =>
        Promise.reject(
          new ModelError('MODEL_BUDGET_EXHAUSTED', 409, null, null, {
            amountUsd: 25,
            resetsAt: '2026-11-01T07:00:00.000Z',
          }),
        ),
    })
    const conversation = made(s)
    const answer = await post(s, conversation.id, 'plan')
    expect(answer.refusal).toMatchObject({
      code: 'MODEL_BUDGET_EXHAUSTED',
      allowance: { monthlyUsd: 25, resetsAt: '2026-11-01T07:00:00.000Z' },
    })
  })

  it("m126: a limit that states no amount and no reset keeps the read's, so the allowance still says when it resets", async () => {
    const s = await setUp(undefined, {
      start: () =>
        Promise.reject(
          new ModelError('MODEL_BUDGET_EXHAUSTED', 409, null, null, {
            amountUsd: null,
            resetsAt: null,
          }),
        ),
    })
    const conversation = made(s)
    const answer = await post(s, conversation.id, 'plan')
    expect(answer.refusal).toMatchObject({
      code: 'MODEL_BUDGET_EXHAUSTED',
      allowance: { monthlyUsd: 10, resetsAt: '2026-10-01T00:00:00.000Z' },
    })
  })

  it('a budget the gateway could not read starts anyway', async () => {
    const s = await setUp(undefined, {
      budget: () =>
        Promise.resolve({ monthlyUsd: 10, remainingUsd: null, resetsAt: null }),
    })
    const conversation = made(s)
    expect((await post(s, conversation.id, 'plan')).state?.conversation.state).toBe(
      'plan-ready',
    )
  })

  it.each([
    [
      'the platform gives this app no model',
      'MODEL_NOT_AVAILABLE',
      { start: () => Promise.reject(new ModelError('MODEL_NOT_AVAILABLE', 409)) },
      false,
    ],
    [
      // A1 (Rich's ask-my-notes, 2026-10-05): our own refusal, and no administrator's.
      'a session listing no model we write plans on',
      'PLAN_MODEL_NONE',
      offering(['default-embed', 'ubc-qwen-27b']),
      true,
    ],
    ['a session listing no model at all', 'PLAN_MODEL_NONE', offering([]), true],
    [
      'a session on another gateway',
      'MODEL_GATEWAY_REFUSED',
      {
        start: () =>
          Promise.resolve({
            sessionId: 'session-1',
            key: KEY,
            baseUrl: 'https://elsewhere.example/v1',
            models: ['default-chat'],
            expiresAt: '2026-09-28T05:00:00.000Z',
            capUsd: 2,
          }),
      },
      true,
    ],
  ] as const)(
    '%s is %s, and the model is never asked',
    async (_, code, options, ended) => {
      const s = await setUp(undefined, options)
      const conversation = made(s)
      const answer = await post(s, conversation.id, 'plan')
      expect(answer.refusal).toMatchObject({ code })
      expect(s.keys).toEqual([])
      expect(s.named('end')).toHaveLength(ended ? 1 : 0)
    },
  )

  /**
   * A1, THE FIRST OF RICH'S ask-my-notes DEFECTS (2026-10-05): a `high` app's session offered
   * `[default-chat-onprem, default-chat-onprem-reasoning, ubc-qwen-27b, default-chat-large]`, not
   * `default-chat`, and every plan was refused by us as an administrator's wait.
   */
  it.each([
    [
      "Config's model, when the session offers it, before a more capable one",
      ['default-chat-large', 'default-chat', 'default-embed'],
      'default-chat',
    ],
    [
      "a high app's session (no default-chat): the most capable it lists",
      [
        'default-chat-onprem',
        'default-chat-onprem-reasoning',
        'ubc-qwen-27b',
        'default-chat-large',
      ],
      'default-chat-large',
    ],
    [
      "a very-high app's session: the on-premise chat model",
      ['default-chat-onprem', 'default-chat-onprem-reasoning', 'default-embed'],
      'default-chat-onprem',
    ],
  ] as const)('the plan is written on %s', async (_, models, model) => {
    const s = await setUp(undefined, offering([...models]))
    const conversation = made(s)
    const answer = await post(s, conversation.id, 'plan')
    expect(answer.refusal).toBeUndefined()
    expect(answer.state?.conversation.state).toBe('plan-ready')
    expect(s.asked).toEqual([model])
    expect(s.keys).toEqual([KEY])
  })

  /** W8: Rich chose plans on the capable model (e2377ab); the floor below it is unchanged. */
  it.each([
    [
      'the capable model, when the session offers it',
      ['default-chat', 'default-chat-large', 'default-embed'],
      'default-chat-large',
    ],
    [
      'default-chat, when it is all the session offers',
      ['default-chat', 'default-embed'],
      'default-chat',
    ],
    [
      "the on-premise chat model, for a very-high app's session",
      ['default-chat-onprem', 'default-chat-onprem-reasoning', 'default-embed'],
      'default-chat-onprem',
    ],
  ] as const)(
    'W8: with no model named, the plan is written on %s',
    async (_, models, model) => {
      const s = await setUp(
        undefined,
        offering([...models]),
        undefined,
        readConfig({}).planModel,
      )
      const conversation = made(s)
      const answer = await post(s, conversation.id, 'plan')
      expect(answer.refusal).toBeUndefined()
      expect(s.asked).toEqual([model])
    },
  )

  it('W8: with no model named, a session offering none we write plans on is still our own PLAN_MODEL_NONE', async () => {
    const s = await setUp(
      undefined,
      offering(['default-embed', 'ubc-qwen-27b']),
      undefined,
      readConfig({}).planModel,
    )
    const answer = await post(s, made(s).id, 'plan')
    expect(answer.refusal).toMatchObject({ code: 'PLAN_MODEL_NONE' })
    expect(s.asked).toEqual([])
  })

  it('a token the platform refuses is TOKEN_REFUSED, and dropped', async () => {
    const s = await setUp(undefined, {
      budget: () => Promise.reject(new PlatformRefusal('UNAUTHENTICATED', 401)),
    })
    const conversation = made(s)
    const answer = await post(s, conversation.id, 'plan')
    expect(answer.refusal).toMatchObject({ code: 'TOKEN_REFUSED' })
    expect(s.tokens.get(conversation.id)).toBeUndefined()
  })

  it('without the token (a restart forgot it) is 409 TOKEN_MISSING, and the platform is never asked', async () => {
    const s = await setUp()
    const conversation = made(s)
    s.tokens.drop(conversation.id)
    const answer = await post(s, conversation.id, 'plan')
    expect(answer.status).toBe(409)
    expect(answer.body).toEqual({ error: { code: 'TOKEN_MISSING' } })
    expect(s.calls).toEqual([])
    expect(s.store.getConversation(conversation.id, ALICE.id)?.state).toBe('making')
  })

  it('a second press while it writes is 409 CONVERSATION_BUSY', async () => {
    const s = await setUp(never())
    const conversation = made(s)
    await s.app.inject({
      method: 'POST',
      url: `/api/conversations/${conversation.id}/plan`,
      headers: { cookie: AS_ALICE, origin: ORIGIN },
    })
    const again = await post(s, conversation.id, 'plan')
    expect(again.status).toBe(409)
    expect(again.body).toEqual({ error: { code: 'CONVERSATION_BUSY' } })
  })

  it('from a student app is 403, and nothing is asked', async () => {
    const s = await setUp()
    const conversation = made(s)
    const answer = await post(
      s,
      conversation.id,
      'plan',
      {},
      {
        origin: 'https://evil.staging.manifest.internal',
      },
    )
    expect(answer.status).toBe(403)
    expect(s.calls).toEqual([])
  })

  it('before the project is made, there is no plan to write: 409 CONVERSATION_STATE', async () => {
    const s = await setUp()
    s.store.rememberPerson(ALICE)
    const conversation = s.store.createConversation(ALICE.id, WORDS)
    s.tokens.put(conversation.id, TOKEN)
    expect((await post(s, conversation.id, 'plan')).status).toBe(409)
  })
})

describe('the plan corrected, and agreed', () => {
  async function ready(model: Model, options: Parameters<typeof fakes>[0] = {}) {
    const s = await setUp(model, options)
    const conversation = made(s)
    await post(s, conversation.id, 'plan')
    return { s, conversation }
  }

  it('a correction carries the plan so far and their sentence; version 2 comes back with the changed row marked', async () => {
    const model = scripted({ plan: [PLAN, CORRECTED] })
    const { s, conversation } = await ready(model)
    const answer = await post(s, conversation.id, 'plan/correction', {
      correction: 'My TA should see everything too.',
    })
    expect(answer.status).toBe(202)
    expect(answer.state).toMatchObject({
      conversation: { state: 'plan-ready' },
      plan: { version: 2, plan: { ...CORRECTED, changed: ['youSee'] } },
    })
    const user = model.calls[1]!.messages[1]!.content
    expect(user).toContain('My TA should see everything too.')
    expect(user).toContain(PLAN.studentsSee)
    expect(s.named('start')).toHaveLength(2)
    expect(s.named('end')).toHaveLength(2)
  })

  it('a correction whose step failed is carried on with its sentence, never lost', async () => {
    const bad = { ...PLAN, ai: '   ' }
    const model = scripted({ plan: [PLAN, bad, bad, CORRECTED] })
    const { s, conversation } = await ready(model)
    const failed = await post(s, conversation.id, 'plan/correction', {
      correction: 'My TA should see everything too.',
    })
    expect(failed.refusal).toMatchObject({ code: 'MODEL_ANSWER_INVALID' })
    const carried = await post(s, conversation.id, 'plan')
    expect(carried.state?.plan).toMatchObject({
      version: 2,
      plan: { changed: ['youSee'] },
    })
    expect(model.calls[2]!.messages[1]!.content).toContain(
      'My TA should see everything too.',
    )
  })

  it.each([
    ['no sentence', {}],
    ['an empty one', { correction: '  ' }],
    ['a long one', { correction: 'x'.repeat(501) }],
    ['an extra key', { correction: 'x', plan: {} }],
  ])('a correction with %s is 400 CORRECTION_INVALID', async (_, body) => {
    const { s, conversation } = await ready(scripted({ plan: [PLAN] }))
    const answer = await post(s, conversation.id, 'plan/correction', body)
    expect(answer.status).toBe(400)
    expect(answer.body).toEqual({ error: { code: 'CORRECTION_INVALID' } })
  })

  it('agreed: docs/plan.md, from the tree’s commit, with their answers; once; then agreed', async () => {
    const { s, conversation } = await ready(scripted({ plan: [PLAN] }))
    const answer = await post(s, conversation.id, 'plan/agree', {
      version: 1,
      answers: { late: 'It closes at the deadline.' },
    })
    expect(answer.status).toBe(202)
    expect(answer.frames.filter((f) => f.kind === 'step')).toEqual([
      { kind: 'step', step: 'agreeing', state: 'now' },
      { kind: 'step', step: 'agreeing', state: 'done' },
    ])
    expect(answer.state?.conversation.state).toBe('agreed')
    // Decision 11: agreed, and round 1 is started at once, with the conversation's token.
    expect(s.roundsStarted).toEqual([
      { conversationId: conversation.id, state: 'agreed', token: TOKEN },
    ])
    const commits = s.named('commitPlan')
    expect(commits).toHaveLength(1)
    const [token, projectId, base, markdown] = commits[0] as string[]
    expect([token, projectId, base]).toEqual([TOKEN, PROJECT.id, 'a'.repeat(40)])
    expect(markdown).toContain('# Reading responses: the plan we agreed')
    expect(markdown).toContain('  It closes at the deadline.')
    // What went to createCommit, as the conversation records it (Task 10, step 7).
    const agreed = s.store
      .listMessages(conversation.id)
      .map((m) => m.body as { kind: string })
      .find((body) => body.kind === 'agreed')
    expect(agreed).toMatchObject({
      version: 1,
      commitSha: 'c'.repeat(40),
      sent: [
        { dryRun: true, baseCommit: 'a'.repeat(40), paths: ['docs/plan.md'] },
        { dryRun: false, baseCommit: 'a'.repeat(40), paths: ['docs/plan.md'] },
      ],
    })
  })

  it('an answer to a question it never asked is 400 AGREE_INVALID, and nothing is committed', async () => {
    const { s, conversation } = await ready(scripted({ plan: [PLAN] }))
    const answer = await post(s, conversation.id, 'plan/agree', {
      version: 1,
      answers: { who: 'x' },
    })
    expect(answer.status).toBe(400)
    expect(answer.body).toEqual({ error: { code: 'AGREE_INVALID' } })
    expect(s.named('commitPlan')).toEqual([])
  })

  it('a window behind: agreeing to a plan that is no longer the latest is 409 PLAN_CHANGED, and nothing is committed (deferred Minor, Rich: fix it)', async () => {
    const { s, conversation } = await ready(scripted({ plan: [PLAN, CORRECTED] }))
    await post(s, conversation.id, 'plan/correction', { correction: 'The TA too.' })
    const answer = await post(s, conversation.id, 'plan/agree', {
      version: 1,
      answers: { late: 'Closed.' },
    })
    expect(answer.status).toBe(409)
    expect(answer.body).toEqual({ error: { code: 'PLAN_CHANGED' } })
    expect(s.named('commitPlan')).toEqual([])
    expect(s.store.getConversation(conversation.id, ALICE.id)?.state).toBe('plan-ready')
  })

  it('a window behind whose answers are to questions the correction no longer asks: still 409 PLAN_CHANGED, never AGREE_INVALID', async () => {
    const ASKS_ANOTHER = {
      ...CORRECTED,
      onlyYouKnow: [{ id: 'ta', ask: 'Should your TA see the names as well?' }],
    }
    const { s, conversation } = await ready(scripted({ plan: [PLAN, ASKS_ANOTHER] }))
    await post(s, conversation.id, 'plan/correction', { correction: 'The TA too.' })
    const answer = await post(s, conversation.id, 'plan/agree', {
      version: 1,
      answers: { late: 'Closed.' },
    })
    expect(answer.status).toBe(409)
    expect(answer.body).toEqual({ error: { code: 'PLAN_CHANGED' } })
  })

  it.each([
    ['no version', { answers: {} }],
    ['a version that is not a number', { version: '1', answers: {} }],
    ['an extra key', { version: 1, answers: {}, plan: {} }],
  ])('agreeing with %s is 400 AGREE_INVALID', async (_, body) => {
    const { s, conversation } = await ready(scripted({ plan: [PLAN] }))
    const answer = await post(s, conversation.id, 'plan/agree', body)
    expect(answer.status).toBe(400)
    expect(answer.body).toEqual({ error: { code: 'AGREE_INVALID' } })
    expect(s.named('commitPlan')).toEqual([])
  })

  it('a commit that is refused leaves the plan ready, the step halted, and says why with a reference', async () => {
    const { s, conversation } = await ready(scripted({ plan: [PLAN] }), {
      commit: () => Promise.reject(new PlatformRefusal('SOURCE_CONFLICT', 409)),
    })
    const answer = await post(s, conversation.id, 'plan/agree', {
      version: 1,
      answers: {},
    })
    expect(answer.refusal).toMatchObject({ code: 'SOURCE_CONFLICT' })
    expect(answer.frames).toContainEqual({
      kind: 'step',
      step: 'agreeing',
      state: 'halted',
    })
    expect(s.store.getConversation(conversation.id, ALICE.id)?.state).toBe('plan-ready')
  })

  it('the stream’s first frame carries the latest plan, so a reconnect rebuilds it', async () => {
    const { s, conversation } = await ready(scripted({ plan: [PLAN] }))
    await s.app.listen({ host: '127.0.0.1', port: 0 })
    const port = (s.app.server.address() as { port: number }).port
    const abort = new AbortController()
    const response = await fetch(
      `http://127.0.0.1:${port}/api/conversations/${conversation.id}/events`,
      { headers: { cookie: AS_ALICE }, signal: abort.signal },
    )
    const reader = response.body!.getReader()
    let text = ''
    while (!text.includes('\n\n'))
      text += new TextDecoder().decode((await reader.read()).value)
    abort.abort()
    const first = JSON.parse(text.slice(text.indexOf('data: ') + 6, text.indexOf('\n\n')))
    expect(first).toMatchObject({
      kind: 'state',
      conversation: { state: 'plan-ready' },
      plan: { version: 1, plan: { ...PLAN, changed: [] } },
    })
  })

  it('Decision 1: after writing, correcting and agreeing, no table holds the token or the key', async () => {
    const { s, conversation } = await ready(scripted({ plan: [PLAN, CORRECTED] }))
    await post(s, conversation.id, 'plan/correction', { correction: 'The TA too.' })
    await post(s, conversation.id, 'plan/agree', {
      version: 2,
      answers: { late: 'Closed.' },
    })
    expect(Object.values(dumpAll(s.file)).join('\n')).not.toMatch(/mft_|sk-/)
  })
})

describe('the plan of an app whose list they agreed to', () => {
  const LIST = [
    ['students', 'Post one response a week.'],
    ['edges', 'Nobody can change a response once it is posted.'],
  ].map(([about, text], n) => ({
    id: `S${n + 1}`,
    about: about as Story['about'],
    text: text!,
    from: n === 0 ? 'post a response' : null,
    instead: null,
  }))
  const FIVE = { ...PLAN, onlyYouKnow: undefined }
  const listed = (over: object = {}) => ({ storyChanges: [], ...FIVE, ...over })

  function agreedList(s: Setup, agreed = true) {
    const conversation = made(s)
    s.store.addMessage(conversation.id, 'we', {
      kind: 'stories',
      version: 1,
      stories: LIST,
      changed: [],
      removed: [],
      cannot: [],
      ...(agreed ? { agreed: true } : {}),
    })
    return conversation
  }

  it('is written from it, and Yes sends the plan and the list as one commit', async () => {
    const s = await setUp(scripted({ plan: [listed()] }))
    const conversation = agreedList(s)
    const ready = await post(s, conversation.id, 'plan')
    expect(ready.state?.plan?.plan).toMatchObject({ stories: LIST, onlyYouKnow: [] })
    await post(s, conversation.id, 'plan/agree', { version: 1, answers: {} })
    expect(s.named('committed')).toEqual([
      [
        [
          {
            path: 'docs/plan.md',
            content: planMarkdown(
              PROJECT.name,
              { ...PLAN, onlyYouKnow: [], changed: [] },
              {},
            ),
          },
          { path: 'docs/stories.md', content: storiesMarkdown(PROJECT.name, LIST) },
        ],
      ],
    ])
  })

  it('a line a correction changed is what is committed', async () => {
    const text = 'A student can change a response until the seminar starts.'
    const s = await setUp(
      scripted({
        plan: [listed(), listed({ storyChanges: [{ id: 'S2', about: 'edges', text }] })],
      }),
    )
    const conversation = agreedList(s)
    await post(s, conversation.id, 'plan')
    const ready = await post(s, conversation.id, 'plan/correction', {
      correction: 'let them edit it',
    })
    expect(ready.state?.plan?.plan.storyMarks).toEqual({ changed: ['S2'], removed: [] })
    await post(s, conversation.id, 'plan/agree', { version: 2, answers: {} })
    const files = s.named('committed')[0]![0] as { content: string }[]
    expect(files[1]!.content).toContain(`- S2. ${text}\n`)
  })

  it('a list they gave up on is still their words: what they typed, left out and said was wrong reach the plan', async () => {
    const model = scripted({ plan: [PLAN] })
    const s = await setUp(model)
    const conversation = agreedList(s, false)
    s.store.addMessage(conversation.id, 'person', {
      kind: 'stories-wrong',
      version: 1,
      words: 'It is for two sections.',
      edits: {
        changed: { S1: 'Post one, and my TA marks it.' },
        removed: ['S2'],
        added: [],
      },
    })
    await post(s, conversation.id, 'plan')
    const user = model.calls[0]!.messages[1]!.content
    for (const words of [
      'It is for two sections.',
      'Post one, and my TA marks it.',
      LIST[1]!.text,
    ])
      expect(user).toContain(words)
  })

  it('a line they took out of a list they then agreed to reaches the plan, and its correction, though their first words ask for it', async () => {
    const model = scripted({ plan: [listed(), listed()] })
    const s = await setUp(model)
    const conversation = made(s)
    const gone = { ...LIST[1]!, id: 'S3', text: 'See a leaderboard of the quickest.' }
    const version = (n: number, stories: object[], agreed: object) =>
      s.store.addMessage(conversation.id, 'we', {
        kind: 'stories',
        version: n,
        stories,
        changed: [],
        removed: [],
        cannot: [],
        ...agreed,
      })
    version(1, [...LIST, gone], {})
    s.store.addMessage(conversation.id, 'person', {
      kind: 'stories-answer',
      version: 1,
      edits: { changed: {}, removed: ['S3'], added: [] },
    })
    version(2, LIST, { agreed: true })
    await post(s, conversation.id, 'plan')
    await post(s, conversation.id, 'plan/correction', { correction: 'Shorter.' })
    expect(model.calls).toHaveLength(2)
    for (const { messages } of model.calls)
      expect(messages[1]!.content).toMatch(
        /What they took out\.[^\n]*:\n- See a leaderboard of the quickest\.\n\n/,
      )
  })

  it('the plan and the list too long to keep: refused by its own code at the agreement, and nothing committed or cut', async () => {
    const s = await setUp()
    const conversation = agreedList(s)
    const stories = [{ ...LIST[0]!, text: 'x'.repeat(63_000) }]
    s.store.savePlan(conversation.id, {
      ...PLAN,
      onlyYouKnow: [],
      changed: [],
      youSee: 'y'.repeat(70_000),
      stories,
      storyMarks: { changed: [], removed: [] },
    })
    s.store.setState(conversation.id, 'plan-ready')
    const answer = await post(s, conversation.id, 'plan/agree', {
      version: 1,
      answers: {},
    })
    expect(answer.refusal).toMatchObject({ code: 'PLAN_TOO_LONG' })
    expect(s.named('committed')).toEqual([])
    expect(s.store.getConversation(conversation.id, ALICE.id)?.state).toBe('plan-ready')
  })

  it('a list they never agreed to is not one: the plan is written as before, and its file is not made', async () => {
    const s = await setUp()
    const conversation = agreedList(s, false)
    const ready = await post(s, conversation.id, 'plan')
    expect(ready.state?.plan?.plan.onlyYouKnow).toEqual(PLAN.onlyYouKnow)
    await post(s, conversation.id, 'plan/agree', { version: 1, answers: {} })
    expect(s.named('committed')[0]![0]).toHaveLength(1)
  })
})

describe('the planner is told who it is for, and what we cannot do (better apps, Task 3)', () => {
  const sent = async (found: string[], edited: string[] | null) => {
    const model = scripted({ plan: [PLAN] })
    const s = await setUp(model)
    const conversation = made(s)
    s.store.addMessage(conversation.id, 'we', {
      kind: 'understood',
      round: 2,
      understood: {
        questions: [],
        restatement: 'A page where your students post.',
        audience: { scale: 'class', burst: 'synchronised', from: 'About 200 students' },
        cannot: found,
      },
    })
    if (edited !== null)
      s.store.addMessage(conversation.id, 'we', {
        kind: 'stories',
        version: 1,
        stories: [],
        changed: [],
        removed: [],
        cannot: edited,
        couldNot: [],
      })
    await post(s, conversation.id, 'plan')
    return model.calls[0]!.messages[1]!.content
  }

  it('both what the understanding found and what their edits added, each once', async () => {
    const user = await sent(
      ['send marks to Canvas'],
      ['send marks to Canvas', 'email students'],
    )
    expect(user).toContain('one course section')
    expect(user).toContain('"About 200 students"')
    expect(user).toContain('in any part:\n- send marks to Canvas\n- email students\n\n')
  })

  it('nothing we cannot do: no line', async () => {
    expect(await sent([], null)).not.toContain('we cannot do')
  })

  it('an intake with no reading of ours says neither', async () => {
    const model = scripted({ plan: [PLAN] })
    const s = await setUp(model)
    s.store.rememberPerson(ALICE)
    const { id } = s.store.createConversation(ALICE.id, WORDS)
    s.store.addMessage(id, 'we', { kind: 'project', project: PROJECT })
    s.store.setState(id, 'making', { projectId: PROJECT.id })
    s.tokens.put(id, TOKEN)
    await post(s, id, 'plan')
    expect(model.calls[0]!.messages[1]!.content).not.toMatch(/our guess|we cannot do/)
  })
})

describe('Review Focus 5: our server restarts while the plan is written', () => {
  it('the conversation is left planning, with no key; the page’s Carry on hands a token over again, and a new session writes the plan', async () => {
    const first = await setUp(never())
    const conversation = made(first)
    await first.app.inject({
      method: 'POST',
      url: `/api/conversations/${conversation.id}/plan`,
      headers: { cookie: AS_ALICE, origin: ORIGIN },
    })
    expect(first.named('start')).toHaveLength(1)
    await first.app.close()

    // The same database file, a new process: nothing in memory survives.
    const second = await setUp(scripted({ plan: [PLAN] }), {}, first.file)
    expect(second.store.getConversation(conversation.id, ALICE.id)?.state).toBe(
      'planning',
    )
    expect(second.hub.working(conversation.id)).toEqual([])
    const refused = await post(second, conversation.id, 'plan')
    expect(refused.body).toEqual({ error: { code: 'TOKEN_MISSING' } })

    const handed = await second.app.inject({
      method: 'POST',
      url: `/api/conversations/${conversation.id}/project`,
      headers: { cookie: AS_ALICE, origin: ORIGIN, 'content-type': 'application/json' },
      payload: JSON.stringify({ projectId: PROJECT.id, token: TOKEN }),
    })
    expect(handed.statusCode).toBe(204)
    const carried = await post(second, conversation.id, 'plan')
    expect(carried.state?.conversation.state).toBe('plan-ready')
    expect(second.named('start')).toHaveLength(1)
    expect(second.named('end')).toHaveLength(1)
  })
})

describe('what the plan is kept as', () => {
  it('a stored plan that no longer parses is no plan: agreeing to it is 409 PLAN_MISSING, never a crash', async () => {
    const s = await setUp()
    const conversation = made(s)
    s.store.savePlan(conversation.id, { nonsense: true })
    s.store.setState(conversation.id, 'plan-ready')
    const answer = await post(s, conversation.id, 'plan/agree', {
      version: 1,
      answers: {},
    })
    expect(answer.status).toBe(409)
    expect(answer.body).toEqual({ error: { code: 'PLAN_MISSING' } })
  })
})

describe('a change: "Here\'s what we\'d change", agreed, then committed (F4 Task 7)', () => {
  const ASKED = 'Also show a word count on each response.'
  const CHANGE = {
    ...PLAN,
    studentsSee: `${PLAN.studentsSee} Each response shows how many words it has.`,
    youSee: `${PLAN.youSee} Each response shows its word count.`,
    onlyYouKnow: [
      { id: 'count', ask: 'Should students see their count while they write?' },
    ],
    title: 'Word count',
    nothing: null,
  }
  const NARROWED = { ...CHANGE, studentsSee: PLAN.studentsSee }

  /** A change on the app, in `state`, its project and their words stored as Task 6 stores them. */
  function changing(s: Setup, state: 'planning' | 'plan-ready' | 'waiting' = 'planning') {
    s.store.rememberPerson(ALICE)
    const change = s.store.createChange(
      ALICE.id,
      PROJECT.id,
      'Also show a word count on each response',
      ASKED,
    )
    s.store.addMessage(change.id, 'we', { kind: 'project', project: PROJECT })
    s.store.addMessage(change.id, 'person', {
      kind: 'asked',
      change: 1,
      words: ASKED,
      fix: null,
    })
    s.tokens.put(change.id, TOKEN)
    return s.store.setState(change.id, state)
  }

  it('the slower model: a change’s plan says it too', async () => {
    const s = await heardSetUp([{ fallback: true, answer: CHANGE }])
    const { id } = changing(s)
    expect((await post(s, id, 'plan')).state?.plan).toMatchObject({ smaller: true })
  })

  describe('neither model can be reached: a plan waits, and carries on by itself (Rich, 2026-12-21)', () => {
    const DOWN = new ModelError('MODEL_UNREACHABLE', 401)
    /** Each call's answer in turn: an Error is thrown, with no headers when it has none to give. */
    function answering(answers: unknown[]) {
      const calls: string[] = []
      const model = (heard: Hearing): Model => ({
        async complete(agent, schema) {
          const next = answers[calls.length]
          calls.push(agent)
          const answer = await (typeof next === 'function'
            ? (next as () => Promise<unknown>)()
            : next)
          if (!(answer instanceof ModelError) || answer.fallback !== null)
            heard.onHeaders?.({ fallback: false })
          if (answer instanceof Error) throw answer
          return schema.parse(answer)
        },
      })
      return { calls, model }
    }
    const waitingOn = (
      model: (heard: Hearing) => Model,
      again: { againMs: number[]; awayMs: number },
      options: Parameters<typeof fakes>[0] = {},
    ) => setUp(never(), options, undefined, 'default-chat', model, undefined, again)
    /** A press whose answer may be a wait: the frames it brought, as they come. */
    function begin(s: Setup, id: string, route = 'plan', body: unknown = {}) {
      const frames: Progress[] = []
      s.hub.subscribe(id, (frame) => frames.push(frame))
      const response = s.app.inject({
        method: 'POST',
        url: `/api/conversations/${id}/${route}`,
        headers: { cookie: AS_ALICE, origin: ORIGIN, 'content-type': 'application/json' },
        payload: JSON.stringify(body),
      })
      return { frames, response }
    }
    const waits = (s: Setup, id: string) =>
      vi.waitFor(() => {
        expect(s.hub.busy(id)).toBe(false)
        expect(s.hub.doing(id)).toBe('waiting')
      }, 5_000)
    const stateOf = (s: Setup, id: string) => s.store.conversationById(id)?.state
    const written = (s: Setup, id: string) =>
      vi.waitFor(() => expect(stateOf(s, id)).toBe('plan-ready'))
    const problems = (s: Setup) =>
      JSON.parse(dumpAll(s.file)['problems']!) as { code: string; reference: string }[]
    const pause = () => new Promise((resolve) => setTimeout(resolve, 300))

    /** A gateway whose answer begins, headers and some words, and then breaks off, each time it is asked. */
    function breaking(how: 'ends' | 'errors') {
      let asked = 0
      const fetch = (async () => {
        asked++
        const words = { choices: [{ delta: { content: '{"partly":"' } }] }
        const error = how === 'errors' ? 'data: {"error":{"code":"500"}}\n\n' : ''
        return new Response(`data: ${JSON.stringify(words)}\n\n${error}`, {
          headers: { 'x-litellm-attempted-fallbacks': '0' },
        })
      }) as unknown as typeof globalThis.fetch
      return { fetch, asked: () => asked }
    }

    it.each(['ends', 'errors'] as const)(
      'an answer that began and broke off (its stream %s) is not a model we could not reach: today’s refusal, never a wait, and never asked and paid for again',
      async (how) => {
        const gateway = breaking(how)
        const s = await waitingOn(
          (heard) =>
            openAiCompatible({
              ...heard,
              baseUrl: 'http://127.0.0.1:9/v1',
              key: 'sk-test',
              model: 'default-chat-large',
              fetch: gateway.fetch,
            }),
          { againMs: [5], awayMs: 60_000 },
        )
        const { id } = made(s)
        const { frames } = begin(s, id)
        await vi.waitFor(() => expect(gateway.asked()).toBe(1))
        await pause()
        expect([gateway.asked(), s.named('start').length]).toEqual([1, 1])
        expect(frames.filter((f) => f.kind === 'refusal')).toEqual([
          expect.objectContaining({ code: 'MODEL_UNREACHABLE' }),
        ])
        expect(frames).toContainEqual({ kind: 'step', step: 'writing', state: 'halted' })
        expect([s.hub.working(id), stateOf(s, id)]).toEqual([[], 'planning'])
      },
    )

    it('at a try of ours, an answer that began and broke off ends the wait: today’s refusal, and no more tries', async () => {
      const broke = new ModelError(
        'MODEL_UNREACHABLE',
        null,
        RECEIVED,
        null,
        null,
        null,
        false,
      )
      const { calls, model } = answering([DOWN, broke, broke])
      const s = await waitingOn(model, { againMs: [5], awayMs: 60_000 })
      const { id } = made(s)
      const { frames } = begin(s, id)
      await vi.waitFor(() => expect(calls).toHaveLength(2))
      await pause()
      expect(calls).toHaveLength(2)
      expect(frames.filter((f) => f.kind === 'refusal')).toHaveLength(1)
      expect(s.hub.working(id)).toEqual([])
    })

    it('says it waits, to a page that opens meanwhile too; then writes the plan with no press, and no refusal', async () => {
      const { calls, model } = answering([DOWN, DOWN, DOWN, PLAN])
      const s = await waitingOn(model, { againMs: [200, 5], awayMs: 60_000 })
      const { id } = made(s)
      const { frames } = begin(s, id)
      await waits(s, id)
      const { reference } = problems(s)[0]!
      expect(s.hub.working(id)).toEqual([
        { kind: 'step', step: 'writing', state: 'waiting', reference },
      ])
      await written(s, id)
      expect(calls).toHaveLength(4)
      expect(frames.filter((f) => f.kind === 'refusal')).toEqual([])
      expect(problems(s).map((p) => p.code)).toEqual(['MODEL_UNREACHABLE'])
      // Nothing said of a try until a model answered it.
      expect(
        frames.flatMap((f) => (f.kind === 'step' ? [`${f.step} ${f.state}`] : [])),
      ).toEqual([
        'reading now',
        'reading done',
        'writing now',
        'writing waiting',
        'reading now',
        'reading done',
        'writing now',
        'writing done',
      ])
      expect(s.hub.working(id)).toEqual([])
      // Each try ends the session it began.
      expect(s.named('end')).toHaveLength(4)
    })

    it('a change waiting: on the model, on nobody, never the person; and its app is still held', async () => {
      const { model } = answering([DOWN])
      const s = await waitingOn(model, { againMs: [60_000], awayMs: 60_000 })
      const change = changing(s)
      begin(s, change.id)
      await waits(s, change.id)
      const now = s.store.conversationById(change.id)!
      expect(chipOf(now, undefined, s.hub.doing(change.id))).toBe('waiting')
      const behind = s.store.createChange(ALICE.id, PROJECT.id, 'Another', 'Another.')
      expect(lineOf(s.store, behind, s.hub.doing)).toMatchObject({
        place: 1,
        holder: { id: change.id, waitingForYou: false },
      })
      const listed = await s.app.inject({
        method: 'GET',
        url: `/api/apps/${PROJECT.id}/conversations`,
        headers: { cookie: AS_ALICE },
      })
      expect(listed.json()).toContainEqual(
        expect.objectContaining({ id: change.id, chip: 'waiting', waitsOn: 'model' }),
      )
    })

    it('Stop on a waiting change: set aside, its app freed, and nothing tried again', async () => {
      const { calls, model } = answering([DOWN, CHANGE])
      const s = await waitingOn(model, { againMs: [200], awayMs: 60_000 })
      const { id } = changing(s)
      begin(s, id)
      await waits(s, id)
      expect((await begin(s, id, 'stop').response).statusCode).toBe(202)
      expect(stateOf(s, id)).toBe('set-aside')
      expect(s.hub.working(id)).toEqual([])
      await pause()
      expect([calls.length, stateOf(s, id)]).toEqual([1, 'set-aside'])
    })

    it('asked again by hand while it waits: once, never by both', async () => {
      let finish!: (plan: unknown) => void
      const writing = new Promise<unknown>((resolve) => (finish = resolve))
      const { calls, model } = answering([DOWN, () => writing, PLAN])
      const s = await waitingOn(model, { againMs: [200], awayMs: 60_000 })
      const { id } = made(s)
      begin(s, id)
      await waits(s, id)
      expect((await begin(s, id).response).statusCode).toBe(202)
      await pause()
      expect(calls).toHaveLength(2)
      finish(PLAN)
      await written(s, id)
      await pause()
      expect([calls.length, s.store.latestPlan(id)?.version]).toEqual([2, 1])
    })

    it('asked again by hand begins a day of its own', async () => {
      const { calls, model } = answering([DOWN, DOWN])
      const s = await waitingOn(model, { againMs: [60_000], awayMs: 100 })
      const { id } = made(s)
      const { frames } = begin(s, id)
      await waits(s, id)
      await new Promise((resolve) => setTimeout(resolve, 150))
      begin(s, id)
      await vi.waitFor(() => expect(calls).toHaveLength(2))
      await waits(s, id)
      expect(frames.filter((f) => f.kind === 'refusal')).toEqual([])
    })

    it('after a day of trying: today’s refusal, and theirs to carry on', async () => {
      const { calls, model } = answering([DOWN, DOWN, DOWN])
      const s = await waitingOn(model, { againMs: [200], awayMs: 20 })
      const { id } = made(s)
      const { frames } = begin(s, id)
      await vi.waitFor(() =>
        expect(frames.find((f) => f.kind === 'refusal')).toMatchObject({
          code: 'MODEL_UNREACHABLE',
        }),
      )
      expect(s.hub.working(id)).toEqual([])
      await pause()
      expect(calls).toHaveLength(2)
    })

    it('the platform away, or silence, at a try: still waiting; a refusal that is theirs is said as ever', async () => {
      let budgets = 0
      const { calls, model } = answering([
        DOWN,
        new ModelError('MODEL_STALLED', null, null),
        new ModelError('MODEL_NOT_AVAILABLE', 400),
      ])
      const s = await waitingOn(
        model,
        { againMs: [5], awayMs: 60_000 },
        {
          budget: () => {
            if (++budgets === 2)
              return Promise.reject(new PlatformRefusal('PLATFORM_UNAVAILABLE', null))
            return Promise.resolve({ monthlyUsd: 10, remainingUsd: 9, resetsAt: null })
          },
        },
      )
      const { id } = made(s)
      const { frames } = begin(s, id)
      await vi.waitFor(() =>
        expect(frames.filter((f) => f.kind === 'refusal')).toHaveLength(1),
      )
      expect(frames.find((f) => f.kind === 'refusal')).toMatchObject({
        code: 'MODEL_NOT_AVAILABLE',
      })
      expect([budgets, calls.length]).toEqual([4, 3])
      expect(s.hub.working(id)).toEqual([])
    })

    it('our token gone by the next try: said, so the page hands another over; never a wait nobody ends', async () => {
      const { calls, model } = answering([DOWN, PLAN])
      const s = await waitingOn(model, { againMs: [200], awayMs: 60_000 })
      const { id } = made(s)
      const { frames } = begin(s, id)
      await waits(s, id)
      s.tokens.drop(id)
      await vi.waitFor(() =>
        expect(frames.find((f) => f.kind === 'refusal')).toMatchObject({
          code: 'TOKEN_MISSING',
        }),
      )
      expect([calls.length, s.hub.working(id)]).toEqual([1, []])
    })

    it('our server restarted: it says nothing of a wait, so the page’s Carry on is there', async () => {
      const { model } = answering([DOWN])
      const s = await waitingOn(model, { againMs: [60_000], awayMs: 60_000 })
      const { id } = made(s)
      begin(s, id)
      await waits(s, id)
      const after = await setUp(never(), {}, s.file)
      expect([after.hub.working(id), after.hub.doing(id)]).toEqual([[], false])
      expect(stateOf(after, id)).toBe('planning')
    })
  })

  async function planned(
    model = scripted({ change: [CHANGE] }),
    options: Parameters<typeof fakes>[0] = {},
  ) {
    const s = await setUp(model, options)
    const change = changing(s)
    const answer = await post(s, change.id, 'plan')
    return { s, change, answer, model }
  }

  it('a change’s planner is told whether students sign in, as last agreed on the app', async () => {
    const model = scripted({ change: [CHANGE] })
    const s = await setUp(model)
    const built = changing(s)
    s.store.savePlan(built.id, { ...PLAN, studentsSignIn: false, changed: [] })
    s.store.addMessage(built.id, 'person', {
      kind: 'agreed',
      version: 1,
      answers: {},
      commitSha: 'abc123',
      sent: true,
    })
    s.store.setState(built.id, 'built')
    const change = changing(s)
    await post(s, change.id, 'plan')
    expect(model.calls[0]!.messages[1]!.content).toContain(
      'as last agreed: "studentsSignIn" is false.',
    )
  })

  it('as last agreed by anybody: a colleague’s later yes counts', async () => {
    const model = scripted({ change: [CHANGE] })
    const s = await setUp(model)
    s.store.rememberPerson(ALICE)
    s.store.rememberPerson(BOB)
    for (const [person, studentsSignIn] of [
      [ALICE, true],
      [BOB, false],
    ] as const) {
      const theirs = s.store.createChange(person.id, PROJECT.id, 'Before', ASKED)
      s.store.savePlan(theirs.id, { ...PLAN, studentsSignIn, changed: [] })
      s.store.addMessage(theirs.id, 'person', {
        kind: 'agreed',
        version: 1,
        answers: {},
        commitSha: 'abc123',
        sent: [],
      })
      s.store.setState(theirs.id, 'built')
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    await post(s, changing(s).id, 'plan')
    expect(model.calls[0]!.messages[1]!.content).toContain(
      'as last agreed: "studentsSignIn" is false.',
    )
  })

  it('/plan writes the change on a session of its own, from docs/plan.md at the tree’s commit, and ends it: the changed parts marked, titled by the planner', async () => {
    const { s, change, answer, model } = await planned()
    expect(answer.status).toBe(202)
    expect(s.calls.map((c) => c[0])).toEqual([
      'budget',
      'start',
      'knowledgePack',
      'tree',
      'readPlan',
      'sandboxOutput',
      'readManifest',
      'end',
    ])
    expect(s.named('start')).toEqual([
      [TOKEN, PROJECT.id, 'Also show a word count on each response'],
    ])
    expect(s.named('readPlan')).toEqual([[TOKEN, PROJECT.id, 'a'.repeat(40)]])
    expect(s.named('end')).toEqual([[TOKEN, 'session-1']])
    expect(s.keys).toEqual([KEY])
    expect(answer.state).toMatchObject({
      conversation: { id: change.id, state: 'plan-ready', title: 'Word count' },
      plan: {
        version: 1,
        plan: {
          studentsSee: CHANGE.studentsSee,
          youSee: CHANGE.youSee,
          onlyYouKnow: CHANGE.onlyYouKnow,
          changed: ['studentsSee', 'youSee'],
        },
      },
      piece: { kind: 'change', change: 1, asked: [ASKED] },
    })
    // The planner read the agreement's parts, what was asked, and the settled question with its answer.
    const user = model.calls[0]!.messages[1]!.content
    expect(model.calls[0]!.agent).toBe('change')
    expect(user).toContain(PLAN.itKeeps)
    expect(user).toContain(ASKED)
    expect(user).toContain(`- ${PLAN.onlyYouKnow[0]!.ask} It closes at the deadline.`)
  })

  it('a change with nothing to do: the page is sent why, and a correction with something to do brings an ordinary plan', async () => {
    const why = 'Your app keeps health records, so there is no larger model for it.'
    const same = { ...PLAN, onlyYouKnow: [], title: 'A larger model', nothing: why }
    const s = await setUp(scripted({ change: [same, { ...same, nothing: null }] }))
    const { id } = changing(s)
    const said = (await post(s, id, 'plan')).state
    expect(said).toMatchObject({
      conversation: { state: 'plan-ready' },
      plan: { version: 1, plan: { changed: [], nothing: why } },
    })
    // Yes to it, from a page open since before there was such a plan: refused, and no work begun.
    const yes = await post(s, id, 'plan/agree', { version: 1, answers: {} })
    expect([yes.status, yes.body]).toEqual([409, { error: { code: 'NOTHING_TO_DO' } }])
    expect(yes.frames).toEqual([])
    expect(s.named('commitPlan')).toEqual([])
    expect(s.roundsStarted).toEqual([])
    expect(s.store.getConversation(id, ALICE.id)?.state).toBe('plan-ready')
    const correction = 'Then make the heading bigger.'
    const next = (await post(s, id, 'plan/correction', { correction })).state
    expect(next?.plan).toMatchObject({ version: 2, plan: { changed: [] } })
    expect(next?.plan?.plan).not.toHaveProperty('nothing')
  })

  describe('whether there is a larger model for the app, read from its own manifest.yaml', () => {
    const manifest = (level: string, ...models: string[]) =>
      `manifest: 1\nai:\n  models: [${models.join(', ')}]\ndata:\n  classification: ${level}\n`
    const told = async (manifestFile: () => Promise<string | null>) => {
      const model = scripted({ change: [CHANGE] })
      const s = await setUp(model, { manifestFile })
      const { id } = changing(s)
      const answer = await post(s, id, 'plan')
      expect(answer.state?.conversation.state).toBe('plan-ready')
      return { s, user: model.calls[0]!.messages[1]!.content }
    }

    it.each([
      ['at very-high', manifest('very-high', 'default-chat-onprem'), PRIVATE],
      ['with no level', 'manifest: 1\nai:\n  models: [ubc-luna]\n', PRIVATE],
      ['with no manifest.yaml', null, PRIVATE],
      ['at high, on the small one', manifest('high', 'ubc-luna'), THERE],
      ['at high, on the larger one', manifest('high', 'ubc-terra'), HAS_IT],
      ['with no AI', 'manifest: 1\ndata:\n  classification: low\n', NO_AI],
    ])('an app %s: its planner is told so', async (_, file, fact) => {
      const { s, user } = await told(() => Promise.resolve(file))
      expect(user).toContain(fact)
      for (const other of [PRIVATE, THERE, HAS_IT, NO_AI])
        if (other !== fact) expect(user).not.toContain(other)
      // At the commit the plan is written from.
      expect(s.named('readManifest')).toEqual([[TOKEN, PROJECT.id, 'a'.repeat(40)]])
    })

    it('a read that fails stops the step, as docs/plan.md’s does: never told as a fact about the app, and carried on by hand', async () => {
      const model = scripted({ change: [CHANGE] })
      let reads = 0
      const s = await setUp(model, {
        manifestFile: () =>
          ++reads === 1
            ? Promise.reject(new PlatformRefusal('PLATFORM_UNAVAILABLE', 503))
            : Promise.resolve(manifest('high', 'ubc-luna')),
      })
      const { id } = changing(s)
      const stopped = await post(s, id, 'plan')
      expect(stopped.refusal).toMatchObject({ code: 'PLATFORM_UNAVAILABLE' })
      expect(model.calls).toEqual([])
      expect(s.store.getConversation(id, ALICE.id)?.state).toBe('planning')
      expect(s.named('end')).toHaveLength(1)
      expect((await post(s, id, 'plan')).state?.conversation.state).toBe('plan-ready')
      expect(model.calls[0]!.messages[1]!.content).toContain(THERE)
    })
  })

  it("A1: a high app's change (its session without default-chat, as ask-my-notes's) is planned on the most capable model it lists", async () => {
    const { s, answer } = await planned(
      undefined,
      offering([
        'default-chat-onprem',
        'default-chat-onprem-reasoning',
        'ubc-qwen-27b',
        'default-chat-large',
      ]),
    )
    expect(answer.refusal).toBeUndefined()
    expect(answer.state?.conversation.state).toBe('plan-ready')
    expect(s.asked).toEqual(['default-chat-large'])
  })

  /**
   * A1, THE SECOND OF RICH'S ask-my-notes DEFECTS (2026-10-05): he asked for a change to a fault,
   * and the draft's output held the whole diagnosis, five times; the planner never saw it.
   */
  describe("what the draft printed last, given to a change's planner (A1)", () => {
    const COURSE_CODE = 'Error: COURSE_CODE is required and was not injected'

    it("its sandbox's last 50 lines are read with the conversation's token, and given to the planner", async () => {
      const { s, model } = await planned(undefined, {
        printed: () =>
          Promise.resolve({
            lines: ['proof app listening', COURSE_CODE],
            failure: null,
          }),
      })
      expect(s.named('sandboxOutput')).toEqual([[TOKEN, PROJECT.id, 50]])
      const user = model.calls[0]!.messages[1]!.content
      expect(user).toContain(`proof app listening\n${COURSE_CODE}`)
    })

    it('a read that fails is planned without it, and said with its code and request id: the output helps, and is never why a plan is refused', async () => {
      const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      cleanups.push(() => warned.mockRestore())
      const { s, answer, model } = await planned(undefined, {
        printed: () =>
          Promise.reject(new PlatformRefusal('FORBIDDEN', 403, 'req-a1-printed')),
      })
      expect(answer.refusal).toBeUndefined()
      expect(answer.state?.conversation.state).toBe('plan-ready')
      expect(s.named('sandboxOutput')).toHaveLength(1)
      expect(model.calls[0]!.messages[1]!.content).not.toMatch(/printed/i)
      // The review's I2: a refusal that lasted would otherwise bring A1's defect back unseen.
      expect(warned.mock.calls).toEqual([
        [
          'We planned a change without what its draft printed: FORBIDDEN (403), request req-a1-printed',
        ],
      ])
    })

    it('an error of ours at the read is planned without it too, and said with its stack', async () => {
      const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      cleanups.push(() => warned.mockRestore())
      const ours = new TypeError('lines is not iterable')
      const { answer } = await planned(undefined, { printed: () => Promise.reject(ours) })
      expect(answer.state?.conversation.state).toBe('plan-ready')
      expect(warned.mock.calls).toHaveLength(1)
      expect(warned.mock.calls[0]![1]).toBe(ours)
    })

    it('a correction reads it again: the draft may have printed more since', async () => {
      const model = scripted({ change: [CHANGE, NARROWED] })
      let read = 0
      const { s, change } = await planned(model, {
        printed: () => Promise.resolve({ lines: [`read ${++read}`], failure: null }),
      })
      await post(s, change.id, 'plan/correction', { correction: 'Only on my view.' })
      expect(s.named('sandboxOutput')).toHaveLength(2)
      expect(model.calls[1]!.messages[1]!.content).toContain('read 2')
    })

    it('a token refused at the read is TOKEN_REFUSED, and dropped, as at every other read', async () => {
      const { s, change, answer } = await planned(undefined, {
        printed: () => Promise.reject(new PlatformRefusal('UNAUTHENTICATED', 401)),
      })
      expect(answer.refusal).toMatchObject({ code: 'TOKEN_REFUSED' })
      expect(s.tokens.get(change.id)).toBeUndefined()
      expect(s.named('end')).toHaveLength(1)
    })

    it("a fix's planner is not given the draft's (the draft is not where it failed), nor the list, which a fix of ours never alters", async () => {
      // Nothing altered, and said to be nothing to do: a fix of ours is never that.
      const same = { ...PLAN, onlyYouKnow: [], title: 'It stopped', nothing: 'All well.' }
      const s = await setUp(scripted({ change: [same] }), {
        listFile: () => Promise.reject(new Error('never read for a fix')),
        printed: () => Promise.resolve({ lines: [COURSE_CODE], failure: null }),
      })
      s.store.rememberPerson(ALICE)
      const fix = s.store.createChange(ALICE.id, PROJECT.id, 'It stopped', 'It stopped.')
      s.store.addMessage(fix.id, 'we', { kind: 'project', project: PROJECT })
      s.store.addMessage(fix.id, 'person', {
        kind: 'asked',
        change: 1,
        words: 'It stopped.',
        fix: { incidentId: 'incident-1', environment: 'production' },
      })
      s.tokens.put(fix.id, TOKEN)
      s.store.setState(fix.id, 'planning')
      const answer = await post(s, fix.id, 'plan')
      expect(answer.state?.conversation.state).toBe('plan-ready')
      expect(s.named('sandboxOutput')).toEqual([])
      expect(s.named('readManifest')).toEqual([])
      expect(s.store.latestPlan(fix.id)?.plan).not.toHaveProperty('nothing')
    })
  })

  it('reaching the front of the line with its token, it is planned at once, with no press', async () => {
    const s = await setUp(scripted({ change: [CHANGE] }))
    s.store.rememberPerson(ALICE)
    const frames: Progress[] = []
    const response = await s.app.inject({
      method: 'POST',
      url: `/api/apps/${PROJECT.id}/conversations`,
      headers: { cookie: AS_ALICE, origin: ORIGIN, 'content-type': 'application/json' },
      payload: JSON.stringify({ words: ASKED, token: TOKEN }),
    })
    expect(response.statusCode).toBe(201)
    const id = (response.json() as { id: string }).id
    s.hub.subscribe(id, (frame) => frames.push(frame))
    const deadline = Date.now() + 2000
    while (s.store.getConversation(id, ALICE.id)?.state !== 'plan-ready') {
      if (Date.now() > deadline) throw new Error(JSON.stringify(frames))
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    expect(s.store.getConversation(id, ALICE.id)?.title).toBe('Word count')
    expect(s.named('end')).toHaveLength(1)
  })

  it("m167 (Rich, 2026-10-09: yes): [Take it out]'s change hands its planner the attribute's name, as asked with the change", async () => {
    const model = scripted({ change: [CHANGE] })
    const s = await setUp(model)
    s.store.rememberPerson(ALICE)
    const words =
      'Stop asking UBC for their CWL name, to match them with another UBC system: nothing in the app uses it.'
    const response = await s.app.inject({
      method: 'POST',
      url: `/api/apps/${PROJECT.id}/conversations`,
      headers: { cookie: AS_ALICE, origin: ORIGIN, 'content-type': 'application/json' },
      payload: JSON.stringify({ words, token: TOKEN, attribute: { name: 'uid' } }),
    })
    expect(response.statusCode).toBe(201)
    const id = (response.json() as { id: string }).id
    const deadline = Date.now() + 2000
    while (s.store.getConversation(id, ALICE.id)?.state !== 'plan-ready') {
      if (Date.now() > deadline) throw new Error('never planned')
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    const user = model.calls[0]!.messages[1]!.content
    expect(user).toContain(words)
    expect(user).toMatch(/never to be written[^\n]*: uid$/m)
  })

  it('/plan/correction rewrites it with the change so far and their sentence; the marks stay against the agreement', async () => {
    const model = scripted({ change: [CHANGE, NARROWED] })
    const { s, change } = await planned(model)
    const answer = await post(s, change.id, 'plan/correction', {
      correction: 'Only on my view.',
    })
    expect(answer.state).toMatchObject({
      conversation: { state: 'plan-ready' },
      plan: { version: 2, plan: { changed: ['youSee'] } },
    })
    const user = model.calls[1]!.messages[1]!.content
    expect(user).toContain('Only on my view.')
    expect(user).toContain(CHANGE.youSee)
    expect(user).toContain('titled "Word count"')
    expect(s.named('end')).toHaveLength(2)
  })

  it('a docs/plan.md edited by hand is given as it is written, and every part is marked', async () => {
    const { answer, model } = await planned(scripted({ change: [CHANGE] }), {
      planFile: () => Promise.resolve('# Our app\n\nWritten by hand.\n'),
    })
    expect(answer.state?.plan?.plan.changed).toEqual([
      'studentsSee',
      'youSee',
      'itKeeps',
      'whoGetsIn',
      'ai',
    ])
    expect(model.calls[0]!.messages[1]!.content).toContain('Written by hand.')
  })

  it('Yes commits docs/plan.md — the agreement as it now stands, the settled answers kept, the change’s added, and its Changes — before round n+1, which starts in the same run', async () => {
    const { s, change } = await planned()
    const answer = await post(s, change.id, 'plan/agree', {
      version: 1,
      answers: { count: 'Yes, as they type.' },
    })
    expect(answer.status).toBe(202)
    expect(answer.state?.conversation.state).toBe('agreed')
    // The commit, then the round: never the round first.
    const order = s.calls
      .map((c) => c[0])
      .filter((n) => ['commitPlan', 'roundStarted'].includes(n))
    expect(order).toEqual(['commitPlan', 'roundStarted'])
    expect(s.roundsStarted).toEqual([
      { conversationId: change.id, state: 'agreed', token: TOKEN },
    ])
    const [token, projectId, base, markdown, message] = s.named(
      'commitPlan',
    )[0] as string[]
    expect([token, projectId, base, message]).toEqual([
      TOKEN,
      PROJECT.id,
      'a'.repeat(40),
      'The change we agreed: Word count',
    ])
    const read = readPlanMarkdown(markdown!)
    expect(read).not.toBeNull()
    expect(read!.title).toBe(PROJECT.name)
    expect(read!.plan).toMatchObject({
      studentsSee: CHANGE.studentsSee,
      youSee: CHANGE.youSee,
      itKeeps: PLAN.itKeeps,
      onlyYouKnow: [
        { id: 'q1', ask: PLAN.onlyYouKnow[0]!.ask },
        { id: 'q2', ask: CHANGE.onlyYouKnow[0]!.ask },
      ],
    })
    expect(read!.answers).toEqual({
      q1: 'It closes at the deadline.',
      q2: 'Yes, as they type.',
    })
    expect(read!.changes).toEqual([
      { at: expect.stringMatching(/^\d{1,2} [A-Z][a-z]+ \d{4}$/), words: ASKED },
    ])
    expect(markdown).toContain('## Changes since we first agreed')
    const agreed = s.store
      .listMessages(change.id)
      .map((m) => m.body as { kind: string })
      .find((body) => body.kind === 'agreed')
    expect(agreed).toMatchObject({ version: 1, answers: { count: 'Yes, as they type.' } })
  })

  describe('on an app with a list they agreed to', () => {
    const LIST: Story[] = [
      ['S1', 'students', 'Post one response a week.'],
      ['S2', 'you', 'Read them all on one page.'],
    ].map(([id, about, text]) => ({
      id: id!,
      about: about as Story['about'],
      text: text!,
      from: text!,
      instead: null,
    }))
    const FILE = storiesMarkdown(PROJECT.name, LIST)
    const line = 'Read them all on one page, each with its word count.'
    const LISTED = {
      storyChanges: [{ id: 'S2', about: 'you', text: line }],
      ...CHANGE,
      onlyYouKnow: [],
    }
    const filesOf = (s: Setup) =>
      s.named('committed')[0]![0] as { path: string; content: string }[]

    it('the line it alters is on its plan, and Yes commits the plan and the list, every other line as it was', async () => {
      const { s, change, answer } = await planned(scripted({ change: [LISTED] }), {
        listFile: () => Promise.resolve(FILE),
      })
      expect(answer.state?.plan?.plan.storyMarks).toEqual({
        changed: ['S2'],
        removed: [],
      })
      await post(s, change.id, 'plan/agree', { version: 1, answers: {} })
      expect(filesOf(s).map((f) => f.path)).toEqual(['docs/plan.md', 'docs/stories.md'])
      expect(filesOf(s)[1]!.content).toBe(
        FILE.replace('Read them all on one page.', line),
      )
    })

    it('a list edited by hand is left untouched, and the planner is given none', async () => {
      const model = scripted({ change: [LISTED] })
      const { s, change } = await planned(model, {
        listFile: () => Promise.resolve(`${FILE}Ours now.\n`),
      })
      expect(model.calls[0]!.messages[1]!.content).not.toContain(LIST[0]!.text)
      await post(s, change.id, 'plan/agree', { version: 1, answers: {} })
      expect(filesOf(s).map((f) => f.path)).toEqual(['docs/plan.md'])
    })

    it('a list edited by hand since the change was planned is left untouched too', async () => {
      let file = FILE
      const { s, change } = await planned(scripted({ change: [LISTED] }), {
        listFile: () => Promise.resolve(file),
      })
      file = `${FILE}Ours now.\n`
      await post(s, change.id, 'plan/agree', { version: 1, answers: {} })
      expect(filesOf(s).map((f) => f.path)).toEqual(['docs/plan.md'])
    })

    it('a word changed by hand inside a line, since it was planned, is theirs: left as they made it', async () => {
      let file = FILE
      const { s, change } = await planned(scripted({ change: [LISTED] }), {
        listFile: () => Promise.resolve(file),
      })
      // It still reads back: only the file it was planned from says it changed.
      file = FILE.replace('Post one response', 'Post two responses')
      await post(s, change.id, 'plan/agree', { version: 1, answers: {} })
      expect(filesOf(s).map((f) => f.path)).toEqual(['docs/plan.md'])
    })

    it('an app with none commits its plan alone, and is never asked for one', async () => {
      const { s, change } = await planned()
      await post(s, change.id, 'plan/agree', { version: 1, answers: {} })
      expect(filesOf(s).map((f) => f.path)).toEqual(['docs/plan.md'])
      expect(s.named('readStories')).toEqual([])
    })

    it('Not now changes nothing', async () => {
      const { s, change } = await planned(scripted({ change: [LISTED] }), {
        listFile: () => Promise.resolve(FILE),
      })
      await s.app.inject({
        method: 'POST',
        url: `/api/conversations/${change.id}/stop`,
        headers: { cookie: AS_ALICE, origin: ORIGIN, 'content-type': 'application/json' },
        payload: '{}',
      })
      expect(s.store.getConversation(change.id, ALICE.id)?.state).toBe('set-aside')
      expect(s.named('committed')).toEqual([])
    })
  })

  it('a second change keeps the first change in the Changes, and every settled answer', async () => {
    const earlier = planMarkdown(
      PROJECT.name,
      {
        ...CHANGE,
        nothing: undefined,
        onlyYouKnow: [PLAN.onlyYouKnow[0]!, CHANGE.onlyYouKnow[0]!],
        changed: [],
      },
      { late: 'It closes at the deadline.', count: 'Yes.' },
      [{ at: '28 September 2026', words: ASKED }],
    )
    const second = {
      ...CHANGE,
      youSee: `${CHANGE.youSee} Sorted by length.`,
      onlyYouKnow: [],
      title: 'Sort by length',
      nothing: null,
    }
    const { s, change } = await planned(scripted({ change: [second] }), {
      planFile: () => Promise.resolve(earlier),
    })
    await post(s, change.id, 'plan/agree', { version: 1, answers: {} })
    const read = readPlanMarkdown(s.named('commitPlan')[0]![3] as string)!
    expect(read.changes.map((c) => c.words)).toEqual([ASKED, ASKED])
    expect(read.answers).toEqual({ q1: 'It closes at the deadline.', q2: 'Yes.' })
    expect(read.plan.onlyYouKnow).toHaveLength(2)
  })

  it('agreeing to a plan the window no longer shows is 409 PLAN_CHANGED, and without the token 409 TOKEN_MISSING: nothing committed', async () => {
    const { s, change } = await planned()
    expect(
      (await post(s, change.id, 'plan/agree', { version: 2, answers: {} })).body,
    ).toEqual({
      error: { code: 'PLAN_CHANGED' },
    })
    s.tokens.drop(change.id)
    expect(
      (await post(s, change.id, 'plan/agree', { version: 1, answers: {} })).body,
    ).toEqual({
      error: { code: 'TOKEN_MISSING' },
    })
    expect(s.named('commitPlan')).toEqual([])
  })

  it('Not now: set aside, nothing committed, and the app freed: the next waiting change is planned by itself', async () => {
    const { s, change } = await planned(scripted({ change: [CHANGE, NARROWED] }))
    const next = changing(s, 'waiting')
    const answer = await s.app.inject({
      method: 'POST',
      url: `/api/conversations/${change.id}/stop`,
      headers: { cookie: AS_ALICE, origin: ORIGIN, 'content-type': 'application/json' },
      payload: '{}',
    })
    expect(answer.statusCode).toBe(202)
    expect(s.store.getConversation(change.id, ALICE.id)?.state).toBe('set-aside')
    expect(s.named('commitPlan')).toEqual([])
    const deadline = Date.now() + 2000
    while (s.store.getConversation(next.id, ALICE.id)?.state !== 'plan-ready') {
      if (Date.now() > deadline) throw new Error('the next change was never planned')
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
  })

  it('Not now while the planner writes: set aside at once; what it writes is dropped, and its session ended', async () => {
    let answer!: (value: unknown) => void
    const held: Model = {
      complete: (_agent, schema) =>
        new Promise(
          (resolve) => (answer = (value) => resolve(schema.parse(value))),
        ) as never,
    }
    const s = await setUp(held)
    const change = changing(s)
    await s.app.inject({
      method: 'POST',
      url: `/api/conversations/${change.id}/plan`,
      headers: { cookie: AS_ALICE, origin: ORIGIN },
    })
    const deadline = Date.now() + 2000
    while (answer === undefined) {
      if (Date.now() > deadline) throw new Error('the planner was never asked')
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    await s.app.inject({
      method: 'POST',
      url: `/api/conversations/${change.id}/stop`,
      headers: { cookie: AS_ALICE, origin: ORIGIN, 'content-type': 'application/json' },
      payload: '{}',
    })
    expect(s.store.getConversation(change.id, ALICE.id)?.state).toBe('set-aside')
    answer(CHANGE)
    while (s.named('end').length === 0) {
      if (Date.now() > deadline) throw new Error('the session was never ended')
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(s.store.getConversation(change.id, ALICE.id)?.state).toBe('set-aside')
    expect(s.store.latestPlan(change.id)).toBeUndefined()
  })

  it('a restart while it was planned: planning, with no work; /plan carries it on', async () => {
    const s = await setUp(scripted({ change: [CHANGE] }))
    const change = changing(s)
    expect(s.hub.busy(change.id)).toBe(false)
    const answer = await post(s, change.id, 'plan')
    expect(answer.state?.conversation.state).toBe('plan-ready')
  })

  it('Decision 1: after a change is planned and agreed, no table holds the token or the key', async () => {
    const { s, change } = await planned()
    await post(s, change.id, 'plan/agree', { version: 1, answers: {} })
    const dumped = JSON.stringify(dumpAll(s.file))
    expect(dumped).not.toContain(TOKEN)
    expect(dumped).not.toContain(KEY)
  })

  it("the first plan's agreement is F2's: its message is the platform's default, and no plan is read", async () => {
    const s = await setUp(scripted({ plan: [PLAN] }))
    const conversation = made(s)
    await post(s, conversation.id, 'plan')
    await post(s, conversation.id, 'plan/agree', { version: 1, answers: {} })
    expect(s.named('readPlan')).toEqual([])
    expect(s.named('commitPlan')[0]?.[4]).toBeUndefined()
  })
})

describe('a piece an app has only if it needs it (better apps, Task 7)', () => {
  type Options = Parameters<typeof fakes>[0]
  type Files = { path: string; content: string }[]
  const NEEDS = { ...PLAN, pieces: ['live'] }
  const committed = (s: Setup) => s.named('committed').map(([files]) => files as Files)
  const paths = (s: Setup) => committed(s).map((files) => files.map(({ path }) => path))
  const LIVE_DEPENDENCIES = { ...PLAIN.dependencies, 'ubc-manifest-live': '0.1.0' }

  function warnings() {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    cleanups.push(() => warned.mockRestore())
    return warned.mock.calls
  }

  /** A first plan written, then agreed. */
  async function first(answer: unknown, options: Options) {
    const model = scripted({ plan: [answer] })
    const s = await setUp(model, options)
    const { id } = made(s)
    const written = await post(s, id, 'plan')
    const agreed = await post(s, id, 'plan/agree', { version: 1, answers: {} })
    return { s, id, model, written, agreed }
  }

  /** The same, of a change to an app that exists. */
  async function change(answer: unknown, options: Options) {
    const model = scripted({ change: [answer] })
    const s = await setUp(model, options)
    s.store.rememberPerson(ALICE)
    const words = 'Show new posts to everybody at once.'
    const { id } = s.store.createChange(ALICE.id, PROJECT.id, words, words)
    s.store.addMessage(id, 'we', { kind: 'project', project: PROJECT })
    s.store.addMessage(id, 'person', { kind: 'asked', change: 1, words, fix: null })
    s.tokens.put(id, TOKEN)
    s.store.setState(id, 'planning')
    const written = await post(s, id, 'plan')
    const agreed = await post(s, id, 'plan/agree', { version: 1, answers: {} })
    return { s, id, model, written, agreed }
  }
  const CHANGED = {
    ...NEEDS,
    youSee: `${PLAN.youSee} New ones appear by themselves.`,
    onlyYouKnow: [],
    title: 'New posts at once',
    nothing: null,
  }

  it('a plan that needs it: the plan and both package files in one commit, then the round', async () => {
    const { s, agreed } = await first(NEEDS, { optional: [LIVE] })
    expect(agreed.state?.conversation.state).toBe('agreed')
    expect(paths(s)).toEqual([['docs/plan.md', 'package.json', 'package-lock.json']])
    const [plan, packageJson, lockfile] = committed(s)[0]!
    expect(plan!.content).not.toMatch(/pieces|ubc-manifest-live/)
    expect(packageJson!.content).toBe(LIVE.packageJson)
    expect(lockfile!.content).toBe(LIVE.lockfile)
    expect(s.calls.map(([name]) => name).slice(-2)).toEqual(['committed', 'roundStarted'])
  })

  it('the list they agreed to goes in the same commit too', async () => {
    const model = scripted({ plan: [{ ...NEEDS, storyChanges: [] }] })
    const s = await setUp(model, { optional: [LIVE] })
    const { id } = made(s)
    s.store.savePlan(id, {
      ...NEEDS,
      changed: [],
      stories: [
        {
          id: 'S1',
          about: 'students',
          text: 'A student posts.',
          from: null,
          instead: null,
        },
      ],
    })
    s.store.setState(id, 'plan-ready')
    const agreed = await post(s, id, 'plan/agree', { version: 1, answers: {} })
    expect(agreed.refusal).toBeUndefined()
    expect(paths(s)).toEqual([
      ['docs/plan.md', 'docs/stories.md', 'package.json', 'package-lock.json'],
    ])
  })

  it.each([
    ['that names none', { ...PLAN, pieces: [] }],
    ['that names one we never offered', { ...PLAN, pieces: ['maps'] }],
  ])(
    'a plan %s: docs/plan.md alone, and the app has no trace of a piece',
    async (_, answer) => {
      const { s, agreed } = await first(answer, { optional: [LIVE] })
      expect(agreed.state?.conversation.state).toBe('agreed')
      expect(paths(s)).toEqual([['docs/plan.md']])
      expect(JSON.stringify(committed(s))).not.toMatch(/live/i)
    },
  )

  it('a blueprint with none: nothing more is read, and nothing of pieces is said', async () => {
    const { s, model } = await first(PLAN, {})
    expect(s.named('readPackage')).toEqual([])
    expect(s.named('knowledgePack')).toHaveLength(1)
    expect(model.calls[0]!.messages[1]!.content).not.toMatch(/pieces/i)
    expect(paths(s)).toEqual([['docs/plan.md']])
  })

  it('the planner reads its name and what it is for alone: never its guide, its package.json or its lockfile; the page none of it', async () => {
    const { s, id, model, written, agreed } = await first(NEEDS, { optional: [LIVE] })
    const sent = JSON.stringify(model.calls)
    expect(sent).toContain(`- live: ${LIVE.description}`)
    for (const never of [LOCK_MARK, 'ubc-manifest-live', GUIDE.split('\n')[0]!])
      expect(sent).not.toContain(never)
    // Kept for our server, and never in a frame, nor to a page that opens later.
    expect(s.store.latestPlan(id)?.plan).toMatchObject({ pieces: ['live'] })
    const opened = stateFrame(s.store, s.store.conversationById(id)!, s.hub.busy)
    expect(written.state?.plan?.plan.studentsSee).toBe(PLAN.studentsSee)
    for (const frames of [written.frames, agreed.frames, opened])
      expect(JSON.stringify(frames)).not.toMatch(/"pieces"|ubc-manifest|THE-LOCKFILES/)
    expect(JSON.stringify(dumpAll(s.file))).not.toContain(LOCK_MARK)
  })

  it('a first plan is written from the guides of the installed pieces, and asks nothing of the app for them (Task 8)', async () => {
    // The components' second guide is for whoever builds: the planner is shown the first alone.
    const { s, model } = await first(PLAN, { installed: [SIGNIN, ...COMPONENTS] })
    expect(model.calls[0]!.messages[1]!.content).toContain(
      `How it is built.\n\n## pieces/signin/SKILL.md\n\n${SIGNIN.guide}\n\n## ${COMPONENTS[0]!.path}\n\n${COMPONENTS[0]!.guide}`,
    )
    expect(JSON.stringify(model.calls)).not.toContain('Guide to the elements')
    expect(s.named('readPackage')).toEqual([])
  })

  it.each([
    ['one that has it', packageWith('ubc-manifest-signin'), true],
    ['one made before it', PLAIN, false],
  ])(
    'a change to %s: its plan has the guide only when the app has the piece (Task 8)',
    async (_, packageJson, has) => {
      const { s, model } = await change(CHANGED, {
        installed: [SIGNIN],
        optional: [LIVE],
        packageFile: () => JSON.stringify(packageJson),
      })
      const sent = JSON.stringify(model.calls)
      expect(sent.includes('## pieces/signin/SKILL.md')).toBe(has)
      expect(/requireStaff|ubc-manifest/.test(sent)).toBe(has)
      expect(sent).not.toContain('Publish a change once it is saved')
      // Only where there are owners to take off.
      expect(sent.includes('take an owner off this app yet')).toBe(has)
      // Read once for the plan, and once for the yes.
      expect(s.named('readPackage').length).toBeLessThanOrEqual(2)
    },
  )

  it('an older app is given it by a change, in the change’s own commit, with everything else in its package.json kept', async () => {
    const own = {
      ...PLAIN,
      name: 'seminar-board',
      imports: { '#lib/*': './lib/*' },
      scripts: { start: 'node server.js' },
    }
    const { s, agreed } = await change(CHANGED, {
      optional: [LIVE],
      packageFile: () => JSON.stringify(own),
    })
    expect(agreed.state?.conversation.state).toBe('agreed')
    expect(paths(s)).toEqual([['docs/plan.md', 'package.json', 'package-lock.json']])
    expect(s.named('commitPlan')[0]![4]).toBe('The change we agreed: New posts at once')
    const [, packageJson, lockfile] = committed(s)[0]!
    expect(packageJson!.content).toBe(
      `${JSON.stringify({ ...own, dependencies: LIVE_DEPENDENCIES }, null, 2)}\n`,
    )
    expect(lockfile!.content).toBe(LIVE.lockfile)
  })

  it('an app that has it already: not offered again, and naming it does nothing', async () => {
    const { s, model } = await change(CHANGED, {
      optional: [LIVE],
      packageFile: () => LIVE.packageJson,
    })
    expect(model.calls[0]!.messages[1]!.content).not.toMatch(/pieces/i)
    expect(paths(s)).toEqual([['docs/plan.md']])
  })

  it('given it between the plan and the yes: the yes commits no package file, and says nothing', async () => {
    const warned = warnings()
    const { s } = await change(CHANGED, {
      optional: [LIVE],
      packageFile: (n) => (n === 1 ? JSON.stringify(PLAIN) : LIVE.packageJson),
    })
    expect(paths(s)).toEqual([['docs/plan.md']])
    expect(warned).toEqual([])
  })

  it('an app whose package.json is neither we know (its overrides differ): planned as where there is no piece, word for word, and our log says so', async () => {
    const warned = warnings()
    const other = JSON.stringify({ ...PLAIN, overrides: { express: '5.0.0' } })
    const { s, model, agreed } = await change(CHANGED, {
      optional: [LIVE],
      packageFile: () => other,
    })
    const none = await change(CHANGED, { packageFile: () => other })
    expect(model.calls[0]!.messages).toEqual(none.model.calls[0]!.messages)
    expect(agreed.state?.conversation.state).toBe('agreed')
    expect(paths(s)).toEqual([['docs/plan.md']])
    expect(warned).toEqual([
      ['We planned without a piece this app cannot be given: live'],
    ])
  })

  it('its package.json changed by hand between the plan and the yes: never written over, and our log says so by the piece’s name', async () => {
    const warned = warnings()
    const { s } = await change(CHANGED, {
      optional: [LIVE],
      packageFile: (n) => (n === 1 ? JSON.stringify(PLAIN) : '{}'),
    })
    expect(paths(s)).toEqual([['docs/plan.md']])
    expect(warned).toEqual([
      ['An agreed plan names a piece its app can no longer be given: live'],
    ])
  })

  it('two at once: neither is offered, since only one package.json could win, and our log says so', async () => {
    const warned = warnings()
    const { s, model } = await first(NEEDS, {
      optional: [LIVE, { ...LIVE, name: 'maps' }],
    })
    expect(model.calls[0]!.messages[1]!.content).not.toMatch(/pieces/i)
    expect(paths(s)).toEqual([['docs/plan.md']])
    expect(warned).toEqual([
      ['We offer one optional piece at a time, and there are 2, so none: live, maps'],
    ])
  })
})

describe('a plan for whoever will build it', () => {
  const FOR_PI: Partial<Config> = {
    builderChoice: { everybody: 'ours', people: { [ALICE.email]: 'pi' } },
  }
  /** On an app that may use pi's model, unless a test says otherwise. */
  const setUpFor = (
    model: Model,
    building: Partial<Config>,
    options: Parameters<typeof fakes>[0] = offering(['default-chat', CAPABLE_MODEL]),
    again?: { againMs: number[]; awayMs: number },
  ) => setUp(model, options, undefined, undefined, undefined, undefined, again, building)
  const SHORT = { ...PLAN, detail: undefined }
  const CHANGE = {
    ...SHORT,
    youSee: `${PLAN.youSee} Each response shows its word count.`,
    onlyYouKnow: [],
    title: 'Word count',
    nothing: null,
  }
  const committed = (s: Setup) => s.named('commitPlan')[0]![3] as string

  /** A change of hers on the app, whose docs/plan.md is `AGREED_FILE`, a detail in it. */
  function changing(s: Setup) {
    s.store.rememberPerson(ALICE)
    const change = s.store.createChange(
      ALICE.id,
      PROJECT.id,
      'Word count',
      'Count words.',
    )
    s.store.addMessage(change.id, 'we', { kind: 'project', project: PROJECT })
    s.store.addMessage(change.id, 'person', {
      kind: 'asked',
      change: 1,
      words: 'Count words.',
      fix: null,
    })
    s.tokens.put(change.id, TOKEN)
    return s.store.setState(change.id, 'planning')
  }

  describe('a change to an app whose files another driver keeps (SOURCE_PROVIDER_MISMATCH)', () => {
    const MISMATCH = () => new PlatformRefusal('SOURCE_PROVIDER_MISMATCH', 409)

    it('is refused at once, with its session ended and nothing asked of a model: never a wait', async () => {
      const { model, fields } = shaped({ change: [CHANGE] })
      const s = await setUpFor(
        model,
        FOR_PI,
        {
          treeRead: () => {
            throw MISMATCH()
          },
        },
        { againMs: [5], awayMs: 60_000 },
      )
      const { id } = changing(s)
      const { refusal } = await post(s, id, 'plan')
      expect(refusal).toMatchObject({ code: 'SOURCE_PROVIDER_MISMATCH' })
      await new Promise((resolve) => setTimeout(resolve, 40))
      expect(s.named('tree')).toHaveLength(1)
      expect(s.named('end')).toHaveLength(1)
      expect([fields, s.hub.working(id), s.hub.doing(id)]).toEqual([[], [], false])
    })

    it('ends a wait for our models too, at the try that meets it', async () => {
      const down: Model = {
        complete: () => Promise.reject(new ModelError('MODEL_UNREACHABLE', 401)),
      }
      const s = await setUpFor(
        down,
        FOR_PI,
        {
          treeRead: (n) => {
            if (n > 1) throw MISMATCH()
          },
        },
        { againMs: [5], awayMs: 60_000 },
      )
      const { id } = changing(s)
      const frames: Progress[] = []
      s.hub.subscribe(id, (frame) => void frames.push(frame))
      await post(s, id, 'plan')
      await vi.waitFor(() =>
        expect(frames.filter((f) => f.kind === 'refusal')).toMatchObject([
          { code: 'SOURCE_PROVIDER_MISMATCH' },
        ]),
      )
      expect([s.named('tree').length, s.hub.working(id)]).toEqual([2, []])
    })
  })

  it('writes no detail when pi will build, and docs/plan.md has no In detail', async () => {
    // One is answered all the same: it is not kept.
    const { model, fields, prompt } = shaped({ plan: [PLAN] })
    const s = await setUpFor(model, FOR_PI)
    const { id } = made(s)
    expect((await post(s, id, 'plan')).state?.conversation.state).toBe('plan-ready')
    expect(fields[0]).toContain('studentsSee')
    expect(fields[0]).not.toContain('detail')
    expect(prompt()).not.toContain('detail')
    expect(s.store.latestPlan(id)?.plan).not.toHaveProperty('detail')
    await post(s, id, 'plan/agree', { version: 1, answers: {} })
    expect(committed(s)).toContain(PLAN.studentsSee)
    expect(committed(s)).not.toContain('In detail')
  })

  it('drops the detail there was from docs/plan.md, when pi will build a change', async () => {
    expect(AGREED_FILE).toContain('## In detail')
    const { model, fields, prompt } = shaped({ change: [CHANGE] })
    const s = await setUpFor(model, FOR_PI)
    const { id } = changing(s)
    expect((await post(s, id, 'plan')).state?.conversation.state).toBe('plan-ready')
    expect(fields[0]).not.toContain('detail')
    expect(prompt()).not.toContain(PLAN.detail.split('\n')[0])
    // Nothing tells the builder to read a detail that is gone.
    expect(s.store.latestPlan(id)?.plan).not.toHaveProperty('detailChanged')
    await post(s, id, 'plan/agree', { version: 1, answers: {} })
    expect(committed(s)).toContain(CHANGE.youSee)
    expect(committed(s)).toContain('It closes at the deadline.')
    expect(committed(s)).not.toContain('In detail')
  })

  it('writes it for pi under MANIFEST_APP_PI_DETAIL', async () => {
    const { piDetail } = readConfig({ MANIFEST_APP_PI_DETAIL: '1' })
    const { model, fields } = shaped({ plan: [PLAN] })
    const s = await setUpFor(model, { ...FOR_PI, piDetail: piDetail! })
    const { id } = made(s)
    await post(s, id, 'plan')
    expect(fields[0]).toContain('detail')
    await post(s, id, 'plan/agree', { version: 1, answers: {} })
    expect(committed(s)).toContain(`## In detail\n\n${PLAN.detail}`)
  })

  it('writes it when the app may not use pi’s model, since ours will then build it', async () => {
    const { model, fields } = shaped({ plan: [PLAN] })
    const s = await setUpFor(model, FOR_PI, offering(['default-chat', 'default-embed']))
    const { id } = made(s)
    await post(s, id, 'plan')
    expect(fields[0]).toContain('detail')
    await post(s, id, 'plan/agree', { version: 1, answers: {} })
    expect(committed(s)).toContain(`## In detail\n\n${PLAN.detail}`)
  })

  it('writes it for everybody whose builder is ours', async () => {
    const { model, fields } = shaped({ plan: [PLAN] })
    const s = await setUpFor(model, {
      builderChoice: { everybody: 'ours', people: { 'other@example.ca': 'pi' } },
    })
    await post(s, made(s).id, 'plan')
    expect(fields[0]).toContain('detail')
  })
})
