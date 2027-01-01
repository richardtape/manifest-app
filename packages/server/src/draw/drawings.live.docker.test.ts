import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawingOver } from '../api/agreement.js'
import { roomsWithNoDesk } from '../build/desk-rooms.js'
import { cleanups, until } from '../build/testing/fixtures.js'
import { roomPlace } from '../builders/index.js'
import {
  allRooms,
  leftInDocker,
  LIVE,
  measured,
  ONE,
  realRound,
  recorded,
  report,
  roomFor,
  served,
  theApp,
  timedAs,
  withoutItsPages,
  type Who,
} from '../builders/pi/room.live.testing.js'
import { platformAgentSessions } from '../platform/agent-sessions.js'
import { platformAuthoring } from '../platform/authoring.js'
import { createConversationTokens } from '../platform/project.js'
import { conversationTrace } from '../runtime/trace.js'
import { openStore } from '../store/db.js'
import { packed } from '../store/drawings.js'
import { dumpAll, scratchDir } from '../store/testing.js'
import { roomDrawer } from './drawer.js'
import { createDrawings } from './drawings.js'
import { ALICE } from './drawings.testing.js'

/**
 * THE DRAWING IN THE PLATFORM'S REAL ROOMS: the whole piece of work (drawings.ts) over the real API, real rooms and doors, the
 * real image and the real pi, with a model that costs nothing. The conversation is ours, in a store of the test's. Skipped
 * without all of it, which is, in two terminals and in this order:
 *
 *   docker run -d --name mfa-draw-model -p 127.0.0.1::4000 -v <here>/testing/pretend-model.mjs:/model.mjs:ro \
 *     node:24-alpine node /model.mjs
 *   ROOMS_IMAGE=<pi's, by its digest> ROOMS_ANSWERS=<file> ROOMS_MODEL=mfa-draw-model ROOMS_MIRROR=manifest-verdaccio \
 *     bash scripts/rooms-test-server.sh        in a worktree of the platform that has no .env; its head says the rest
 *
 * THAT SERVER BUILDS `manifest-door:local` ANEW, which is the running platform's: its ID would be another. Put a `docker` of your
 * own first on its PATH that answers `build -q -t manifest-door:local …` with success, and passes on everything else.
 *
 *   MANIFEST_APP_TEST_DOCKER=1 MANIFEST_APP_TEST_ROOMS=<file> MANIFEST_APP_TEST_DRAW_MODEL=http://$(docker port mfa-draw-model 4000) \
 *     pnpm exec vitest run drawings.live
 *
 * ONE AFTER ANOTHER, and nobody else on that server: a person has one room at a time.
 */
vi.hoisted(() => vi.setConfig({ testTimeout: 300_000, hookTimeout: 120_000 }))
const MODEL = process.env['MANIFEST_APP_TEST_DRAW_MODEL'] ?? ''

interface Wants {
  together?: number
  hold?: string[]
  slow?: string[]
}
const wants = async (its: Wants) => {
  await fetch(`${MODEL}/control`, { method: 'POST', body: JSON.stringify(its) })
}
/** What was asked of the model since the last time that this was read. */
let seen = 0
async function asked() {
  const all = (await (await fetch(`${MODEL}/asked`)).json()) as {
    does: string
    id: string | null
    together: number
  }[]
  return all.splice(seen)
}
const sessionsOfPlatform = () => platformAgentSessions(served().url)
/** Which of these sessions the platform has not ended. */
async function openOf(ids: string[]) {
  const { projectId, tokens } = served()
  const all = await sessionsOfPlatform().list(tokens.one, projectId)
  return all
    .filter(({ id, endReason }) => ids.includes(id) && endReason === null)
    .map(({ id }) => id)
}

