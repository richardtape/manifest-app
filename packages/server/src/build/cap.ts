import type { Rounding } from './round/context.js'
import { needs, type Ending } from './round/endings.js'
import { detail, type Live } from './round/live.js'

/** What is left of a piece of work's cap, from one of its sessions to the next. */
export function caps(r: Rounding) {
  const { deps, builderOf } = r
  const { store, sessions } = deps

  /** What a session has spent; null when it is not said. */
  async function spentBy(live: Live, id: string): Promise<number | null> {
    const listed = await sessions.list(live.token, live.projectId)
    return listed.find((s) => s.id === id)?.spentUsd ?? null
  }

  /** What is left of a cap, for the next session: null; or, with nothing left, they are asked. */
  function keepLeft(live: Live, left: number): Ending | null {
    if (left <= 0)
      return needs({
        kind: 'checkpoint',
        capUsd: live.givenUsd ?? builderOf(live).limits.capUsd,
        monthLeftUsd: null,
      })
    detail(live).capLeftUsd = left
    store.saveRun(live.run)
    return null
  }

  /** What is left of the session of another token. Not said, the next has a whole cap, as after a restart. */
  async function leftBefore(live: Live): Promise<Ending | null> {
    const { before } = live
    if (before === null) return null
    const spentUsd = await spentBy(live, before.id).catch(() => null)
    live.before = null
    return spentUsd === null ? null : keepLeft(live, before.capUsd - spentUsd)
  }

  return { spentBy, keepLeft, leftBefore }
}
