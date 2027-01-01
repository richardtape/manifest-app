import { mustWait, type Pipe, type Place } from '../builders/index.js'

/** What came of one of our own small programs. `code` null: it was ended by us, for what it printed or for its time. */
export interface Ran {
  code: number | null
  lines: string[]
}
export type Programs = ReturnType<typeof programsIn>

/**
 * THE PROGRAMS OF ONE DRAWING, in its room, each to an end that we have seen. What one prints is a stranger's: it is held
 * here within a limit, and never logged.
 *
 * `during`: waits for something, until the drawing is over.
 */
export function programsIn(
  place: Place,
  work: string,
  during: <T>(what: Promise<T>) => Promise<T>,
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

  return {
    start,

    /** Ends it and all that it started. Once this is answered none of that runs, and what it wrote is whole. */
    async gone(pipe: Pipe): Promise<number> {
      pipe.end('calmly')
      return during(codeOf(pipe))
    },

    /** One of our own to its end: at most `most` characters of it, and for so long. */
    async ran(command: string[], most: number, ms: number): Promise<Ran> {
      const pipe = start(command)
      const lines: string[] = []
      let left = most
      let isOurs = false
      const end = () => {
        isOurs = true
        pipe.end('calmly')
      }
      const late = setTimeout(end, ms)
      async function read() {
        for await (const line of pipe.lines) {
          left -= line.length + 1
          if (left >= 0) lines.push(line)
          else if (!isOurs) end()
        }
        return codeOf(pipe)
      }
      try {
        const code = await during(read())
        return isOurs ? { code: null, lines: [] } : { code, lines }
      } finally {
        clearTimeout(late)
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
