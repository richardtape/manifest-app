import { afterEach, describe, expect, it, vi } from 'vitest'
import { RoomWait } from '../builders/rooms.js'
import { ModelError } from '../model/client.js'
import { PlatformRefusal } from '../platform/refusal.js'
import { dumpAll } from '../store/testing.js'
import {
  all,
  drawingSetUp,
  IDEAS,
  KEY,
  SECRET_WORD,
  TOKEN,
  type Options,
  type Script,
} from './drawings.testing.js'

afterEach(() => void vi.restoreAllMocks())
const THREE = ['one', 'two', 'three']
const away = (fallback: boolean | null = null) =>
  new ModelError('MODEL_UNREACHABLE', null, null, null, null, null, fallback)
/** Throws the first few times, and then does well. */
const first =
  (times: number, what: () => unknown, then: Script = all): Script =>
  (here) => {
    if (here.n <= times) throw what()
    return then(here)
  }

describe('a drawing, from its start to its end', () => {
  it('begins with the agreed list: three are kept, and its session and its room go', async () => {
    const s = drawingSetUp()
    s.start()
    expect(s.status()).toBe('drawing')
    await s.over()
    expect(s.status()).toBe('done')
    expect(s.drawn()).toEqual(THREE)
    expect(s.draws).toHaveLength(1)
    const [orders] = s.draws
    expect(orders).toMatchObject({
      ...{ work: `drawing-${s.id}`, model: 'default-chat-large', key: KEY },
      ...{ components: '0.5.6', ideas: null, sessions: {}, done: [] },
    })
    expect(orders!.from).toBeUndefined()
    expect(orders!.brief).toContain('Somewhere to book film gear.')
    expect(orders!.brief).toContain('Students can book a camera.')
    expect(orders!.brief).not.toContain('## The plan')
    expect(s.starts).toMatchObject([{ capUsd: 8, durationMinutes: 240, token: TOKEN }])
    expect(s.platform.kept.size).toBe(0)
    expect(s.row()).toMatchObject({
      ...{ ideas: IDEAS, planVersion: null, lost: {}, failure: null, hasRoom: false },
      times: { first: expect.any(String), last: expect.any(String) },
    })
    expect(s.store.mockupPage(s.id, 'two', 'desk', 'phone')).toContain('two desk phone')
  })

  it('with no list it waits for the plan, asking nobody anything, and draws from that', async () => {
    const s = drawingSetUp({ noList: true })
    s.start()
    expect(s.status()).toBe('waiting-for-plan')
    await new Promise((done) => setTimeout(done, 20))
    expect(s.calls).toEqual([])
    s.plan()
    s.start()
    await s.over()
    expect(s.draws[0]!.brief).toContain('## The plan')
    expect(s.store.mockups(s.id).map((one) => one.planVersion)).toEqual([1, 1, 1])
  })

  it('is for a first app, of somebody whose apps pi builds, and not for one from before there were mock-ups', () => {
    const theirs = drawingSetUp({ mayDraw: false })
    const untied = theirs.store.createConversation('alice', 'Another')
    expect(theirs.drawings.draws(untied)).toBe(false)
    theirs.start()
    const old = drawingSetUp()
    old.plan()
    old.start()
    const change = drawingSetUp()
    change.store.addMessage(change.id, 'person', {
      ...{ kind: 'asked', change: 1, text: 'Count words.', fix: null },
    })
    change.start()
    for (const s of [theirs, old, change]) {
      expect(s.row()).toBeUndefined()
      expect(s.drawings.draws(s.conversation())).toBe(false)
      expect([s.calls, s.platform.calls]).toEqual([[], []])
    }
    const s = drawingSetUp()
    expect(s.drawings.draws(s.store.createConversation('alice', 'Another'))).toBe(true)
    s.start()
    expect(s.drawings.draws(s.conversation())).toBe(true)
  })

  it('keeps each design as it comes, and says so', async () => {
    const s = drawingSetUp({
      async script(here) {
        here.pays()
        here.draws('two')
        return here.stopped()
      },
    })
    s.start()
    const before = s.heard.changed
    await vi.waitFor(() => expect(s.drawn()).toEqual(['two']))
    expect(s.status()).toBe('drawing')
    expect(s.heard.changed).toBeGreaterThan(before)
    expect(s.row().sessions).toEqual({ two: 'pi-two-1' })
  })

  it('the version of the components is the app’s own; an app that names none has our usual one', async () => {
    const said = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    for (const [packageJson, version] of [
      ['{"dependencies":{"ubc-web-components":"^0.6.1"}}', '0.6.1'],
      ['{"dependencies":{"ubc-web-components":"github:x/y"}}', '0.5.6'],
      ['{"dependencies":{}}', '0.5.6'],
      [null, '0.5.6'],
    ] as const) {
      const s = drawingSetUp({ packageJson })
      s.start()
      await s.over()
      expect(s.draws[0]!.components).toBe(version)
    }
    expect(said).toHaveBeenCalledTimes(3)
  })
})

