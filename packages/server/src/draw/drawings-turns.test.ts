import { describe, expect, it, vi } from 'vitest'
import { held } from '../build/testing/fixtures.js'
import { pause, type Live } from './live.js'
import { PlatformRefusal } from '../platform/refusal.js'
import {
  all,
  designOf,
  drawingSetUp,
  IDEAS,
  TOKEN,
  type Script,
} from './drawings.testing.js'

/** WHAT IS ASKED OF A DRAWING WHILE SOMETHING ELSE IS UNDER WAY: each has one outcome, and it is here. */
const THREE = ['one', 'two', 'three']
const WISH = { from: 'one', words: 'With the third’s colours' }
type S = ReturnType<typeof drawingSetUp>
const removes = (s: S) => s.platform.did().filter((one) => one === 'remove').length
/** So many designs, and then it goes on until it is stopped. */
const some =
  (...ids: string[]): Script =>
  (here) => {
    here.pays()
    here.draws(...ids)
    return here.stopped()
  }

describe('two starts, two goings-on', () => {
  it('a second start does nothing, at once or once it is done', async () => {
    const s = drawingSetUp()
    s.start()
    s.start()
    await s.over()
    s.start()
    await new Promise((done) => setTimeout(done, 20))
    expect([s.draws.length, s.starts.length, s.status()]).toEqual([1, 1, 'done'])
  })

  it('a going-on while it is under way does nothing', async () => {
    const s = drawingSetUp({ script: some('one') })
    s.start()
    await vi.waitFor(() => expect(s.drawn()).toEqual(['one']))
    s.drawings.resume(s.conversation(), 'mft_test_x_another')
    await new Promise((done) => setTimeout(done, 20))
    expect([s.draws.length, s.starts.length, s.status()]).toEqual([1, 1, 'drawing'])
  })
})

