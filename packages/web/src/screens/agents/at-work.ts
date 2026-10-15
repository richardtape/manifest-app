import type { Schemas } from '@manifest/contract'
import type { TheirAgent } from '@manifest-app/server/progress'
import { activeOf } from './model.js'

/**
 * F7 TASK 3 (design §5e, D7.5): AN AGENT OF THEIRS AT WORK, decided on the page, pure. Its key used in
 * the last five minutes (`Token.lastUsedAt`, read in the person's session; the platform stamps it at
 * most once a minute), its token still active; **or a build of its that `getBuild` answers `running`
 * at this read** (BF-M1): history's *"no end"* alone is never enough, because a gap in our watch would
 * keep it working for ever. A failed `getBuild` is not at work: never *working* on a guess.
 */
export const AT_WORK_MS = 5 * 60_000
/** D7.5: read again every minute while it is drawn (m175's rule for a detail card). */
export const AT_WORK_READ_MS = 60_000

/** Each `building` act's build as `getBuild` answered it at this read; absent when its read failed. */
export type Builds = ReadonlyMap<string, Schemas['Build']['status']>

const runningOf = (agent: TheirAgent, builds: Builds) =>
  agent.acts.some(
    (act) => act.kind === 'building' && builds.get(act.buildId) === 'running',
  )

/** The agents of theirs at work now, the most recently used first. */
export function atWorkOf(
  agents: TheirAgent[],
  tokens: Schemas['Token'][],
  builds: Builds,
  now: Date,
): TheirAgent[] {
  const byId = new Map(tokens.map((token) => [token.id, token]))
  const usedAt = (agent: TheirAgent) => {
    const used = byId.get(agent.tokenId)?.lastUsedAt
    return used == null ? Date.parse(agent.lastAt) : Date.parse(used)
  }
  return agents
    .filter((agent) => {
      const token = byId.get(agent.tokenId)
      const used =
        token !== undefined &&
        activeOf(token, now) &&
        token.lastUsedAt !== null &&
        now.getTime() - Date.parse(token.lastUsedAt) <= AT_WORK_MS
      return used || runningOf(agent, builds)
    })
    .sort((a, b) => usedAt(b) - usedAt(a))
}

/** Each `building` act's build, once: the builds to ask `getBuild` about at this read. */
export function buildsAsked(agents: TheirAgent[]): string[] {
  return [
    ...new Set(
      agents.flatMap((agent) =>
        agent.acts.flatMap((act) => (act.kind === 'building' ? [act.buildId] : [])),
      ),
    ),
  ]
}
