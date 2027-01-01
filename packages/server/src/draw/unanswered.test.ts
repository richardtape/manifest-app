import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Pipe, Place } from '../builders/index.js'
import { RoomWait } from '../builders/rooms.js'
import { ModelError } from '../model/client.js'
import { all, drawingSetUp, type Here } from './drawings.testing.js'
import type { Drawn } from './drawer.js'
import { ideasIn } from './ideas.js'
import { inRoom } from './in-room.js'
import { programsIn, Unanswered } from './programs.js'
import {
  designOf,
  draws,
  drawingRoom,
  IDEAS,
  page,
  type PiScript,
} from './room.testing.js'
import { wholeIn } from './whole.js'

/**
 * A SMALL PROGRAM OF OURS THAT GAVE NO ANSWER SAYS NOTHING OF A DESIGN: it is asked again. Nobody is told that a page is not
 * there, and nothing is paid for, for that.
 */
beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => undefined))
afterEach(() => void vi.restoreAllMocks())

/** For real programs on a busy machine; the last of three has four times as long. */
const MS = { stepMs: 700 }
const ALWAYS = 1_000
const isDrawn = (one: string) => one.startsWith('drawn')
const isLost = (one: string) => one.startsWith('lost')
const warned = () =>
  vi.mocked(console.warn).mock.calls.filter(([said]) => /small programs/.test(said))
    .length

describe('in a room that is slow for a moment', () => {
  it.each([
    ['whether a design is whole', 'read-out.mjs'],
    ['which conversations there are', '/sessions/*.jsonl'],
    ['what there is of a design', 'signs.mjs'],
    ['the ideas', 'ideas.json'],
  ])('%s is asked again, and pi is asked nothing for it', async (_, word) => {
    const room = await drawingRoom((pi) => {
      if (pi.design === 'ideas') room.silent.others.set(word, 1)
      return draws(pi)
    }, MS)
    expect(await room.draw()).toBe('done')
    expect(room.told.filter(isDrawn)).toHaveLength(3)
    expect(room.pis.slice(1).map(({ into }) => into)).toEqual(
      Array(3).fill(['--fork', 'ideas']),
    )
    expect(room.silent.others.get(word)).toBe(0)
    expect(warned()).toBe(1)
  })

  it('one that is gone on with goes on in its own conversation', async () => {
    const room = await drawingRoom((pi) => {
      if (pi.design !== 'one' || pi.again > 0) return draws(pi)
      room.silent.others.set('/sessions/*.jsonl', 1)
      return { stop: 'length' }
    }, MS)
    expect(await room.draw()).toBe('done')
    expect(room.of('one')[1]!.into).toEqual(['--session', room.of('one')[0]!.session])
  })

  it('what a redraw is, is asked again, and pi is not told that it did not say', async () => {
    const SAYS = {
      name: 'Another',
      say: 'What it is.',
      organised: 'By date.',
      look: 'Red.',
    }
    const redraws: PiScript = (pi) => {
      const pages = IDEAS.pages.map(({ key, title, who }) => ({
        ...{ file: `${key}.html`, title, for: who },
      }))
      pi.write(
        '/workspace/redraw-1/design.json',
        JSON.stringify({ ...SAYS, signsIn: true, pages }),
      )
      pi.draws('redraw-1')
    }
    const two: Drawn = {
      ...{ id: 'two', design: designOf(1), is: IDEAS.pages, files: [] },
      pages: IDEAS.pages.flatMap(({ key }) =>
        (['laptop', 'phone'] as const).map((size) => ({ key, size, html: page('two') })),
      ),
    }
    const room = await drawingRoom(redraws, MS)
    room.silent.others.set('redraw-1/design.json', 1)
    const from = { designs: [two], from: 'two', id: 'redraw-1', words: 'Larger.' }
    expect(await room.draw({ from })).toBe('done')
    expect([room.pis.length, room.told.filter(isDrawn)]).toEqual([1, ['drawn redraw-1']])
  })
})

