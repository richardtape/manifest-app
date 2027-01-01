import type { AgentSessions } from '../platform/agent-sessions.js'
import { Refused } from '../api/work.js'
import type { Allowance } from '../api/progress.js'
import type { Limit } from '../model/client.js'
import type { Drawing } from '../store/drawings.js'
import type { DrawDeps } from './deps.js'
import { pause, type Live } from './live.js'
import { SpendUnsaid } from './what-next.js'

/** For all the drawing of one app, over all its sessions, in US dollars. */
export const DRAWING_MOST_USD = 8
/** As for a round (build/cap.ts): with less than one answer costs, a session is cut off before it has made anything. */
const LEAST_USD = 0.25
/** As long as a round asks for (builders/pi/index.ts), and how long before its end we begin another. */
const SESSION_MINUTES = 240
const SESSION_LEFT_MS = 15 * 60_000
/** The most redraws of one app. */
export const MOST_REDRAWS = 2

/** What is left of the 8. `unsaid`: what a session counts as, whose spend the platform has not said. */
const leftOf = (
  { agentSessions, caps }: Drawing,
  unsaid: (id: string) => number = (id) => caps[id] ?? DRAWING_MOST_USD,
) =>
  DRAWING_MOST_USD -
  Object.entries(agentSessions).reduce((all, [id, usd]) => all + (usd ?? unsaid(id)), 0)
/** The most that may be left, once all is said. */
const mayBeLeft = (drawing: Drawing) => leftOf(drawing, () => 0)

/** How many redraws they may ask for still: none once the money for them is known to be spent. */
export const redrawsLeft = (drawing: Drawing): number =>
  mayBeLeft(drawing) < LEAST_USD ? 0 : Math.max(0, MOST_REDRAWS - drawing.redraws)

/** Nothing more may be spent: of this app's 8, or of their month. */
export type NoMoney = { none: 'app' } | { none: 'month'; allowance: Allowance | null }

/** A drawing's model sessions: one at a time, each with what those before it left. */
export function drawingMoney(deps: DrawDeps, ms: { landsMs: number }) {
  const { store, sessions } = deps
  /** Those that the platform has said are ended. */
  const ended = new Set<string>()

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
  const read = async (live: Live) =>
    raise(live.id, await sessions.list(live.token, live.projectId))

  const end = (live: Live, id: string) =>
    sessions.end(live.token, id).then(
      () => void ended.add(id),
      // It ends by itself. The next one begun here tries again.
      () => undefined,
    )

  /**
   * Ends the session it has, once what it spent is read. `lands`: what its last answers cost lands a few seconds after them,
   * and is lost if it ends before; so that is waited for, but never when somebody waits for us.
   */
  async function close(live: Live, { lands = false } = {}) {
    const { session } = live
    if (session === null) return
    live.session = null
    if (lands) await pause(live, ms.landsMs)
    // What we knew of it counts.
    await read(live).catch(() => undefined)
    await end(live, session.id)
  }

  return {
    close,

    /** What an answer cost, where that was said. */
    told(live: Live, costUsd: number) {
      if (live.session === null) return
      live.session.toldUsd += costUsd
      raise(live.id, [{ id: live.session.id, spentUsd: live.session.toldUsd }])
    },

    /**
     * The gateway, or a start, says that there is nothing left. Of the month: then that is what is answered. Else of the
     * session, so all of its cap is spent, whatever has landed, and the next begins with what that leaves.
     */
    async usedUp(live: Live, limit: Limit | null): Promise<NoMoney | null> {
      const id = live.session?.id
      const month = await sessions.budget(live.token).catch(() => null)
      if (
        id === undefined ||
        (month !== null && month.remainingUsd !== null && month.remainingUsd <= 0)
      ) {
        await close(live, { lands: true })
        const monthlyUsd = limit?.amountUsd ?? month?.monthlyUsd
        const resetsAt = limit?.resetsAt ?? month?.resetsAt ?? null
        return {
          none: 'month',
          allowance: monthlyUsd === undefined ? null : { monthlyUsd, resetsAt },
        }
      }
      deps.change(live.id, ({ agentSessions, caps }) => {
        agentSessions[id] = caps[id] ?? DRAWING_MOST_USD
      })
      await close(live)
      return null
    },

    /** The session to draw on: the one it has, unless that is soon to end, or another for what is left. */
    async session(live: Live): Promise<NoMoney | null> {
      const old = live.session
      if (old !== null) {
        const age = deps.now().getTime() - old.startedAt
        if (age <= SESSION_MINUTES * 60_000 - SESSION_LEFT_MS) return null
        await close(live, { lands: true })
      }
      const before = Object.keys(store.drawing(live.id)?.agentSessions ?? {})
      // From before a restart, or one whose end was lost: nobody has its key.
      for (const id of before) if (!ended.has(id)) await end(live, id)
      let unread: unknown = null
      if (before.length > 0) await read(live).catch((error: unknown) => (unread = error))
      const drawing = store.drawing(live.id)
      // Its app was deleted meanwhile.
      if (drawing === undefined) return { none: 'app' }
      if (mayBeLeft(drawing) < LEAST_USD) return { none: 'app' }
      const capUsd = leftOf(drawing)
      if (capUsd < LEAST_USD) throw unread ?? new SpendUnsaid()

      const { remainingUsd, ...allowance } = await sessions.budget(live.token)
      if (remainingUsd !== null && remainingUsd <= 0) return { none: 'month', allowance }
      if (live.stopped || live.closing) return null
      const name = live.conversation.title.slice(0, 64)
      const started = await sessions.start(live.token, live.projectId, name, {
        capUsd,
        durationMinutes: SESSION_MINUTES,
      })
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
      if (model === undefined) throw new Refused('DRAW_MODEL_NONE')
      live.session.model = model
      return null
    },
  }
}
