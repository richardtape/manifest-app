import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'

/**
 * WHETHER A COMMAND OF pi's IS GETTING ANYWHERE. pi's `bash` waits for a command for ever, so one that never returns,
 * as a server started in the foreground, would hold the work up for good; and a limit on its time alone would end
 * an honest long one. So it is looked at once a minute, and ended only when it printed nothing and it and all it
 * started did next to no work for 10 minutes together. A server that waits still ticks a little: that is nothing.
 * Nor is what it took to start: a program's time until it was first looked at is not counted at the first look.
 *
 * A download may be slow, and silent, and take no processor time: so what the container receives is work too. It is
 * all of the container's, not the command's alone, since Linux does not say whose it was; so something else that
 * downloads can keep a command that waits, for the hour below at most.
 *
 * Behind it, an hour for any one command, since a server that prints a line now and then looks like progress.
 *
 * Counted in looks, and not between two times on a clock, so that a laptop that slept ends nothing.
 */
export const LIMITS = {
  /** Between two looks, in milliseconds. */
  every: 60_000,
  /** Processor time under this between two looks, in seconds, is none. */
  work: 1,
  /**
   * So many bytes received between two looks are work: about 2 KB a second. A browser left open made 48 KB as it
   * started, and then 1 KB a minute (measured, 2026-12-23). A database's own talk with the app is never counted: it
   * does not come from outside.
   */
  bytes: 128 * 1024,
  /** Ended after so many looks in a row at which it did nothing, or after so many in all. */
  idle: 10,
  longest: 60,
}

/** As pi runs a command (its `BashOperations`). */
export type Exec = (
  command: string,
  cwd: string,
  options: {
    onData: (data: Buffer) => void
    signal?: AbortSignal
    timeout?: number
    env?: NodeJS.ProcessEnv
  },
) => Promise<{ exitCode: number | null }>

const MARK = 'MFA_PI_COMMAND'
/** Linux says processor time in hundredths of a second. */
const TICKS = 100

/** The processor time of each process that a command began, in seconds, by its id; null when it cannot be looked at. */
export function processorTime(mark: string): Map<number, number> | null {
  const all = new Map<number, { parent: number; seconds: number; its: boolean }>()
  try {
    for (const name of readdirSync('/proc')) {
      if (!/^\d+$/.test(name)) continue
      try {
        // After the name, which may hold a `)`. Its own time, and that of what it started and saw end.
        const stat = readFileSync(`/proc/${name}/stat`, 'utf8')
        const parts = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
        const ticks = parts.slice(11, 15).reduce((sum, one) => sum + Number(one), 0)
        const its = readFileSync(`/proc/${name}/environ`, 'utf8')
          .split('\0')
          .includes(`${MARK}=${mark}`)
        all.set(Number(name), { parent: Number(parts[1]), seconds: ticks / TICKS, its })
      } catch {
        // It ended as we looked, or is not pi's user's.
      }
    }
  } catch {
    return null
  }
  const found = new Set([...all].filter(([, { its }]) => its).map(([pid]) => pid))
  for (let before = -1; before !== found.size;) {
    before = found.size
    for (const [pid, { parent }] of all) if (found.has(parent)) found.add(pid)
  }
  return new Map([...found].map((pid) => [pid, all.get(pid)!.seconds]))
}

/** From Linux's own table, /proc/net/dev: what came from outside. Null when it names no such way in. */
export function receivedIn(table: string): number | null {
  const each = table.split('\n').flatMap((line) => {
    const [, name, bytes] = /^\s*([^\s:]+):\s*(\d+)/.exec(line) ?? []
    return name === undefined || name === 'lo' ? [] : [Number(bytes)]
  })
  return each.length === 0 ? null : each.reduce((sum, one) => sum + one, 0)
}
/** Null when it cannot be looked at. */
function received(): number | null {
  try {
    return receivedIn(readFileSync('/proc/net/dev', 'utf8'))
  } catch {
    return null
  }
}

const minutes = (looks: number, every: number) => Math.round((looks * every) / 60_000)
const HOW =
  'A server never returns: start the app with run-app, and run anything else that waits in the background.'

/** pi's own way to run a command, with an eye on it. All that pi sees of one that returns is as it was. */
export function watched(
  exec: Exec,
  { every, work, bytes, idle, longest } = LIMITS,
  timeOf = processorTime,
  bytesOf = received,
): Exec {
  return async (command, cwd, options) => {
    const mark = randomUUID()
    const ours = new AbortController()
    let printed = false
    let still = 0
    let looks = 0
    let before: Map<number, number> | null = null
    let had = bytesOf()
    let why: string | null = null
    const look = () => {
      looks += 1
      const now = timeOf(mark)
      const has = bytesOf()
      let did = 0
      // One that began since the last look counts from its beginning: a command may be many short ones.
      if (before !== null)
        for (const [pid, seconds] of now ?? []) did += seconds - (before.get(pid) ?? 0)
      // Not to have seen it is no sign that it does nothing.
      const came = has === null || had === null ? null : has - had
      const waits = now !== null && came !== null && did < work && came < bytes
      still = waits && !printed ? still + 1 : 0
      printed = false
      before = now ?? before
      had = has
      if (still >= idle)
        why = `This command printed nothing and did nothing for ${minutes(idle, every)} minutes, so it was ended.`
      else if (looks >= longest)
        why = `This command ran for ${minutes(longest, every)} minutes, the longest that one may, so it was ended.`
      if (why !== null) ours.abort()
    }
    const looking = setInterval(look, every)
    const { signal } = options
    try {
      return await exec(command, cwd, {
        ...options,
        onData(data) {
          printed = true
          options.onData(data)
        },
        signal:
          signal === undefined ? ours.signal : AbortSignal.any([signal, ours.signal]),
        env: { ...(options.env ?? process.env), [MARK]: mark },
      })
    } catch (error) {
      // pi's own stop, its own time limit and a fault stay what they are.
      if (why === null || signal?.aborted === true) throw error
      options.onData(Buffer.from(`\n[${why} ${HOW}]\n`))
      // As `timeout` ends: an ordinary failure, with all that the command had printed.
      return { exitCode: 124 }
    } finally {
      clearInterval(looking)
    }
  }
}
