import { NoRoom, type Rooms } from '../builders/rooms.js'
import { asOfModels } from '../platform/agent-sessions.js'
import { PlatformRefusal } from '../platform/refusal.js'
import type { PlatformRooms } from '../platform/rooms.js'
import { codeOf, ROOM_TOKEN_REFUSED } from './round/endings.js'
import type { Live } from './round/live.js'

/** Whose room it is. The token and the session are asked for at each call: Carry on brings others. */
export interface Whose {
  token(): string
  projectId: string
  /** What the platform knows the room by: a run's id, or a name of its own for work that is no round's. */
  work: string
  /** The model session of now; null once nothing may be opened. */
  session(): { id: string; key: string } | null
}

/** Who is told of each `open`, and of what it answered: nothing, when it throws (round/room-waits.ts). */
export interface RoomsHeard {
  asks(live: Live): void
  inLine(live: Live): void
  hasRoom(live: Live): void
}

/** What a desk lends (`Desk.rooms`). Its `open` ends with the session, at Stop, and as the leg begins to close. */
export function deskRooms(
  platform: PlatformRooms,
  live: Live,
  lent: NonNullable<Live['lent']>,
  heard: RoomsHeard = { asks: () => {}, inLine: () => {}, hasRoom: () => {} },
): Rooms {
  const rooms = bound(platform, {
    token: () => live.token,
    projectId: live.projectId,
    work: live.run.id,
    session: () => (live.stopped || lent.shut !== null ? null : live.session),
  })
  return {
    ...rooms,
    open(ask) {
      heard.asks(live)
      const opening = rooms.open(ask).then((opened) => {
        if (opened.state === 'waiting') heard.inLine(live)
        else heard.hasRoom(live)
        return opened
      })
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
  return bound(platform, {
    token: () => token,
    projectId,
    work: run,
    session: () => null,
  })
}

/**
 * A ROOM FOR WORK THAT IS NO ROUND'S, as a drawing is (draw/drawer.ts). `work` names it on the platform, so it is no
 * run's id, and nobody else's. `session` answers null once nothing may be opened: then `open` throws, and stops a room
 * that it had got meanwhile.
 */
export const roomsFor = (platform: PlatformRooms, whose: Whose): Rooms =>
  bound(platform, whose)

/**
 * THE TURNS OF EACH RUN, or other work, for every binding of it on the same platform's rooms, with a desk or without. A
 * builder may `rest` as it closes and wait for it no more: the next leg has a binding of its own, and the same room. A
 * run is here only while something of it is under way.
 */
const turns = new WeakMap<PlatformRooms, Map<string, Promise<void>>>()

/** After all that was called before it for that run, however that went. */
function inTurnOf<T>(
  platform: PlatformRooms,
  run: string,
  one: () => Promise<T>,
): Promise<T> {
  const lasts = turns.get(platform) ?? new Map<string, Promise<void>>()
  turns.set(platform, lasts)
  const mine = (lasts.get(run) ?? Promise.resolve()).then(one)
  const last: Promise<void> = mine
    .then(
      () => undefined,
      () => undefined,
    )
    .then(() => {
      if (lasts.get(run) === last) lasts.delete(run)
    })
  lasts.set(run, last)
  return mine
}

/** For a test: the runs with something under way. */
export const runsInTurn = (platform: PlatformRooms): string[] => [
  ...(turns.get(platform)?.keys() ?? []),
]

/** The platform's rooms, bound to one piece of work. The room's id is known here alone, and never stored. */
function bound(platform: PlatformRooms, whose: Whose): Rooms {
  const { projectId, work } = whose
  /**
   * Once `open` or `find` has answered it, until `remove`, or until the platform has no such room. Another binding may
   * have removed it meanwhile: then the platform says so, and no id is ever given to a second room.
   */
  let known: string | null = null

  /**
   * What learns, changes or forgets which room there is, one at a time and in the order it was called: so there are
   * never two searches at once, and what follows an `open` acts on the room it made.
   */
  const inTurn = <T>(one: () => Promise<T>) => inTurnOf(platform, work, one)
  const find = async () => (known ??= await platform.find(whose.token(), projectId, work))
  /** For what goes on by itself once the room is known, and holds up nothing after it. */
  async function there() {
    return needed(await inTurn(find))
  }
  /** What was asked of that room: refused because it is gone, its id is forgotten, but never a newer one's. */
  async function of<T>(id: string, asked: Promise<T>): Promise<T> {
    try {
      return await asked
    } catch (error) {
      if (isGone(error) && known === id) known = null
      throw error
    }
  }
  /**
   * `rest` or `remove`, on the room there is. One that is gone may hide a newer: another binding removed it, and the
   * answer to our next `open` was lost. So after an id known from before, it is looked for once.
   */
  async function over(asked: (token: string, id: string) => Promise<void>) {
    for (;;) {
      const fromBefore = known !== null
      const id = await find()
      if (id === null) return
      try {
        return await asked(whose.token(), id)
      } catch (error) {
        unlessGone(error)
        known = null
        if (!fromBefore) return
      }
    }
  }
  const rest = () => over((token, id) => platform.rest(token, id))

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
          if (whose.session() !== null) throw ofOpen(error)
        }
        // They pressed Stop, or the leg closed, while the platform was at it. Whoever hears that it threw thinks of no
        // room: so it is stopped here, also one whose answer was lost. If that fails, a `rest` of theirs tries again.
        await rest().catch((error: unknown) =>
          console.warn(
            `A room opened as its work ended could not be stopped (${codeOf(error)}).`,
          ),
        )
        throw ended()
      }),
    async runs() {
      if (known === null) return false
      return of(known, platform.runs(whose.token(), known)).catch((error: unknown) => {
        unlessGone(error)
        return false
      })
    },
    async set(to) {
      const id = await there()
      await of(id, platform.set(whose.token(), id, to))
    },
    async put(where, files) {
      const id = await there()
      await of(id, platform.put(whose.token(), id, where, files))
    },
    run: (command) => platform.run(whose.token(), needed(known), command),
    door: (after, on) => platform.door(whose.token(), needed(known), after, on),
    rest: () => inTurn(rest),
    remove: () =>
      inTurn(async () => {
        try {
          await over((token, id) => platform.remove(token, id))
        } finally {
          // Refused too: one whose answer was lost may have been done, and the next call looks again.
          known = null
        }
      }),
  }
}

/** Removed by somebody else, or by the platform, which keeps a room for 7 days after its last use. */
const isGone = (error: unknown) => codeOf(error) === 'NOT_FOUND'
function unlessGone(error: unknown) {
  if (!isGone(error)) throw error
}

/**
 * What the platform refused of an `open`: with a code of ours where it is the token that may open none, and as our
 * models' where it is the gateway.
 */
function ofOpen(error: unknown): unknown {
  if (!(error instanceof PlatformRefusal)) return error
  return error.code === 'FORBIDDEN'
    ? new PlatformRefusal(ROOM_TOKEN_REFUSED, error.status, error.requestId)
    : asOfModels(error)
}

/** As the desk's `model` says it. */
const ended = () => new Error('the model session has ended')

function needed(id: string | null): string {
  if (id === null) throw new NoRoom()
  return id
}
