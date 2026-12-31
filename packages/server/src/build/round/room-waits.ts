import { isDeepStrictEqual } from 'node:util'
import type { RoomWait } from '../../builders/rooms.js'
import { waitFor as againIn } from '../../model/again.js'
import type { TraceEntry } from '../../runtime/trace.js'
import type { RunDetail } from '../../store/db.js'
import { FAULT_MS, LINE_MS, PLACE_MS } from '../rounds.js'
import type { modelSessions } from '../session.js'
import type { Rounding } from './context.js'
import type { NeedsThem } from './endings.js'
import { detail, isOutage, isQuiet, type Live } from './live.js'
import type { signals } from './signals.js'

type Ended = Extract<TraceEntry, { kind: 'wait' }>['ended']

/** A wait for a room that is over, as the trace has it. */
export const waitEntry = (
  { on, since }: NonNullable<RunDetail['waited']>,
  now: Date,
  ended: Ended,
): TraceEntry => ({ kind: 'wait', on, ms: now.getTime() - Date.parse(since), ended })

/**
 * THE PERSON WHO WAITS FOR A ROOM (Rich, 2026-12-30): the platform runs only so many at once, and may have none at all. In
 * either wait we go on trying by ourselves for as long as it takes, as we promised them; it is no problem, so it has no
 * reference; and it says nothing of our models, whose own wait (`RunDetail.away`) goes on beneath it.
 */
export function roomWaits(
  r: Rounding,
  parts: {
    signals: Pick<ReturnType<typeof signals>, 'openWatch'>
    sessions: Pick<ReturnType<typeof modelSessions>, 'atWork' | 'refreshCost'>
  },
) {
  const { deps, waits, tell, builderOf } = r
  const { openWatch } = parts.signals
  const { atWork, refreshCost } = parts.sessions

  /** The wait has ended, if there was one: how long it was is a row, for Rich. Whoever calls saves the run. */
  function over(live: Live, ended: Ended) {
    const d = detail(live)
    const wait = d.waited ?? null
    if (wait === null) return
    d.waited = null
    const now = deps.now()
    tell(live, waitEntry(wait, now, ended))
    // The models had no part in it: of the day that we go on trying them, none of this is counted.
    if (d.away != null) {
      const since = Date.parse(d.away.since) + now.getTime() - Date.parse(wait.since)
      d.away = { ...d.away, since: new Date(since).toISOString() }
    }
  }

  function asks(live: Live) {
    live.askedAt = deps.now().getTime()
  }
  /** A room, or a place in the line for one: the token may open rooms. */
  function mayOpen(live: Live) {
    const d = detail(live)
    if (d.roomForbidden === true) d.roomForbidden = false
  }
  function inLine(live: Live) {
    mayOpen(live)
    live.placeAt = live.askedAt
    live.roomless = 0
  }

  /** There is a room. What the page said of the wait goes now, and not at the model's first answer. */
  function hasRoom(live: Live) {
    live.renewed = false
    live.placeAt = null
    mayOpen(live)
    if (!isQuiet(live)) return
    over(live, 'room')
    atWork(live)
    // Left out while nobody was at work (`isQuiet`).
    openWatch(live)
    void refreshCost(live, true)
  }

  /** What they were told of the line, while it is so: the platform keeps a place for a while, whatever we met since. */
  function placeKept(live: Live): RoomWait['needs'] | null {
    const { needs } = detail(live)
    if (!isQuiet(live) || needs?.kind !== 'line' || live.placeAt === null) return null
    return deps.now().getTime() - live.placeAt < PLACE_MS ? needs : null
  }

  /**
   * Whether a leg ended in a fault that ends no wait: one that passes, at a try of ours, in a wait for a room, for our
   * models, or for a platform that may have only just begun again. Not for ever: one that is all we were answered for an hour is ours to mend, so they are told of it. Asked once
   * as each leg ends, since any other end begins the hour anew. In a wait for our models, only for a builder that works in
   * rooms: any other is refused.
   */
  function passes(live: Live, { code, passing }: NeedsThem): boolean {
    const isTry =
      isQuiet(live) ||
      isOutage(live) ||
      (live.unanswered && builderOf(live).inRooms === true)
    if (!passing || code === null || !isTry) {
      live.fault = null
      return false
    }
    const now = deps.now().getTime()
    if (live.fault?.code !== code) live.fault = { code, since: now }
    if (now - live.fault.since >= (waits.faultMs ?? FAULT_MS)) return false
    if (!live.logged.has(code)) {
      live.logged.add(code)
      console.warn(`Work that waits met a fault of the platform’s, and waits on: ${code}`)
    }
    return true
  }

  /**
   * Which of the two waits a leg ended in; null for neither. At a try for a room, the platform away, or a fault that
   * passes, is no other thing to tell them: we are in line still, or else cannot start just now, and go on trying. Our
   * models away is another, with a wait of its own (`awayIs`, ending.ts), but not while the place may still be ours.
   */
  function waitOf(
    live: Live,
    { needs }: NeedsThem,
    passes: boolean,
  ): RoomWait['needs'] | null {
    if (needs.kind === 'line') return needs
    const none = { kind: 'rooms' } as const
    if (needs.kind === 'rooms') return placeKept(live) ?? none
    if (!isQuiet(live)) return null
    if (needs.kind === 'unreachable' && needs.what === 'model') return placeKept(live)
    return needs.kind === 'unreachable' || passes ? (placeKept(live) ?? none) : null
  }

  /** The wait, kept with the round. False: it is as it was, so nothing is to be saved or said. */
  function wait(live: Live, needs: RoomWait['needs']): boolean {
    const d = detail(live)
    const isSame = isQuiet(live) && isDeepStrictEqual(d.needs, needs)
    if (needs.kind === 'rooms') live.roomless += 1
    if (d.waited?.on !== needs.kind) {
      over(live, 'other')
      d.waited = { on: needs.kind, since: deps.now().toISOString() }
    }
    // A model we could not reach may be away still: its problem is the same one then.
    if (d.away != null && d.reference !== null)
      d.away = { ...d.away, reference: d.reference }
    d.needs = needs
    d.reference = null
    live.held = []
    return !isSame
  }

  /**
   * How long before the next try. A place in the line is soon lost: so that is counted from the last asking, however
   * slow the try was since. A platform with no room is not asked so often.
   */
  function nextIn(live: Live): number {
    const soon = waits.lineMs ?? LINE_MS
    if (detail(live).needs?.kind !== 'line' && live.roomless > 1)
      return againIn(live.roomless - 1, waits.againMs)
    const gone = deps.now().getTime() - live.askedAt
    return Math.min(soon, Math.max(0, soon - gone))
  }

  return { asks, inLine, over, hasRoom, passes, waitOf, wait, nextIn }
}
