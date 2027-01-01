import { changeWaitsOf, type ChangeWaits } from '../keeping/happenings.js'
import type { Conversation, Run, Store } from '../store/db.js'
import type { DrawStatus } from '../store/drawings.js'
import { WAITS_ON_OTHERS, type LineView } from './progress.js'
import { isRoomWait } from './round-state.js'

/**
 * THE LINE, FROM THE STORE (F4 Decision 5): which conversation holds an app, and where each
 * waiting one is. Pure folds, beside the intake's and the round's, so the state frame and the
 * line (`build/line.ts`) read the same rule. Only the waiting order is kept; the holder is
 * derived.
 */

/**
 * Whether work is in flight on a conversation (`Hub.doing`): `waiting` is a plan whose models cannot be
 * reached, which carries on by itself, so it waits on nobody.
 */
export type Doing = (conversationId: string) => boolean | 'waiting'

/** Its latest round: a building conversation holds its app unless that round was stopped. */
const LET_GO = new Set(['stopped', 'done'])

/**
 * DOES THIS CONVERSATION HOLD ITS APP NOW? From the moment it reaches the front until its latest
 * piece of work is built, stopped or set aside: planning, waiting for Yes, the mock-ups, a round's question, a
 * checkpoint and an interruption all hold it (Rich's rule). The first conversation holds it from
 * Make it. A conversation still in its intake has no app to hold.
 */
export function holds(conversation: Conversation, run: Run | undefined): boolean {
  if (conversation.projectId === null) return false
  switch (conversation.state) {
    case 'making':
    case 'planning':
    case 'plan-ready':
    case 'choosing':
    case 'agreed':
    case 'paused':
      return true
    case 'building':
      return run === undefined || !LET_GO.has(run.status)
    default:
      return false
  }
}

/**
 * THE HOLDER: the conversation the rule says holds the app, or one whose work is still in flight
 * (M7-1: a stopped round holds it until what it had in flight returns; never freed at the press).
 */
export function holderOf(
  store: Store,
  projectId: string,
  busy: Doing,
): Conversation | undefined {
  const on = store.conversationsOn(projectId).filter((c) => c.state !== 'waiting')
  return on.find((c) => holds(c, store.latestRun(c.id))) ?? on.find((c) => busy(c.id))
}

/** In these somebody is at work on the mock-ups, or we ask again by ourselves. Interrupted, a drawing wants their page. */
const AT_WORK = new Set<DrawStatus>(['waiting-for-plan', 'drawing', 'line', 'away'])
/** They are at the mock-ups, and there is none to look at yet: so it is we who are at work. */
export function awaitsMockup(
  store: Pick<Store, 'drawing' | 'mockups'>,
  { id, state }: Conversation,
): boolean {
  if (state !== 'choosing') return false
  const drawing = store.drawing(id)
  return (
    drawing !== undefined && AT_WORK.has(drawing.status) && store.mockups(id).length === 0
  )
}

/** `noMockup`: `awaitsMockup`. The holder waits on the person: its plan wants their Yes, its round a question or a Carry on. */
export function waitsOnPerson(
  conversation: Conversation,
  run: Run | undefined,
  busy: ReturnType<Doing>,
  noMockup = false,
): boolean {
  switch (conversation.state) {
    case 'plan-ready':
    case 'paused':
      return true
    case 'choosing':
      // Busy: the plan is being saved for the build, or what they asked to change is being read.
      return !busy && !noMockup
    case 'planning':
      // No planner at work: a restart forgot it, and the page offers Carry on.
      return !busy
    case 'building':
      return (
        run !== undefined &&
        (run.status === 'paused' ||
          // m190: a refusal that is Manifest's or an administrator's waits on them.
          (run.status === 'needs-you' && waitsOnOthersOf(run) === null) ||
          run.status === 'interrupted')
      )
    default:
      return false
  }
}

/**
 * F6b TASK 14 (D14.3): ON WHOM A ROUND STOPPED FOR A NEW DETAIL WAITS, while a change to production's
 * registration is with the Manifest team or UBC (`changeWaitsOf`, from the kept history): null for any
 * other conversation, or when the change is its person's to ask for.
 */
export function waitsOnOf(
  run: Run | undefined,
  change: ChangeWaits,
): 'team' | 'ubc' | null {
  if (change === null || run?.status !== 'needs-you') return null
  return run.detail?.needs?.kind === 'detail' ? change.on : null
}

/**
 * MINORS m190: ON WHOM A ROUND STOPPED ON ANOTHER'S REFUSAL WAITS — Manifest (`platform`, or the
 * `model` we build with, unreachable; or a room of Manifest's, waited for), or a Manifest administrator (`admin`) — as the page's card
 * says it; null when it waits on its person, or on nobody.
 */
export function waitsOnOthersOf(
  run: Run | undefined,
): 'platform' | 'model' | 'admin' | null {
  if (run?.status !== 'needs-you') return null
  const needs = run.detail?.needs
  if (needs?.kind === 'unreachable') return needs.what
  if (isRoomWait(needs)) return 'platform'
  if (needs?.kind !== 'refused') return null
  const code: string = needs.code
  if ((WAITS_ON_OTHERS.admin as readonly string[]).includes(code)) return 'admin'
  if ((WAITS_ON_OTHERS.platform as readonly string[]).includes(code)) return 'platform'
  return null
}

/** Where a waiting conversation is: its place, and who holds the app. Null unless it waits. */
export function lineOf(
  store: Store,
  conversation: Conversation,
  busy: Doing,
): LineView | null {
  if (conversation.state !== 'waiting' || conversation.projectId === null) return null
  const waiting = store.waitingOn(conversation.projectId)
  const place = waiting.findIndex((c) => c.id === conversation.id) + 1
  const holder = holderOf(store, conversation.projectId, busy)
  if (holder === undefined)
    return { place: place === 0 ? waiting.length + 1 : place, holder: null }
  const run = store.latestRun(holder.id)
  // MINORS m173: its new detail with the Manifest team or UBC is theirs to wait on, not its person's.
  const on =
    holder.state === 'building'
      ? waitsOnOf(run, changeWaitsOf(store.historyOf(conversation.projectId)))
      : null
  return {
    place: place === 0 ? waiting.length + 1 : place,
    holder: {
      id: holder.id,
      title: holder.title,
      by: { id: holder.personId, name: store.personName(holder.personId) },
      waitingForYou:
        on === null &&
        waitsOnPerson(holder, run, busy(holder.id), awaitsMockup(store, holder)),
      ...(on === null ? {} : { waitingOn: on }),
    },
  }
}
