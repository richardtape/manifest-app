import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { buildServer } from '../app.js'
import type { Rounds } from '../build/rounds.js'
import { held } from '../build/testing/fixtures.js'
import { pretendRooms } from '../build/testing/rooms.js'
import { OURS_FOR_EVERYBODY } from '../builders/choice.js'
import type { Config } from '../config.js'
import type { DrawEvents, Drawer, DrawOrders } from '../draw/drawer.js'
import { designOf, IDEAS } from '../draw/drawings.testing.js'
import { idleKeeper } from '../keeping/keeper.js'
import { scripted } from '../model/scripted.js'
import type { AgentSessions } from '../platform/agent-sessions.js'
import type { Authoring } from '../platform/authoring.js'
import { createConversationTokens, type Projects } from '../platform/project.js'
import { PlatformRefusal } from '../platform/refusal.js'
import { openStore } from '../store/db.js'
import { packed, type Drawing } from '../store/drawings.js'
import { scratchDir } from '../store/testing.js'
import { drawingOver } from './agreement.js'
import { createHub, publishState } from './events.js'
import type { AppConversation, Need, Progress } from './progress.js'
import { ALICE, AS_ALICE, AS_BOB, AS_CAROL, BOB, fakeControlPlane } from './testing.js'

/** THE MOCK-UPS, AS THE PAGE IS TOLD OF THEM AND ASKS FOR THEM. */
const ORIGIN = 'https://app.manifest.internal'
const GATEWAY = 'http://127.0.0.1:7106/v1'
const PROJECT = {
  id: '22222222-2222-4222-8222-222222222222',
  ...{ name: 'Gear', slug: 'gear', blueprint: 'node-ts-mongo@1' },
}
const PLAN = {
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

type Script = (on: DrawEvents, n: number, orders: DrawOrders) => unknown
const stopped = async (on: DrawEvents) => {
  while (!on.stopped()) await new Promise((next) => setTimeout(next, 1))
  return 'stopped' as const
}
/** Draws these, and then goes on until it is stopped. */
const some =
  (...ids: string[]): Script =>
  (on) => {
    on.ideas(IDEAS)
    for (const id of ids) on.drawn(designOf(id))
    return stopped(on)
  }
const all: Script = (on) => {
  on.ideas(IDEAS)
  for (const id of ['one', 'two', 'three']) on.drawn(designOf(id))
}

function setUp({
  builder = 'pi',
  mode = 'edge',
  script = all,
  file,
  commit,
}: {
  builder?: string
  mode?: Config['mode']
  script?: Script
  /** Of the server before, for one after a restart. */
  file?: string
  commit?: () => void
} = {}) {
  const { dir, remove } = scratchDir()
  const its = file ?? join(dir, 'app.sqlite')
  const store = openStore(its)
  const hub = createHub()
  const calls: string[] = []
  const commits: string[] = []
  let started = 0
  const sessions: AgentSessions = {
    budget: async () => ({ monthlyUsd: 50, remainingUsd: 40, resetsAt: null }),
    start: async (_token, _project, _name, asked) => ({
      ...{ sessionId: `session-${(started += 1)}`, key: 'sk-test', baseUrl: GATEWAY },
      models: ['default-chat-large', 'default-chat'],
      ...{ expiresAt: '', capUsd: asked?.capUsd ?? 2 },
    }),
    // Those of the server before, too.
    list: async () =>
      [1, 2, 3, 4].map((n) => ({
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
    tree: async () => ({ commitSha: 'a'.repeat(40), paths: [] }),
    readPackage: async () => '{"dependencies":{"ubc-web-components":"0.5.6"}}',
    async commitPlan(_token, _project, _base, files) {
      calls.push('commit')
      commit?.()
      commits.push(files[0]!.content)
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
    start: ({ state }) => void calls.push(`round: ${state}`),
    ...{ stop: () => undefined, interruptedOnBoot: () => undefined },
    ...{ setAside: () => undefined },
  } as Partial<Rounds> as Rounds
  const tokens = createConversationTokens()
  const plan = scripted({ plan: [PLAN, PLAN, PLAN] })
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
      ...{ planModel: () => plan, rounds: () => rounds },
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
    ...{ file: its, app, close: closeOnce },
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
    resume: (cookie?: string) => post('mockups/resume', {}, cookie),
    change: (how: (drawing: Drawing) => void) => {
      const drawing = store.drawing(id)!
      how(drawing)
      store.keepDrawing(drawing)
    },
  }
  return s
}
type S = ReturnType<typeof setUp>

/** With its plan written, and so many drawn. */
async function planned(options: Parameters<typeof setUp>[0] = {}, drawn = 3) {
  const s = setUp(options)
  await s.tie()
  await s.post('plan')
  await vi.waitFor(() => expect(s.state()).toBe('plan-ready'))
  await vi.waitFor(() => expect(s.store.mockups(s.id)).toHaveLength(drawn))
  await vi.waitFor(() => expect(s.hub.busy(s.id)).toBe(false))
  return s
}
const codeOf = (answer: { statusCode: number; body: string }) => [
  answer.statusCode,
  answer.body === ''
    ? null
    : ((JSON.parse(answer.body) as { error?: { code: string } }).error?.code ?? null),
]

describe('what the page is sent', () => {
  it('for whoever has no mock-ups: null, in every state', async () => {
    const s = await planned({ builder: 'ours' }, 0)
    expect(s.sent().mockups).toBeNull()
    const { mockups, ...rest } = s.sent()
    expect(mockups).toBeNull()
    expect(Object.keys(rest)).toEqual([
      ...['kind', 'conversation', 'intake', 'plan', 'round', 'thread', 'piece', 'line'],
    ])
    expect(setUp().sent().mockups).toBeNull()
  })

  it('as it draws: what is ready, what is to come, and how far that is', async () => {
    const s = await planned(
      {
        script: (on) => {
          on.ideas(IDEAS)
          on.written([{ id: 'three', ready: 1, of: 3 }])
          on.written([{ id: 'one', ready: 2, of: 3 }])
          on.drawn(designOf('two'))
          return stopped(on)
        },
      },
      1,
    )
    const { mockups } = s.sent()
    expect(mockups).toEqual({
      status: 'drawing',
      pages: IDEAS.pages,
      designs: [
        {
          ...{ id: 'two', name: 'The two', say: 'What it is.', pages: IDEAS.pages },
          ...{ from: null, words: null, planVersion: 1, old: false },
          at: expect.any(String),
        },
      ],
      expected: 3,
      coming: ['one', 'three'],
      drawing: [
        { id: 'one', ready: 2, of: 3 },
        { id: 'three', ready: 1, of: 3 },
      ],
      redrawsLeft: 2,
      pick: IDEAS.pick,
      failure: null,
    })
  })

  it('each step is a frame of its own, and a page’s words are in none', async () => {
    const s = setUp({
      script: (on) => {
        on.ideas(IDEAS)
        on.written([{ id: 'one', ready: 2, of: 3 }])
        on.written([{ id: 'one', ready: 2, of: 3 }])
        on.written([{ id: 'one', ready: 3, of: 3 }])
        on.drawn(designOf('one'))
      },
    })
    const heard: string[] = []
    s.hub.subscribe(s.id, (frame) => {
      expect(JSON.stringify(frame)).not.toMatch(/a-word-of-a-strangers-page|<p>/)
      if (frame.kind !== 'state' || frame.mockups === null) return
      const { designs, drawing } = frame.mockups
      heard.push(`${designs.length}: ${drawing.map(({ ready }) => ready).join()}`)
    })
    await s.tie()
    await s.post('plan')
    await vi.waitFor(() => expect(s.row().status).toBe('done'))
    expect([...new Set(heard)]).toEqual(['0: ', '0: 2', '0: 3', '1: '])
  })

  it('one that is lost is not expected, nor why: not even as the one we would pick', async () => {
    const s = await planned(
      {
        script: (on) => {
          on.ideas(IDEAS)
          on.lost('two', 'a-word-for-our-records')
          on.drawn(designOf('one'))
          on.drawn(designOf('three'))
        },
      },
      2,
    )
    await vi.waitFor(() => expect(s.row().status).toBe('done'))
    const sent = s.sent()
    expect(sent.mockups).toMatchObject({ expected: 2, coming: [], pick: null })
    expect(JSON.stringify(sent)).not.toMatch(
      /a-word-for-our-records|lost|goes|agentSessions|caps|hasRoom|drawing-|readyMade|mft_|sk-/,
    )
  })

  it('a redraw that is to come, and how many are left', async () => {
    const s = await planned()
    await vi.waitFor(() => expect(s.row().status).toBe('done'))
    s.change((its) => {
      its.redraws = 1
      its.status = 'interrupted'
      its.wishes.push({ id: 'redraw-1', from: 'one', words: 'w' })
    })
    expect(s.sent().mockups).toMatchObject({
      ...{ expected: 4, coming: ['redraw-1'], redrawsLeft: 1, status: 'interrupted' },
    })
  })

  it('drawn before the plan changed: old; before there was any, it is the first plan’s', async () => {
    const s = await planned()
    const olds = () => s.sent().mockups!.designs.map(({ old }) => old)
    expect(olds()).toEqual([false, false, false])
    s.store.savePlan(s.id, { ...PLAN, changed: [] })
    expect(olds()).toEqual([true, true, true])
    const first = setUp()
    await first.tie()
    first.store.keepMockup(first.id, await packed(designOf('one')), {
      ...{ from: null, words: null, planVersion: null },
    })
    const isOld = () => first.sent().mockups!.designs[0]!.old
    first.store.savePlan(first.id, { ...PLAN, changed: [] })
    expect(isOld()).toBe(false)
    first.store.savePlan(first.id, { ...PLAN, changed: [] })
    expect(isOld()).toBe(true)
  })

  it('none to be had: a reference, and of a spent month whose it is and when it comes back; never the code', async () => {
    const s = await planned(
      {
        script: (on) => {
          on.ideas(IDEAS)
          for (const id of ['one', 'two', 'three']) on.lost(id, 'w')
        },
      },
      0,
    )
    await vi.waitFor(() => expect(s.row().status).toBe('failed'))
    const { reference } = s.row().failure!
    expect(s.sent().mockups).toMatchObject({
      ...{ status: 'failed', expected: 0, failure: { reference, allowance: null } },
    })
    expect(JSON.stringify(s.sent())).not.toContain('NOTHING_DRAWN')
    const allowance = { monthlyUsd: 50, resetsAt: null }
    s.change((its) => void (its.failure = { code: 'X', reference, allowance }))
    expect(s.sent().mockups!.failure).toEqual({ reference, allowance })
  })
})

describe('yes to the plan: on to the mock-ups', () => {
  it('commits nothing and begins nothing; their answers are kept for when they choose', async () => {
    const s = await planned({ script: some('one') }, 1)
    const answer = await s.show({ version: 1, answers: { late: 'Never' } })
    expect(codeOf(answer)).toEqual([204, null])
    expect(s.sent().conversation.state).toBe('choosing')
    await new Promise((done) => setTimeout(done, 20))
    expect([s.calls, s.row().status]).toEqual([[], 'drawing'])
    // And so they are in the plan, whatever the page then sends.
    expect((await s.skip({ version: 1, answers: { desk: 'Sam' } })).statusCode).toBe(202)
    await vi.waitFor(() => expect(s.state()).toBe('agreed'))
    expect(s.commits[0]).toMatch(/May a loan be late\?[\s\S]*Never/)
    expect(s.commits[0]).toMatch(/Who is at the desk\?[\s\S]*Sam/)
  })

  it('an answer belongs to its question: under the same id, another is not answered by it', async () => {
    const s = await planned()
    await s.show({ version: 1, answers: { late: 'Never', desk: 'Sam' } })
    s.store.savePlan(s.id, {
      ...{ ...PLAN, changed: [] },
      onlyYouKnow: [{ id: 'late', ask: 'Who may book?' }, PLAN.onlyYouKnow[1]],
    })
    await s.skip({ version: 2, answers: {} })
    await vi.waitFor(() => expect(s.commits).toHaveLength(1))
    expect(s.commits[0]).not.toContain('Never')
    expect(s.commits[0]).toContain('Sam')
  })

  it('two windows at once: one goes on, and the other finds it there', async () => {
    const s = await planned()
    const both = await Promise.all([s.show(), s.show()])
    expect(both.map(codeOf).sort()).toEqual([
      [204, null],
      [409, 'CONVERSATION_STATE'],
    ])
    expect(s.state()).toBe('choosing')
  })

  it.each(['show', 'skip'] as const)(
    '%s: a plan corrected meanwhile in another window is refused, and nothing changes',
    async (route) => {
      const s = await planned({ script: some('one') }, 1)
      s.store.savePlan(s.id, { ...PLAN, changed: [] })
      expect(codeOf(await s[route]())).toEqual([409, 'PLAN_CHANGED'])
      expect([s.state(), s.calls, s.row().status]).toEqual(['plan-ready', [], 'drawing'])
    },
  )

  it.each([
    ['nothing', {}],
    ['no version', { answers: {} }],
    ['something more', { version: 1, answers: {}, design: 'one' }],
    ['an answer to what was not asked', { version: 1, answers: { other: 'a' } }],
    ['too long an answer', { version: 1, answers: { late: 'a'.repeat(501) } }],
  ])('%s is no yes', async (_, body) => {
    const s = await planned()
    expect(codeOf(await s.show(body))).toEqual([400, 'MOCKUPS_INVALID'])
    expect(codeOf(await s.skip(body))).toEqual([400, 'AGREE_INVALID'])
    expect(s.state()).toBe('plan-ready')
  })

  it('somebody with no mock-ups has none to go to; their yes is today’s', async () => {
    const s = await planned({ builder: 'ours' }, 0)
    expect(codeOf(await s.show())).toEqual([409, 'CONVERSATION_STATE'])
    expect(codeOf(await s.skip())).toEqual([409, 'CONVERSATION_STATE'])
    expect(codeOf(await s.resume())).toEqual([409, 'CONVERSATION_STATE'])
    expect((await s.post('plan/agree', { version: 1, answers: {} })).statusCode).toBe(202)
    await vi.waitFor(() => expect(s.calls).toEqual(['commit', 'round: agreed']))
  })

  it('a plan written once they have been there comes back to the mock-ups', async () => {
    const s = await planned()
    await s.show()
    s.store.setState(s.id, 'planning')
    await s.post('plan')
    await vi.waitFor(() => expect(s.state()).toBe('choosing'))
    expect(s.sent().plan!.version).toBe(2)
  })
})

describe('build it without them', () => {
  it.each(['plan-ready', 'choosing'] as const)(
    'at %s: the drawing stops and its room goes, and then the plan is saved and the build begins',
    async (state) => {
      const s = await planned({ script: some('one') }, 1)
      if (state === 'choosing') await s.show()
      expect(s.rooms.kept.size).toBe(1)
      expect((await s.skip()).statusCode).toBe(202)
      await vi.waitFor(() => expect(s.state()).toBe('agreed'))
      expect(s.calls).toEqual(['its room has gone', 'commit', 'round: agreed'])
      expect(s.row().status).toBe('stopped')
    },
  )

  it('a page from before there were mock-ups agrees as it did, and the drawing stops for that too', async () => {
    const s = await planned({ script: some('one') }, 1)
    await s.post('plan/agree', { version: 1, answers: {} })
    await vi.waitFor(() => expect(s.state()).toBe('agreed'))
    expect(s.calls).toEqual(['its room has gone', 'commit', 'round: agreed'])
  })

  it('pressed in two windows it is one build', async () => {
    const s = await planned({ script: some('one') }, 1)
    const letGo = s.holdRoom()
    const both = await Promise.all([s.skip(), s.skip()])
    letGo()
    expect(both.map(codeOf).sort()).toEqual([
      [202, null],
      [409, 'CONVERSATION_BUSY'],
    ])
    await vi.waitFor(() => expect(s.state()).toBe('agreed'))
    expect(s.calls.filter((one) => one === 'commit')).toHaveLength(1)
  })

  it('with no token nothing is stopped, and the page brings one', async () => {
    const s = await planned({ script: some('one') }, 1)
    s.tokens.drop(s.id)
    expect(codeOf(await s.skip())).toEqual([409, 'TOKEN_MISSING'])
    expect([s.row().status, s.state()]).toEqual(['drawing', 'plan-ready'])
  })

  it('set aside while the room goes: nothing is saved', async () => {
    const s = await planned({ script: some('one') }, 1)
    await s.show()
    const letGo = s.holdRoom()
    await s.skip()
    s.store.setState(s.id, 'set-aside')
    letGo()
    await vi.waitFor(() => expect(s.hub.busy(s.id)).toBe(false))
    expect([s.state(), s.commits]).toEqual(['set-aside', []])
  })

  it('a save that fails leaves them where they were, and may be pressed again', async () => {
    let fails = true
    const s = await planned(
      {
        script: some('one'),
        commit() {
          if (fails) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
        },
      },
      1,
    )
    await s.show()
    const refused: string[] = []
    s.hub.subscribe(
      s.id,
      (one) => void (one.kind === 'refusal' && refused.push(one.code)),
    )
    await s.skip()
    await vi.waitFor(() => expect(refused).toEqual(['PLATFORM_UNAVAILABLE']))
    await vi.waitFor(() => expect(s.hub.busy(s.id)).toBe(false))
    expect(s.sent()).toMatchObject({
      conversation: { state: 'choosing' },
      mockups: { status: 'stopped', designs: [{ id: 'one' }], coming: [] },
    })
    fails = false
    await s.skip()
    await vi.waitFor(() => expect(s.state()).toBe('agreed'))
  })

  it('a room that does not go is waited for 10 seconds, and no longer', async () => {
    vi.useFakeTimers()
    try {
      const gone = held<Promise<void>>()
      const stop = vi.fn(() => gone.promise.then((its) => its))
      const conversation = {} as Parameters<typeof drawingOver>[1]
      const over = (draws: boolean) => {
        const is = { now: false }
        void drawingOver({ stop, draws: () => draws }, conversation).then(
          () => (is.now = true),
        )
        return is
      }
      const none = over(false)
      await vi.advanceTimersByTimeAsync(0)
      expect([none.now, stop.mock.calls.length]).toEqual([true, 0])
      const late = over(true)
      await vi.advanceTimersByTimeAsync(9_900)
      expect(late.now).toBe(false)
      await vi.advanceTimersByTimeAsync(200)
      expect(late.now).toBe(true)
      const soon = over(true)
      gone.resolve(Promise.reject(new Error('its token is refused')))
      await vi.advanceTimersByTimeAsync(0)
      expect(soon.now).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('going on after a restart', () => {
  /** With one drawn, and our server begun again. */
  async function restarted(script: Script = all) {
    const before = await planned({ script: some('one') }, 1)
    await before.close()
    const s = setUp({ file: before.file, script })
    await s.app.listen({ port: 0, host: '127.0.0.1' })
    expect(s.sent().mockups!.status).toBe('interrupted')
    return s
  }

  it('it wants a token; with one it goes on with what is not drawn', async () => {
    const s = await restarted()
    expect(codeOf(await s.resume())).toEqual([409, 'TOKEN_MISSING'])
    await s.tie('mft_test_x_two')
    expect(codeOf(await s.resume())).toEqual([202, null])
    await vi.waitFor(() => expect(s.row().status).toBe('done'))
    expect(s.draws.map(({ done }) => done)).toEqual([['one']])
  })

  it('while the plan is written, too: neither waits for the other', async () => {
    const s = await restarted()
    await s.tie('mft_test_x_two')
    s.store.setState(s.id, 'planning')
    s.hub.claim(s.id)
    expect(codeOf(await s.resume())).toEqual([202, null])
    await vi.waitFor(() => expect(s.row().status).toBe('done'))
  })

  it('two windows, each with a token of its own, and asking twice: one drawing, and nothing is ended by the other', async () => {
    const s = await restarted(some('two', 'three'))
    await Promise.all([s.resume(), s.resume()])
    await Promise.all([s.tie('mft_test_x_two'), s.tie('mft_test_x_three')])
    const both = await Promise.all([s.resume(), s.resume()])
    expect(both.map(codeOf)).toEqual([
      [202, null],
      [202, null],
    ])
    await vi.waitFor(() => expect(s.store.mockups(s.id)).toHaveLength(3))
    await s.resume()
    await new Promise((done) => setTimeout(done, 20))
    expect([s.draws.length, s.rooms.kept.size]).toEqual([1, 1])
  })

  it('one under way, or done, wants no token and is left as it is', async () => {
    const s = await planned()
    await vi.waitFor(() => expect(s.row().status).toBe('done'))
    s.tokens.drop(s.id)
    expect(codeOf(await s.resume())).toEqual([202, null])
    expect([s.row().status, s.draws.length]).toEqual(['done', 1])
  })

  it('one that failed is tried again', async () => {
    const s = await planned(
      {
        script: (on, n) => {
          if (n > 1) return all(on, n, {} as DrawOrders)
          for (const id of ['one', 'two', 'three']) on.lost(id, 'w')
        },
      },
      0,
    )
    await vi.waitFor(() => expect(s.row().status).toBe('failed'))
    await vi.waitFor(() => expect(s.row().hasRoom).toBe(false))
    expect(codeOf(await s.resume())).toEqual([202, null])
    // What the first cost takes 5 seconds to be known.
    await vi.waitFor(() => expect(s.row().status).toBe('done'), 10_000)
  }, 15_000)

  it('not while the plan is saved for the build, nor once that has begun', async () => {
    const s = await planned({ script: some('one') }, 1)
    const letGo = s.holdRoom()
    await s.skip()
    expect(s.row().status).toBe('stopped')
    expect(codeOf(await s.resume())).toEqual([409, 'CONVERSATION_BUSY'])
    letGo()
    await vi.waitFor(() => expect(s.state()).toBe('agreed'))
    expect(codeOf(await s.resume())).toEqual([409, 'CONVERSATION_STATE'])
    expect(s.draws).toHaveLength(1)
  })
})

describe('a page of a mock-up', () => {
  const page = (s: S, path = 'one/front/phone', cookie = AS_ALICE) =>
    s.ask('GET', s.at(`mockups/${path}`), { cookie })

  it('is answered whole, for nobody else to keep and as nothing but what it is', async () => {
    const s = await planned()
    const answer = await page(s)
    expect(answer.statusCode).toBe(200)
    expect(answer.json()).toEqual({
      html: '<p>one front phone a-word-of-a-strangers-page</p>',
    })
    expect(answer.headers).toMatchObject({
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    })
  })

  it.each([
    ['a design', 'four/front/phone'],
    ['a page', 'one/other/phone'],
    ['a size', 'one/front/tablet'],
    ['anything', '..%2f/front/phone'],
  ])('%s that is not kept: 404', async (_, path) => {
    const s = await planned()
    expect(codeOf(await page(s, path))).toEqual([404, 'NOT_FOUND'])
  })

  it('of somebody else’s conversation: 404, as for one that is not there', async () => {
    const s = await planned()
    expect(codeOf(await page(s, undefined, AS_BOB))).toEqual([404, 'NOT_FOUND'])
    const other = `/api/conversations/${s.store.createConversation(ALICE.id, 'w').id}`
    const its = await s.ask('GET', `${other}/mockups/one/front/phone`)
    expect(codeOf(its)).toEqual([404, 'NOT_FOUND'])
    expect(codeOf(await page(s, undefined, ''))).toEqual([401, 'UNAUTHENTICATED'])
  })
})

describe('whose it is', () => {
  const members = (s: S) =>
    s.store.putMembers(PROJECT.id, [
      { userId: ALICE.id, role: 'owner', displayName: 'Alice', email: ALICE.email },
      { userId: BOB.id, role: 'owner', displayName: 'Bob', email: BOB.email },
    ])

  it('a member of the app reads it, and every press is its own person’s', async () => {
    const s = await planned()
    members(s)
    const its = await s.ask('GET', s.at('mockups/one/front/phone'), { cookie: AS_BOB })
    expect(its.statusCode).toBe(200)
    for (const press of [s.show, s.skip])
      expect(codeOf(await press(undefined, AS_BOB))).toEqual([404, 'NOT_FOUND'])
    expect(codeOf(await s.resume(AS_BOB))).toEqual([404, 'NOT_FOUND'])
    expect(codeOf(await s.show(undefined, AS_CAROL))).toEqual([404, 'NOT_FOUND'])
    expect([s.state(), s.commits]).toEqual(['plan-ready', []])
  })

  it.each(['show', 'skip', 'resume'])(
    '%s from another site is refused',
    async (route) => {
      const s = await planned()
      const body = { version: 1, answers: {} }
      const from = { body, origin: 'https://gear.staging.manifest.internal' }
      expect(codeOf(await s.ask('POST', s.at(`mockups/${route}`), from))).toEqual([
        403,
        'ORIGIN_REFUSED',
      ])
    },
  )

  it('an app deleted: nothing of it is there any more', async () => {
    const s = await planned()
    members(s)
    await s.show()
    await s.ask('DELETE', `/api/apps/${PROJECT.id}`)
    expect(codeOf(await s.skip())).toEqual([404, 'NOT_FOUND'])
    expect(codeOf(await s.resume())).toEqual([404, 'NOT_FOUND'])
    const page = await s.ask('GET', s.at('mockups/one/front/phone'))
    expect(codeOf(page)).toEqual([404, 'NOT_FOUND'])
  })

  it('drawn by a server in the other mode: none to see, and the build is still to be had', async () => {
    const before = await planned()
    await before.show()
    await before.close()
    const s = setUp({ file: before.file, mode: 'mock' })
    expect(s.sent()).toMatchObject({ mockups: null, conversation: { state: 'choosing' } })
    const page = await s.ask('GET', s.at('mockups/one/front/phone'))
    expect(codeOf(page)).toEqual([404, 'NOT_FOUND'])
    s.tokens.put(s.id, 'mft_test_x_two')
    expect((await s.skip()).statusCode).toBe(202)
    await vi.waitFor(() => expect(s.state()).toBe('agreed'))
  })
})

describe('on whom an app at its mock-ups waits', () => {
  /** Its row in the app's list, the band, and what somebody in its line is told. */
  async function seen(s: S) {
    s.store.putMembers(PROJECT.id, [
      { userId: ALICE.id, role: 'owner', displayName: 'Alice', email: ALICE.email },
      { userId: BOB.id, role: 'owner', displayName: 'Bob', email: BOB.email },
    ])
    s.store.putApp({
      ...{ projectId: PROJECT.id, name: 'Gear', slug: 'gear', state: 'active' },
      ...{ launchedAt: null, studentsUrl: null },
    })
    const rows = (
      await s.ask('GET', `/api/apps/${PROJECT.id}/conversations`)
    ).json() as AppConversation[]
    const { needs } = (await s.ask('GET', '/api/needs')).json() as { needs: Need[] }
    const other = s.store.createConversation(BOB.id, 'A change')
    s.store.setState(other.id, 'waiting', { projectId: PROJECT.id, waitingSince: '2026' })
    let holder: unknown
    s.hub.subscribe(other.id, (frame) => {
      if (frame.kind === 'state') holder = frame.line?.holder
    })
    publishState(s.hub, s.store, s.store.conversationById(s.id)!)
    return {
      chip: rows.find(({ id }) => id === s.id)!.chip,
      needs: needs.filter(({ kind }) => kind === 'question').length,
      holder,
    }
  }
  const waits = { chip: 'attention', needs: 1, holder: { waitingForYou: true } }
  const works = { chip: 'working', needs: 0, holder: { waitingForYou: false } }

  it('on us, while there is none to look at; the app is held all the same', async () => {
    const s = await planned({ script: some() }, 0)
    await s.show()
    expect(await seen(s)).toMatchObject(works)
  })

  it('on them, from the first that is ready', async () => {
    const s = await planned({ script: some('two') }, 1)
    await s.show()
    expect(await seen(s)).toMatchObject(waits)
  })

  it('on us again, as the plan is saved for the build', async () => {
    const s = await planned()
    await s.show()
    s.hub.claim(s.id)
    expect(await seen(s)).toMatchObject(works)
  })

  it.each(['failed', 'stopped', 'interrupted'] as const)(
    'on them, when it is %s: nobody else can go on with it',
    async (status) => {
      const s = await planned({ script: some() }, 0)
      await s.show()
      s.change((its) => void (its.status = status))
      expect(await seen(s)).toMatchObject(waits)
    },
  )
})
