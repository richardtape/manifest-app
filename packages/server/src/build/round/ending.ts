import { publishState } from '../../api/events.js'
import type { ConversationState } from '../../api/progress.js'
import { Refused } from '../../api/work.js'
import { AWAY_MS, waitFor as againIn } from '../../model/again.js'
import { ModelError } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import type { modelSessions } from '../session.js'
import type { Rounding } from './context.js'
import { needs, STOPPED, type Ending, type NeedsThem } from './endings.js'
import { detail, type Live } from './live.js'
import { tellsOfLarger } from './own-ai.js'
import type { signals } from './signals.js'

/** How a leg of a round ends, and our own next try. */
export function legEnding(
  r: Rounding,
  parts: {
    signals: ReturnType<typeof signals>
    sessions: ReturnType<typeof modelSessions>
    /** One leg of the round, started again by our own try. */
    begin: (live: Live, trying: boolean) => void
  },
) {
  const { deps, waits, lives, builderOf, gone, say, reference } = r
  const { store, hub, sessions } = deps
  const { closeWatch } = parts.signals
  const { refreshCost, end: endSession } = parts.sessions
  const { begin } = parts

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

  /** What a refusal nobody in the round answered means for the person. */
  async function fromError(live: Live, error: unknown): Promise<Ending> {
    // m144: a write refused for want of its conversation is no problem of anyone's.
    if (gone(live)) return STOPPED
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
      if (error.code === 'MODEL_BUDGET_EXHAUSTED' || error.code === 'MODEL_KEY_REFUSED') {
        // The gateway's 429 is the session's cap or the month alike; an expired key is the
        // session's clock. The budget says which (Decision 9).
        const budget = await sessions.budget(live.token).catch(() => undefined)
        if (
          budget?.remainingUsd !== null &&
          budget !== undefined &&
          budget.remainingUsd <= 0
        )
          return needs(
            { kind: 'month', resetsAt: budget.resetsAt },
            'MODEL_BUDGET_EXHAUSTED',
            error.requestId,
          )
        return needs({
          kind: 'checkpoint',
          capUsd: live.givenUsd ?? builderOf(live).limits.capUsd,
          monthLeftUsd: budget?.remainingUsd ?? null,
        })
      }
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
      )
    }
    if (error instanceof PlatformRefusal) {
      if (error.status === 401) return needs({ kind: 'token' })
      if (error.code === 'PLATFORM_UNAVAILABLE')
        return needs(
          { kind: 'unreachable', what: 'platform' },
          error.code,
          error.requestId,
        )
      return needs({ kind: 'refused', code: error.code }, error.code, error.requestId)
    }
    if (error instanceof Refused)
      return needs({ kind: 'refused', code: error.code }, error.code)
    console.error(error)
    return needs({ kind: 'refused', code: 'INTERNAL' }, 'INTERNAL')
  }

  /**
   * NEITHER MODEL CAN BE REACHED, SO WE PAUSE AND TRY AGAIN OURSELVES (Rich, 2026-12-21). At a try of
   * ours that no model has answered, the platform away, or a model that takes the request and says
   * nothing, is the same wait: it is not over. An answer that began and broke off is no wait: a model
   * was reached, and each try would pay for it again.
   */
  const isAway = (live: Live, { needs: what, brokeOff }: NeedsThem) =>
    !brokeOff &&
    ((what.kind === 'unreachable' && (what.what === 'model' || live.trying)) ||
      (what.kind === 'stalled' && live.trying))

  /** The wait, kept with the round: true while we go on trying. One problem, however many tries. */
  function away(live: Live, final: NeedsThem): boolean {
    const d = detail(live)
    const now = deps.now()
    const wait = d.away ?? { since: now.toISOString(), tries: 0 }
    const resumes = now.getTime() - Date.parse(wait.since) < (waits.awayMs ?? AWAY_MS)
    d.needs = {
      kind: 'unreachable',
      what: 'model',
      ...(resumes ? { resumes } : {}),
    }
    if (d.reference === null && final.code !== null)
      d.reference = reference(live, final.code, final.requestId, final.reason)
    d.away = resumes ? { ...wait, tries: wait.tries + 1 } : null
    return resumes
  }

  /**
   * THE NEXT TRY: the round itself, from the move it met, as Carry on would, with nothing pressed. It
   * holds its app all the while, as any round that waits does, so nothing in the line is jumped.
   */
  function tryLater(live: Live) {
    const tries = detail(live).away?.tries ?? 1
    live.again = setTimeout(
      () => {
        live.again = null
        try {
          const id = live.conversation.id
          if (lives.get(id) !== live || live.running || live.stopped || gone(live)) return
          if (hub.busy(id)) return tryLater(live)
          begin(live, true)
        } catch (error) {
          // Never lost without a word: they were told we would carry on.
          console.error(error)
        }
      },
      againIn(tries, waits.againMs),
    )
    live.again.unref()
  }

  const noLater = (live: Live) => {
    if (live.again !== null) clearTimeout(live.again)
    live.again = null
  }

  /** How a leg ends: saved, said, and the conversation moved, all at once. */
  async function end(live: Live, ending: Ending) {
    const d = detail(live)
    closeWatch(live)
    // Read before anything is said, so that all of it is said at once.
    const larger = ending.kind === 'done' && !gone(live) && (await tellsOfLarger(r, live))
    if (gone(live)) {
      // m144: its session ended (Stop's, already), and nothing saved, said or moved.
      await endSession(live)
      live.running = false
      lives.delete(live.conversation.id)
      return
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
        if (larger) say(live, 'we', { kind: 'own-ai', round: live.run.round })
        state = 'built'
        break
      case 'paused':
        live.run.status = 'paused'
        state = 'paused'
        break
      case 'stopped':
        live.run.status = 'stopped'
        break
      case 'needs':
        live.run.status = 'needs-you'
        if (isAway(live, final)) {
          if (away(live, final)) tryLater(live)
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
  }

  return { fromError, noLater, end }
}
