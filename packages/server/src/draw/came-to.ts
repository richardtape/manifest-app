import type { Said } from '../api/intake-state.js'
import type { TraceEntry } from '../runtime/trace.js'
import type { Drawing } from '../store/drawings.js'
import type { DrawDeps } from './deps.js'

type CameTo = Extract<TraceEntry, { kind: 'mockups' }>
const PLACES = ['one', 'two', 'three'] as const

/**
 * WHAT THE MOCK-UPS OF AN APP CAME TO, in our own trace, under its conversation: one row, in numbers and words of ours, and
 * never theirs, a name or a page. It is how we learn whether mock-ups change what people ask for.
 * - **Written once it is over**: agreed, with one of them or without, or set aside before that; and nothing is at work on
 *   them any more, so that what the last session spent has been asked for. Whoever may be the last of these calls it.
 * - **Once**: the row itself says that it was written. What a restart came before is written as we begin again.
 * - **Nothing comes later**: after that nobody asks what was spent, so a cost that was not known then stays null.
 * - **Not for an app that was deleted**, which is forgotten with all its records; nor for mock mode's own pages.
 */
export function cameTo(
  { store, trace }: Pick<DrawDeps, 'store' | 'trace'>,
  isAtWork: (conversationId: string) => boolean,
  /** Whether mock-ups may still be drawn and chosen in this state. */
  isOpen: (conversationId: string) => boolean,
) {
  function record(id: string) {
    try {
      if (isAtWork(id) || isOpen(id) || !store.drawingsUntold().includes(id)) return
      trace(id, rowOf(store.drawing(id)!, isAgreed(id)))
    } catch (error) {
      // For our records alone: a build, or a stop, is never held up by it.
      console.error('What the mock-ups came to could not be written.', nameOf(error))
    }
  }
  const isAgreed = (id: string) =>
    store.listMessages(id).some(({ body }) => (body as Said).kind === 'agreed')
  return {
    record,
    /** As our server begins: each that the last one did not come to. */
    recordAll: () => store.drawingsUntold().forEach(record),
  }
}

function rowOf(drawing: Drawing, isAgreed: boolean): CameTo {
  const { agentSessions, chosen, redraws, planChanged, stuck, times } = drawing
  const since = (at: string | null) =>
    at === null ? null : Date.parse(at) - Date.parse(times.asked)
  return {
    ...{ kind: 'mockups', firstMs: since(times.first), lastMs: since(times.last) },
    costUsd: costOf(Object.values(agentSessions)),
    // Kept as they press it, and so also where nothing was agreed after all.
    chose: !isAgreed
      ? null
      : chosen === null
        ? 'none'
        : (PLACES.find((place) => place === chosen) ?? 'redraw'),
    ...{ redraws, planChanged, stuck },
  }
}

/** Of all its sessions; null when that of one was never said: less than all would pass for all. */
function costOf(spent: (number | null)[]): number | null {
  let all = 0
  for (const usd of spent) {
    if (usd === null) return null
    all += usd
  }
  return Math.round(all * 10_000) / 10_000
}

const nameOf = (error: unknown) => (error instanceof Error ? error.name : 'unknown')
