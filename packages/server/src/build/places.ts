import type { Builder } from '../builders/builder.js'
import { OURS_FOR_EVERYBODY, type BuilderChoice } from '../builders/choice.js'
import type { Rooms } from '../builders/rooms.js'
import type { Conversation, Store } from '../store/db.js'
import { roomsWithNoDesk } from './desk-rooms.js'
import type { Rounding } from './round/context.js'
import type { Live } from './round/live.js'

/**
 * WHICH PLACES ARE KEPT (`Places`, builders/places.ts), whoever the builder is. A run's stays after a Stop, a
 * limit, the cap and a restart, for Carry on; it goes once the work is done or set aside, or when nobody has
 * come back to it for 7 days. What cannot be cleared is said in our log, and holds nothing else up: what is ours to
 * clear is tried again at the next sweep, and a room of the platform's is then forgotten, for it clears those itself. With no builder in use that keeps places, nothing here is ever asked for one.
 */
const KEPT_MS = 7 * 24 * 60 * 60_000
const EVERY_MS = 60 * 60_000

type Log = (line: string) => void
const aloud: Log = (line) => console.warn(line)
/** Never the error itself: nobody has said that it holds nothing of the person's. */
const why = (error: unknown) => (error instanceof Error ? error.name : 'unknown')

/** For a round: its place goes when its work is over for good, done or set aside. Nobody waits for that. */
export function placesOver(r: Rounding, log = aloud) {
  const { store } = r.deps
  const { builderNamed } = r.deps

  /**
   * `deleted`: with its app, so there is no row to say what is there. `rooms`: its room, when we hold a token for it.
   * With none a room is left to the platform for good, and the row goes all the same: nobody will go on with it.
   */
  function letGo(id: string, { places }: Builder, deleted: boolean, rooms?: Rooms) {
    if (places === undefined) return
    const place = store.getRun(id)?.place ?? null
    if (!deleted && (place === null || places.unsaved(place))) return
    void places
      .down(id, rooms)
      .then(() => store.forgetPlace(id))
      .catch((error: unknown) =>
        log(`The place of a finished run could not be taken away (${why(error)}).`),
      )
  }
  return {
    /** A change that will not be built: there is no work under way on it. */
    setAside(conversation: Conversation) {
      const run = store.latestRun(conversation.id)
      if (run !== undefined) letGo(run.id, builderNamed(run.builder), false)
    },
    placeOver(live: Live) {
      const { id, status } = live.run
      // Its app was deleted: there is nothing left that its work could be for, nor a row of it.
      const deleted = r.gone(live)
      if (!deleted && status !== 'done') return
      // The rounds' own rooms: so it takes its turn after what its builder asked for as it closed.
      const { token, projectId } = live
      const rooms = roomsWithNoDesk(r.deps.rooms, { token, projectId, run: id })
      letGo(id, r.builderOf(live), deleted, rooms)
    },
  }
}

/** For our server: at its start, then once an hour. */
export function placeKeeper({
  store,
  choice = OURS_FOR_EVERYBODY,
  builderNamed: named,
  now = () => new Date(),
  log = aloud,
  everyMs = EVERY_MS,
}: {
  store: Pick<Store, 'runsWithPlace' | 'forgetPlace' | 'conversationById'>
  choice?: BuilderChoice
  builderNamed: (name: string) => Builder
  now?: () => Date
  log?: Log
  everyMs?: number
}) {
  /** Each builder somebody has, or a run of whose has a place still. */
  const inUse = () =>
    new Set([
      choice.everybody,
      ...Object.values(choice.people),
      ...store.runsWithPlace().map(({ builder }) => builder),
    ])
  /** Read as each is asked about: a run may have begun since the last. */
  function keptBy(name: string, places: NonNullable<Builder['places']>) {
    const oldest = now().getTime() - KEPT_MS
    return store
      .runsWithPlace()
      .filter(
        (run) =>
          run.builder === name &&
          (places.unsaved(run.place) ||
            (run.status !== 'done' &&
              store.conversationById(run.conversationId)?.state !== 'set-aside' &&
              Date.parse(run.updatedAt) > oldest)),
      )
      .map(({ id }) => id)
  }

  /**
   * `first`: containers may still run from before our server began again, and nobody is at work in them. Nothing is asked
   * of a room, since we hold no token here: it is the platform's to stop and to clear, and its row goes as any other's.
   */
  async function tidy(first: boolean) {
    for (const name of inUse())
      try {
        const { places } = named(name)
        if (places === undefined) continue
        const kept = (run: string) => keptBy(name, places).includes(run)
        const left = await places.sweep(kept)
        // Those that never had one too, since it could not be made: else we would look for them for ever.
        for (const { id, builder } of store.runsWithPlace())
          if (builder === name && !kept(id) && !left.includes(id)) store.forgetPlace(id)
        if (!first) continue
        for (const run of keptBy(name, places))
          await places
            .rest(run)
            .catch((error: unknown) =>
              log(`The place of a run could not be stopped (${why(error)}).`),
            )
      } catch (error) {
        log(`The places of finished runs could not be looked at (${why(error)}).`)
      }
  }

  /** Never a fault that ends our server, as when the store has just closed. */
  const tidied = (first: boolean) =>
    tidy(first).catch((error: unknown) =>
      log(`The places of finished runs could not be looked at (${why(error)}).`),
    )
  let timer: ReturnType<typeof setInterval> | null = null
  return {
    tidy: tidied,
    start() {
      void tidied(true)
      timer ??= setInterval(() => void tidied(false), everyMs)
      timer.unref()
    },
    stop() {
      if (timer !== null) clearInterval(timer)
      timer = null
    },
  }
}
