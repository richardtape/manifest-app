import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, expect, vi } from 'vitest'
import { buildServer } from '../app.js'
import type { Rounds } from '../build/rounds.js'
import { held } from '../build/testing/fixtures.js'
import { pretendRooms } from '../build/testing/rooms.js'
import { OURS_FOR_EVERYBODY } from '../builders/choice.js'
import type { Config } from '../config.js'
import type { DrawEvents, Drawer, DrawOrders } from '../draw/drawer.js'
import { designOf, IDEAS } from '../draw/drawings.testing.js'
import { idleKeeper } from '../keeping/keeper.js'
import type { Hearing, Model } from '../model/client.js'
import { scripted } from '../model/scripted.js'
import type { AgentSessions } from '../platform/agent-sessions.js'
import type { Authoring } from '../platform/authoring.js'
import { createConversationTokens, type Projects } from '../platform/project.js'
import { openStore } from '../store/db.js'
import type { Drawing } from '../store/drawings.js'
import { execOn, scratchDir } from '../store/testing.js'
import { createHub, publishState } from './events.js'
import type { Progress } from './progress.js'
import { ALICE, AS_ALICE, BOB, fakeControlPlane } from './testing.js'

/**
 * FOR TESTS ONLY: our whole server over recording fakes of the platform, with one app of Alice's and its mock-ups, drawn by a
 * script of the test's. Whatever imports this has its control plane, and its servers are closed after each test.
 */
export const ORIGIN = 'https://app.manifest.internal'
const GATEWAY = 'http://127.0.0.1:7106/v1'
export const PROJECT = {
  id: '22222222-2222-4222-8222-222222222222',
  ...{ name: 'Gear', slug: 'gear', blueprint: 'node-ts-mongo@1' },
}
export const PLAN = {
  ...{ studentsSee: 'The gear.', youSee: 'Who has it.', itKeeps: 'Loans.' },
  ...{ whoGetsIn: 'Anyone with a CWL.', studentsSignIn: true, ai: 'None.' },
  ...{ assumed: [], detail: '### One\n\nA page.' },
  onlyYouKnow: [
    { id: 'late', ask: 'May a loan be late?' },
    { id: 'desk', ask: 'Who is at the desk?' },
  ],
}

let platform: Awaited<ReturnType<typeof fakeControlPlane>>
beforeAll(async () => {
  platform = await fakeControlPlane()
})
afterAll(() => platform.close())
const cleanups: (() => unknown)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

export type Script = (on: DrawEvents, n: number, orders: DrawOrders) => unknown
export const stopped = async (on: DrawEvents) => {
  while (!on.stopped()) await new Promise((next) => setTimeout(next, 1))
  return 'stopped' as const
}
/** Draws these, and then goes on until it is stopped. */
export const some =
  (...ids: string[]): Script =>
  (on) => {
    on.ideas(IDEAS)
    for (const id of ids) on.drawn(designOf(id))
    return stopped(on)
  }
export const all: Script = (on) => {
  on.ideas(IDEAS)
  for (const id of ['one', 'two', 'three']) on.drawn(designOf(id))
}

