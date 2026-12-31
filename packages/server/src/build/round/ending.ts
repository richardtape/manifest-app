import { publishState } from '../../api/events.js'
import type { ConversationState } from '../../api/progress.js'
import { Refused } from '../../api/work.js'
import { RoomWait } from '../../builders/rooms.js'
import { AGAIN_MS, AWAY_MS, SOON_MS, waitFor as againIn } from '../../model/again.js'
import { ModelError } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import type { modelSessions } from '../session.js'
import type { Rounding } from './context.js'
import {
  isPassing,
  needs,
  ROOM_TOKEN_REFUSED,
  STOPPED,
  type Ending,
  type NeedsThem,
} from './endings.js'
import { detail, type Live } from './live.js'
import { tellOfLarger } from './own-ai.js'
import type { roomWaits } from './room-waits.js'
import type { signals } from './signals.js'

/**
 * A SAVE THAT IS NEVER ANSWERED, THOUGH ALL ELSE IS, is no outage: it is tried so many times more, and then it is theirs.
 * These are the soon tries (`SOON_MS`), about half a minute in all: a platform that has only just begun has settled by then,
 * and one that takes longer over a save than we wait for it will take as long at the next.
 */
const MOST_LOST = 3

/** How a leg of a round ends, and our own next try. */
export function legEnding(
  r: Rounding,
  parts: {
    signals: ReturnType<typeof signals>
    sessions: ReturnType<typeof modelSessions>
    rooms: ReturnType<typeof roomWaits>
    /** One leg of the round, started again by our own try. */
    begin: (live: Live, trying: boolean) => void
  },
) {
  const { deps, waits, lives, gone, say, reference } = r
  const { store, hub, sessions } = deps
  const { closeWatch } = parts.signals
  const { refreshCost, usedUp, end: endSession } = parts.sessions
  const { begin, rooms } = parts

  /**
   * Why the platform ended this leg's session, if it did: `models_withdrawn` (FE-36: its key is refused
   * for every model), or `member_removed` (the platform's sitting 5: their person was removed from the
   * app, and their tokens on it revoked with it).
   */
  async function endedBecause(live: Live): Promise<string | null> {
    const id = live.session?.id ?? live.run.sessionIds.at(-1)
    if (id === undefined) return null
    const listed = await sessions.list(live.token, live.projectId).catch(() => [])
    return listed.find((s) => s.id === id)?.endReason ?? null
  }

  /**
   * Whether our model was narrowed away from this leg's live session (the platform's sitting 5,
   * `d061ad7`): the key lives on and refuses it alone, with the gateway's `403`. That is a
   * withdrawal as FE-36's was, never an administrator's wait.
   */
  async function narrowedAway(live: Live): Promise<boolean> {
    const id = live.session?.id ?? live.run.sessionIds.at(-1)
    const model = live.run.model
    if (id === undefined || model === null) return false
    const listed = await sessions.list(live.token, live.projectId).catch(() => [])
    const mine = listed.find((s) => s.id === id)
    return mine !== undefined && !mine.models.includes(model)
  }

  /**
   * THEIR TOKEN MAY OPEN NO ROOM: it may be from before there were rooms, so their page is to hand over another, and they
   * are told nothing. When that one may not either, it is refused, and no page mints another unasked. That one is dropped
   * all the same: a page from before there were rooms makes only such tokens, and one loaded since is to hand over a good
   * one at their first Carry on. So is a person's who really may not: one for each press.
   */
  function roomForbidden(live: Live, error: PlatformRefusal): Ending {
    const d = detail(live)
    if (d.roomForbidden === true) {
      deps.tokens.drop(live.conversation.id)
      return needs({ kind: 'refused', code: 'FORBIDDEN' }, 'FORBIDDEN', error.requestId)
    }
    // Stopped, no token is asked for: so the next refusal is the first.
    if (!live.stopped) d.roomForbidden = true
    return needs({ kind: 'token' })
  }

  /** What a refusal nobody in the round answered means for the person. */
  async function fromError(live: Live, error: unknown): Promise<Ending> {
    // m144: a write refused for want of its conversation is no problem of anyone's.
    if (gone(live)) return STOPPED
    if (error instanceof RoomWait) return needs(error.needs)
    if (error instanceof ModelError) {
      const why = error.code === 'MODEL_KEY_REFUSED' ? await endedBecause(live) : null
      if (why === 'models_withdrawn')
        // FE-36: the platform ended it (the app's data rose to a level its model may not serve).
        // Rich: stop and ask first; Carry on starts a new session, on what the app now allows.
        return needs({ kind: 'withdrawn' })
      // The platform's sitting 5: their person was removed from the app, and the token went with it.
      if (why === 'member_removed') return needs({ kind: 'token' })
      // The platform's sitting 5: it narrows the key instead, and our model alone is refused. The
      // same withdrawal, renewed once like it (a new session that still lists it carries on).
      if (error.code === 'MODEL_NOT_AVAILABLE' && (await narrowedAway(live)))
        return needs({ kind: 'withdrawn' })
      // m126: a start the platform refused for the month states its limit, read fresh: the month,
      // never the checkpoint a cached budget read would make of it. Its reset, or the read's when
      // it names none (a spent month says when it comes back).
      if (error.code === 'MODEL_BUDGET_EXHAUSTED' && error.limit !== null)
        return needs(
          {
            kind: 'month',
            resetsAt:
              error.limit.resetsAt ??
              (await sessions.budget(live.token).catch(() => undefined))?.resetsAt ??
              null,
          },
          'MODEL_BUDGET_EXHAUSTED',
          error.requestId,
        )
      // The gateway's 429 is the session's cap or the month alike; an expired key is the
      // session's clock. The budget says which (Decision 9).
      if (error.code === 'MODEL_BUDGET_EXHAUSTED' || error.code === 'MODEL_KEY_REFUSED')
        return usedUp(live, error.requestId)
      if (error.code === 'MODEL_UNREACHABLE')
        return needs(
          { kind: 'unreachable', what: 'model' },
          error.code,
          error.requestId,
          null,
          error.fallback !== null,
        )
      // Carry on re-asks, as from unreachable: a stall is never asked again by itself.
      const smaller = error.fallback === true
      if (error.code === 'MODEL_STALLED')
        return needs({ kind: 'stalled', why: 'quiet', smaller }, error.code)
      if (error.code === 'MODEL_TOO_LONG')
        return needs({ kind: 'stalled', why: 'ceiling', smaller }, error.code)
      return needs(
        { kind: 'refused', code: error.code },
        error.code,
        error.requestId,
        error.reason,
        false,
        isPassing(error),
      )
    }
    if (error instanceof PlatformRefusal) {
      if (error.status === 401) return needs({ kind: 'token' })
      if (error.code === ROOM_TOKEN_REFUSED) return roomForbidden(live, error)
      // The room is what heard first that the platform ended the session: the same two as above.
      if (error.code === 'ROOM_SESSION_INVALID') {
        const why = await endedBecause(live)
        if (why === 'models_withdrawn') return needs({ kind: 'withdrawn' })
        if (why === 'member_removed') return needs({ kind: 'token' })
      }
      // And that it narrowed the session: a room is asked for our model, which the key no longer holds.
      if (error.code === 'ROOM_MODEL_NOT_HELD' && (await narrowedAway(live)))
        return needs({ kind: 'withdrawn' })
      if (error.code === 'PLATFORM_UNAVAILABLE')
        return needs(
          { kind: 'unreachable', what: 'platform' },
          error.code,
          error.requestId,
        )
      return needs(
        { kind: 'refused', code: error.code },
        error.code,
        error.requestId,
        null,
        false,
        isPassing(error),
      )
    }
    if (error instanceof Refused)
      return needs({ kind: 'refused', code: error.code }, error.code)
    console.error(error)
    return needs({ kind: 'refused', code: 'INTERNAL' }, 'INTERNAL')
  }

  /**
   * NEITHER MODEL CAN BE REACHED, OR THE PLATFORM CANNOT, SO WE PAUSE AND TRY AGAIN OURSELVES (Rich, 2026-12-21 and
   * 2026-12-30): which of the two is waited for; null when the end is theirs to answer.
   * At a try of ours that no model has answered, the platform away, or a model that takes the request and says
   * nothing, is the same wait: it is not over. An answer that began and broke off is no wait: a model
   * was reached, and each try would pay for it again. A wait for a room is another (room-waits.ts), and no sign of a
   * model: so what is asked is `unanswered`, and not `trying`. `passes`: a fault that does not end a wait (`rooms.passes`).
   */
  function awayIs(
    live: Live,
    { needs: its, code, brokeOff }: NeedsThem,
    passes: boolean,
  ): 'model' | 'platform' | null {
    if (brokeOff) return null
    const isUnreachable = its.kind === 'unreachable'
    if (live.unanswered)
      return passes || isUnreachable || its.kind === 'stalled' ? 'model' : null
    // The try it met was one of ours for the platform: any other wait has been told of already.
    if (passes) return 'platform'
    if (!isUnreachable) return null
    if (its.what === 'model') return 'model'
    // Any other code is of a build, or a draft, that does not end though the platform is there.
    return code === 'PLATFORM_UNAVAILABLE' ? 'platform' : null
  }

  /**
   * The wait, kept with the round: true while we go on trying. One problem, however many tries; but the platform back, and
   * no model there, is another wait, with a problem and a day of its own.
   */
  function away(live: Live, final: NeedsThem, what: 'model' | 'platform'): boolean {
    const d = detail(live)
    const now = deps.now()
    const isSame = d.away != null && (d.away.what ?? 'model') === what
    if (d.away != null && !isSame) {
      d.away = null
      d.reference = null
    }
    const wait = d.away ?? {
      ...{ since: now.toISOString(), tries: 0 },
      ...(what === 'platform' ? { what } : {}),
    }
    const isDay = now.getTime() - Date.parse(wait.since) >= (waits.awayMs ?? AWAY_MS)
    const resumes = !isDay && live.savesLost <= MOST_LOST
    d.needs = {
      kind: 'unreachable',
      what,
      ...(resumes ? { resumes } : {}),
    }
    d.reference ??= wait.reference ?? null
    if (d.reference === null && final.code !== null)
      d.reference = reference(live, final.code, final.requestId, final.reason)
    d.away = resumes ? { ...wait, tries: wait.tries + 1 } : null
    return resumes
  }

  /** How long before the next try, of either wait. */
  function nextIn(live: Live): number {
    const { tries = 1, what } = detail(live).away ?? {}
    const again = waits.againMs ?? AGAIN_MS
    const soon = what === 'platform' ? (waits.soonMs ?? SOON_MS) : []
    return againIn(tries, [...soon, ...again])
  }

  /**
   * THE NEXT TRY: the round itself, from the move it met, as Carry on would, with nothing pressed. It
   * holds its app all the while, as any round that waits does, so nothing in the line is jumped.
   */
  function tryLater(live: Live, ms: number) {
    live.again = setTimeout(() => {
      live.again = null
      try {
        const id = live.conversation.id
        if (lives.get(id) !== live || live.running || live.stopped || gone(live)) return
        if (hub.busy(id)) return tryLater(live, ms)
        begin(live, true)
      } catch (error) {
        // Never lost without a word: they were told we would carry on.
        console.error(error)
      }
    }, ms)
    live.again.unref()
  }

  const noLater = (live: Live) => {
    if (live.again !== null) clearTimeout(live.again)
    live.again = null
  }

  /** How a leg ends: saved, said, and the conversation moved, all at once. `as-it-was`: there was nothing to say. */
  async function end(live: Live, ending: Ending): Promise<'as-it-was' | undefined> {
    const d = detail(live)
    closeWatch(live)
    if (gone(live)) {
      // m144: its session ended (Stop's, already), and nothing saved, said or moved.
      await endSession(live)
      live.running = false
      lives.delete(live.conversation.id)
      return undefined
    }
    // Stop wins over anything but a round already built (Review Focus 4).
    const final = live.stopped && ending.kind !== 'done' ? STOPPED : ending
    if (final.kind === 'done' || final.kind === 'stopped') await endSession(live)
    let state: ConversationState = 'building'
    switch (final.kind) {
      case 'done':
        live.run.status = 'done'
        if (d.cannot !== null) {
          d.needs = { kind: 'cannot', what: d.cannot }
          d.reference = reference(live, 'DEPENDENCY_NOT_INSTALLABLE')
        }
        say(live, 'we', {
          kind: 'built',
          round: live.run.round,
          line: d.line,
          cannot: d.cannot,
        })
        state = 'built'
        break
      case 'paused':
        live.run.status = 'paused'
        state = 'paused'
        break
      case 'stopped':
        live.run.status = 'stopped'
        break
      case 'needs': {
        live.run.status = 'needs-you'
        const passes = rooms.passes(live, final)
        const wait = rooms.waitOf(live, final, passes)
        if (wait !== null) {
          const isNews = rooms.wait(live, wait)
          tryLater(live, rooms.nextIn(live))
          if (isNews) break
          live.running = false
          return 'as-it-was'
        }
        rooms.over(live, 'other')
        const what = awayIs(live, final, passes)
        if (what !== null) {
          // Lost in a row means with nothing else that the platform did not answer between them.
          if (!live.isSaveLost) live.savesLost = 0
          if (away(live, final, what)) tryLater(live, nextIn(live))
          break
        }
        d.away = null
        d.needs = final.needs
        d.reference =
          final.code === null
            ? null
            : reference(live, final.code, final.requestId, final.reason)
        if (final.needs.kind === 'token') deps.tokens.drop(live.conversation.id)
        break
      }
    }
    store.saveRun(live.run)
    live.running = false
    publishState(hub, store, store.setState(live.conversation.id, state))
    // Minors m58: a round built or stopped is forgotten here (what it read, its files): a Carry on
    // or the next round reads afresh from what was saved.
    if (
      (final.kind === 'done' || final.kind === 'stopped') &&
      lives.get(live.conversation.id) === live
    )
      lives.delete(live.conversation.id)
    // m18: built, the cost is read once more: the last answers can fall inside the 5 s between
    // reads, and nothing reads it after the round. After `done` is said, so it never waits on it
    // (the review).
    if (final.kind === 'done') void refreshCost(live, true)
    // So is this: the round has ended, whatever the platform answers, or when.
    if (final.kind === 'done') void tellOfLarger(r, live)
    return undefined
  }

  return { fromError, noLater, end }
}
