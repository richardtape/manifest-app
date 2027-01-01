import { mustWait, type Pipe, type Place } from '../builders/index.js'
import { RoomWait } from '../builders/rooms.js'

/** What one of our own small programs answered. `code` null: it printed more than it may, and `lines` is what came before. */
export interface Ran {
  code: number | null
  lines: string[]
}
/**
 * `most`: characters of it. `ms`: how long it may give no sign, at first. `answers`: the codes that are one, when not all are.
 * `tries`: how often it is asked before it is a wait.
 */
export interface Asks {
  most: number
  ms: number
  answers?: number[]
  tries?: number
}

/**
 * ONE OF OUR OWN SMALL PROGRAMS GAVE NO ANSWER, in a room that stands. It says nothing of what was asked: so it is a wait, as
 * for a room, which is stopped and begun again. Nothing of a design's is counted for it (course.ts).
 */
export class Unanswered extends RoomWait {
  constructor() {
    super({ kind: 'rooms' })
    this.name = 'Unanswered'
  }
}
/** So often it is asked in a room as it is, each time with twice as long to give a sign. */
const MOST_TRIES = 3
const AGAIN_MS = 5_000

export type Programs = ReturnType<typeof programsIn>

/**
 * THE PROGRAMS OF ONE DRAWING, in its room, each to an end that we have seen. What one prints is a stranger's: it is held
 * here within a limit, and never logged.
 *
 * `during`: waits for something, until the drawing is over. `againMs`: before one is asked again.
 */
export function programsIn(
  place: Place,
  work: string,
  during: <T>(what: Promise<T>) => Promise<T>,
  againMs = AGAIN_MS,
) {
  /** Each until all of its end is over: one that went by itself may have left something that runs. */
  const running = new Set<Pipe>()
  let over = false

  function start(command: string[]): Pipe {
    // A moment after the end, by somebody who had not heard of it: nothing may begin then.
    if (over) throw new Error('this drawing is over')
    const pipe = place.run(work, command)
    running.add(pipe)
    return pipe
  }

  /** Its code; or the wait that the place throws, when nobody could say that it has gone. */
  async function codeOf(pipe: Pipe): Promise<number> {
    const code = await pipe.closed
    running.delete(pipe)
    if (code !== null) return code
    await place.there(work)
    throw mustWait(place)
  }

  /** Once, to its end; `late` when it gave no sign for so long that we ended it. */
  async function once(
    command: string[],
    most: number,
    ms: number,
  ): Promise<Ran | 'late'> {
    const pipe = start(command)
    const lines: string[] = []
    let left = most
    let ours: 'late' | 'long' | null = null
    const end = (why: 'late' | 'long') => {
      if (ours !== null) return
      ours = why
      pipe.end('calmly')
    }
    const silent = setTimeout(() => end('late'), ms)
    async function read() {
      for await (const line of pipe.lines) {
        silent.refresh()
        left -= line.length + 1
        if (left < 0) end('long')
        else if (ours === null) lines.push(line)
      }
      return codeOf(pipe)
    }
    try {
      const code = await during(read())
      // Said again, for what a closure sets is not seen here.
      const how = ours as 'late' | 'long' | null
      return how === 'late' ? how : { code: how === null ? code : null, lines }
    } finally {
      clearTimeout(silent)
    }
  }

  return {
    start,

    /** Ends it and all that it started. Once this is answered none of that runs, and what it wrote is whole. */
    async gone(pipe: Pipe): Promise<number> {
      pipe.end('calmly')
      return during(codeOf(pipe))
    },

    /**
     * ONE OF OUR OWN, ASKED UNTIL IT ANSWERS. One that we ended for its silence, or that ended with no code that is an answer,
     * has said nothing, and never that something is not there: it is asked again after a moment. When the room has gone,
     * that is thrown, as for any program; and `Unanswered` when it stands, and there is no answer to be had in it.
     */
    async ran(
      command: string[],
      { most, ms, answers, tries = MOST_TRIES }: Asks,
    ): Promise<Ran> {
      for (let n = 1; ; n += 1) {
        const its = await once(command, most, ms * 2 ** (n - 1))
        if (
          its !== 'late' &&
          (its.code === null || (answers?.includes(its.code) ?? true))
        )
          return its
        await during(place.there(work))
        console.warn(
          `One of our small programs gave no answer in a drawing’s room (${its === 'late' ? 'no sign of it' : its.code}), so it is asked again.`,
        )
        if (n >= tries) throw new Unanswered()
        await during(new Promise((done) => setTimeout(done, againMs * n)))
      }
    },

    /** All of them, at once, and what they started, as for a Stop. Nothing begins after this. */
    async end(): Promise<void> {
      over = true
      await Promise.all(
        [...running].map((pipe) => {
          pipe.end()
          return pipe.closed
        }),
      )
    },
  }
}