describe('in a room that stands, and where one never answers', () => {
  it('the others are drawn, and then it is a wait: none is lost, and later it is drawn with no more of pi', async () => {
    const room = await drawingRoom(draws, { stepMs: 250 })
    room.silent.others.set('read-out.mjs /workspace/one', ALWAYS)
    const error = await room.draw().catch((why: unknown) => why)
    expect(error).toBeInstanceOf(Unanswered)
    expect(room.told.filter(isDrawn).sort()).toEqual(['drawn three', 'drawn two'])
    expect(room.told.filter(isLost)).toEqual([])
    expect(room.pis).toHaveLength(4)

    room.silent.others.clear()
    const sessions = { one: room.of('one')[0]!.session }
    const ideas = IDEAS
    expect(await room.draw({ ideas, sessions, done: ['two', 'three'] })).toBe('done')
    expect(room.told.filter(isDrawn)).toHaveLength(3)
    expect(room.pis).toHaveLength(4)
  }, 20_000)

  it('they press Stop meanwhile: it is stopped, and soon', async () => {
    const room = await drawingRoom(draws, { stepMs: 60_000 })
    room.silent.others.set('read-out.mjs', ALWAYS)
    const drawing = room.draw()
    await vi.waitFor(() => expect(room.silent.asked).toBe(3), 10_000)
    const pressed = performance.now()
    room.wants.stop = true
    expect(await drawing).toBe('stopped')
    expect(performance.now() - pressed).toBeLessThan(5_000)
  }, 20_000)

  it('its room goes meanwhile: that is thrown, and nothing is asked in there any more', async () => {
    const room = await drawingRoom(draws, { stepMs: 60_000 })
    room.silent.others.set('read-out.mjs', ALWAYS)
    const drawing = room.draw().catch((why: unknown) => why)
    await vi.waitFor(() => expect(room.silent.asked).toBe(3), 10_000)
    await room.stops()
    const error = await drawing
    expect(error).toBeInstanceOf(RoomWait)
    expect(error).not.toBeInstanceOf(Unanswered)
    expect([room.silent.asked, room.told.filter(isLost)]).toEqual([3, []])
  }, 20_000)
})

describe('what each of them ends with', () => {
  /** A program for each start: its code, and what it prints. */
  function room(...ends: [number, ...string[]][]) {
    let n = 0
    const place = {
      run() {
        const [code, ...lines] = ends[n++]!
        return {
          ...{ write: () => undefined, end: () => undefined },
          lines: (async function* () {
            yield* lines
          })(),
          closed: Promise.resolve(code),
        } satisfies Pipe
      },
      there: async () => undefined,
    } as unknown as Place
    const during = <T>(what: Promise<T>) => what
    const programs = programsIn(place, 'w', during, 1)
    return {
      asked: () => n,
      in: inRoom(place, programs, { stepMs: 5_000, installMs: 5_000 }),
      whole: wholeIn(programs, during, 5_000),
    }
  }
  const HEADER = JSON.stringify({ type: 'session', id: 'its-own' })

  it('killed: it is asked again, also for a file, the conversations and a whole design', async () => {
    const file = room([137], [0, 'its words'])
    expect([await file.in.file('a'), file.asked()]).toEqual(['its words', 2])
    const talks = room([137], [0, HEADER])
    expect([...(await talks.in.conversations())]).toEqual(['its-own'])
    const design = room([1], [3])
    const draw = {
      ...{ id: 'one', prompt: '', forks: true },
      is: async () => ({ design: designOf(0), is: IDEAS.pages }),
    }
    expect(await design.whole(draw)).toMatchObject({
      why: '6 of its 6 pages were not there',
    })
    expect(design.asked()).toBe(2)
  })

  it('by itself, with its own word that it is not there: that is the answer', async () => {
    const file = room([4])
    expect([await file.in.file('a'), file.asked()]).toEqual([null, 1])
  })

  it('by us, for a design that prints without end: it is told that it is too large, and not that it is not there', async () => {
    const large = 'x'.repeat(7 * 1024 * 1024)
    const design = room([0, large, large])
    const draw = {
      ...{ id: 'one', prompt: '', forks: true },
      is: async () => ({ design: designOf(0), is: IDEAS.pages }),
    }
    const its = await design.whole(draw)
    expect(its).toEqual({
      lacks: [expect.stringContaining('too large together')],
      why: 'its files were too large,',
    })
  })
})

