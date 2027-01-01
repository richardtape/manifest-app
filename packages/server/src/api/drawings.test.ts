import { join } from 'node:path'
import { createMockServer, fixtures } from '@manifest/mock'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { buildServer } from '../app.js'
import { pretendRooms } from '../build/testing/rooms.js'
import { withMockups } from '../build/testing/chosen.js'
import { held } from '../build/testing/fixtures.js'
import { OURS_FOR_EVERYBODY } from '../builders/choice.js'
import type { Config } from '../config.js'
import { createDrawings } from '../draw/drawings.js'
import { designOf, IDEAS } from '../draw/drawings.testing.js'
import type { DrawEvents, Drawer, DrawOrders } from '../draw/drawer.js'
import { readyMade } from '../draw/ready-made.js'
import { idleKeeper } from '../keeping/keeper.js'
import { scripted } from '../model/scripted.js'
import { platformAgentSessions, type AgentSessions } from '../platform/agent-sessions.js'
import { platformAuthoring, type Authoring } from '../platform/authoring.js'
import { createConversationTokens, type Projects } from '../platform/project.js'
import { PlatformRefusal } from '../platform/refusal.js'
import { platformRooms } from '../platform/rooms.js'
import { openStore, type ConversationState } from '../store/db.js'
import type { DrawStatus } from '../store/drawings.js'
import { dumpAll, scratchDir } from '../store/testing.js'
import { createHub } from './events.js'
import { ALICE, AS_ALICE, fakeControlPlane } from './testing.js'

/** THE MOCK-UPS ON OUR SERVER: what begins them, beside the plan, and what ends them. */
const ORIGIN = 'https://app.manifest.internal'
const GATEWAY = 'http://127.0.0.1:7106/v1'
const TOKEN = 'mft_test_x_the_conversations_token'
const KEY = 'sk-test-y-the-sessions-key'
const PROJECT = {
  id: '22222222-2222-4222-8222-222222222222',
  ...{ name: 'Gear', slug: 'gear', blueprint: 'node-ts-mongo@1' },
}
const PLAN = {
  ...{ studentsSee: 'The gear.', youSee: 'Who has it.', itKeeps: 'Loans.' },
  ...{ whoGetsIn: 'Anyone with a CWL.', studentsSignIn: true, ai: 'None.' },
  ...{ assumed: [], onlyYouKnow: [], detail: '### One\n\nA page.' },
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

/** `builder`: whose apps these are. `script`: what a `draw` does; three at once, when nothing is said. */
function setUp({
  builder = 'pi',
  hasList = true,
  script,
  mode = 'edge',
}: {
  builder?: string
  hasList?: boolean
  script?: (orders: DrawOrders, on: DrawEvents) => Promise<'done' | 'stopped'>
  mode?: Config['mode']
} = {}) {
  const { dir, remove } = scratchDir()
  const file = join(dir, 'app.sqlite')
  const store = openStore(file)
  const hub = createHub()
  const calls: string[] = []
  let started = 0
  const sessions: AgentSessions = {
    budget: async () => ({ monthlyUsd: 50, remainingUsd: 40, resetsAt: null }),
    async start(_token, _project, _name, its) {
      calls.push(its === undefined ? 'start: the plan' : `start: ${its.capUsd}`)
      return {
        ...{ sessionId: `session-${(started += 1)}`, key: KEY, baseUrl: GATEWAY },
        models: ['default-chat-large', 'default-chat'],
        ...{ expiresAt: '', capUsd: its?.capUsd ?? 2 },
      }
    },
    list: async () => [],
    end: async () => undefined,
  }
  const projects: Projects = {
    read: async () => PROJECT,
    launched: async () => false,
    knowledgePack: async () => ({ text: '## AGENTS.md', optional: [], installed: [] }),
  }
  const authoring = {
    async tree() {
      calls.push('tree')
      return { commitSha: 'a'.repeat(40), paths: [] }
    },
    async readPackage() {
      calls.push('readPackage')
      return '{"dependencies":{"ubc-web-components":"0.5.6"}}'
    },
  } as unknown as Authoring
  const rooms = pretendRooms()
  const draws: DrawOrders[] = []
  const drawer: Drawer = {
    async draw(orders, on) {
      draws.push(orders)
      await orders.rooms.open({ image: 'agent', agentModel: 'm', level: null })
      if (script !== undefined) return script(orders, on)
      on.ideas(IDEAS)
      for (const id of ['one', 'two', 'three']) on.drawn(designOf(id))
      return 'done'
    },
  }
  let removed: (projectId: string, personId: string) => void = () => undefined
  const tokens = createConversationTokens()
  // From an agreed list it is asked for what changes in that, and has no questions.
  const fromList = { ...PLAN, onlyYouKnow: undefined, storyChanges: [] }
  const plan = scripted({ plan: [hasList ? fromList : PLAN] })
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
      planModel: () => plan,
      keeper: {
        ...idleKeeper,
        onRemoved: (listener) => (removed = listener),
        forget: (projectId) => store.forgetApp(projectId),
      },
    },
  )
  cleanups.push(
    remove,
    () => store.close(),
    () => app.close(),
  )
  store.rememberPerson(ALICE)
  const { id } = store.createConversation(ALICE.id, 'Somewhere to book film gear.')
  if (hasList)
    store.addMessage(id, 'we', {
      ...{ kind: 'stories', version: 1, changed: [], removed: [], cannot: [] },
      stories: [
        {
          ...{ id: 'S1', about: 'students', text: 'Students can book a camera.' },
          ...{ from: null, instead: null },
        },
      ],
      ...{ couldNot: [], agreed: true },
    })
  store.setState(id, 'naming')
  const ask = (method: 'POST' | 'DELETE', url: string, body?: unknown) =>
    app.inject({
      ...{ method, url },
      headers: {
        ...{ cookie: AS_ALICE, origin: ORIGIN },
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
    })
  return {
    ...{ store, file, hub, id, calls, draws, rooms, ask },
    state: () => store.conversationById(id)?.state,
    status: () => store.drawing(id)?.status,
    tie: () =>
      ask('POST', `/api/conversations/${id}/project`, {
        ...{ projectId: PROJECT.id, token: TOKEN },
      }),
    askForPlan: () => ask('POST', `/api/conversations/${id}/plan`, {}),
    takeOff: () => removed(PROJECT.id, ALICE.id),
  }
}
/** Draws one, and goes on until it is stopped. */
const onAndOn = async (_orders: DrawOrders, on: DrawEvents) => {
  on.ideas(IDEAS)
  on.drawn(designOf('one'))
  while (!on.stopped()) await new Promise((next) => setTimeout(next, 1))
  return 'stopped' as const
}

