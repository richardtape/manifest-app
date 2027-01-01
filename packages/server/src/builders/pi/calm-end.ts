import { setTimeout as pause } from 'node:timers/promises'
import { inTime } from './in-time.js'

/** What kit/ended.mjs ends with when something was still there after the time that it has for a Stop. */
const STILL_THERE = 1
const BETWEEN_MS = 200

/**
 * AN END THAT NOBODY WAITS FOR, `Pipe.end('calmly')`: true once what was to end has been seen to be gone, inside and
 * out. An end for a Stop has 5 seconds for all of it, and a room that cannot show it in that time is stopped whole. On a
 * busy machine an ordinary end may take longer than that, and other work in the same room would be lost with it.
 *
 * False: it was not seen in `ms`, or somebody hurries, or nobody could look. Whoever asked then ends it as for a Stop.
 *
 * `look`: runs ended.mjs once, and answers its code; null when it has none. `closed`: the program's own end.
 */
export async function seenToEnd({
  look,
  closed,
  hurried,
  ms,
}: {
  look: () => Promise<number | null>
  closed: Promise<unknown>
  hurried: Promise<void>
  ms: number
}): Promise<boolean> {
  let over = false
  let sure = false
  async function looks() {
    while (!over) {
      const code = await look()
      if (code === 0) {
        await closed
        sure = true
      }
      if (code !== STILL_THERE) return
      await pause(BETWEEN_MS)
    }
  }
  await inTime(Promise.race([looks(), hurried]), ms)
  over = true
  return sure
}
