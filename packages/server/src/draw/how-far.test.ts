import { describe, expect, it, vi } from 'vitest'
import { PlatformRefusal } from '../platform/refusal.js'
import { dumpAll } from '../store/testing.js'
import type { DrawEvents, DrawOrders } from './drawer.js'
import { designOf, drawingSetUp, IDEAS, TOKEN } from './drawings.testing.js'
import type { PagesThere } from './looking.js'
import { readyMade } from './ready-made.js'

/** HOW FAR THE DESIGNS ARE, while they are drawn: told to the page as it changes, and kept nowhere. */
type S = ReturnType<typeof drawingSetUp>
const howFar = (s: S) => s.drawings.howFar(s.id)

describe('how far a drawing is', () => {
  it('is what it was last told, of the designs still to come, and said only as it changes', async () => {
    let on!: DrawEvents
    const s = drawingSetUp({
      script: (here) => {
        on = here.on
        here.pays()
        on.ideas(IDEAS)
        return here.stopped()
      },
    })
    expect(howFar(s)).toEqual([])
    s.start()
    await vi.waitFor(() => expect(s.draws).toHaveLength(1))
    await vi.waitFor(() => expect(s.row().ideas).not.toBeNull())
    expect(howFar(s)).toEqual([])
    const before = s.heard.changed
    on.written([{ id: 'two', ready: 1, of: 3 }])
    on.written([{ id: 'one', ready: 0, of: 3 }])
    on.written([{ id: 'two', ready: 1, of: 3 }])
    expect(s.heard.changed).toBe(before + 2)
    expect(howFar(s)).toEqual([
      { id: 'one', ready: 0, of: 3 },
      { id: 'two', ready: 1, of: 3 },
    ])
    expect(JSON.stringify(dumpAll(s.file))).not.toMatch(/"ready"|"of"/)
    // All of one look at once, for it is a whole frame to the page: those that are news are kept, and it is said once.
    const one = { id: 'one', ready: 1, of: 3 }
    on.written([one, { id: 'two', ready: 1, of: 3 }, { id: 'three', ready: 2, of: 3 }])
    expect(s.heard.changed).toBe(before + 3)
    expect(howFar(s).map(({ ready }) => ready)).toEqual([1, 1, 2])
    on.written([])
    expect(s.heard.changed).toBe(before + 3)
    on.drawn(designOf('two'))
    await vi.waitFor(() => expect(s.drawn()).toEqual(['two']))
    const kept = s.heard.changed
    on.written([{ id: 'two', ready: 3, of: 3 }])
    on.written([{ id: 'four', ready: 3, of: 3 }])
    expect(s.heard.changed).toBe(kept)
    expect(howFar(s)).toEqual([one, { id: 'three', ready: 2, of: 3 }])
    await s.drawings.stop(s.conversation())
    const stopped = s.heard.changed
    on.written([{ id: 'one', ready: 2, of: 3 }])
    expect(s.heard.changed).toBe(stopped)
    expect(howFar(s)).toEqual([])
  })

  it('begins again with the drawing, and with its room', async () => {
    let old!: DrawEvents
    const s = drawingSetUp({
      script: (here) => {
        here.pays()
        here.on.ideas(IDEAS)
        if (here.n > 1) return here.stopped()
        old = here.on
        old.written([{ id: 'one', ready: 2, of: 3 }])
        return here.stopped()
      },
    })
    s.start()
    await vi.waitFor(() => expect(howFar(s)).toHaveLength(1))
    s.drawings.again(s.conversation(), TOKEN)
    old.written([{ id: 'one', ready: 3, of: 3 }])
    expect(howFar(s)).toEqual([])
    await vi.waitFor(() => expect(s.draws).toHaveLength(2))
    expect(howFar(s)).toEqual([])
    // A room that is too full goes, with all that was written in it.
    const full = drawingSetUp({
      script: (here) => {
        here.pays()
        here.on.ideas(IDEAS)
        if (here.n > 1) return here.stopped()
        here.on.written([{ id: 'one', ready: 2, of: 3 }])
        throw new PlatformRefusal('ROOM_TOO_LARGE', 413)
      },
    })
    full.start()
    await vi.waitFor(() => expect(full.draws).toHaveLength(2))
    expect(howFar(full)).toEqual([])
  })
})

it('mock mode’s own tells steps that could be true: each goes up, the first is the first, and none passes its end', async () => {
  const told: string[] = []
  const on = {
    ideas: () => undefined,
    written: (pages: PagesThere[]) =>
      told.push(...pages.map(({ id, ready, of }) => `${id} ${ready}/${of}`)),
    drawn: ({ id }: { id: string }) => void told.push(`${id} drawn`),
    stopped: () => false,
  } as unknown as DrawEvents
  const orders = { done: [] } as unknown as DrawOrders
  await readyMade('mock', 4).draw(orders, on)
  expect(told.filter((one) => one.endsWith('drawn'))).toEqual([
    ...['one drawn', 'two drawn', 'three drawn'],
  ])
  for (const id of ['one', 'two', 'three']) {
    const its = told.filter((one) => one.startsWith(`${id} `))
    const counts = its.slice(0, -1).map((one) => Number(/ (\d)\/4$/.exec(one)![1]))
    expect(its.at(-1)).toBe(`${id} drawn`)
    expect(counts).toEqual([...counts].sort())
    expect(counts.at(-1)).toBe(4)
    expect(Math.min(...counts)).toBeLessThan(2)
  }
  const from = { designs: [], from: 'one', id: 'redraw-1', words: 'w' }
  told.length = 0
  await readyMade('mock', 4).draw({ ...orders, from } as unknown as DrawOrders, on)
  expect(told).toEqual([
    ...['redraw-1 1/4', 'redraw-1 2/4', 'redraw-1 3/4', 'redraw-1 4/4', 'redraw-1 drawn'],
  ])
})
