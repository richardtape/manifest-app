/** How soon a wait sees that they pressed Stop. */
const LOOK_MS = 200

/** So many places, and who has one: the first to ask is the first to have the next that is free. */
export function places(most: number) {
  const held = new Set<string>()
  const waiting: symbol[] = []
  return {
    /** Waits for one, unless this run has one. False: they pressed Stop first, and it has none. */
    async take(run: string, stopped: () => boolean): Promise<boolean> {
      const me = Symbol(run)
      waiting.push(me)
      try {
        while (!held.has(run)) {
          if (stopped()) return false
          if (waiting[0] === me && held.size < most) held.add(run)
          else await new Promise((done) => setTimeout(done, LOOK_MS))
        }
        return true
      } finally {
        waiting.splice(waiting.indexOf(me), 1)
      }
    },
    give: (run: string) => void held.delete(run),
  }
}

/** What is asked of one run, one thing after another. */
export function inTurn() {
  const last = new Map<string, Promise<unknown>>()
  return <T>(run: string, work: () => Promise<T>): Promise<T> => {
    const mine = (last.get(run) ?? Promise.resolve()).then(work, work)
    last.set(run, mine)
    const forget = () => {
      if (last.get(run) === mine) last.delete(run)
    }
    mine.then(forget, forget)
    return mine
  }
}