describe('waiting, for as long as it takes', () => {
  it('in line for a room: the same work and session ask again and again, and the room’s coming is said at once', async () => {
    let places = 30
    const s = drawingSetUp({
      waits: { lineMs: 1 },
      rooms: (real) => ({
        open: async (...its) =>
          places-- > 0 ? { state: 'waiting', place: 2 } : real.open(...its),
      }),
      script: (here) => here.stopped(),
    })
    s.start()
    await s.until('line')
    // No model has answered: the room alone ends this wait.
    await s.until('drawing')
    expect(s.draws).toHaveLength(31)
    expect(new Set(s.draws.map(({ work }) => work)).size).toBe(1)
    expect(s.starts).toHaveLength(1)
    expect(s.row().goes).toEqual({})
  })

  it.each([
    ['our models', () => away()],
    ['the platform', () => new PlatformRefusal('PLATFORM_UNAVAILABLE', null)],
    ['a fault of the platform’s that passes', () => new PlatformRefusal('INTERNAL', 500)],
    ['its rooms', () => new RoomWait({ kind: 'rooms' })],
  ])(
    '%s away: it asks again by itself, a month of it, and nothing is counted',
    async (_, what) => {
      let at = Date.parse('2026-12-31T00:00:00.000Z')
      const s = drawingSetUp({
        waits: { lineMs: 1, soonMs: [1], againMs: [1] },
        // Each asking is a day after the last.
        now: () => new Date((at += 60_000)),
        script: first(30, () => ((at += 24 * 60 * 60_000), what())),
      })
      s.start()
      await s.until('away')
      await s.over()
      expect(s.status()).toBe('done')
      expect(s.draws).toHaveLength(31)
      expect([s.row().goes, s.row().lost]).toEqual([{}, {}])
    },
  )

  it('a room says nothing of our models: it is away until one answers', async () => {
    const seen: unknown[] = []
    const s = drawingSetUp({
      script: first(
        1,
        () => away(),
        (here) => {
          seen.push(s.status())
          here.pays()
          seen.push(s.status())
          here.draws()
        },
      ),
    })
    s.start()
    await s.over()
    expect(seen).toEqual(['away', 'drawing'])
  })

  it('a session that is soon to end gives way to another, for what is left, before a room is asked for', async () => {
    let at = Date.parse('2026-12-31T00:00:00.000Z')
    const s = drawingSetUp({
      now: () => new Date(at),
      script: first(1, () => {
        at += 226 * 60_000
        s.spent[s.starts[0]!.id] = 0.5
        return new RoomWait({ kind: 'line', place: 1 })
      }),
    })
    s.start()
    await s.over()
    expect(s.starts.map(({ capUsd }) => capUsd)).toEqual([8, 7.5])
    expect(s.drawn()).toEqual(THREE)
  })
})

