import { ModelError } from '../model/client.js'
import type { AgentSessions } from '../platform/agent-sessions.js'
import { PlatformRefusal } from '../platform/refusal.js'

/**
 * FOR TESTS ONLY: THE PLATFORM'S MODEL SESSIONS, in memory, as the platform keeps them (control-plane/src/ai/sessions.ts and
 * api/routes/agents.ts). What one spent is read from the gateway while it lives, and as it ends that is stored for good: null
 * when the gateway did not answer then, or held no such key any more. The list has the newest 50. A token ends only what it
 * started. Two servers over one of these are one before and after a restart.
 */
export interface PretendSession {
  id: string
  token: string
  endReason: string | null
  /** What was stored as it ended. */
  stored: number | null
}
export interface PretendSessions {
  all: PretendSession[]
  /** What each key has spent, as the gateway has it: 0 for one that is not here, null for a key it holds no more. */
  spent: Record<string, number | null>
  /** The gateway does not answer the platform. */
  isAway: boolean
  /** The platform ends one by itself: at its time, or with its models withdrawn. */
  ends(id: string, reason: string): void
  /** So many that are newer, of other work on the same app. */
  others(many: number): void
  start(id: string, token: string): void
  sessions: Pick<AgentSessions, 'list' | 'end'>
}
/** `listAgentSessions`: at most. */
const LISTED = 50

export function pretendSessions(): PretendSessions {
  const all: PretendSession[] = []
  const at = ({ id, endReason, stored }: PretendSession) =>
    endReason !== null ? stored : its.isAway ? null : id in its.spent ? its.spent[id]! : 0
  const ends = (one: PretendSession, reason: string) => {
    if (one.endReason !== null) return
    one.stored = at(one)
    one.endReason = reason
  }
  const byId = (id: string) => {
    const one = all.find((its) => its.id === id)
    if (one === undefined) throw new PlatformRefusal('NOT_FOUND', 404)
    return one
  }
  const its: PretendSessions = {
    ...{ all, spent: {}, isAway: false },
    ends: (id, reason) => ends(byId(id), reason),
    others(many) {
      for (let n = 1; n <= many; n += 1)
        all.push({ id: `other-${n}`, token: 'another', endReason: 'ended', stored: 1 })
    },
    start(id, token) {
      if (its.isAway) throw new ModelError('MODEL_UNREACHABLE', 503)
      all.push({ id, token, endReason: null, stored: null })
    },
    sessions: {
      list: async () =>
        all
          .slice(-LISTED)
          .reverse()
          .map((one) => ({
            ...{ id: one.id, endReason: one.endReason, models: [] },
            spentUsd: at(one),
          })),
      async end(token, id) {
        const one = byId(id)
        if (one.token !== token) throw new PlatformRefusal('FORBIDDEN', 403)
        ends(one, 'ended')
      },
    },
  }
  return its
}
