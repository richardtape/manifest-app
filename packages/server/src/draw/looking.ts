import { JOB, WORKSPACE, type Pipe } from '../builders/index.js'
import type { PageIs } from './ideas.js'

/** One line of a few numbers. More is not what we asked for. */
const SAID_MOST = 1000
/** In the place of the design that they begin as a copy of. */
const NONE = '-'

/** How many pages of a design are there, of those it will have. */
export type PagesThere = { id: string; ready: number; of: number }

/**
 * HOW FAR EACH DESIGN IS, WHILE IT IS DRAWN: a small program of ours (kit/written.mjs) counts the pages that are there, now
 * and then, and its numbers are told. It is for people to see that something is going on, and for nothing else, so nothing
 * waits for a look, and one that fails says nothing.
 *
 * NO LOOK IS EVER ENDED BY US in an ordinary way, for a room is stopped when nobody can see that a program has gone
 * (builders/pi/room-program.ts): a look must never cost a drawing its room. The program ends by itself; while one has not,
 * there is no other. Only what prints on and on is ended, as anything in there would be.
 *
 * `run`: a program in the drawing's room.
 */
export function looking({
  run,
  everyMs,
  told,
}: {
  run(command: string[]): Pipe
  everyMs: number
  /** All that one look found, together: each telling is a whole frame to the page. */
  told(pages: PagesThere[]): void
}) {
  let timer: ReturnType<typeof setInterval> | undefined
  let isOver = false
  const left = new Set<string>()

  async function look(pages: PageIs[], from: string | null) {
    const ids = [...left]
    const pipe = run([
      ...['node', `${JOB}/written.mjs`, WORKSPACE, from ?? NONE, ids.join(',')],
      ...pages.map(({ key }) => key),
    ])
    let said = ''
    let length = 0
    for await (const line of pipe.lines) {
      length += line.length + 1
      if (length <= SAID_MOST) said += line
      else pipe.end('calmly')
    }
    if ((await pipe.closed) !== 0 || isOver || length > SAID_MOST) return
    const counts = countsIn(said, ids.length, pages.length)
    const there = counts.map((ready, n) => ({ id: ids[n]!, ready, of: pages.length }))
    // One may have been drawn as we looked.
    const still = there.filter(({ id }) => left.has(id))
    if (still.length > 0) told(still)
  }

  return {
    /** These are drawn from now on. `from`: the design that they begin as a copy of. */
    at(ids: string[], pages: PageIs[], from: string | null = null) {
      for (const id of ids) left.add(id)
      let isLooking = false
      clearInterval(timer)
      timer = setInterval(() => {
        if (isLooking || left.size === 0) return
        isLooking = true
        look(pages, from)
          .catch(() => undefined)
          .finally(() => (isLooking = false))
      }, everyMs)
      timer.unref()
    },
    done: (id: string) => void left.delete(id),
    /** Nothing is asked, and nothing told, after this. It waits for nobody. */
    over() {
      isOver = true
      clearInterval(timer)
    },
  }
}

/** So many numbers, none above what there is to count; none at all when one is not. */
function countsIn(said: string, many: number, most: number): number[] {
  let counts: unknown
  try {
    counts = JSON.parse(said)
  } catch {
    return []
  }
  const isCount = (one: unknown) =>
    Number.isInteger(one) && (one as number) >= 0 && (one as number) <= most
  return Array.isArray(counts) && counts.length === many && counts.every(isCount)
    ? (counts as number[])
    : []
}
