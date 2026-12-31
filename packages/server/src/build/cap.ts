import type { Builder } from '../builders/builder.js'
import type { Run } from '../store/db.js'
import { SPENT_MS } from './rounds.js'
import type { Rounding } from './round/context.js'
import { needs, type Ending } from './round/endings.js'
import { detail, type Live } from './round/live.js'

/**
 * WHAT A PIECE OF WORK MUST HAVE LEFT FOR A CARRY ON TO BEGIN WITH IT, in US dollars. One answer to a full view, or to a long
 * conversation of pi's, may cost some 0.10 to 0.20: with less than this the gateway would soon cut the work short, once it had
 * been paid for and before it was saved.
 */
const LEAST_USD = 0.25

/** What a whole cap is: what the platform gave this work's first session, or else what its builder asks for. */
export const wholeCap = (live: Live, { limits }: Pick<Builder, 'limits'>): number =>
  detail(live).cap?.wholeUsd ?? limits.capUsd

type Spent = { id: string; spentUsd: number | null }[]

/** Never less than was known: what a session spent is stored for good as it ends, before its last calls have landed (FE-66). */
function raise(run: Run, spent: Spent): boolean {
  const known = run.detail?.cap?.spent
  if (known === undefined) return false
  let isMore = false
  for (const { id, spentUsd } of spent)
    // Any other id is of planning, or of work with a cap of its own.
    if (Object.hasOwn(known, id) && spentUsd !== null && spentUsd > (known[id] ?? -1)) {
      known[id] = spentUsd
      isMore = true
    }
  return isMore
}

/**
 * ONE PIECE OF WORK HAS ONE CAP, however many sessions it takes (Rich, 2026-12-30): each has what those before it left, by the
 * most that anybody has said of them. A new whole one is for a card that has asked, and for the next piece of work.
 */
export function caps(r: Rounding) {
  const { deps, waits, lives, builderOf, gone } = r
  const { store, sessions } = deps

  /** What the platform says that this work's sessions have spent. */
  const listed = (live: Live, token = live.token): Promise<Spent> =>
    sessions.list(token, live.projectId)

  /** Each reading of the sessions, whoever made it. The caller saves the run. */
  const heardSpent = (live: Live, spent: Spent) => void raise(live.run, spent)

  /** What an answer cost, when its builder was told: the platform may not have it yet. */
  function heardCost(live: Live, costUsd: number) {
    live.toldUsd += costUsd
    const id = live.run.sessionIds.at(-1)
    if (id !== undefined) raise(live.run, [{ id, spentUsd: live.toldUsd }])
  }

  /** A session of this work has started. */
  function given(live: Live, { id, capUsd }: { id: string; capUsd: number }) {
    const d = detail(live)
    live.toldUsd = 0
    d.cap ??= { wholeUsd: capUsd, spent: {} }
    d.cap.spent[id] = null
  }

  /** They were asked, and carried on: the next session has a whole cap. */
  function anew(live: Live) {
    const d = detail(live)
    d.cap = null
    d.capLeftUsd = null
  }

  /**
   * AT A STOP, ONCE THE PAGE HAS BEEN TOLD, and before the session is ended: what it has spent. Not waited for long, since
   * until it has ended it may spend more. They may have carried on meanwhile, with another `Live` and a row of its own.
   */
  async function readAtStop(live: Live, token: string) {
    let timer: ReturnType<typeof setTimeout> | undefined
    const tooLong = new Promise<Spent>((resolve) => {
      timer = setTimeout(() => resolve([]), waits.spentMs ?? SPENT_MS)
    })
    try {
      const spent = await Promise.race([listed(live, token), tooLong])
      raise(live.run, spent)
      if (gone(live)) return
      const run =
        lives.get(live.conversation.id)?.run ?? store.getRun(live.run.id) ?? live.run
      if (raise(run, spent) || run === live.run) store.saveRun(run)
    } catch {
      // What we knew of it counts.
    } finally {
      clearTimeout(timer)
    }
  }

  /** What is left for the next session, kept with the round: null; or, with nothing left, they are asked. */
  function keepLeft(live: Live): Ending | null {
    const { wholeUsd, spent } = detail(live).cap!
    const left =
      wholeUsd - Object.values(spent).reduce<number>((all, one) => all + (one ?? 0), 0)
    if (left <= 0 || (live.pressed && left < LEAST_USD))
      return needs({
        kind: 'checkpoint',
        capUsd: wholeCap(live, builderOf(live)),
        monthLeftUsd: null,
      })
    detail(live).capLeftUsd = left
    store.saveRun(live.run)
    return null
  }

  /**
   * Before a session is started: what those before it left. Read again now that they have ended. One whose spend nobody
   * knows counts as nothing, so that the next has all that it had.
   */
  async function leftBefore(live: Live): Promise<Ending | null> {
    if (detail(live).cap == null) return null
    await listed(live)
      .then((spent) => heardSpent(live, spent))
      .catch(() => undefined)
    return keepLeft(live)
  }

  /** For one that is about to end by our own doing: whether what it spent is known. Throws what its reading throws, if not. */
  async function isKnown(live: Live, id: string): Promise<boolean> {
    const known = () => (detail(live).cap?.spent[id] ?? null) !== null
    try {
      heardSpent(live, await listed(live))
    } catch (error) {
      if (!known()) throw error
    }
    return known()
  }

  return {
    ...{ heardSpent, heardCost, given, anew },
    ...{ readAtStop, keepLeft, leftBefore, isKnown },
  }
}