/** Our server's half of it, over a store of its own: `file` is the one before a restart. */
async function ourSide(file: string, who: Who = 'one') {
  const { url, projectId, tokens: all } = served()
  const store = openStore(file)
  const tokens = createConversationTokens()
  const clients = recorded()
  const sessions = sessionsOfPlatform()
  /** Each that it began, with the gateway that the platform names: the test server's own. */
  const started: string[] = []
  const probe = await sessions.start(all[who], projectId, 'where its gateway is', {
    ...{ capUsd: 1, durationMinutes: 15 },
  })
  await sessions.end(all[who], probe.sessionId)
  const drawings = createDrawings({
    ...{ store, tokens, rooms: clients.rooms, readyMade: false },
    authoring: platformAuthoring(url),
    sessions: {
      ...sessions,
      async start(...its) {
        const made = await sessions.start(...its)
        started.push(made.sessionId)
        return made
      },
    },
    drawer: roomDrawer(roomPlace(), { pagesMs: 1_000 }),
    mayDraw: () => true,
    modelOf: (_person, offered) => offered.find((one) => one === 'default-chat-large'),
    gateway: probe.baseUrl,
    onModel: () => undefined,
    trace: conversationTrace(store),
    problem: (_conversation, code) => code,
    changed: () => undefined,
  })
  let id = store.listConversationsOn(projectId, null)[0]?.id
  if (id === undefined) {
    store.rememberPerson(ALICE)
    id = store.createConversation(ALICE.id, 'Somewhere to book film gear.').id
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
    store.setState(id, 'making', { projectId })
  }
  const its = id
  tokens.put(its, all[who])
  let isClosed = false
  async function close() {
    if (isClosed) return
    isClosed = true
    await drawings.close()
    store.close()
  }
  cleanups.push(async () => {
    await close()
    const left = { token: all.one, projectId, run: `drawing-${its}` }
    await roomsWithNoDesk(clients.rooms, left).remove()
    // A server of ours that ends leaves its session to the next one.
    for (const session of started)
      await sessions.end(all[who], session).catch(() => undefined)
  })
  const conversation = () => store.conversationById(its)!
  const row = () => store.drawing(its)!
  const drawn = () => store.mockups(its).map((one) => one.id)
  const waits = (check: () => boolean) =>
    until(
      check,
      () => ({ status: row().status, drawn: drawn(), lost: row().lost }),
      120_000,
    )
  return {
    ...{ id: its, file, store, drawings, clients, started, close },
    ...{ conversation, row, drawn, waits },
    room: async () => (await roomFor(`drawing-${its}`))?.id,
    start: () => drawings.start(conversation(), all[who]),
    redraw: (from: string) =>
      drawings.redraw(conversation(), all[who], { from, words: 'Make it bigger.' }),
    /** Its room gone, and its sessions ended. */
    async over(roomId: string) {
      await waits(() => !row().hasRoom)
      expect(await roomFor(`drawing-${its}`)).toBeUndefined()
      expect(await leftInDocker(roomId)).toEqual([])
      await vi.waitFor(async () => expect(await openOf(started)).toEqual([]), {
        ...{ timeout: 30_000, interval: 500 },
      })
    },
  }
}
type Ours = Awaited<ReturnType<typeof ourSide>>