describe('a stop', () => {
  it('ends what is drawn, and answers only once the platform has said that the room is gone', async () => {
    const removed = held<void>()
    const s = drawingSetUp({
      script: some('one'),
      rooms: (real) => ({
        remove: async (...its) => (await removed.promise, real.remove(...its)),
      }),
    })
    s.start()
    await vi.waitFor(() => expect(s.drawn()).toEqual(['one']))
    let isOver = false
    const stopping = s.drawings.stop(s.conversation()).then(() => (isOver = true))
    expect(s.status()).toBe('stopped')
    await vi.waitFor(() => expect(removes(s)).toBe(1))
    expect(isOver).toBe(false)
    expect(s.calls).toContain('draw 1 ended')
    removed.resolve()
    await stopping
    expect(s.platform.kept.size).toBe(0)
    expect(s.drawn()).toEqual(['one'])
    await s.over()
    expect(s.draws).toHaveLength(1)
  })

  it('during a start it wins: a session that came meanwhile is ended, and no room is asked for', async () => {
    const s = drawingSetUp()
    s.start()
    const stopping = s.drawings.stop(s.conversation())
    await stopping
    await new Promise((done) => setTimeout(done, 20))
    expect([s.status(), s.draws.length, s.platform.calls.length]).toEqual([
      'stopped',
      0,
      0,
    ])
    expect(s.calls.filter((one) => one.startsWith('end '))).toHaveLength(s.starts.length)
  })

  it('a room that comes as it is stopped is taken away', async () => {
    const coming = held<void>()
    const s = drawingSetUp({
      rooms: (real) => ({
        open: async (...its) => (await coming.promise, real.open(...its)),
      }),
    })
    s.start()
    await vi.waitFor(() => expect(s.platform.did()).toContain('open'))
    const stopping = s.drawings.stop(s.conversation())
    coming.resolve()
    await stopping
    expect(s.platform.kept.size).toBe(0)
    expect([s.status(), s.drawn()]).toEqual(['stopped', []])
  })

  it('before a wait begins, there is none', async () => {
    const live = { stopped: true, wakers: new Set() } as unknown as Live
    await pause(live, 60_000)
    expect(live.wakers.size).toBe(0)
  })

  it('in a long wait it is heard at once', async () => {
    const s = drawingSetUp({
      waits: { againMs: [60_000], soonMs: [60_000] },
      script: () => {
        throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
      },
    })
    s.start()
    await s.until('away')
    await s.drawings.stop(s.conversation())
    expect([s.status(), removes(s)]).toEqual(['stopped', 1])
  })

  it('the room is asked for again while the platform is away, also in a stop; refused for good, it says so', async () => {
    let n = 0
    const s = drawingSetUp({
      waits: { soonMs: [30] },
      script: some('one'),
      rooms: (real) => ({
        remove: async (...its) => {
          if ((n += 1) < 4) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
          return real.remove(...its)
        },
      }),
    })
    s.start()
    await vi.waitFor(() => expect(s.drawn()).toEqual(['one']))
    const at = Date.now()
    await s.drawings.stop(s.conversation())
    expect(n).toBe(4)
    // And not as fast as it can.
    expect(Date.now() - at).toBeGreaterThan(35)
    const said = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const refused = drawingSetUp({
      script: some('one'),
      rooms: () => ({
        remove: async () => {
          throw new PlatformRefusal('UNAUTHENTICATED', 401)
        },
      }),
    })
    refused.start()
    await vi.waitFor(() => expect(refused.drawn()).toEqual(['one']))
    await expect(refused.drawings.stop(refused.conversation())).rejects.toThrow()
    expect(refused.row().hasRoom).toBe(true)
    expect(said).toHaveBeenCalled()
    said.mockRestore()
  })

  it('as it lets go for want of a token: with the next one the room is taken away', async () => {
    const ended = held<void>()
    const s = drawingSetUp({
      script: () => {
        throw new PlatformRefusal('UNAUTHENTICATED', 401)
      },
    })
    const { end } = s.deps.sessions
    s.deps.sessions.end = async (...its) => (await ended.promise, end(...its))
    s.start()
    await s.until('interrupted')
    s.tokens.put(s.id, 'mft_test_x_another')
    const stopping = s.drawings.stop(s.conversation())
    ended.resolve()
    await stopping
    expect([s.platform.kept.size, s.status()]).toEqual([0, 'stopped'])
  })

  it('with nothing under way: done stays done, and where there is no drawing nobody is asked anything', async () => {
    const s = drawingSetUp()
    await s.drawings.stop(s.conversation())
    expect(s.platform.calls).toEqual([])
    s.start()
    await s.over()
    await s.drawings.stop(s.conversation())
    expect([s.status(), removes(s)]).toEqual(['done', 1])
  })

  it('twice is once, and it may go on after: what had not come is drawn', async () => {
    const s = drawingSetUp({ script: some('two') })
    s.start()
    await vi.waitFor(() => expect(s.drawn()).toEqual(['two']))
    await Promise.all([1, 2].map(() => s.drawings.stop(s.conversation())))
    expect(removes(s)).toBe(1)
    s.script.now = all
    s.drawings.resume(s.conversation(), TOKEN)
    await s.until('done')
    expect(s.draws[1]).toMatchObject({ ideas: IDEAS, done: ['two'] })
    expect(s.draws[1]!.sessions).toEqual({})
    expect(s.drawn()).toEqual(THREE)
  })

  it('a going-on pressed while it stops begins once the first has let go of everything', async () => {
    const s = drawingSetUp({ script: some('two') })
    s.start()
    await vi.waitFor(() => expect(s.drawn()).toEqual(['two']))
    s.script.now = all
    const stopping = s.drawings.stop(s.conversation())
    s.drawings.resume(s.conversation(), TOKEN)
    await stopping
    await s.until('done')
    const did = s.platform.did()
    expect(did.indexOf('remove')).toBeLessThan(did.lastIndexOf('open'))
    expect(s.drawn()).toEqual(THREE)
  })
})