describe('beside the plan', () => {
  it('it begins at the tie; the plan is written and read meanwhile, and neither waits for the other', async () => {
    const s = setUp({ script: onAndOn })
    expect((await s.tie()).statusCode).toBe(204)
    expect(s.status()).toBe('drawing')
    expect(s.hub.busy(s.id)).toBe(false)
    expect((await s.askForPlan()).statusCode).toBe(202)
    await vi.waitFor(() => expect(s.state()).toBe('plan-ready'))
    await vi.waitFor(() => expect(s.store.mockups(s.id)).toHaveLength(1))
    expect(s.status()).toBe('drawing')
    expect(s.calls).toContain('start: 8')
    expect(s.calls).toContain('start: the plan')
  })

  it('with no list it begins as the plan is saved', async () => {
    const s = setUp({ hasList: false })
    await s.tie()
    expect(s.status()).toBe('waiting-for-plan')
    expect(s.calls).toEqual([])
    await s.askForPlan()
    await vi.waitFor(() => expect(s.status()).toBe('done'))
    expect(s.draws).toHaveLength(1)
    expect(s.draws[0]!.brief).toContain('## The plan')
  })

  it('a token handed over again, for an app that is tied, begins nothing', async () => {
    const s = setUp()
    await s.tie()
    await vi.waitFor(() => expect(s.status()).toBe('done'))
    expect((await s.tie()).statusCode).toBe(204)
    expect(s.draws).toHaveLength(1)
    const before = setUp()
    before.store.addMessage(before.id, 'we', { kind: 'project', project: PROJECT })
    before.store.setState(before.id, 'making', { projectId: PROJECT.id })
    await before.tie()
    await before.askForPlan()
    await vi.waitFor(() => expect(before.state()).toBe('plan-ready'))
    expect(before.status()).toBeUndefined()
  })

  it('somebody whose builder is ours: no drawing, and not one call more than for the plan', async () => {
    const s = setUp({ builder: 'ours' })
    await s.tie()
    expect(s.calls).toEqual([])
    await s.askForPlan()
    await vi.waitFor(() => expect(s.state()).toBe('plan-ready'))
    expect(s.calls).toEqual(['start: the plan', 'tree'])
    expect([s.draws, s.rooms.calls]).toEqual([[], []])
    expect(s.store.drawing(s.id)).toBeUndefined()
  })

  it('no token and no key is in any table, as it draws and after', async () => {
    const s = setUp()
    await s.tie()
    await vi.waitFor(() => expect(s.store.drawing(s.id)?.hasRoom).toBe(false))
    await vi.waitFor(() => expect(s.status()).toBe('done'))
    expect(JSON.stringify(dumpAll(s.file))).not.toMatch(/mft_|sk-|room-\d/)
  })
})

