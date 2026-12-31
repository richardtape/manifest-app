import {
  ModelError,
  isOnCampus,
  modelFor as mostCapable,
  refusal,
  type Answered,
} from '../model/client.js'
import type { ModelHeard } from '../builders/builder.js'
import { modelOf } from '../builders/choice.js'
import { answerEntry, cutShortEntry, heardEntry } from '../runtime/trace.js'
import { caps } from './cap.js'
import { SETTLE_MS } from './rounds.js'
import type { Rounding } from './round/context.js'
import { needs, STOPPED, type Ending } from './round/endings.js'
import { handingOver } from './round/hand-over.js'
import { detail, type Live } from './round/live.js'

/** Decision 14: spend lands a few seconds after a call. */
const COST_EVERY_MS = 5_000
/** A session with less than this left is not one to start a try on. */
const SESSION_LEFT_MS = 15 * 60_000

/** The session a round's models answer on, and what it costs. */
export function modelSessions(r: Rounding) {
  const {
    deps,
    waits,
    lives,
    builderOf,
    current,
    gone,
    save,
    say,
    traced,
    tell,
    record,
    call,
  } = r
  const { store, sessions } = deps
  const cap = caps(r)
  const toOurs = handingOver(r, cap)

  /** Decision 14: the conversation's spend and the month's, at most every 5 seconds. */
  async function refreshCost(live: Live, force = false) {
    // m58 (the review's I1): a round forgotten here and carried on since is another's to save; this
    // one's run is stale, and saving it would undo the new leg's.
    const now = lives.get(live.conversation.id)
    if (now !== undefined && now !== live) return
    const at = deps.now().getTime()
    if (!force && at - live.costAt < COST_EVERY_MS) return
    live.costAt = at
    try {
      const [listed, budget] = await Promise.all([
        sessions.list(live.token, live.projectId),
        sessions.budget(live.token),
      ])
      cap.heardSpent(live, listed)
      const ours = new Set(
        store.listRuns(live.conversation.id).flatMap((r) => r.sessionIds),
      )
      const spent = listed.filter((session) => ours.has(session.id))
      detail(live).cost = {
        conversationUsd: spent.some((session) => session.spentUsd === null)
          ? null
          : spent.reduce((sum, session) => sum + (session.spentUsd ?? 0), 0),
        monthLeftUsd: budget.remainingUsd,
        resetsAt: budget.resetsAt,
      }
      save(live)
    } catch {
      // The cost line keeps what it last knew.
    }
  }

  /** The gateway began to answer: Decision 4's one line, said before the first word, once a round. */
  function answering(live: Live, { fallback }: { fallback: boolean }) {
    working(live)
    if (fallback) sayFallback(live)
  }

  /** Decision 4's one line, once a round. */
  function sayFallback(live: Live) {
    const d = detail(live)
    if (d.fallbackSaid) return
    d.fallbackSaid = true
    say(live, 'we', { kind: 'fallback', round: live.run.round })
    save(live)
  }

  /** Our own try got through to a model, or needs none: what was the wait is the round at work again. */
  function working(live: Live) {
    live.unanswered = false
    live.roomless = 0
    atWork(live)
  }

  /** What was waited for has come, and the page says that we work. */
  function atWork(live: Live) {
    if (!live.trying || live.stopped) return
    live.trying = false
    live.logged.clear()
    const d = detail(live)
    // Away again before anything was done is the same absence, and the same problem.
    if (d.away != null && d.reference !== null)
      d.away = { ...d.away, reference: d.reference }
    d.needs = null
    d.reference = null
    live.run.status = 'working'
    save(live)
  }

  /** Each answer paid for: the trace's, and the cost; and a model answers whole, so none is away. */
  function heard(live: Live, answer: Answered) {
    detail(live).away = null
    traced(live, answerEntry(live.agent, live.run.model ?? '', answer))
    void refreshCost(live)
  }

  /**
   * WHETHER OUR USUAL MODEL IS WELL, by an answer that did not come through our client, as the client tells it
   * (`onHeaders`, `onUnanswered`): which one answered, once one began; that nobody did; and nothing for a refusal of
   * ours, for a silence, or when whoever asked went away.
   */
  function tellOf({ model, status, refused, fallback, firstWordMs }: ModelHeard) {
    if (status === 200 || firstWordMs !== null) return deps.onModel(model, fallback)
    // The proxy's own two (kit/proxy.mjs), and no gateway's refusal.
    if (status === 499 || (status === 504 && refused === undefined)) return
    if (refusal(status, { error: { type: refused } }).code === 'MODEL_UNREACHABLE')
      deps.onModel(model, null)
  }

  /**
   * AN ANSWER A BUILDER HAD WITHOUT OUR CLIENT (`Desk.modelAnswered`): what `answering` and `heard` do for one
   * through it. One that broke off had begun, so a model was reached, and it is paid for. What brought no
   * word was no answer: a refusal, or nobody there.
   */
  function modelAnswered(live: Live, answer: ModelHeard) {
    tellOf(answer)
    if (answer.costUsd !== null) cap.heardCost(live, answer.costUsd)
    const whole = answer.status === 200
    if (!whole && answer.firstWordMs === null) return
    // Stopped: nothing more is said to them, but it is paid for all the same.
    if (!live.stopped) answering(live, answer)
    if (whole) detail(live).away = null
    traced(live, heardEntry(answer))
    void refreshCost(live)
  }

  /**
   * AN ANSWER CUT SHORT (F5 Decision 14): the trace says how much came and why it ended, never
   * what; the gateway bills what it streamed (S1: M2), so the cost is read again. A stream broken
   * mid-answer is one too (minors m35).
   */
  function stalled(live: Live, error: ModelError) {
    const entry = cutShortEntry(live.agent, live.run.model ?? '', error)
    if (entry === null) return
    traced(live, entry)
    void refreshCost(live, true)
    // Minors m36: that read can come before the gateway settles the spend, so once more after it,
    // for the line the person reads while it waits on them; never for a round that is gone.
    const later = setTimeout(() => {
      try {
        if (!gone(live)) void refreshCost(live, true)
      } catch {
        // The store closed meanwhile (a test's end, a shutdown): nothing to read it for.
      }
    }, waits.settleMs ?? SETTLE_MS)
    later.unref()
  }

  async function endSession(live: Live) {
    // m60: Stop never pays for an answer it no longer wants: one still streaming is cut.
    live.cut?.abort()
    live.cut = null
    const session = live.session
    if (session === null) return
    live.session = null
    live.ended.add(session.id)
    // The token of this moment: only the one that started a session may end it.
    const { token } = live
    // A piece of work that is stopped may go on, with what is left.
    if (live.stopped) await cap.readAtStop(live, token)
    await call(live, 'endAgentSession', session.id, () =>
      sessions.end(token, session.id),
    ).catch(() => undefined)
    // Never lost with a try that waits on: a session is money.
    tell(live)
  }

  /**
   * Ends the session, and keeps what is left of its cap for the next, which `start` begins. It is kept with the round
   * before the old one ends, since the next may take more than one try to start. Null, or why it was not done.
   *
   * What it spent may never be said: so once they have pressed Carry on it is ended all the same, and counts as nothing, as
   * in `leftBefore`. Else each press would begin with the same dead session.
   */
  async function renew(live: Live): Promise<Ending | null> {
    const old = live.session
    if (old === null) return null
    const { pressed } = live
    const isKnown = await cap.isKnown(live, old.id).catch((error: unknown) => {
      if (pressed) return false
      throw error
    })
    // Not said is not nothing: a wait goes on, and the next try asks again. With no wait on it is theirs to carry on, for
    // the platform is there, and may never say it.
    if (!isKnown && !pressed)
      return needs({ kind: 'unreachable', what: 'platform' }, 'SESSION_SPEND_UNSAID')
    const early = await cap.keepLeft(live)
    if (early !== null) return early
    await endSession(live)
    return null
  }

  /**
   * THE TOKEN THAT A CARRY ON BRINGS. A room takes only a session that the same token started: so for a builder that
   * works in one, the session of another token is ended here, by that token, and nobody waits for it. One that fails has
   * its own end. The next session is for what is left of the cap (cap.ts). Any other builder goes on with the session it
   * has, whose key is as good as before.
   */
  function takeToken(live: Live, token: string) {
    const { session } = live
    if (session !== null && token !== live.token && builderOf(live).inRooms === true)
      void endSession(live)
    live.token = token
  }

  /** By its id: one that nobody will ask anything of, or whose key is gone. */
  async function endUnused(live: Live, id: string) {
    live.ended.add(id)
    await call(live, 'endAgentSession', id, () => sessions.end(live.token, id)).catch(
      () => undefined,
    )
  }

  /** The session a leg works on: the one it has, or another. */
  async function start(live: Live): Promise<Ending | null> {
    const d = detail(live)
    const { limits } = builderOf(live)
    // A try of our own may come hours after its session began. One about to end is renewed for what is
    // left of its cap, never asked about: they were told they need press nothing.
    const old = live.session
    if (
      live.trying &&
      old !== null &&
      deps.now().getTime() - old.startedAt >
        limits.durationMinutes * 60_000 - SESSION_LEFT_MS
    ) {
      const early = await renew(live)
      if (early !== null) return early
    }
    if (live.session === null) {
      const early = await cap.leftBefore(live)
      if (early !== null) return early
      // A restart's sessions, or the checkpoint's spent one: their keys are gone. Ended by id.
      for (const id of live.run.sessionIds)
        if (!live.ended.has(id)) await endUnused(live, id)
      const capUsd = d.capLeftUsd ?? limits.capUsd
      const budget = await sessions.budget(live.token)
      if (budget.remainingUsd !== null && budget.remainingUsd <= 0)
        return needs(
          { kind: 'month', resetsAt: budget.resetsAt },
          'MODEL_BUDGET_EXHAUSTED',
        )
      const started = await sessions.start(
        live.token,
        live.projectId,
        current(live).title.slice(0, 64),
        { ...limits, capUsd },
      )
      record(live, 'startAgentSession', started.sessionId, null)
      live.run.sessionIds = [...live.run.sessionIds, started.sessionId]
      const name = modelOf(builderOf(live), started.models) ?? mostCapable(started.models)
      const isHanded = name !== undefined && toOurs(live, started.models, name)
      // Nothing was made with the model that is gone, so there is nothing to ask them first, as below.
      if (isHanded) live.renewing = null
      const most = isHanded ? builderOf(live).limits.capUsd : capUsd
      // Its cap is the gateway's to hold, so one that may spend more than ours may cannot serve. Nothing was asked of it.
      if (isHanded && started.capUsd > (d.capLeftUsd ?? most)) {
        await endUnused(live, started.sessionId)
        // Pressed meanwhile: no second one is begun for work that is over.
        return live.stopped ? STOPPED : start(live)
      }
      cap.given(
        live,
        { id: started.sessionId, capUsd: started.capUsd },
        { askedUsd: Math.min(capUsd, most), monthLeftUsd: budget.remainingUsd },
      )
      if (name === undefined) {
        await endUnused(live, started.sessionId)
        // MINORS m140: none of the models we build with, offered by the app's session: Manifest's
        // to put right, as A1's PLAN_MODEL_NONE is the plan's; no administrator holds it.
        return needs({ kind: 'refused', code: 'BUILD_MODEL_NONE' }, 'BUILD_MODEL_NONE')
      }
      if (live.renewing !== null) {
        if (name !== live.renewing) {
          // The model we were using is gone (Rich: stop and ask first). Nothing was spent on it.
          await endUnused(live, started.sessionId)
          return needs({ kind: 'withdrawn' })
        }
        say(live, 'we', { kind: 'carried', round: live.run.round })
      }
      live.run.model = name
      // RICH, 2026-09-28: a session that offers neither the capable model nor default-chat (the
      // platform's floor for an app at high or above, UBC's U1) is built on the on-campus model. We
      // carry on with it, and say so once in the conversation.
      if (
        isOnCampus(name) &&
        !store
          .listMessages(live.conversation.id)
          .some((m) => (m.body as { kind?: string }).kind === 'campus')
      )
        say(live, 'we', { kind: 'campus', round: live.run.round })
      // The slower model: known already from someone's last answer, so said before this round's first,
      // which is a minute away. Only when the lead is what comes next: a build asks no model.
      if (live.run.step === 'pages' && deps.fellBack?.(name) === true) sayFallback(live)
      const cut = new AbortController()
      live.cut = cut
      const model = deps.modelFor(
        { key: started.key, baseUrl: started.baseUrl, model: name },
        (answer) => heard(live, answer),
        cut.signal,
        (began) => answering(live, began),
      )
      live.session = {
        id: started.sessionId,
        key: started.key,
        baseUrl: started.baseUrl,
        startedAt: deps.now().getTime(),
        model: {
          complete(agent, schema, messages, check) {
            live.agent = agent
            return model
              .complete(agent, schema, messages, check)
              .catch((error: unknown) => {
                if (
                  error instanceof ModelError &&
                  (error.code === 'MODEL_STALLED' ||
                    error.code === 'MODEL_TOO_LONG' ||
                    error.code === 'MODEL_UNREACHABLE')
                )
                  stalled(live, error)
                // Kept here for every agent: the lead, the specialist and the explaining agent
                // carry on past it, so no problem would say why.
                if (error instanceof ModelError && error.reason !== null)
                  traced(live, { kind: 'answer', agent, refused: error.reason })
                throw error
              })
          },
        },
      }
      d.capLeftUsd = null
      tell(live)
      save(live)
    }
    return null
  }

  return {
    start,
    renew,
    takeToken,
    ...{ anew: cap.anew, usedUp: cap.usedUp },
    end: endSession,
    refreshCost,
    working,
    atWork,
    modelAnswered,
  }
}
