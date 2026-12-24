import { isAsking } from './recovery.js'

/** Past so many tools at once, more are a stranger's. */
const MANY_TOOLS = 100

/**
 * THE TOOLS pi RUNS NOW, each a sign that it is at work, though it may print nothing for minutes. But not for ever: a
 * command that does not return would be a sign as long as our server lives. In pi's container one that gets nowhere is
 * ended, and any one after an hour (kit/agent/lib/progress.ts). Behind that, one under way for `most` is no sign any
 * more, whatever it prints.
 *
 * Its time is counted in pulses, and not between two times on a clock: a laptop that slept has not worked.
 */
export function toolsAtWork(pulse: number, most: number) {
  const ran = new Map<string, number>()
  const fresh = (pulses: number) => pulses * pulse < most
  return {
    /** One that asks us is no work of pi's, and is not counted: it waits for our answer. */
    began(id: string | null, name: unknown) {
      if (id !== null && !isAsking(name) && ran.size < MANY_TOOLS) ran.set(id, 0)
    },
    /** What one says is a sign, unless it has run for too long. */
    isSign: (id: string | null) => fresh((id === null ? 0 : ran.get(id)) ?? 0),
    ended: (id: string | null) => void (id !== null && ran.delete(id)),
    clear: () => ran.clear(),
    /** One pulse later: whether any of them is a sign still. */
    pulse() {
      for (const [id, pulses] of ran) ran.set(id, pulses + 1)
      return [...ran.values()].some(fresh)
    },
  }
}
