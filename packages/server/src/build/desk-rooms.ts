import type { Rooms } from '../builders/rooms.js'
import type { PlatformRooms } from '../platform/rooms.js'
import type { Live } from './round/live.js'

/** Whose room it is. The token and the session are asked for at each call: Carry on brings others. */
interface Whose {
  token(): string
  projectId: string
  /** The run's id, by which the platform knows the room (`work`). */
  run: string
  /** The model session of now; null once nothing may be opened. */
  session(): { id: string; key: string } | null
}

/** What a desk lends (`Desk.rooms`). Its `open` ends with the session, at Stop, and as the leg begins to close. */
export function deskRooms(
  platform: PlatformRooms,
  live: Live,
  lent: NonNullable<Live['lent']>,
): Rooms {
  const rooms = bound(platform, {
    token: () => live.token,
    projectId: live.projectId,
    run: live.run.id,
    session: () => (live.stopped || lent.shut !== null ? null : live.session),
  })
  return {
    ...rooms,
    open(ask) {
      const opening = rooms.open(ask)
      // For the leg's end (steps/writing.ts). The last one is enough: it waits for those before it.
      lent.opening = opening.catch(() => undefined)
      return opening
    },
  }
}

/** The room of a run that nobody is at work on, for whoever stops it or takes it away: nothing opens it. */
export function roomsWithNoDesk(
  platform: PlatformRooms,
  { token, projectId, run }: { token: string; projectId: string; run: string },
): Rooms {
  return bound(platform, { token: () => token, projectId, run, session: () => null })
}

/** The platform's rooms, bound to one run. The room's id is known here alone, and never stored. */
function bound(platform: PlatformRooms, whose: Whose): Rooms {
  const { projectId, run: work } = whose
  /** Once `open` or `find` has answered it, until `remove`. */
  let known: string | null = null
  let last: Promise<unknown> = Promise.resolve()

  /**
   * What learns, changes or forgets which room there is, one at a time and in the order it was called: so there are
   * never two searches at once, and what follows an `open` acts on the room it made.
   */
  function inTurn<T>(one: () => Promise<T>): Promise<T> {
    const mine = last.then(one)
    last = mine.catch(() => undefined)
    return mine
  }
  const find = async () => (known ??= await platform.find(whose.token(), projectId, work))
  /** For what goes on by itself once the room is known, and holds up nothing after it. */
  async function there() {
    return needed(await inTurn(find))
  }
  async function rest() {
    const id = await find()
    if (id !== null) await platform.rest(whose.token(), id)
  }

  return {
    open: (ask) =>
      inTurn(async () => {
        const session = whose.session()
        if (session === null) throw ended()
        try {
          const opened = await platform.open(whose.token(), projectId, {
            ...ask,
            work,
            sessionId: session.id,
            key: session.key,
          })
          if (opened.state !== 'waiting') known = opened.roomId
          // Never its id, which is ours.
          if (whose.session() !== null)
            return opened.state === 'waiting' ? opened : { state: opened.state }
        } catch (error) {
          if (whose.session() !== null) throw error
        }
        // They pressed Stop, or the leg closed, while the platform was at it. Whoever hears that it threw thinks of no
        // room: so it is stopped here, also one whose answer was lost. If that fails, a `rest` of theirs tries again.
        await rest().catch(() => undefined)
        throw ended()
      }),
    runs: async () => known !== null && platform.runs(whose.token(), known),
    async set(to) {
      const id = await there()
      await platform.set(whose.token(), id, to)
    },
    async put(where, files) {
      const id = await there()
      await platform.put(whose.token(), id, where, files)
    },
    run: (command) => platform.run(whose.token(), needed(known), command),
    door: (after, on) => platform.door(whose.token(), needed(known), after, on),
    rest: () => inTurn(rest),
    remove: () =>
      inTurn(async () => {
        const id = await find()
        // Before it is answered: a removal whose answer was lost may have been done, and the next call looks again.
        known = null
        if (id !== null) await platform.remove(whose.token(), id)
      }),
  }
}

/** As the desk's `model` says it. */
const ended = () => new Error('the model session has ended')

function needed(id: string | null): string {
  if (id === null) throw new Error('there is no room for this run, or none known yet')
  return id
}