describe('a room left behind by a restart', () => {
  /** As the restart left it: a room, its row, and nobody who holds a token. */
  async function left(status: DrawStatus, state: ConversationState) {
    const s = setUp()
    s.store.addMessage(s.id, 'we', { kind: 'project', project: PROJECT })
    s.store.setState(s.id, state, { projectId: PROJECT.id })
    const work = `drawing-${s.id}`
    await s.rooms.rooms.open('t', PROJECT.id, {
      ...{ image: 'agent', agentModel: 'm', level: null, work },
      ...{ sessionId: 's', key: 'k' },
    } as Parameters<typeof s.rooms.rooms.open>[2])
    s.store.keepDrawing({
      ...{ conversationId: s.id, work, status, ideas: null, sessions: {} },
      ...{ agentSessions: {}, caps: {}, redraws: 0, begunAgain: false },
      ...{ planVersion: null, chosen: null, planChanged: false, readyMade: false },
      times: { asked: 't', first: null, last: null },
      ...{ wishes: [], goes: {}, lost: {}, stuck: 0, failure: null },
      hasRoom: true,
    })
    return s
  }

  it.each([
    ['done', 'choosing'],
    ['done', 'building'],
    ['failed', 'plan-ready'],
    ['stopped', 'building'],
  ] as const)('%s, at %s: it goes as a token is handed over', async (status, state) => {
    const s = await left(status, state)
    expect((await s.tie()).statusCode).toBe(204)
    await vi.waitFor(() => expect(s.rooms.kept.size).toBe(0))
    await vi.waitFor(() => expect(s.store.drawing(s.id)?.hasRoom).toBe(false))
    expect([s.status(), s.draws]).toEqual([status, []])
    // Once: the next hand-over asks nothing.
    const asked = s.rooms.calls.length
    await s.tie()
    expect(s.rooms.calls).toHaveLength(asked)
  })

  it('one that is to go on keeps its room', async () => {
    const s = await left('interrupted', 'plan-ready')
    await s.tie()
    await new Promise((done) => setTimeout(done, 20))
    expect(s.rooms.kept.size).toBe(1)
  })

  it('that cannot be taken away: the hand-over is as good, and the next tries again', async () => {
    const said = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const s = await left('done', 'choosing')
    const { remove } = s.rooms.rooms
    s.rooms.rooms.remove = async () => {
      throw new PlatformRefusal('FORBIDDEN', 403)
    }
    expect((await s.tie()).statusCode).toBe(204)
    await vi.waitFor(() => expect(said).toHaveBeenCalled())
    expect(s.store.drawing(s.id)?.hasRoom).toBe(true)
    s.rooms.rooms.remove = remove
    await s.tie()
    await vi.waitFor(() => expect(s.rooms.kept.size).toBe(0))
    said.mockRestore()
  })
})

