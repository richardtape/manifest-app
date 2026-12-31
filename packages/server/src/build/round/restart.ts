import { publishState } from '../../api/events.js'
import { isRoomWait, NO_DETAIL } from '../../api/round-state.js'
import type { Conversation, Run } from '../../store/db.js'
import type { Rounding } from './context.js'
import { waitEntry } from './room-waits.js'

/** What a restart of our server leaves of a round, which then has neither its key nor its token (`Rounds`). */
export function restarts(
  r: Rounding,
  parts: { madeRun: (conversation: Conversation, status: Run['status']) => Run },
) {
  const { deps } = r
  const { store, hub } = deps
  const { madeRun } = parts

  function interruptedOnBoot() {
    for (const run of store.runsIn(['working', 'paused'])) {
      // A restart under its work: a problem of ours, said with a reference (m12).
      const detail = run.detail === null ? null : { ...run.detail, forgotten: false }
      store.saveRun({ ...run, status: 'interrupted', detail })
      store.setState(run.conversationId, 'building')
    }
    // Waiting for our models, for the platform or for a room, and we were to carry on by ourselves: we hold no token now, so nothing is
    // promised. As a refused token's: a page that watched it hands one over and carries on, with no
    // press (building.tsx); one opened later offers Carry on, with nothing of ours to report.
    for (const run of store.runsIn(['needs-you'])) {
      const kept = run.detail
      if (kept == null) continue
      const resumes = kept.needs?.kind === 'unreachable' && kept.needs.resumes === true
      if (!resumes && !isRoomWait(kept.needs)) continue
      if (kept.waited != null)
        deps.trace.record(run.id, waitEntry(kept.waited, deps.now(), 'restart'))
      const over = { reference: null, away: null, waited: null }
      store.saveRun({ ...run, detail: { ...kept, needs: { kind: 'token' }, ...over } })
    }
    // Minors m56: one still `agreed` never reached its round (a crash between the Yes and its
    // start), so it held its app with no way out: interrupted, as one that reached the front of
    // the line with no token (no work was under way), so Carry on starts it.
    for (const conversation of store.agreedConversations()) {
      const run = madeRun(conversation, 'interrupted')
      store.saveRun({
        ...run,
        detail: { ...(run.detail ?? structuredClone(NO_DETAIL)), forgotten: true },
      })
      store.setState(conversation.id, 'building')
    }
  }

  function withoutToken(conversation: Conversation) {
    const saved = store.latestRun(conversation.id)
    const run = saved?.status === 'stopped' ? saved : madeRun(conversation, 'interrupted')
    // No work was under way (m12): nothing of ours to report.
    const detail = { ...(run.detail ?? structuredClone(NO_DETAIL)), forgotten: true }
    store.saveRun({ ...run, status: 'interrupted', detail })
    publishState(hub, store, store.setState(conversation.id, 'building'))
  }

  return { interruptedOnBoot, withoutToken }
}