describe('rounds with no answer', () => {
  const silent = (here: Here) => {
    here.pays()
    throw new Unanswered()
  }
  /** What was asked of the platform's rooms, in order. */
  const removes = (s: ReturnType<typeof drawingSetUp>) =>
    s.platform.did().filter((one) => /remove/.test(JSON.stringify(one))).length

  it('the first is free, in the same room; and the count in a row begins again with any that ended otherwise', async () => {
    const s = drawingSetUp({
      costs: Array(20).fill(0.1),
      script(here) {
        here.pays()
        if (here.n === 12) return all(here)
        if (here.n % 2 === 1) throw new Unanswered()
        // It broke off, and something of each was there that had never been.
        for (const id of ['one', 'two', 'three']) {
          here.on.sign(id, `${here.n}`)
          here.on.sign(id, `${here.n} and more`)
        }
        throw new ModelError('MODEL_UNREACHABLE', null, null, null, null, null, true)
      },
    })
    s.start()
    await s.over()
    expect([s.status(), s.draws.length, s.row().lost]).toEqual(['done', 12, {}])
    // The one at its end.
    expect(removes(s)).toBe(1)
  })

  it('a second in a row is counted, and it goes on in a new room, with what was kept and no conversation of the old', async () => {
    const s = drawingSetUp({
      script(here) {
        here.pays()
        if (here.n === 1) here.draws('two')
        if (here.n === 1) here.on.session('one', 'pi-one')
        if (here.n < 3) throw new Unanswered()
        here.draws()
      },
    })
    s.start()
    await s.over()
    expect([s.status(), s.drawn()]).toEqual(['done', ['one', 'two', 'three']])
    const [, second, third] = s.draws
    expect(second!.sessions).toMatchObject({ one: 'pi-one' })
    expect([third!.sessions, third!.ideas, third!.done]).toEqual([
      ...[{}, second!.ideas, ['two']],
    ])
    expect(third!.ideas).not.toBeNull()
    expect(removes(s)).toBe(2)
  })

  it('a wait in between, for a room or the platform, is no answer', async () => {
    const s = drawingSetUp({
      script(here) {
        if (here.n === 2) throw new RoomWait({ kind: 'line', place: 1 })
        if (here.n < 4) throw new Unanswered()
        return all(here)
      },
    })
    s.start()
    await s.over()
    expect([s.draws.length, removes(s)]).toEqual([4, 2])
  })

  it('one that never answers is given up in the end, and the others are kept', async () => {
    const s = drawingSetUp({
      costs: Array(40).fill(0.1),
      script(here) {
        here.pays()
        if (here.n === 1) here.draws('one', 'two')
        if (here.n < 40) throw new Unanswered()
      },
    })
    s.start()
    await s.over()
    expect([s.status(), s.draws.length, s.drawn()]).toEqual(['done', 8, ['one', 'two']])
    expect(s.row().lost).toEqual({
      three: expect.stringMatching(/4 times.*ROOM_UNANSWERED/),
    })
  })

  it('nor is it a getting on that pi wrote other files in each new room, which nobody could read: 8 rounds, 4 paid for', async () => {
    let [files, paid] = ['', 0]
    const s = drawingSetUp({
      costs: Array(40).fill(0.1),
      // In the order of drawer.ts: what there is, pi when it has no conversation there, what there is then, and the reading.
      script(here) {
        if (here.n === 1) here.draws('one', 'two')
        if (here.n === 40) return
        const isNew = here.orders.sessions['three'] === undefined
        here.on.sign('three', isNew ? null : files)
        if (isNew) {
          here.pays()
          paid += 1
          here.on.session('three', `pi-${here.n}`)
          files = `the files of ${here.n}`
          here.on.sign('three', files)
        }
        throw new Unanswered()
      },
    })
    s.start()
    await s.over()
    expect([s.draws.length, paid, s.drawn()]).toEqual([8, 4, ['one', 'two']])
    expect(Object.keys(s.row().lost)).toEqual(['three'])
  })

  it('and so it is with the drawer itself', async () => {
    const room = await drawingRoom(
      (pi) => {
        draws(pi)
        // Other words each time, as a real pi has.
        if (pi.design === 'three') pi.write('/workspace/three/style.css', `${pi.again}`)
      },
      { stepMs: 250 },
    )
    room.silent.others.set('read-out.mjs /workspace/three', ALWAYS)
    const s = drawingSetUp({
      script: ({ n, orders, on }) =>
        n > 12
          ? undefined
          : room.drawer.draw({ ...orders, rooms: room.orders().rooms }, on),
      rooms: (real) => ({
        async remove(...given) {
          await room.remove()
          return real.remove(...given)
        },
      }),
    })
    s.start()
    await vi.waitFor(() => expect(s.status()).toBe('done'), 60_000)
    expect([s.draws.length, room.of('three').length]).toEqual([8, 4])
    expect([s.drawn(), Object.keys(s.row().lost)]).toEqual([['one', 'two'], ['three']])
  }, 70_000)

  it('and with none drawn it has failed, which may be tried again', async () => {
    const s = drawingSetUp({ costs: Array(40).fill(0.1), script: silent })
    s.start()
    await s.over()
    expect([s.status(), s.draws.length]).toEqual(['failed', 8])
  })

  it('from the first on it is said to be a wait, also once the room is open again, until a model answers', async () => {
    const seen: (string | undefined)[] = []
    const s = drawingSetUp({
      script(here) {
        seen.push(s.status())
        if (here.n === 1) throw new Unanswered()
        here.pays()
        seen.push(s.status())
        here.draws()
      },
    })
    s.start()
    await s.over()
    expect(seen).toEqual(['drawing', 'away', 'drawing'])
  })
})

it('in a new room it is drawn from the ideas that were kept, and pi is not told that anything is missing', async () => {
  const room = await drawingRoom(draws, { stepMs: 250 })
  room.silent.others.set('read-out.mjs /workspace/one', ALWAYS)
  expect(await room.draw().catch((why: unknown) => why)).toBeInstanceOf(Unanswered)
  const [first] = room.of('one')
  await room.remove()
  room.silent.others.clear()
  expect(await room.draw({ ideas: IDEAS, sessions: {}, done: ['two', 'three'] })).toBe(
    'done',
  )
  const [, next, ...more] = room.of('one')
  expect([next!.prompt, next!.into, more]).toEqual([first!.prompt, [], []])
  expect(ideasIn(room.read('/workspace/ideas.json'))).toEqual(IDEAS)
  expect([room.pis.length, room.told.filter(isLost)]).toEqual([5, []])
  expect(room.told.filter(isDrawn)).toHaveLength(3)
}, 20_000)
