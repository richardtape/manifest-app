import { afterEach, describe, expect, it, vi } from 'vitest'
import { RoomWait } from '../builders/rooms.js'
import { ModelError } from '../model/client.js'
import { PlatformRefusal } from '../platform/refusal.js'
import { dumpAll } from '../store/testing.js'
import {
  all,
  drawingSetUp,
  IDEAS,
  TOKEN,
  type Here,
  type Script,
} from './drawings.testing.js'
import { remember } from './live.js'

/** STUCK IS TOLD FROM SLOW BY A SIGN: whether the files of a design are as they never were before. */
afterEach(() => void vi.restoreAllMocks())
const THREE = ['one', 'two', 'three']
const away = () => new ModelError('MODEL_UNREACHABLE', null)
const platformAway = () => new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
const brokeOff = () =>
  new ModelError('MODEL_UNREACHABLE', null, null, null, null, null, true)

/** What stands in the room of each design, as its files were last changed. */
function room() {
  const there: Record<string, number> = {}
  let at = 0
  const says = (on: Here['on'], id: string) =>
    on.sign(id, id in there ? `sign-${there[id]}` : null)
  return {
    /** As the drawer does: what stands as each is asked for, and after its pi, which writes in those that `moves` names. */
    asked({ on }: Here, moves: string[], ids = THREE) {
      for (const id of ids) says(on, id)
      for (const id of moves) there[id] = at += 1
      for (const id of ids) says(on, id)
    },
    /** Another room, and nothing in it. */
    lost: () => THREE.forEach((id) => delete there[id]),
  }
}