describe('a redraw', () => {
  it('after the three: another room, given every design there is, and it joins them', async () => {
    const s = drawingSetUp()
    s.start()
    await s.over()
    s.plan()
    const { times } = s.row()
    s.drawings.redraw(s.conversation(), TOKEN, WISH)
    expect(s.row()).toMatchObject({ status: 'drawing', redraws: 1 })
    await s.until('done')
    expect(s.draws[1]!.from).toEqual({
      ...{ from: 'one', id: 'redraw-1', words: WISH.words },
      designs: THREE.map(designOf),
    })
    expect(s.store.mockups(s.id)[3]).toMatchObject({
      id: 'redraw-1',
      ...WISH,
      planVersion: 1,
    })
    expect(s.row()).toMatchObject({ wishes: [], redraws: 1, times })
  })

  it('while the three are still drawn: it is next, in the same room', async () => {
    const more = held<void>()
    const s = drawingSetUp({
      async script(here) {
        here.pays()
        if (here.n > 1) return here.draws()
        here.draws('one')
        await more.promise
        here.draws('two', 'three')
      },
    })
    s.start()
    await vi.waitFor(() => expect(s.drawn()).toEqual(['one']))
    s.drawings.redraw(s.conversation(), TOKEN, WISH)
    await new Promise((done) => setTimeout(done, 20))
    expect(s.draws).toHaveLength(1)
    more.resolve()
    await s.over()
    expect(s.drawn()).toEqual([...THREE, 'redraw-1'])
    expect(s.draws[1]!.from!.designs.map(({ id }) => id)).toEqual(THREE)
    expect([removes(s), s.starts.length]).toEqual([1, 1])
  })

  it('pressed as the room of the three goes: it waits for that, and has one of its own', async () => {
    const removed = held<void>()
    const s = drawingSetUp({
      rooms: (real) => ({
        remove: async (...its) => (await removed.promise, real.remove(...its)),
      }),
    })
    s.start()
    await vi.waitFor(() => expect(removes(s)).toBe(1))
    s.drawings.redraw(s.conversation(), TOKEN, WISH)
    expect(s.status()).toBe('drawing')
    removed.resolve()
    await s.until('done')
    expect(s.drawn()).toContain('redraw-1')
  })

  it('two at most; one that came to nothing is given back, and its id never used again', async () => {
    const s = drawingSetUp()
    s.start()
    await s.over()
    s.script.now = (here) => here.on.lost('redraw-1', 'it was the same')
    s.drawings.redraw(s.conversation(), TOKEN, WISH)
    await vi.waitFor(() => expect(s.row()).toMatchObject({ status: 'done', redraws: 0 }))
    expect(s.row().lost).toEqual({ 'redraw-1': 'it was the same' })
    s.script.now = all
    s.drawings.redraw(s.conversation(), TOKEN, WISH)
    s.drawings.redraw(s.conversation(), TOKEN, { ...WISH, from: 'two' })
    expect(() => s.drawings.redraw(s.conversation(), TOKEN, WISH)).toThrow('NO_REDRAWS')
    await s.until('done')
    expect(s.drawn()).toEqual([...THREE, 'redraw-2', 'redraw-3'])
  })

  it('from a design that is not there, or for work that is over: refused, and nothing is asked', async () => {
    const s = drawingSetUp()
    const redraw = (from: string) => () =>
      s.drawings.redraw(s.conversation(), TOKEN, { from, words: 'w' })
    expect(redraw('one')).toThrow('MOCKUP_UNKNOWN')
    s.start()
    await s.over()
    expect(redraw('redraw-1')).toThrow('MOCKUP_UNKNOWN')
    s.store.setState(s.id, 'building')
    expect(redraw('one')).toThrow('MOCKUP_UNKNOWN')
    expect([s.draws.length, s.row().redraws]).toEqual([1, 0])
  })

  it('a stop takes it back too', async () => {
    const s = drawingSetUp()
    s.start()
    await s.over()
    s.script.now = (here) => here.stopped()
    s.drawings.redraw(s.conversation(), TOKEN, WISH)
    await vi.waitFor(() => expect(s.draws).toHaveLength(2))
    await s.drawings.stop(s.conversation())
    expect(s.row()).toMatchObject({ status: 'stopped', redraws: 0, wishes: [] })
  })
})