describe.skipIf(LIVE === '' || MODEL === '')('mock-ups, in real rooms', () => {
  const said: string[] = []
  beforeAll(() => {
    for (const how of ['log', 'warn', 'error'] as const)
      vi.spyOn(console, how).mockImplementation((...words: unknown[]) => {
        said.push(words.map(String).join(' '))
      })
  })
  beforeEach(async () => {
    expect(await allRooms()).toEqual([])
    await withoutItsPages()
    await wants({})
    seen += (await asked()).length
    said.length = 0
  })
  afterAll(async () => {
    vi.restoreAllMocks()
    console.log(report())
    expect(await allRooms()).toEqual([])
  })
  /** A store in a folder of its own. */
  function aFile() {
    const { dir, remove } = scratchDir()
    cleanups.push(remove)
    return join(dir, 'app.sqlite')
  }
  /** One is there, and the others are at a command that never ends. */
  async function halfDrawn(file = aFile()) {
    await wants({ slow: ['two', 'three'] })
    const ours = await ourSide(file)
    ours.start()
    await ours.waits(() => ours.drawn().length > 0)
    await vi.waitFor(
      async () => {
        const now = (await asked()).filter(({ does }) => does === 'draw')
        expect(now).toHaveLength(3)
      },
      { timeout: 30_000 },
    )
    expect(ours.drawn()).toEqual(['one'])
    return { ours, roomId: (await ours.room())! }
  }
  const pageOf = ({ store, id }: Ours, design: string) =>
    store.mockupPage(id, design, 'front', 'laptop')

  it('three at once in one room; a redraw in the same, and another in a new one', async () => {
    await wants({ together: 3, hold: ['two', 'three', 'redraw-1'] })
    const ours = await ourSide(aFile())
    const began = performance.now()
    ours.start()
    await ours.waits(() => ours.drawn().length === 1)
    measured('from its start to the first design, ms', performance.now() - began)
    const roomId = (await ours.room())!
    expect(await leftInDocker(roomId)).not.toEqual([])
    // All three had asked before any was answered.
    expect((await asked()).map(({ together }) => together)).toContain(3)

    expect(ours.redraw('one')).toBe('redraw-1')
    await wants({ hold: ['redraw-1'] })
    await ours.waits(() => ours.drawn().length === 3)
    measured('… to the last of the three, ms', performance.now() - began)
    await vi.waitFor(
      async () => expect((await asked()).map(({ does }) => does)).toContain('redraw'),
      { timeout: 60_000 },
    )
    expect(await ours.room()).toBe(roomId)
    await wants({})
    await ours.waits(() => ours.row().status === 'done')
    await ours.over(roomId)
    expect(ours.drawn()).toEqual(['one', 'two', 'three', 'redraw-1'])
    for (const id of ours.drawn()) {
      expect(pageOf(ours, id)).toContain(`Design ${id}`)
      // Our components came by the door, and are in the page as they were seen.
      expect(pageOf(ours, id)).toContain('shadowrootmode')
    }
    expect([ours.started.length, ours.row().lost, ours.row().goes]).toEqual([1, {}, {}])
    const { first, last } = ours.row().times
    expect([first, last]).not.toContain(null)

    await wants({ hold: ['redraw-2'] })
    const again = performance.now()
    expect(ours.redraw('redraw-1')).toBe('redraw-2')
    await vi.waitFor(
      async () => expect((await asked()).at(-1)).toMatchObject({ id: 'redraw-2' }),
      { timeout: 60_000 },
    )
    const another = (await ours.room())!
    expect(another).not.toBe(roomId)
    await wants({})
    await ours.waits(() => ours.drawn().includes('redraw-2'))
    measured('a redraw in a new room, ms', performance.now() - again)
    expect(pageOf(ours, 'redraw-2')).toContain('Design redraw-2')
    await ours.over(another)
    expect(ours.started).toHaveLength(2)
    expect(Object.values(ours.row().agentSessions)).not.toContain(null)
    expect(said).toEqual([])
  })

  it('a Stop: all in its room ends and it goes; and asked for again, the rest is drawn in another', async () => {
    const { ours, roomId } = await halfDrawn()
    await timedAs('a Stop, until its room is gone, ms', () =>
      ours.drawings.stop(ours.conversation()),
    )
    expect([ours.row().status, ours.drawn()]).toEqual(['stopped', ['one']])
    await ours.over(roomId)

    await wants({})
    seen += (await asked()).length
    ours.drawings.resume(ours.conversation(), served().tokens.one)
    await ours.waits(() => ours.row().status === 'done')
    expect(ours.drawn()).toEqual(['one', 'two', 'three'])
    // From the ideas that we kept, and nothing of the one that was there.
    const did = (await asked()).map(({ does, id }) => `${does} ${id}`).sort()
    expect(did).toEqual(['draw three', 'draw two'])
    await ours.waits(() => !ours.row().hasRoom)
    expect(said).toEqual([])
  })

  it('our server begins again: another token and session go on in the same room, with the rest', async () => {
    const file = aFile()
    const { ours: before, roomId } = await halfDrawn(file)
    await before.close()
    expect(await roomFor(`drawing-${before.id}`)).toMatchObject({ id: roomId })

    await wants({ hold: ['two', 'three'] })
    seen += (await asked()).length
    const ours = await ourSide(file, 'again')
    ours.drawings.interruptedOnBoot()
    expect([ours.row().status, ours.drawn()]).toEqual(['interrupted', ['one']])
    const began = performance.now()
    ours.drawings.resume(ours.conversation(), served().tokens.again)
    await vi.waitFor(async () => expect(await asked()).toHaveLength(2), {
      timeout: 60_000,
    })
    measured('after a restart, until pi goes on, ms', performance.now() - began)
    // Each in the conversation that it had.
    const did = (await asked()).map(({ does, id }) => `${does} ${id}`).sort()
    expect(did).toEqual(['go on three', 'go on two'])
    expect(await ours.room()).toBe(roomId)
    await wants({})
    await ours.waits(() => ours.row().status === 'done')
    expect(ours.drawn()).toEqual(['one', 'two', 'three'])
    await ours.waits(() => !ours.row().hasRoom)
    expect(await leftInDocker(roomId)).toEqual([])
    expect([before.started.length, ours.started.length]).toEqual([1, 1])
    // Only the token that began a session may end it (FE-69): the first is left to its time.
    await vi.waitFor(
      async () =>
        expect(await openOf([...before.started, ...ours.started])).toEqual(
          before.started,
        ),
      {
        ...{ timeout: 30_000, interval: 500 },
      },
    )
    await sessionsOfPlatform().end(served().tokens.one, before.started[0]!)
    expect(said).toEqual([])
  })

  it('chosen as the others are drawn: the build has its room only once the drawing’s is gone, and the design is in it', async () => {
    const { ours, roomId } = await halfDrawn()
    const design = await packed(ours.store.drawnMockup(ours.id, 'one')!)
    const chosen = { ...ours.row(), chosen: 'one' }
    // As api/plan.ts has it, in this order.
    ours.store.keepDrawing(chosen)
    await drawingOver(ours.drawings, ours.conversation())
    expect(await leftInDocker(roomId)).toEqual([])
    ours.store.addMessage(ours.id, 'person', { kind: 'agreed', version: 1, answers: {} })
    ours.store.setState(ours.id, 'agreed')
    ours.drawings.record(ours.id)

    const round = realRound('one', {
      given(store, id) {
        store.keepDrawing({ ...chosen, conversationId: id, status: 'stopped' })
        store.keepMockup(id, design, { from: null, words: null, planVersion: null })
      },
    })
    await round.reaches('done')
    // Never in line behind ourselves.
    expect(round.of('open')).toHaveLength(1)
    const [gone] = ours.clients.of('remove')
    expect(gone!.at + gone!.ms!).toBeLessThan(round.of('open')[0]!.at)
    measured('the drawing: its room opened, ms', ours.clients.of('open')[0]!.ms!)
    measured('the build: its room opened, ms', round.of('open')[0]!.ms!)
    measured(
      'from the drawing’s room gone to the build’s asked for, ms',
      round.of('open')[0]!.at - (gone!.at + gone!.ms!),
    )
    const page = await (await theApp()).textOf(ONE)
    expect(page).toContain('"Design one"')
    expect(page).toMatch(/front\.html[\s\S]*front\.laptop\.png[\s\S]*front\.phone\.png/)
    await round.isOver()

    // And what they came to is in our trace, with what it cost as the platform said it.
    const rows = ours.store.listTrace(ours.id).map(({ entry }) => entry)
    expect(rows.at(-1)).toMatchObject({
      ...{ kind: 'mockups', chose: 'one', redraws: 0, planChanged: false, stuck: 0 },
      costUsd: expect.any(Number),
    })
    const kept = JSON.stringify(dumpAll(ours.file))
    for (const token of Object.values(served().tokens))
      expect(kept.includes(token)).toBe(false)
  })
})
