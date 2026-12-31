import type { Desk } from '../builder.js'
import { inTime } from './in-time.js'
import { aiIn } from './kit/proxy-models.mjs'
import { WORKSPACE } from './paths.js'
import type { Level, Place } from './place-is.js'

/**
 * THE APP'S DATA LEVEL, AS THE ROOM IS TOLD IT: what the app that pi tries may ask the models for hangs on it. A room begins
 * with the level of the app as it is saved; what pi has written since is read in there as it works, and after each
 * `go`, and said when it has changed. Null, which allows least, is a file that nobody can make a level of.
 *
 * NOTHING HERE ENDS pi's WORK, or holds it up while pi is at it: a level that could not be read or said is looked at
 * again at the next look, and our log has it once a leg, or once for all the tries of a wait for a room. The end of a `go`
 * does wait, at a Stop too, for a level that is being sent: as long as the platform may take to answer, and the run's turn
 * before it (`over`).
 */
const FILE = 'manifest.yaml'
/** Far more than any manifest.yaml: as the kit has it, for its own reading of the same file. */
const MOST = 64 * 1024
const LEVELS: readonly NonNullable<Level>[] = ['low', 'medium', 'high', 'very-high']

/**
 * What is there may be anything of pi's, a pipe or a folder too: only a file that can be read is, and only so much of it.
 * One byte more than tells that it is too large, for the last may be a line feed, which `lines` leaves out.
 */
const LEVEL_READS = `if [ -f "$1" ] && [ -r "$1" ]; then head -c ${MOST + 2} "$1"; fi`

/** By the names of now, whichever was written; null when it says none that we know. */
export function levelIn(text: string): Level {
  if (Buffer.byteLength(text) > MOST) return null
  const { level } = aiIn(text)
  return LEVELS.find((one) => one === level) ?? null
}

/**
 * What this leaves for the next leg (its part of `Desk.memory`, which last-word.ts keeps): the level of the app at a commit,
 * so that it is not read again; or that it could not be read, and our log has that already.
 */
interface Before {
  saved?: { base: string; level: Level }
  unread?: true
}

/**
 * `levelMs`: between two looks. `levelWaitMs`: how long the end of a `go` waits for its last one, not counting a level
 * that is already being sent.
 */
export function levelsOf(
  place: Place,
  desk: Pick<Desk, 'run' | 'read' | 'base' | 'memory' | 'remember'>,
  { levelMs, levelWaitMs }: { levelMs: number; levelWaitMs: number },
) {
  const { run } = desk
  /** Of the room as it is up now. `said`: what it has; undefined when we cannot be sure. Null: it is not up. */
  let now: { said: Level | undefined; at: number } | null = null
  let looking: Promise<void> | null = null
  let telling: Promise<void> = Promise.resolve()
  let isLogged = false
  /** Of the legs before this: a try in line for a room is a leg, and there may be one every few seconds. */
  const before = () => (desk.memory() ?? {}) as Before

  function failed() {
    if (isLogged) return
    isLogged = true
    console.warn(
      'The level of an app’s data was not read or said, and is looked at again.',
    )
  }

  /**
   * NEVER ENDED BY US: one that could not be seen to end would take the room along, with pi in it. One that does not come
   * back goes with the room, and until then there is no other.
   */
  async function inThere(): Promise<Level> {
    const pipe = place.run(run, ['sh', '-c', LEVEL_READS, 'sh', `${WORKSPACE}/${FILE}`])
    const lines: string[] = []
    let length = 0
    for await (const line of pipe.lines) {
      // All is read, or it would wait for us. Not all is kept.
      if (length <= MOST + 2) lines.push(line)
      length += line.length + 1
    }
    if ((await pipe.closed) !== 0) throw new Error('the file could not be read')
    return levelIn(lines.join('\n'))
  }
  async function look(its: NonNullable<typeof now>) {
    try {
      const level = await inThere()
      // The room is another's by now, or was begun again with a level of its own.
      if (now !== its || level === its.said) return
      its.said = undefined
      const asked = place.level!(run, level)
      telling = asked.catch(() => undefined)
      await asked
      its.said = level
    } catch {
      if (now === its) failed()
    }
  }
  /** One at a time. */
  function begin(): Promise<void> {
    if (now === null) return Promise.resolve()
    now.at = performance.now()
    return (looking ??= look(now).finally(() => (looking = null)))
  }

  /** No more is said, and what was is over: a word that came late would be the next leg's room's. */
  function over(): Promise<void> {
    now = null
    return telling
  }
  return {
    over,
    /** For the `up` that is about to begin: the level of the app as it is saved. Nothing, for a place that has none. */
    async forUp(): Promise<{ level?: Level }> {
      if (place.level === undefined) return {}
      await over()
      const base = desk.base()
      const { saved, unread } = before()
      if (saved?.base === base) return { level: saved.level }
      try {
        const file = await desk.read(FILE)
        const level = 'content' in file ? levelIn(file.content) : null
        desk.remember({ saved: { base, level } } satisfies Before)
        return { level }
      } catch {
        if (unread !== true) failed()
        desk.remember({ unread: true } satisfies Before)
        return { level: null }
      }
    },
    /** It is up, with this. */
    isUp({ level }: { level?: Level }) {
      // The wait is over, if there was one: another says it again.
      if (before().unread === true) desk.remember(undefined)
      if (level !== undefined) now = { said: level, at: -Infinity }
    },
    /** While pi works, at each look at it: waits for nothing. */
    look() {
      if (now !== null && looking === null && performance.now() - now.at >= levelMs)
        void begin()
    },
    /** After a `go`. One under way may have read the file before pi wrote it. */
    async last() {
      const both = (looking ?? Promise.resolve()).then(begin)
      await inTime(both, levelWaitMs)
    },
  }
}