describe('the plan changed while we draw', () => {
  it('the room goes first, with its ideas; then all three anew, by the plan as it is now; once', async () => {
    const s = drawingSetUp({
      script: (here) => (here.n === 1 ? some('one')(here) : all(here)),
    })
    s.start()
    await vi.waitFor(() => expect(s.drawn()).toEqual(['one']))
    s.plan({ youSee: 'Judges, too.' })
    s.drawings.again(s.conversation(), TOKEN)
    expect(s.drawn()).toEqual([])
    expect(s.row()).toMatchObject({ status: 'drawing', ideas: null, begunAgain: true })
    await s.over()
    const did = s.platform.did().filter((one) => one === 'open' || one === 'remove')
    expect(did).toEqual(['open', 'remove', 'open', 'remove'])
    expect(s.draws[1]).toMatchObject({ ideas: null, done: [] })
    expect(s.draws[1]!.sessions).toEqual({})
    expect(s.draws[1]!.brief).toContain('Judges, too.')
    expect(s.store.mockups(s.id).map((one) => one.planVersion)).toEqual([1, 1, 1])
    expect(s.starts).toHaveLength(1)
  })

  it('what the first still says as it ends is not kept', async () => {
    const s = drawingSetUp({
      async script(here) {
        if (here.n > 1) return all(here)
        here.draws('one')
        await here.stopped()
        here.draws('two', 'three')
        here.on.lost('one', 'late')
        return 'stopped'
      },
    })
    s.start()
    await vi.waitFor(() => expect(s.drawn()).toEqual(['one']))
    s.drawings.again(s.conversation(), TOKEN)
    await s.over()
    expect(s.draws[1]!.done).toEqual([])
    expect(s.row().lost).toEqual({})
  })

  it('a second time, or once they are drawn, or after a redraw was asked for, it does nothing', async () => {
    const s = drawingSetUp()
    s.start()
    await s.over()
    s.drawings.again(s.conversation(), TOKEN)
    expect([s.status(), s.drawn(), s.row().begunAgain]).toEqual(['done', THREE, false])
    const twice = drawingSetUp({ script: some('one') })
    twice.start()
    await vi.waitFor(() => expect(twice.drawn()).toEqual(['one']))
    twice.drawings.again(twice.conversation(), TOKEN)
    await vi.waitFor(() => expect(twice.drawn()).toEqual(['one']))
    twice.drawings.again(twice.conversation(), TOKEN)
    expect(twice.drawn()).toEqual(['one'])
  })

  it('stopped as it begins again: the stop wins', async () => {
    const s = drawingSetUp({ script: some('one') })
    s.start()
    await vi.waitFor(() => expect(s.drawn()).toEqual(['one']))
    s.drawings.again(s.conversation(), TOKEN)
    await s.drawings.stop(s.conversation())
    expect([s.status(), s.draws.length, removes(s)]).toEqual(['stopped', 1, 1])
  })
})

