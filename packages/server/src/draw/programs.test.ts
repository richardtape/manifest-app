import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Pipe, Place } from '../builders/index.js'
import { RoomWait } from '../builders/rooms.js'
import { programsIn, Unanswered } from './programs.js'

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

/** A program for each start, as the script has it: what it prints, and the code it ends with, or `silent` until it is ended. */
function each(
  script: (n: number) => {
    lines?: string[]
    code?: number
    silentFor?: number
    stays?: true
  },
  there: () => Promise<void> = async () => undefined,
) {
  const starts: number[] = []
  const at = { alive: 0, looked: 0 }
  const place = {
    run() {
      const { lines = [], code = 0, silentFor = 0, stays } = script(starts.length + 1)
      starts.push(performance.now())
      at.alive += 1
      let end = () => {}
      const ended = new Promise<void>((done) => (end = done))
      let gone: (code: number) => void = () => {}
      const closed = new Promise<number>((done) => (gone = done))
      const pipe: Pipe = {
        ...{ write: () => undefined, closed, end: () => end() },
        lines: (async function* () {
          let isEnded = false
          void ended.then(() => (isEnded = true))
          for (const line of lines) {
            if (silentFor > 0)
              await Promise.race([
                ended,
                new Promise((done) => setTimeout(done, silentFor)),
              ])
            if (isEnded) break
            yield line
          }
          if (stays) await ended
          at.alive -= 1
          gone(stays || isEnded ? 137 : code)
        })(),
      }
      return pipe
    },
    async there() {
      at.looked += 1
      await there()
    },
  } as unknown as Place
  return { place, starts, at }
}
const AT_ONCE = <T>(what: Promise<T>) => what

describe('one of our own small programs', () => {
  beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => undefined))
  afterEach(() => void vi.restoreAllMocks())

  it('prints without end: it is ended, and what came within the limit is all there is', async () => {
    const { place, starts } = each(() => ({
      lines: Array.from({ length: 5_000 }, () => 'x'.repeat(50)),
    }))
    const programs = programsIn(place, 'w', AT_ONCE)
    const { code, lines } = await programs.ran(['cat'], { most: 1_000, ms: 60_000 })
    expect([code, lines.length, starts.length]).toEqual([null, 19, 1])
  })

  it('gives no sign, and then answers as it is asked again, with longer for it: that is its answer', async () => {
    const { place, at, starts } = each((n) =>
      n < 3 ? { lines: ['a', 'b'], stays: true } : { lines: ['whole'], silentFor: 100 },
    )
    const programs = programsIn(place, 'w', AT_ONCE, 1)
    expect(await programs.ran(['cat'], { most: 1_000, ms: 40 })).toEqual({
      ...{ code: 0, lines: ['whole'] },
    })
    // And each time the room was looked at first.
    expect([starts.length, at.looked, at.alive]).toEqual([3, 2, 0])
  })

  it('is slow, and says something now and then: it is left alone for as long as it takes', async () => {
    const { place, starts } = each(() => ({
      ...{ lines: ['1', '2', '3', '4', '5', '6'], silentFor: 30 },
    }))
    const programs = programsIn(place, 'w', AT_ONCE)
    const { code, lines } = await programs.ran(['cat'], { most: 1_000, ms: 90 })
    expect([code, lines.length, starts.length]).toEqual([0, 6, 1])
  })

  it('never answers, in a room that stands: after a few it is a wait, with a pause before each, and never an answer', async () => {
    const { place, at, starts } = each(() => ({ stays: true }))
    const programs = programsIn(place, 'w', AT_ONCE, 30)
    const error = await programs
      .ran(['a word of a stranger’s'], { most: 1_000, ms: 5 })
      .catch((why: unknown) => why)
    expect(error).toBeInstanceOf(Unanswered)
    expect(error).toBeInstanceOf(RoomWait)
    expect([starts.length, at.alive]).toEqual([3, 0])
    expect(starts[1]! - starts[0]!).toBeGreaterThan(30)
    expect(starts[2]! - starts[1]!).toBeGreaterThan(60)
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain('stranger')
  })

  it('ends with what is no answer of its own, as one that was killed: it is asked again', async () => {
    const { place, starts } = each((n) => ({ code: [137, 4][n - 1]! }))
    const programs = programsIn(place, 'w', AT_ONCE, 1)
    const asked = { most: 1_000, ms: 60_000, answers: [0, 4] }
    expect(await programs.ran(['cat'], asked)).toEqual({ code: 4, lines: [] })
    expect(starts).toHaveLength(2)
  })

  it('never answers, for its room has gone: that is what is thrown, at once', async () => {
    const lost = new RoomWait({ kind: 'rooms' })
    const { place, starts } = each(
      () => ({ stays: true }),
      () => Promise.reject(lost),
    )
    const programs = programsIn(place, 'w', AT_ONCE, 1)
    await expect(programs.ran(['cat'], { most: 1_000, ms: 5 })).rejects.toBe(lost)
    expect(starts).toHaveLength(1)
  })

  it('is to be asked again, and they press Stop: it is not', async () => {
    const { place, starts } = each(() => ({ stays: true }))
    const stopped = new Error('stopped')
    let halt: (why: Error) => void = () => {}
    const halted = new Promise<never>((_, no) => (halt = no))
    halted.catch(() => undefined)
    const programs = programsIn(place, 'w', (what) => Promise.race([halted, what]), 50)
    const ran = programs.ran(['cat'], { most: 1_000, ms: 5 })
    ran.catch(() => undefined)
    await vi.waitFor(() => expect(console.warn).toHaveBeenCalled())
    halt(stopped)
    await expect(ran).rejects.toBe(stopped)
    await programs.end()
    await new Promise((done) => setTimeout(done, 120))
    expect(starts).toHaveLength(1)
  })
})
