import type { Builder } from '../builder.js'
import { working } from './leg.js'
import type { Place } from './place.js'
import { whereFrom } from './where.js'
import type { Timing } from './work.js'

const TIMING: Timing = { lookMs: 250, quietMs: 10 * 60_000 }

/**
 * pi, AS ONE OF OUR BUILDERS: a coding agent in a container of its own for each piece of work, which writes the app
 * as files and tries it there. Our server saves what it made, through the desk as any builder does. Making this
 * starts nothing, and asks Docker nothing: a `go` does.
 */
export function pi(place: Place, timing: Partial<Timing> = {}): Builder {
  /** The runs with a leg that has begun: what clears the others leaves these alone. */
  const inUse = new Set<string>()
  return {
    name: 'pi',
    /** Rich, 2026-12-23: 5 US dollars a piece of work. */
    limits: { capUsd: 5, durationMinutes: 240 },
    wantsDetail: false,
    mayAddPackages: true,
    open(job, desk) {
      const { run } = desk
      const leg = working(place, job, desk, { ...TIMING, ...timing })
      let hasPlace = false
      /** Nobody need wait for it: the next `up` of this run waits its turn. */
      const rest = () => {
        if (!hasPlace) return
        hasPlace = false
        void place
          .rest(run)
          .catch(() => console.warn('pi’s containers could not be stopped.'))
      }
      return {
        ...leg,
        async go(instruction) {
          hasPlace = true
          inUse.add(run)
          const went = await leg.go(instruction)
          // The app is built and put on its address now, which may take minutes: somebody else's work may have the
          // place meanwhile. The next `go` brings it up again.
          if (went.kind === 'done') rest()
          return went
        },
        async close() {
          try {
            await leg.close()
          } finally {
            // pi has gone, which is all that the person need wait for.
            rest()
            inUse.delete(run)
          }
        },
      }
    },
    places: {
      unsaved: (its) => whereFrom(its).saving !== null,
      sweep: async (keep) =>
        (await place.sweep((run) => inUse.has(run) || keep(run))).left,
      rest: async (run) => (inUse.has(run) ? undefined : place.rest(run)),
      down: (run) => place.down(run),
    },
  }
}
