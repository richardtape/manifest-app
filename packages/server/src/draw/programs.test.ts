import { expect, it } from 'vitest'
import type { Pipe, Place } from '../builders/index.js'
import { RoomWait } from '../builders/rooms.js'
import { programsIn } from './programs.js'

/** A program that went by itself, and something it started, which goes only when we let it. */
function left() {
  let goes: (code: number | null) => void = () => {}
  let ending: Promise<number | null> | null = null
  const pipe: Pipe = {
    write: () => undefined,
    lines: (async function* () {})(),
    get closed() {
      return Promise.resolve(0).then((code) => ending ?? code)
    },
    end: () => void (ending ??= new Promise((done) => (goes = done))),
  }
  const place = {
    run: () => pipe,
    there: async () => undefined,
    wait: () => new RoomWait({ kind: 'rooms' }),
  } as unknown as Place
  return { place, goes: (code: number | null) => goes(code) }
}
const tick = () => new Promise((done) => setTimeout(done, 5))

it('the end waits for what a program left behind, also when the drawing was over as that was ended', async () => {
  const { place, goes } = left()
  const over = new Error('over')
  let halt: (why: Error) => void = () => {}
  const halted = new Promise<never>((_, no) => (halt = no))
  halted.catch(() => undefined)
  const programs = programsIn(place, 'w', (what) => Promise.race([halted, what]))
  const pipe = programs.start(['pi'])
  await tick()
  const gone = programs.gone(pipe)
  halt(over)
  await expect(gone).rejects.toBe(over)
  let isOver = false
  const end = programs.end().then(() => (isOver = true))
  await tick()
  expect(isOver).toBe(false)
  goes(137)
  await end
  expect(() => programs.start(['pi'])).toThrow('this drawing is over')
})

it('one that nobody saw go is the wait for a room, and never a code', async () => {
  const { place, goes } = left()
  const programs = programsIn(place, 'w', (what) => what)
  const gone = programs.gone(programs.start(['pi']))
  goes(null)
  await expect(gone).rejects.toBeInstanceOf(RoomWait)
})

it.each([
  ['prints without end', 'x'.repeat(50), 1_000, 60_000],
  ['never ends', '', 1_000, 40],
])(
  'one of our own that %s is ended, and nothing of it is kept',
  async (_what, line, most, ms) => {
    let isEnded = false
    let said = 0
    const pipe: Pipe = {
      write: () => undefined,
      lines: (async function* () {
        while (!isEnded && said < 5_000) {
          await tick()
          if (line === '') continue
          said += 1
          yield line
        }
      })(),
      closed: Promise.resolve(137),
      end: () => void (isEnded = true),
    }
    const place = { run: () => pipe } as unknown as Place
    const programs = programsIn(place, 'w', (what) => what)
    expect(await programs.ran(['cat'], most, ms)).toEqual({ code: null, lines: [] })
    expect(said).toBeLessThan(30)
  },
)
