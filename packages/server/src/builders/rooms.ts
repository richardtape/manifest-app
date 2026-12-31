import type { Pipe, PlatformRooms } from '../platform/rooms.js'

/** `openAgentRoom`'s orders, but for what our side knows: whose room it is, and on which session. */
export type RoomAsk = Omit<
  Parameters<PlatformRooms['open']>[2],
  'work' | 'sessionId' | 'key'
>

/** This run has no room, or none that is known yet: thrown where a call needs one. */
export class NoRoom extends Error {
  constructor() {
    super('there is no room for this run, or none known yet')
    this.name = 'NoRoom'
  }
}

/**
 * THE WORK MUST WAIT FOR A ROOM: thrown from a `go`, as a `Refusal` is. `line`: all are taken, and `place` is this run's
 * in the line, from 1. `rooms`: there is none to be had now, or the one there was has gone. The round asks again by
 * itself, by beginning the leg again, for as long as it takes, and says neither a room nor a place to anybody.
 */
export class RoomWait extends Error {
  constructor(readonly needs: { kind: 'line'; place: number } | { kind: 'rooms' }) {
    super(needs.kind === 'line' ? 'in line for a room' : 'no room to be had now')
    this.name = 'RoomWait'
  }
}

/**
 * THE ROOM OF ONE RUN on the platform, as the desk lends it (`Desk.rooms`): `PlatformRooms` without the token, the
 * project, the session, its key and the room's id, which our side fills in (build/desk-rooms.ts). A run has one room at
 * most, in every leg and after a restart: `open` finds the one there is.
 *
 * WHAT YOU MAY CALL AT ONCE. `open`, `rest` and `remove` are done one after another, in the order they are called, in
 * every leg of the run: a `rest` called while an `open` is under way stops the room that `open` makes, and one you
 * called as you closed, and did not wait for, is over before the next leg's `open` begins. `set` and `put` begin once
 * those before them are over, and hold up nothing after them: a `rest` cuts a long `put` short.
 *
 * What the platform refuses is thrown as its `PlatformRefusal`, or from `open` as a `ModelError` when our models are what
 * is away: throw it on, as what the desk throws.
 */
export interface Rooms {
  /**
   * The room, running, with these orders and the model's key of now: `new`, or `as-it-was` with its files. After
   * `waiting`, ask again every few seconds: a place in the line is lost after 30. One that threw, or that waits, spoils
   * nothing: ask again.
   *
   * It throws once they pressed Stop, and from when `close` is called, also when that came while it was under way: a
   * room it had got is first stopped again. One that threw before that may have made a room whose answer was lost, so
   * `rest` as you close, whatever `open` said, and before your own `Builder.open` throws.
   */
  open(
    ask: RoomAsk,
  ): Promise<{ state: 'new' | 'as-it-was' } | { state: 'waiting'; place: number }>
  /** Whether it runs. False too before an `open` was answered here, and once it is gone. */
  runs(): Promise<boolean>
  /** Throws `NoRoom` when this run has none, and the platform's refusal when it is gone. */
  set(to: Parameters<PlatformRooms['set']>[2]): Promise<void>
  /** Written over what is there, in a room that runs. Throws as `set` does. */
  put(
    where: Parameters<PlatformRooms['put']>[2],
    files: Parameters<PlatformRooms['put']>[3],
  ): Promise<void>
  /** One program in the room. Before an `open` was answered here, or once it is known to be gone, it throws `NoRoom`. */
  run(command: string[]): Pipe
  /**
   * Each call at the room's door after the one numbered `after`, until the function it answers is called. It
   * throws as `run` does. A socket that breaks before a first line is asked for again from the same `after`: with one that
   * means "from now on", what was said meanwhile is lost. `on` must do all it does before it returns: a promise it
   * answers is heard by nobody, so one that rejects would be a fault nobody catches.
   */
  door(after: number, on: Parameters<PlatformRooms['door']>[3]): () => void
  /** Ends what runs there and keeps its files. With no room, one that is stopped or one that is gone, it does nothing. */
  rest(): Promise<void>
  /**
   * Takes it away, with all that is in it. With no room, or one that is gone, it does nothing. The next `open` makes a
   * new one.
   */
  remove(): Promise<void>
}
