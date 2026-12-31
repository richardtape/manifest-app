import type { Rooms } from './rooms.js'

/**
 * WHAT A BUILDER KEEPS OUTSIDE OUR SERVER, a place for each run, by the run's id: pi's containers, or its
 * room on the platform. A place outlives a leg, so that Carry on goes on in it. Which are still wanted is the round's to
 * say (build/places.ts); how one goes is the builder's.
 *
 * `rooms`: that run's room, for whoever has a token of theirs. Without it one that works in a room does nothing, and
 * that is no failure: the platform stops and clears rooms by itself.
 */
export interface Places {
  /**
   * Whether a save from there may have landed without our knowing, by what `Desk.keepPlace` was given:
   * such a place is never taken away, since only it may have that work.
   */
  unsaved(place: string): boolean
  /**
   * Whether a model has answered the builder there, by the same, so that it may have made something. False: nothing is
   * there to lose, and the work may go to another builder (build/round/hand-over.ts).
   */
  begun(place: string): boolean
  /**
   * Takes away every place that `keep` says false for. One in use stays. Answers the runs whose place is left though
   * it should have gone; thrown, when nobody could say which places there are.
   */
  sweep(keep: (run: string) => boolean): Promise<string[]>
  /** Stops what still runs there, and keeps it. One in use goes on. */
  rest(run: string, rooms?: Rooms): Promise<void>
  /** Takes it away, with all that is in it. */
  down(run: string, rooms?: Rooms): Promise<void>
}
