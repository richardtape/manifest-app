import { CAPABLE_MODEL, AT_UBC } from '../../model/client.js'
import type { Builder } from '../builder.js'
import type { Rooms } from '../rooms.js'
import { working } from './leg.js'
import type { Place } from './place.js'
import { whereFrom } from './where.js'
import type { Timing } from './work.js'

const TIMING: Timing = {
  ...{ lookMs: 250, quietMs: 10 * 60_000 },
  ...{ levelMs: 30_000, levelWaitMs: 5_000 },
}

/**
 * Where pi works: one place for the whole server, which knows every run (our own Docker's); or one made over the room
 * that each desk lends (`roomPlace`), which knows that run alone.
 */
export type PlaceFor = Place | ((rooms: Rooms) => Place)

/**
 * pi, AS ONE OF OUR BUILDERS: a coding agent in a place of its own for each piece of work, which writes the app
 * as files and tries it there. Our server saves what it made, through the desk as any builder does. Making this
 * starts nothing, and asks neither Docker nor the platform anything: a `go` does.
 */
export function pi(placeFor: PlaceFor, timing: Partial<Timing> = {}): Builder {
  /** The runs with a leg that has begun: what clears the others leaves these alone. */
  const inUse = new Set<string>()
  /**
   * For a run that nobody is at work on. Null: it works in a room, and nobody lent it, since that takes a token of
   * theirs. It is left to the platform, which stops a room after 45 minutes and takes it away after 7 days, or after 30
   * with a save in doubt.
   */
  const placeOf = (rooms: Rooms | undefined) => {
    if (typeof placeFor !== 'function') return placeFor
    return rooms === undefined ? null : placeFor(rooms)
  }
  return {
    name: 'pi',
    /** 10 US dollars a piece of work: the most that the platform gives one session, unless it is told otherwise. */
    limits: { capUsd: 10, durationMinutes: 240 },
    wantsDetail: false,
    mayAddPackages: true,
    // Our own proxy lets pi ask the one alone (kit/proxy-models.mjs): a room's door, whichever it was opened for.
    asks: typeof placeFor === 'function' ? [CAPABLE_MODEL, ...AT_UBC] : [CAPABLE_MODEL],
    inRooms: typeof placeFor === 'function',
    open(job, desk) {
      const { run } = desk
      const place = typeof placeFor === 'function' ? placeFor(desk.rooms()) : placeFor
      const leg = working(place, job, desk, { ...TIMING, ...timing })
      let hasPlace = false
      /** Nobody need wait for it: the next `up` of this run waits its turn. */
      const rest = () => {
        if (!hasPlace) return
        hasPlace = false
        void place
          .rest(run)
          .catch(() => console.warn('What pi works in could not be stopped.'))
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
      // Not by its conversation, which is kept as pi starts, before it is asked anything.
      begun(its) {
        const { answered, saving } = whereFrom(its)
        return answered || saving !== null
      },
      // Which rooms go, and when, is the platform's: so none is left that should have gone.
      sweep: async (keep) =>
        typeof placeFor === 'function'
          ? []
          : (await placeFor.sweep((run) => inUse.has(run) || keep(run))).left,
      rest: async (run, rooms) =>
        inUse.has(run) ? undefined : placeOf(rooms)?.rest(run),
      down: async (run, rooms) => placeOf(rooms)?.down(run),
    },
  }
}