describe('what is packed and unpacked', () => {
  const WISH = { from: 'one', words: 'bigger' }

  it('the designs for a redraw are read once, however long it stands in line', async () => {
    const s = drawingSetUp()
    s.start()
    await s.over()
    const read = vi.spyOn(s.store, 'drawnMockup')
    s.script.now = first(6, () => new RoomWait({ kind: 'line', place: 1 }))
    s.drawings.redraw(s.conversation(), TOKEN, WISH)
    await s.over()
    expect(s.draws).toHaveLength(7)
    expect(read).toHaveBeenCalledTimes(3)
    // And again for the next, which may begin from the first.
    s.drawings.redraw(s.conversation(), TOKEN, { ...WISH, from: 'redraw-1' })
    await s.over()
    expect(read).toHaveBeenCalledTimes(7)
    expect(s.draws.at(-1)!.from!.designs).toHaveLength(4)
  })

  it('a design is told of only once it is kept, and its `draw` is not over before that', async () => {
    const s = drawingSetUp({
      script(here) {
        here.pays()
        here.draws('one')
        throw away(true)
      },
    })
    const told: string[][] = []
    const { changed } = s.deps
    s.deps.changed = (id) => (told.push(s.drawn()), changed(id))
    s.start()
    await vi.waitFor(() => expect(s.draws.length).toBeGreaterThan(1))
    expect(s.draws[1]!.done).toEqual(['one'])
    expect(s.row().goes).not.toHaveProperty('one')
    await s.over()
  })

  it('one that cannot be kept fails its `draw` at the end, and nothing before', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const s = drawingSetUp({
      async script(here) {
        here.pays()
        here.draws('one')
        await new Promise((done) => setTimeout(done, 60))
      },
    })
    vi.spyOn(s.store, 'keepMockup').mockImplementation(() => {
      throw new Error('the disk is full')
    })
    s.start()
    await s.over()
    expect(s.row()).toMatchObject({ status: 'failed', failure: { code: 'INTERNAL' } })
    expect(said).toHaveBeenCalled()
  })

  it.each(['stop', 'again'] as const)(
    '%s, as a design is packed: it is not kept after that',
    async (what) => {
      const s = drawingSetUp({
        script(here) {
          if (here.n > 1) return all(here)
          here.pays()
          here.draws('one')
          if (what === 'stop') void s.drawings.stop(s.conversation())
          else s.drawings.again(s.conversation(), TOKEN)
          return here.stopped()
        },
      })
      s.start()
      await s.over()
      expect(s.drawn()).toEqual(what === 'stop' ? [] : THREE)
      expect(Object.keys(s.row().lost)).toEqual(what === 'stop' ? THREE : [])
    },
  )
})