export function setUp({
  builder = 'pi',
  mode = 'edge',
  script = all,
  file,
  commit,
  landed,
  starts,
  read,
  session,
  app: files = new Map(),
  answers = {},
  model,
  hearing,
  again,
  budget,
}: {
  builder?: string
  mode?: Config['mode']
  script?: Script
  /** Of the server before, for one after a restart. */
  file?: string
  /** As the plan is to be saved in the app, and once it is, before we hear of it: each may throw. */
  commit?: () => void
  landed?: () => void
  /** As a session for the plan or a change begins, and none of a drawing's. It is waited for, and may throw. */
  session?: () => unknown
  /** As the app is read, just before that: after the drawing is over. It is waited for. */
  read?: () => unknown
  /** As the round is asked to begin. */
  starts?: () => void
  /** What we have saved in the app: that of the server before, for one after a restart. */
  app?: Map<string, string>
  /** What the models answer, by agent: a plan three times over, where it is not said. */
  answers?: Record<string, unknown[]>
  /** In the place of that. */
  model?: Model
  /** The same, and heard, as the gateway's is: its headers, and then its answer. */
  hearing?: (heard: Hearing) => Model
  again?: { againMs: number[]; awayMs: number }
  budget?: () => Awaited<ReturnType<AgentSessions['budget']>>
} = {}) {
  const { dir, remove } = scratchDir()
  const its = file ?? join(dir, 'app.sqlite')
  const store = openStore(its)
  const hub = createHub()
  const calls: string[] = []
  const commits: string[] = []
  let started = 0
  const sessions: AgentSessions = {
    budget: async () =>
      budget?.() ?? { monthlyUsd: 50, remainingUsd: 40, resetsAt: null },
    async start(_token, _project, _name, asked) {
      if (asked === undefined) await session?.()
      return {
        ...{ sessionId: `session-${(started += 1)}`, key: 'sk-test', baseUrl: GATEWAY },
        models: ['default-chat-large', 'default-chat'],
        ...{ expiresAt: '', capUsd: asked?.capUsd ?? 2 },
      }
    },
    // Those of the server before, too.
    list: async () =>
      Array.from({ length: 12 }, (_, n) => n + 1).map((n) => ({
        ...{ id: `session-${n}`, endReason: null, models: [], spentUsd: 0.1 },
      })),
    end: async () => undefined,
  }
  const projects: Projects = {
    read: async () => PROJECT,
    launched: async () => false,
    knowledgePack: async () => ({ text: '## AGENTS.md', optional: [], installed: [] }),
  }
  const authoring = {
    async tree() {
      await read?.()
      return { commitSha: 'a'.repeat(40), paths: [...files.keys()] }
    },
    readPlan: async () => files.get('docs/plan.md') ?? null,
    readStories: async () => files.get('docs/stories.md') ?? null,
    readPackage: async () => '{"dependencies":{"ubc-web-components":"0.5.6"}}',
    async commitPlan(_token, _project, _base, its) {
      calls.push('commit')
      commit?.()
      commits.push(its[0]!.content)
      for (const { path, content } of its) files.set(path, content)
      landed?.()
      return { commitSha: 'b'.repeat(40), sent: [] }
    },
  } as Partial<Authoring> as Authoring
  const rooms = pretendRooms()
  const remove1 = rooms.rooms.remove
  /** A room goes when the test lets it. */
  const goes = held<void>()
  const isHeld = { now: false }
  rooms.rooms.remove = async (...given) => {
    if (isHeld.now) await goes.promise
    await remove1(...given)
    calls.push('its room has gone')
  }
  const draws: DrawOrders[] = []
  const drawer: Drawer = {
    async draw(orders, on) {
      draws.push(orders)
      await orders.rooms.open({ image: 'agent', agentModel: 'm', level: null })
      return ((await script(on, draws.length, orders)) as 'stopped' | undefined) ?? 'done'
    },
  }
  const rounds = {
    start({ state }) {
      calls.push(`round: ${state}`)
      starts?.()
    },
    ...{ stop: () => undefined, interruptedOnBoot: () => undefined },
    ...{ setAside: () => undefined },
  } as Partial<Rounds> as Rounds
  const tokens = createConversationTokens()
  const asked = scripted({ plan: [PLAN, PLAN, PLAN], ...answers })
  const app = buildServer(
    {
      ...{ mode, port: 7105, origin: ORIGIN, platformOrigin: platform.origin },
      ...{ sessionOrigin: platform.origin, modelGateway: GATEWAY },
      ...{ planModel: 'default-chat', smtpUrl: 'smtp://127.0.0.1:7111', mailFrom: 'M' },
      builderChoice: { ...OURS_FOR_EVERYBODY, everybody: builder },
      piPlace: 'rooms',
    },
    () => undefined,
    {
      ...{ store, hub, tokens, projects, sessions, authoring, drawer },
      agentRooms: rooms.rooms,
      planModel: (_key, _name, heard) => hearing?.(heard ?? {}) ?? model ?? asked,
      rounds: () => rounds,
      ...(again === undefined ? {} : { again }),
      keeper: { ...idleKeeper, forget: (projectId) => store.forgetApp(projectId) },
    },
  )
  const close = async () => {
    await app.close()
    store.close()
  }
  let isClosed = false
  const closeOnce = async () => void (isClosed || ((isClosed = true), await close()))
  cleanups.push(remove, closeOnce)
  store.rememberPerson(ALICE)
  store.rememberPerson(BOB)
  const id =
    store.listConversationsOn(PROJECT.id, null)[0]?.id ??
    store.createConversation(ALICE.id, 'Somewhere to book film gear.').id
  if (file === undefined) store.setState(id, 'naming')
  const ask = (
    method: 'GET' | 'POST' | 'DELETE',
    url: string,
    {
      body,
      cookie = AS_ALICE,
      origin = ORIGIN,
    }: { body?: unknown; cookie?: string; origin?: string } = {},
  ) =>
    app.inject({
      ...{ method, url },
      headers: {
        ...{ cookie, origin },
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
    })
  const at = (route: string) => `/api/conversations/${id}/${route}`
  const post = (route: string, body: unknown = {}, cookie = AS_ALICE) =>
    ask('POST', at(route), { body, cookie })
  const state = () => store.conversationById(id)?.state
  const s = {
    ...{ store, hub, id, calls, commits, draws, rooms, ask, at, post, state, tokens },
    ...{ file: its, app, files, close: closeOnce, asked: asked.calls },
    /** What is stored at this moment, in a file of its own: for a server that begins after this one is cut off now. */
    asItIs() {
      const to = join(dir, `${calls.length}-${Math.random()}.sqlite`)
      execOn(its, `vacuum into '${to}'`)
      return to
    },
    /** The room does not go, until what is answered here is called. */
    holdRoom() {
      isHeld.now = true
      return () => goes.resolve()
    },
    row: () => store.drawing(id)!,
    tie: (token = 'mft_test_x_one') => post('project', { projectId: PROJECT.id, token }),
    /** What the page is sent, as it is now. */
    sent() {
      let last: Progress | undefined
      const off = hub.subscribe(id, (frame) => (last = frame))
      publishState(hub, store, store.conversationById(id)!)
      off()
      if (last?.kind !== 'state') throw new Error('no state was sent')
      return last
    },
    show: (body: unknown = { version: 1, answers: {} }, cookie?: string) =>
      post('mockups/show', body, cookie),
    skip: (body: unknown = { version: 1, answers: {} }, cookie?: string) =>
      post('mockups/skip', body, cookie),
    choose: (design = 'one', over: Record<string, unknown> = {}, cookie?: string) =>
      post('mockups/choose', { version: 1, design, answers: {}, ...over }, cookie),
    resume: (cookie?: string) => post('mockups/resume', {}, cookie),
    wish: (words: string, over: Record<string, unknown> = {}, cookie?: string) =>
      post('mockups/change', { version: 1, from: 'one', words, ...over }, cookie),
    change: (how: (drawing: Drawing) => void) => {
      const drawing = store.drawing(id)!
      how(drawing)
      store.keepDrawing(drawing)
    },
  }
  return s
}
export type S = ReturnType<typeof setUp>

/** With its plan written, and so many drawn. */
export async function planned(options: Parameters<typeof setUp>[0] = {}, drawn = 3) {
  const s = setUp(options)
  await s.tie()
  await s.post('plan')
  await vi.waitFor(() => expect(s.state()).toBe('plan-ready'))
  await vi.waitFor(() => expect(s.store.mockups(s.id)).toHaveLength(drawn))
  await vi.waitFor(() => expect(s.hub.busy(s.id)).toBe(false))
  return s
}
export const codeOf = (answer: { statusCode: number; body: string }) => [
  answer.statusCode,
  answer.body === ''
    ? null
    : ((JSON.parse(answer.body) as { error?: { code: string } }).error?.code ?? null),
]