describe('a design’s count of goings-on', () => {
  it('our models away after every paid answer, and nothing of it changes: it is given up, and not paid for for ever', async () => {
    const at = room()
    const s = drawingSetUp({
      script(here) {
        here.pays()
        at.asked(here, here.n === 1 ? ['one'] : [])
        if (here.n < 40) throw away()
      },
    })
    s.start()
    await s.over()
    expect([s.status(), s.draws.length]).toEqual(['failed', 5])
    expect(s.row().goes).toEqual({ one: 4, two: 4, three: 4 })
  })

  it.each([
    ['our models away', away],
    ['answers that break off', brokeOff],
    ['another session wanted', () => new ModelError('MODEL_ANSWER_INVALID', 400)],
    ['the platform away', platformAway],
  ])(
    '%s again and again, with more of each there every time: none is lost',
    async (_, what) => {
      const at = room()
      const s = drawingSetUp({
        costs: Array(20).fill(0.1),
        script(here) {
          here.pays()
          at.asked(here, THREE)
          if (here.n < 15) throw what()
          here.draws()
        },
      })
      s.start()
      await s.over()
      expect([s.status(), s.draws.length, s.drawn()]).toEqual(['done', 15, THREE])
      expect(s.row().lost).toEqual({})
    },
  )

  it('is each one’s own: the one that moves on goes on, and the one that does not is lost', async () => {
    const at = room()
    const s = drawingSetUp({
      script(here) {
        here.pays()
        at.asked(here, ['one', 'two'])
        if (here.n < 8) throw brokeOff()
        here.draws()
      },
    })
    s.start()
    await s.over()
    expect(s.drawn()).toEqual(['one', 'two'])
    expect(s.row().lost).toEqual({
      three: expect.stringMatching(/4 times.*MODEL_UNREACHABLE/),
    })
  })

  it('begins again once it has changed, and not before', async () => {
    const at = room()
    const s = drawingSetUp({
      script(here) {
        here.pays()
        at.asked(here, [4, 5].includes(here.n) ? THREE : [])
        throw brokeOff()
      },
    })
    s.start()
    await s.over()
    // Three for nothing, two that changed it, and four.
    expect([s.status(), s.draws.length]).toEqual(['failed', 9])
  })

  it('what was written in a room that is lost each time is no getting on', async () => {
    const at = room()
    const s = drawingSetUp({
      script(here) {
        here.pays()
        at.asked(here, THREE)
        at.lost()
        if (here.n < 20) throw new RoomWait({ kind: 'rooms' })
      },
    })
    s.start()
    await s.over()
    // The fourth might have stood, so it is asked for once more.
    expect([s.status(), s.draws.length]).toEqual(['failed', 5])
  })

  it.each([
    ['its room, or the platform, went', platformAway, true],
    ['it began in an empty room', away, false],
  ])(
    'three for nothing, and the fourth gets on as %s: if that stands, it is drawn',
    async (_, what, stood) => {
      const s = drawingSetUp({
        costs: Array(20).fill(0.1),
        script(here) {
          here.pays()
          const says = (word: string | null) =>
            THREE.forEach((id) => here.on.sign(id, word))
          says(here.n === 4 && !stood ? null : here.n < 5 ? 'a' : 'b')
          if (here.n < 4) throw away()
          says('b')
          if (here.n === 4) throw what()
          if (here.n < 7) throw away()
          here.draws()
        },
      })
      s.start()
      await s.over()
      expect([s.status(), s.draws.length, s.drawn()]).toEqual(['done', 7, THREE])
    },
  )

  it('nor is a room that is empty where the last one had something in it', async () => {
    const at = room()
    const s = drawingSetUp({
      script(here) {
        here.pays()
        at.asked(here, THREE)
        if (here.n === 1) throw away()
        at.lost()
        if (here.n < 20) throw new RoomWait({ kind: 'rooms' })
      },
    })
    s.start()
    await s.over()
    // One that got on, the four that came to nothing, and one more, for the last of them might have stood.
    expect([s.status(), s.draws.length]).toEqual(['failed', 6])
  })

  it('nor is filling the room, which goes with all that is in it', async () => {
    const at = room()
    const s = drawingSetUp({
      script(here) {
        here.pays()
        at.asked(here, THREE)
        at.lost()
        if (here.n < 20) throw new PlatformRefusal('ROOM_TOO_LARGE', 413)
      },
    })
    s.start()
    await s.over()
    expect([s.status(), s.draws.length]).toEqual(['failed', 4])
  })

  it.each<[string, (n: number) => [string | null, string], () => Error, number]>([
    ['to and fro between two', (n) => (n % 2 ? ['b', 'a'] : ['a', 'b']), away, 6],
    ['the same again in each new room', () => [null, 'a'], away, 5],
    ['another each time, in a room that is empty again', (n) => [null, `${n}`], away, 6],
    [
      'the same again, in a room that is lost every second time',
      (n) => (n % 2 ? [null, 'a'] : ['a', 'a']),
      platformAway,
      5,
    ],
  ])('its files go %s: that is no getting on', async (_, files, what, asked) => {
    const s = drawingSetUp({
      costs: Array(40).fill(0.1),
      script(here) {
        here.pays()
        const [before, after] = files(here.n)
        for (const id of THREE) here.on.sign(id, here.n === 1 ? null : before)
        for (const id of THREE) here.on.sign(id, after)
        if (here.n < 30) throw what()
      },
    })
    s.start()
    await s.over()
    expect([s.status(), s.draws.length]).toEqual(['failed', asked])
  })

  it('the ideas that come at the last asking are a getting on: the three are drawn', async () => {
    const s = drawingSetUp({
      script(here) {
        here.pays()
        if (here.n === 4) here.on.ideas(IDEAS)
        if (here.n < 7) throw away()
        here.draws()
      },
    })
    s.start()
    await s.over()
    expect([s.status(), s.drawn(), s.row().lost]).toEqual(['done', THREE, {}])
  })

  it('once the last is given up nothing is waited for, nor said to be', async () => {
    const againMs = [5]
    const said: (string | undefined)[] = []
    const s = drawingSetUp({
      waits: { againMs },
      script(here) {
        here.pays()
        if (here.n === 4) {
          said.length = 0
          againMs[0] = 60_000
        }
        throw away()
      },
    })
    const keep = s.store.keepDrawing
    s.store.keepDrawing = (drawing) => {
      said.push(drawing.status)
      keep(drawing)
    }
    s.start()
    await s.over()
    expect([s.draws.length, new Set(said)]).toEqual([4, new Set(['drawing', 'failed'])])
  })

  it('a redraw has its own', async () => {
    const at = room()
    const script: Script = (here) => {
      if (here.orders.from === undefined) return all(here)
      here.pays()
      at.asked(here, here.n < 12 ? ['redraw-1'] : [], ['redraw-1'])
      throw away()
    }
    const s = drawingSetUp({ script })
    s.start()
    await s.over()
    s.drawings.redraw(s.conversation(), TOKEN, { from: 'one', words: 'bigger' })
    await s.over()
    expect([s.draws.length, s.row().redraws]).toEqual([15, 0])
  })
})

it('what the room says of its files is compared, and neither kept nor logged', async () => {
  const said = (['log', 'warn', 'error', 'info'] as const).map((how) =>
    vi.spyOn(console, how).mockImplementation(() => undefined),
  )
  const s = drawingSetUp({
    script(here) {
      here.pays()
      here.on.sign('one', 'a-word-of-the-room')
      here.on.sign('one', 'another-word-of-the-room')
      if (here.n === 1) throw away()
      here.draws()
    },
  })
  s.start()
  await s.over()
  expect(JSON.stringify(dumpAll(s.file))).not.toContain('word-of-the-room')
  expect(JSON.stringify(said.map(({ mock }) => mock.calls))).not.toContain(
    'word-of-the-room',
  )
})

it('the commands that were stuck are counted in our records, over every asking', async () => {
  const s = drawingSetUp({
    script(here) {
      here.pays()
      here.on.stuck(here.n)
      if (here.n < 3) throw away()
      here.draws()
      here.on.stuck(1)
    },
  })
  s.start()
  expect(s.row().stuck).toBe(0)
  await s.over()
  expect(s.row().stuck).toBe(1 + 2 + 3 + 1)
})

it('of the words of a design’s files the last are kept, and no more', () => {
  const live = { signs: new Map<string, Set<string>>() }
  for (let n = 0; n < 1_000; n += 1) remember(live, 'one', [`${n}`])
  const kept = [...live.signs.get('one')!]
  expect([kept.length, kept.at(-1)]).toEqual([200, '999'])
})