describe('when it goes wrong', () => {
  it('a design that never comes is given up after four askings that were paid for, whatever came between', async () => {
    const s = drawingSetUp({
      script(here) {
        here.pays()
        if (here.n === 1) here.draws('one', 'two')
        throw here.n % 2 === 0 ? away(true) : new ModelError('MODEL_STALLED')
      },
    })
    s.start()
    await s.over()
    expect(s.draws).toHaveLength(4)
    expect(s.draws.map(({ done }) => done)).toEqual([
      [],
      ...Array(3).fill(THREE.slice(0, 2)),
    ])
    expect(s.status()).toBe('done')
    expect(s.drawn()).toEqual(['one', 'two'])
    expect(s.row()).toMatchObject({
      ...{ goes: { three: 4 }, failure: null },
      lost: { three: expect.stringMatching(/4 times.*MODEL_UNREACHABLE/) },
    })
    expect(s.heard.problems).toEqual([])
  })

  it('another session asked for after paid answers is counted too, with a pause before each', async () => {
    const at: number[] = []
    const s = drawingSetUp({
      waits: { soonMs: [30] },
      costs: Array(40).fill(0.3),
      script(here) {
        at.push(Date.now())
        here.pays()
        throw new ModelError('MODEL_ANSWER_INVALID', 400)
      },
    })
    s.start()
    await s.over()
    expect([s.draws.length, s.starts.length]).toEqual([4, 4])
    expect(s.row()).toMatchObject({
      status: 'failed',
      goes: { one: 4, two: 4, three: 4 },
      failure: { code: 'NOTHING_DRAWN' },
    })
    for (const [n, one] of at.slice(1).entries())
      expect(one - at[n]!).toBeGreaterThanOrEqual(28)
  })

  it.each([
    ['is away', () => new PlatformRefusal('PLATFORM_UNAVAILABLE', null)],
    ['fails', () => new PlatformRefusal('INTERNAL', 500)],
  ])(
    'the platform %s after paid answers, each time: that is counted',
    async (_, what) => {
      const s = drawingSetUp({
        script(here) {
          here.pays()
          if (here.n < 20) throw what()
        },
      })
      s.start()
      await s.over()
      expect([s.status(), s.draws.length]).toEqual(['failed', 4])
    },
  )

  it('a room that goes with a design half drawn is counted; one that goes before any answer is not', async () => {
    const gone = () => new RoomWait({ kind: 'rooms' })
    const s = drawingSetUp({
      script(here) {
        if (here.n > 3) here.pays()
        if (here.n < 20) throw gone()
      },
    })
    s.start()
    await s.over()
    expect(s.draws).toHaveLength(7)
    expect(s.status()).toBe('failed')
  })

  it('the drawer’s own lost are in no list, and the page hears of no failure', async () => {
    const s = drawingSetUp({
      script(here) {
        here.pays()
        here.draws('one', 'three')
        here.on.lost('two', 'its pages were not there')
      },
    })
    s.start()
    await s.over()
    expect([s.status(), s.drawn()]).toEqual(['done', ['one', 'three']])
    expect(s.row()).toMatchObject({
      lost: { two: 'its pages were not there' },
      failure: null,
    })
  })

  it('with nothing drawn it has failed, with a reference; asked to go on, it tries all three again', async () => {
    const s = drawingSetUp({
      script(here) {
        here.pays()
        for (const id of THREE) here.on.lost(id, 'no')
      },
    })
    s.start()
    await s.over()
    expect(s.row()).toMatchObject({
      status: 'failed',
      failure: { code: 'NOTHING_DRAWN', reference: 'REF-1', allowance: null },
    })
    s.script.now = all
    s.drawings.resume(s.conversation(), TOKEN)
    expect(s.row()).toMatchObject({ status: 'drawing', failure: null })
    expect(s.row().lost).toEqual({})
    await s.until('done')
    expect(s.drawn()).toEqual(THREE)
  })

  it.each(['MODEL_KEY_REFUSED', 'MODEL_NOT_AVAILABLE', 'MODEL_ANSWER_INVALID'] as const)(
    '%s: another session, and it goes on; refused again with no answer between, it has failed',
    async (code) => {
      const well = drawingSetUp({ script: first(1, () => new ModelError(code)) })
      well.start()
      await well.over()
      expect([well.status(), well.starts.length]).toEqual(['done', 2])
      const ill = drawingSetUp({ script: first(9, () => new ModelError(code)) })
      ill.start()
      await ill.over()
      expect(ill.starts).toHaveLength(2)
      expect(ill.row()).toMatchObject({ status: 'failed', failure: { code } })
    },
  )

  it.each(['ROOM_SESSION_INVALID', 'ROOM_KEY_MISMATCH', 'ROOM_MODEL_NOT_HELD'])(
    'the platform’s %s: another session',
    async (code) => {
      const s = drawingSetUp({ script: first(1, () => new PlatformRefusal(code, 409)) })
      s.start()
      await s.over()
      expect([s.status(), s.starts.length]).toEqual(['done', 2])
    },
  )

  it('a room that is too full is taken away, and the rest drawn in another from the ideas we kept', async () => {
    const s = drawingSetUp({
      script(here) {
        here.pays()
        if (here.n > 1) return here.draws()
        here.draws('one')
        throw new PlatformRefusal('ROOM_TOO_LARGE', 413)
      },
    })
    s.start()
    await s.over()
    expect(s.platform.did().filter((one) => one === 'remove')).toHaveLength(2)
    expect(s.draws[1]).toMatchObject({ ideas: IDEAS, done: ['one'] })
    expect(s.draws[1]!.sessions).toEqual({})
    expect(s.drawn()).toEqual(THREE)
  })

  it.each([
    ['any call', () => new PlatformRefusal('UNAUTHENTICATED', 401)],
    ['a room', () => new PlatformRefusal('ROOM_TOKEN_REFUSED', 403)],
  ])(
    'its token refused by %s: it waits for another; that refused too, it has failed, and no page is asked for ever',
    async (_, what) => {
      const s = drawingSetUp({ opens: false, script: first(2, what) })
      s.start()
      await s.until('interrupted')
      expect(s.tokens.get(s.id)).toBeUndefined()
      s.drawings.resume(s.conversation(), 'mft_test_x_another')
      await s.until('failed')
      expect(s.starts[1]!.token).toBe('mft_test_x_another')
      s.drawings.resume(s.conversation(), 'mft_test_x_a_third')
      await s.until('done')
    },
  )

  it('a token refused long after another was is the first again: one that opens rooms was good', async () => {
    const refused = () => new PlatformRefusal('UNAUTHENTICATED', 401)
    const s = drawingSetUp({ opens: false, script: first(1, refused) })
    s.start()
    await s.until('interrupted')
    s.script.now = async ({ orders }) => {
      await orders.rooms.open({ image: 'agent', agentModel: 'm', level: null })
      throw refused()
    }
    s.drawings.resume(s.conversation(), TOKEN)
    await s.until('failed', 'interrupted')
    expect(s.status()).toBe('interrupted')
  })

  it('a fault of ours ends it: what is drawn stands, and our log has where and never what', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const fault: Script = (here) => {
      here.pays()
      here.draws('one')
      throw new Error(`no such version, ${SECRET_WORD}`)
    }
    const s = drawingSetUp({ script: fault })
    s.start()
    await s.over()
    expect([s.status(), s.drawn()]).toEqual(['done', ['one']])
    const none = drawingSetUp({
      script: () => {
        throw new Error(SECRET_WORD)
      },
    })
    none.start()
    await none.over()
    expect(none.row().failure?.code).toBe('INTERNAL')
    const log = JSON.stringify(said.mock.calls)
    expect(log).toContain('drawings.test.ts')
    expect(log).not.toContain(SECRET_WORD)
  })

  it('a room that cannot be taken away yet is asked for again until it is', async () => {
    let refuses = 3
    const s = drawingSetUp({
      rooms: (real) => ({
        remove: async (...its) => {
          if (refuses-- > 0) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
          return real.remove(...its)
        },
      }),
    })
    s.start()
    await s.until('done')
    await vi.waitFor(() => expect(s.row().hasRoom).toBe(false))
    expect(s.platform.kept.size).toBe(0)
  })

  it('a token or a key is in no table, a page’s words in no log, and every answer is traced', async () => {
    const logs = (['log', 'warn', 'error', 'info'] as const).map((one) =>
      vi.spyOn(console, one),
    )
    const options: Options = {
      script: first(1, () => new PlatformRefusal('UNAUTHENTICATED', 401)),
    }
    const s = drawingSetUp(options)
    s.start()
    await s.until('interrupted')
    s.drawings.resume(s.conversation(), TOKEN)
    await s.over()
    s.drawings.redraw(s.conversation(), TOKEN, { from: 'one', words: 'bigger' })
    await s.until('done')
    const tables = JSON.stringify(dumpAll(s.file))
    expect(tables).toContain(`drawing-${s.id}`)
    expect(tables).not.toMatch(/mft_|sk-|room-\d/)
    for (const log of logs)
      expect(JSON.stringify(log.mock.calls)).not.toMatch(SECRET_WORD)
    expect(s.heard).toMatchObject({ traced: 2, models: 2 })
  })
})
