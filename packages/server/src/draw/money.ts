import type { AgentSessions } from '../platform/agent-sessions.js'
import { Refused } from '../api/work.js'
import type { Allowance } from '../api/progress.js'
import { waitFor } from '../model/again.js'
import type { Drawing } from '../store/drawings.js'
import type { DrawDeps, DrawingWaits } from './deps.js'
import { pause, type Live } from './live.js'
import { SpendUnsaid, whatNext } from './what-next.js'

/** For all the drawing of one app, over all its sessions, in US dollars. */
export const DRAWING_MOST_USD = 8
/** As for a round (build/cap.ts): with less than one answer costs, a session is cut off before it has made anything. */
const LEAST_USD = 0.25
/** As long as a round asks for (builders/pi/index.ts), and how long before its end we begin another. */
const SESSION_MINUTES = 240
const SESSION_LEFT_MS = 15 * 60_000
/** The most redraws of one app. */
export const MOST_REDRAWS = 2
/** Those that came to nothing among them: an id of ours ends in one digit (draw/kit.ts). */
const MOST_IDS = 9

/** What is left to draw with, of the 8. `unsaid`: what a session counts as, whose spend the platform has not said. */
const moneyLeft = (
  { agentSessions, caps }: Drawing,
  unsaid: (id: string) => number = (id) => caps[id] ?? DRAWING_MOST_USD,
) =>
  DRAWING_MOST_USD -
  Object.entries(agentSessions).reduce((all, [id, usd]) => all + (usd ?? unsaid(id)), 0)
/** The most that may be left, once all is said. */
const mayBeLeft = (drawing: Drawing) => moneyLeft(drawing, () => 0)
/** All of it is known to be spent: nothing more is drawn for this app. */
const isAllSpent = (drawing: Drawing) => mayBeLeft(drawing) < LEAST_USD

/** No session of theirs offers a model that pi may use. */
const NO_MODEL = 'DRAW_MODEL_NONE'
/** Whether a drawing that failed would only fail again. */
export const isFinal = (drawing: Drawing): boolean =>
  drawing.failure !== null && (drawing.failure.code === NO_MODEL || isAllSpent(drawing))

/** How many redraws they may ask for still: none once the money for them is known to be spent. */
export function redrawsLeft(drawing: Drawing): number {
  if (isAllSpent(drawing)) return 0
  const { redraws, lost } = drawing
  const asked =
    redraws + Object.keys(lost).filter((id) => id.startsWith('redraw-')).length
  return Math.max(0, Math.min(MOST_REDRAWS - redraws, MOST_IDS - asked))
}

/** Nothing more may be spent: of this app's 8, or of their month. */
export type NoMoney =
  | { none: 'app' }
  | { none: 'month'; allowance: Allowance | null; requestId: string | null }

/** Before what a session spent is asked for: first, and again and again. */
type Waits = Pick<DrawingWaits, 'landsMs' | 'soonMs' | 'againMs'>