describe('what ends it, and takes its room away', () => {
  async function drawing() {
    const s = setUp({ script: onAndOn })
    await s.tie()
    await vi.waitFor(() => expect(s.store.mockups(s.id)).toHaveLength(1))
    expect(s.rooms.kept.size).toBe(1)
    return s
  }

  it('its app deleted', async () => {
    const s = await drawing()
    s.store.putMembers(PROJECT.id, [
      { userId: ALICE.id, role: 'owner', displayName: 'Alice', email: ALICE.email },
    ])
    expect((await s.ask('DELETE', `/api/apps/${PROJECT.id}`)).statusCode).toBe(204)
    await vi.waitFor(() => expect(s.rooms.kept.size).toBe(0))
    expect(s.store.drawing(s.id)).toBeUndefined()
  })

  it('its app deleted while nobody is at work on it, as it waits for a token', async () => {
    const s = setUp({
      script: async () => {
        throw new PlatformRefusal('UNAUTHENTICATED', 401)
      },
    })
    await s.tie()
    await vi.waitFor(() => expect(s.status()).toBe('interrupted'))
    await s.tie()
    expect(s.rooms.kept.size).toBe(1)
    s.store.putMembers(PROJECT.id, [
      { userId: ALICE.id, role: 'owner', displayName: 'Alice', email: ALICE.email },
    ])
    await s.ask('DELETE', `/api/apps/${PROJECT.id}`)
    await vi.waitFor(() => expect(s.rooms.kept.size).toBe(0))
  })

  it.each(['making', 'planning', 'plan-ready', 'choosing'] as const)(
    'its person taken off the app, at %s: set aside, and what is drawn is kept',
    async (state) => {
      const s = await drawing()
      s.store.setState(s.id, state)
      s.takeOff()
      expect([s.state(), s.status()]).toEqual(['set-aside', 'stopped'])
      await vi.waitFor(() => expect(s.rooms.kept.size).toBe(0))
      expect(s.store.mockups(s.id)).toHaveLength(1)
    },
  )

  it('and with all of them drawn: our trace says that nobody chose', async () => {
    const s = setUp()
    await withMockups(s.store, s.id, { chosen: null })
    s.store.setState(s.id, 'choosing', { projectId: PROJECT.id })
    s.takeOff()
    expect(s.state()).toBe('set-aside')
    expect(s.store.listTrace(s.id).map(({ entry }) => entry)).toMatchObject([
      { kind: 'mockups', chose: null, costUsd: 0 },
    ])
  })

  it('a Stop at the mock-ups of a first app is refused, as at its plan: there is nothing to go back to', async () => {
    const s = await drawing()
    s.store.setState(s.id, 'choosing')
    const answer = await s.ask('POST', `/api/conversations/${s.id}/stop`, {})
    expect(answer.statusCode).toBe(409)
    expect([s.state(), s.status()]).toEqual(['choosing', 'drawing'])
  })
})

it('in mock mode, over the platform’s own mock: three come, with no room asked for', async () => {
  const server = createMockServer({ scanSilenceMs: 50 })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  cleanups.push(() => new Promise((done) => server.close(done)))
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  const store = openStore(':memory:')
  const over = held<void>()
  const rooms = platformRooms(origin)
  const open = vi.spyOn(rooms, 'open')
  const drawings = createDrawings({
    ...{ store, tokens: createConversationTokens(), rooms, readyMade: true },
    sessions: platformAgentSessions(origin),
    authoring: platformAuthoring(origin),
    drawer: readyMade('mock', 1),
    mayDraw: () => true,
    modelOf: (_person, offered) => offered[0],
    gateway: GATEWAY,
    ...{ onModel: () => undefined, trace: () => undefined, problem: () => 'REF' },
    changed: (id) => store.drawing(id)?.status === 'done' && over.resolve(),
    waits: { landsMs: 0 },
  })
  cleanups.push(
    () => store.close(),
    () => drawings.close(),
  )
  store.rememberPerson(ALICE)
  const { id } = store.createConversation(ALICE.id, 'Anything at all.')
  store.addMessage(id, 'we', {
    ...{ kind: 'stories', version: 1, stories: [], changed: [], removed: [] },
    ...{ cannot: [], couldNot: [], agreed: true },
  })
  const tied = store.setState(id, 'making', { projectId: fixtures.PROJECT_ID })
  drawings.start(tied, fixtures.MINTED_TOKEN.secret)
  await over.promise
  expect(store.mockups(id).map(({ name }) => name)).toEqual([
    ...['Gear by Date', 'Open Gear Cage', 'The Checkout Slip'],
  ])
  expect(open).not.toHaveBeenCalled()
})