describe('a restart of our server', () => {
  /** Another server over the same file, once the first has let go. */
  async function restarted(s: S, options: Parameters<typeof drawingSetUp>[0] = {}) {
    await s.drawings.close()
    const next = drawingSetUp({
      ...{ ...options, file: s.file, rooms: () => s.platform.rooms },
      platformSessions: s.platformSessions,
    })
    next.tokens.drop(next.id)
    next.drawings.interruptedOnBoot()
    return next
  }

  it('keeps what was drawn; with another token another session draws only the rest, in the room there was', async () => {
    const before = drawingSetUp({ script: some('one') })
    before.start()
    await vi.waitFor(() => expect(before.drawn()).toEqual(['one']))
    before.spent[before.starts[0]!.id] = 1.5
    const s = await restarted(before)
    expect([s.status(), s.drawn()]).toEqual(['interrupted', ['one']])
    expect(removes(before)).toBe(0)
    s.drawings.resume(s.conversation(), 'mft_test_x_another')
    await s.over()
    expect(s.starts).toMatchObject([{ capUsd: 6.5, token: 'mft_test_x_another' }])
    // The platform lets only the token that began it end it (FE-69): it is tried once, and never again.
    const old = before.starts[0]!.id
    expect(s.calls.filter((one) => one === `end ${old}`)).toHaveLength(1)
    expect(s.platformSessions.all[0]).toMatchObject({ id: old, endReason: null })
    s.drawings.redraw(s.conversation(), 'mft_test_x_another', WISH)
    await s.over()
    expect(s.calls.filter((one) => one === `end ${old}`)).toHaveLength(1)
    expect(s.draws[0]).toMatchObject({
      ...{ ideas: IDEAS, done: ['one'], sessions: { one: 'pi-one-1' } },
      work: before.draws[0]!.work,
    })
    expect(s.drawn()).toEqual([...THREE, 'redraw-1'])
  })

  it('after a week, when its room is gone: what was drawn stands, and the rest is drawn in another from the ideas we kept', async () => {
    const before = drawingSetUp({ script: some('one') })
    before.start()
    await vi.waitFor(() => expect(before.drawn()).toEqual(['one']))
    const s = await restarted(before)
    // The platform clears a room that nobody has asked for in 7 days.
    before.platform.kept.clear()
    s.drawings.resume(s.conversation(), 'mft_test_x_another')
    await s.over()
    expect([s.status(), s.drawn()]).toEqual(['done', THREE])
    expect(s.draws).toHaveLength(1)
    expect(s.draws[0]).toMatchObject({ ideas: IDEAS, done: ['one'] })
    expect(before.platform.kept.size).toBe(0)
  })

  it('a redraw that was asked for is drawn after it', async () => {
    const before = drawingSetUp()
    before.start()
    await before.over()
    before.script.now = (here) => here.stopped()
    before.drawings.redraw(before.conversation(), TOKEN, WISH)
    await vi.waitFor(() => expect(before.draws).toHaveLength(2))
    const s = await restarted(before)
    expect(s.status()).toBe('interrupted')
    s.drawings.resume(s.conversation(), TOKEN)
    await s.until('done')
    expect(s.draws[0]!.from).toMatchObject({ id: 'redraw-1', ...WISH })
  })

  it.each(['line', 'away'] as const)(
    'in a wait (%s) it is interrupted too',
    async (status) => {
      const before = drawingSetUp()
      before.start()
      await before.over()
      before.store.keepDrawing({ ...before.row(), status })
      expect((await restarted(before)).status()).toBe('interrupted')
    },
  )

  it('one that waits for its plan goes on waiting; but where the plan had come as we ended, for a token', async () => {
    const before = drawingSetUp({ noList: true })
    before.start()
    const s = await restarted(before)
    expect(s.status()).toBe('waiting-for-plan')
    s.plan()
    expect((await restarted(s)).status()).toBe('interrupted')
  })

  it('begun again, and cut off before it had new ideas: the room with the old ones goes first', async () => {
    const before = drawingSetUp({
      script: (here) => (here.n === 1 ? some('one')(here) : here.stopped()),
    })
    before.start()
    await vi.waitFor(() => expect(before.drawn()).toEqual(['one']))
    before.drawings.again(before.conversation(), TOKEN)
    await vi.waitFor(() => expect(before.draws).toHaveLength(2))
    const s = await restarted(before)
    const had = removes(before)
    s.drawings.resume(s.conversation(), TOKEN)
    await s.until('done')
    expect(removes(before)).toBe(had + 2)
  })

  it('a stop with no token cannot take its room away, and says so; with one it does, and draws nothing', async () => {
    const before = drawingSetUp({ script: some('one') })
    before.start()
    await vi.waitFor(() => expect(before.drawn()).toEqual(['one']))
    const s = await restarted(before)
    await expect(s.drawings.stop(s.conversation())).rejects.toThrow('no token')
    s.tokens.put(s.id, TOKEN)
    await s.drawings.stop(s.conversation())
    expect(before.platform.kept.size).toBe(0)
    expect([s.status(), s.draws.length, s.starts.length]).toEqual(['stopped', 0, 0])
  })

  it('work that has gone on without them, as a build, is not interrupted but over', async () => {
    const before = drawingSetUp({ script: some('one') })
    before.start()
    await vi.waitFor(() => expect(before.drawn()).toEqual(['one']))
    before.store.setState(before.id, 'building')
    const s = await restarted(before)
    expect(s.status()).toBe('stopped')
    s.drawings.resume(s.conversation(), TOKEN)
    expect(s.status()).toBe('stopped')
  })

  it('what was drawn in one mode is shown, and gone on with, in that mode alone', async () => {
    const mock = drawingSetUp({ readyMade: true })
    mock.start()
    await mock.over()
    expect(mock.drawings.draws(mock.conversation())).toBe(true)
    const edge = await restarted(mock)
    expect(edge.drawings.draws(edge.conversation())).toBe(false)
    expect(() => edge.drawings.redraw(edge.conversation(), TOKEN, WISH)).toThrow()
    const real = drawingSetUp()
    real.start()
    await real.over()
    const mocked = await restarted(real, { readyMade: true })
    expect(mocked.drawings.draws(mocked.conversation())).toBe(false)
  })

  // Both directions: a server with one file goes from either mode to the other.
  it.each([
    ['edge’s, in mock mode', false],
    ['mock mode’s, at edge', true],
  ])(
    'a row of %s is left alone: nothing is drawn, and its room not taken for gone',
    async (_, readyMade) => {
      const before = drawingSetUp({ readyMade, script: some('one') })
      before.start()
      await vi.waitFor(() => expect(before.drawn()).toEqual(['one']))
      const s = await restarted(before, { readyMade: !readyMade })
      expect(s.status()).toBe('interrupted')
      const row = s.row()
      s.drawings.resume(s.conversation(), TOKEN)
      s.drawings.again(s.conversation(), TOKEN)
      expect(() => s.drawings.redraw(s.conversation(), TOKEN, WISH)).toThrow(
        'MOCKUP_UNKNOWN',
      )
      s.store.keepDrawing({ ...row, status: 'waiting-for-plan' })
      s.drawings.start(s.conversation(), TOKEN)
      s.store.keepDrawing(row)
      s.tokens.put(s.id, TOKEN)
      await s.drawings.stop(s.conversation())
      await new Promise((done) => setTimeout(done, 20))
      expect([s.draws, s.calls]).toEqual([[], []])
      expect(s.row()).toMatchObject({ status: 'stopped', readyMade, hasRoom: true })
      // Its own kind of server finds it as it was.
      const own = await restarted(s, { readyMade })
      own.drawings.resume(own.conversation(), TOKEN)
      await own.until('done')
      expect(own.drawn()).toEqual(THREE)
    },
  )

  it('ends while an old room is still to go, and another drawing waits for that: it waits for neither', async () => {
    const s = drawingSetUp({
      waits: { soonMs: [5], againMs: [5] },
      rooms: () => ({
        remove: async () => {
          throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
        },
      }),
    })
    const said = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    s.start()
    await vi.waitFor(() => expect(removes(s)).toBeGreaterThan(1))
    s.drawings.redraw(s.conversation(), TOKEN, WISH)
    const isOver = await Promise.race([
      s.drawings.close().then(() => true),
      new Promise((done) => setTimeout(() => done(false), 500)),
    ])
    expect(isOver).toBe(true)
    expect(s.row().hasRoom).toBe(true)
    said.mockRestore()
  })
})

it('an app deleted in the middle: nothing more is kept or asked, and its room goes', async () => {
  const s = drawingSetUp({ script: some('one') })
  s.start()
  await vi.waitFor(() => expect(s.drawn()).toEqual(['one']))
  s.store.forgetApp(s.conversation().projectId!)
  await vi.waitFor(() => expect(s.platform.kept.size).toBe(0))
  expect(s.draws).toHaveLength(1)
})