/** A drawing's model sessions: one at a time, each with what those before it left. */
export function drawingMoney(deps: DrawDeps, waits: Waits) {
  const { store, sessions } = deps
  /** Those that the platform has said are ended, or are not ours to end. */
  const ended = new Set<string>()
  const spentOf = (live: Live) => store.drawing(live.id)?.agentSessions ?? {}
  const isUnsaid = (live: Live, id: string) => spentOf(live)[id] === null

  /** What the platform says now: never less than was known, since what it stores as one ends may lack its last answer (FE-66). */
  function raise(
    conversationId: string,
    said: Pick<Awaited<ReturnType<AgentSessions['list']>>[number], 'id' | 'spentUsd'>[],
  ) {
    deps.change(conversationId, ({ agentSessions }) => {
      for (const { id, spentUsd } of said)
        if (Object.hasOwn(agentSessions, id) && spentUsd !== null)
          agentSessions[id] = Math.max(spentUsd, agentSessions[id] ?? 0)
    })
  }

  /** All of its cap, as if it had spent that: it has, or nobody will ever say what it did. */
  const wholeCap = (live: Live, ids: string[]) =>
    deps.change(live.id, ({ agentSessions, caps }) => {
      for (const id of ids) agentSessions[id] = caps[id] ?? DRAWING_MOST_USD
    })

  /**
   * What each has spent, as far as it can be had. What stays unsaid may be said later: the gateway does not answer the
   * platform. What nobody will ever say counts as all of its cap, or the drawing would wait for it for ever.
   */
  async function read(live: Live) {
    const unsaid = () => Object.keys(spentOf(live)).filter((id) => isUnsaid(live, id))
    const listed = async () => {
      const said = await sessions.list(live.token, live.projectId)
      raise(live.id, said)
      return said
    }
    const said = await listed()
    // Ended with nothing stored, which is for good; or past the 50 that are listed.
    const forGood = unsaid().filter(
      (id) => !said.some((one) => one.id === id && one.endReason === null),
    )
    if (forGood.length > 0) wholeCap(live, forGood)
    if (unsaid().length === 0) return
    // It lives, and has no number: the gateway is away, or holds its key no more. The budget says which, and the platform
    // then has the gateway's answer at hand for the list (10 s): what has no number in that will never have one.
    const { remainingUsd } = await sessions.budget(live.token)
    if (remainingUsd === null) return
    await listed()
    if (unsaid().length > 0) wholeCap(live, unsaid())
  }

  const end = (live: Live, id: string) =>
    sessions.end(live.token, id).then(
      () => void ended.add(id),
      (error: unknown) => {
        // Another token began it, before a restart or before that one was refused, and the platform lets no other end it
        // (FE-69). Nobody has its key any more, and it ends at its time. Any other refusal: the next one here tries again.
        if (['FORBIDDEN', 'NOT_FOUND'].includes(whatNext(error).code)) ended.add(id)
      },
    )

  /**
   * ENDS WHAT IT HAS BEGUN, once what each spent is known: the platform reads that as one ends, and stores it for good, also
   * when nobody could tell it. So while that is not said, it is asked for again and again, and the session left as it is: for
   * whoever begins after this one (`session`), or for its own time. `lands`: what its last answers cost lands a few seconds
   * after them, and is lost if it ends before. Nothing is waited for once they have stopped it.
   */
  async function close(live: Live, { lands = false } = {}) {
    live.session = null
    const left = () => live.begun.filter((id) => !ended.has(id))
    if (left().length === 0) return
    if (lands) await pause(live, waits.landsMs)
    for (let tries = 1; ; tries += 1) {
      let isPassing = true
      await read(live).catch((error: unknown) => {
        isPassing = whatNext(error).kind === 'wait'
      })
      for (const id of left())
        if (live.stopped || !isUnsaid(live, id)) await end(live, id)
      const mayWait = lands && isPassing && !live.stopped
      if (!mayWait || !left().some((id) => isUnsaid(live, id))) return
      const isLetGo = ({ stopped, closing, followed }: Live) =>
        stopped || closing || followed
      await pause(live, waitFor(tries, [...waits.soonMs, ...waits.againMs]), isLetGo)
      if (live.closing || (live.followed && !live.stopped)) return
    }
  }

  /**
   * The gateway, or a start, has said that there is nothing left. Of the month: then that is what is answered. Else of the
   * session, so all of its cap is spent, whatever has landed, and the next begins with what that leaves. Throws while nobody
   * can say which: the cap would be taken from them for nothing.
   */
  async function usedUp(
    live: Live,
    { limit, requestId }: NonNullable<Live['spent']>,
  ): Promise<NoMoney | null> {
    const id = live.session?.id
    const month = await sessions.budget(live.token).catch((error: unknown) => {
      // The start itself has said that it is the month.
      if (id === undefined) return null
      throw error
    })
    const left = month?.remainingUsd ?? null
    if (id === undefined || (left !== null && left <= 0)) {
      const monthlyUsd = limit?.amountUsd ?? month?.monthlyUsd
      const resetsAt = limit?.resetsAt ?? month?.resetsAt ?? null
      const allowance = monthlyUsd === undefined ? null : { monthlyUsd, resetsAt }
      return { none: 'month', allowance, requestId }
    }
    if (left === null) throw new SpendUnsaid()
    wholeCap(live, [id])
    live.session = null
    live.spent = null
    return null
  }

  return {
    close,

    /** What an answer cost, where that was said. */
    told(live: Live, costUsd: number) {
      if (live.session === null) return
      live.session.toldUsd += costUsd
      raise(live.id, [{ id: live.session.id, spentUsd: live.session.toldUsd }])
    },

    /** The session to draw on: the one it has, unless that is soon to end, or another for what is left. */
    async session(live: Live): Promise<NoMoney | null> {
      if (live.spent !== null) {
        const none = await usedUp(live, live.spent)
        if (none !== null) return none
      }
      const old = live.session
      if (old !== null) {
        const age = deps.now().getTime() - old.startedAt
        if (age <= SESSION_MINUTES * 60_000 - SESSION_LEFT_MS) return null
        await pause(live, waits.landsMs)
        live.session = null
      }
      // All of them but the one begun now: nothing more is asked of any. Each ends once what it spent is known.
      const before = Object.keys(spentOf(live))
      let unread: unknown = null
      if (before.length > 0) await read(live).catch((error: unknown) => (unread = error))
      for (const id of before)
        if (!ended.has(id) && !isUnsaid(live, id)) await end(live, id)
      const drawing = store.drawing(live.id)
      // Its app was deleted meanwhile.
      if (drawing === undefined) return { none: 'app' }
      if (isAllSpent(drawing)) return { none: 'app' }
      const capUsd = moneyLeft(drawing)
      if (capUsd < LEAST_USD) throw unread ?? new SpendUnsaid()

      const { remainingUsd, ...allowance } = await sessions.budget(live.token)
      if (remainingUsd !== null && remainingUsd <= 0)
        return { none: 'month', allowance, requestId: null }
      if (live.stopped || live.closing) return null
      const name = live.conversation.title.slice(0, 64)
      const started = await sessions.start(live.token, live.projectId, name, {
        capUsd,
        durationMinutes: SESSION_MINUTES,
      })
      live.begun.push(started.sessionId)
      // Before anything is asked of it: a restart a moment later must know that there was one.
      deps.change(live.id, ({ agentSessions, caps }) => {
        agentSessions[started.sessionId] = null
        caps[started.sessionId] = started.capUsd
      })
      live.session = {
        ...{ id: started.sessionId, key: started.key, model: '', toldUsd: 0 },
        startedAt: deps.now().getTime(),
      }
      if (!deps.isOurs(started.baseUrl)) throw new Refused('MODEL_GATEWAY_REFUSED')
      const model = deps.modelOf(live.conversation.personId, started.models)
      if (model === undefined) throw new Refused(NO_MODEL)
      live.session.model = model
      return null
    },
  }
}
