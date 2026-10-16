import type { Administrator, Happening, Line } from '../api/progress.js'
import type { HistoryEntry, KeptMember } from '../store/keeping.js'

/**
 * F6 TASK 4: WHAT HAPPENED, AS A PERSON READS IT (Decisions 1 and 2), pure. `history` keeps each
 * event as the platform sent it; here an entry becomes a typed happening, and the lines are chosen
 * when read. Every field is read as `unknown`: a detail missing what a happening needs, or a type
 * from a newer contract, is no happening, never a crash.
 */

type Detail = Record<string, unknown>

const detailOf = (entry: HistoryEntry): Detail =>
  typeof entry.detail === 'object' &&
  entry.detail !== null &&
  !Array.isArray(entry.detail)
    ? (entry.detail as Detail)
    : {}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined

type Role = 'owner' | 'collaborator'
const role = (value: unknown): Role | undefined =>
  value === 'owner' || value === 'collaborator' ? value : undefined

/** Decision 13: who acted, where the event carries one. */
const byOf = (detail: Detail): string | null => text(detail.userId) ?? null

/**
 * A registration or assessment the platform recorded: sent to UBC (an administrator saying so: since
 * FE-46 the Manifest team's own record, the platform's Decision 4), or UBC's answer.
 */
function recorded(detail: Detail, by: 'identity' | 'privacy'): Happening | null {
  const state = text(detail.state)
  if (state === undefined) return null
  if (state === 'submitted') return { kind: 'submitted', to: by }
  // FE-59 (contract 1.9.0; W4's review, Issue 5): a change an administrator filed with UBC from the live
  // registration is the Manifest team sending it on, never UBC asking for a change.
  if (
    by === 'identity' &&
    state === 'change_requested' &&
    detail.changeRequestedFrom === 'active'
  )
    return { kind: 'submitted', to: by }
  const environment = registrationOf(detail)
  return environment === undefined
    ? { kind: 'answered', by, state }
    : { kind: 'answered', by, state, environment }
}

/** Which of an app's two registrations an event is about, where it says (m171, m174). */
const registrationOf = (detail: Detail): 'staging' | 'production' | undefined =>
  detail.environment === 'staging' || detail.environment === 'production'
    ? detail.environment
    : undefined

export function happeningOf(entry: HistoryEntry): Happening | null {
  const detail = detailOf(entry)
  switch (entry.type) {
    case 'project.launched': {
      const instanceId = text(detail.instanceId)
      return instanceId === undefined ? null : { kind: 'went-live', instanceId }
    }
    case 'instance.healthy': {
      const instanceId = text(detail.instanceId)
      const releaseId = text(detail.releaseId)
      if (detail.environment !== 'production' || !instanceId || !releaseId) return null
      return { kind: 'reached-students', instanceId, releaseId }
    }
    case 'incident.opened': {
      const incidentId = text(detail.incidentId)
      const releaseId = text(detail.releaseId)
      if (detail.environment !== 'production' || !incidentId || !releaseId) return null
      return { kind: 'change-failed', incidentId, releaseId }
    }
    case 'release.approved':
    case 'release.approval_rejected': {
      const releaseId = text(detail.releaseId)
      if (releaseId === undefined) return null
      return entry.type === 'release.approved'
        ? { kind: 'signed-off', releaseId }
        : { kind: 'turned-down', releaseId }
    }
    case 'rehearsal.completed':
      return typeof detail.passed === 'boolean'
        ? { kind: 'dry-run', passed: detail.passed }
        : null
    // M280: a test with everyone at once, judged. One that could not finish (`teardown_failed`, `abandoned`) was never
    // counted, and is no line: no words were approved for it.
    case 'load_rehearsal.completed':
      return detail.state === 'passed' || detail.state === 'failed'
        ? { kind: 'load-rehearsal', passed: detail.state === 'passed' }
        : null
    // F5b sitting 3's Step 0 (FE-46, contract 1.8.0): the owner sends to the Manifest team, who send
    // it on to UBC or hand it back. An event kept from before 1.8.0 (the owner's own send to UBC)
    // cannot be told from the team's (the assessment's carries no new field), so it is said as theirs.
    case 'iam_registration.sent':
      return { kind: 'sent', to: 'identity' }
    case 'privacy_assessment.sent':
      return { kind: 'sent', to: 'privacy' }
    case 'iam_registration.submitted':
      return { kind: 'submitted', to: 'identity' }
    case 'privacy_assessment.submitted':
      return { kind: 'submitted', to: 'privacy' }
    case 'iam_registration.returned': {
      // FE-47: a change to a live registration, handed back, returns it to `active` unchanged.
      const environment = registrationOf(detail)
      return {
        kind: 'returned',
        to: 'identity',
        ...(detail.to === 'active' ? { change: true as const } : {}),
        ...(environment === undefined ? {} : { environment }),
      }
    }
    case 'privacy_assessment.returned':
      return { kind: 'returned', to: 'privacy' }
    case 'iam_registration.recorded':
      return recorded(detail, 'identity')
    case 'privacy_assessment.recorded':
      return recorded(detail, 'privacy')
    case 'member.added': {
      const userId = text(detail.memberId)
      const now = role(detail.role)
      const before = detail.previousRole == null ? null : role(detail.previousRole)
      if (!userId || !now || before === undefined) return null
      return {
        kind: 'member-added',
        userId,
        role: now,
        previousRole: before,
        by: byOf(detail),
      }
    }
    case 'member.removed': {
      const userId = text(detail.memberId)
      return userId === undefined
        ? null
        : { kind: 'member-removed', userId, by: byOf(detail) }
    }
    case 'project.archived':
      return { kind: 'switched-off', by: byOf(detail) }
    case 'project.restored':
      return { kind: 'switched-on', by: byOf(detail) }
    case 'project.renamed': {
      const from = text(detail.from)
      const to = text(detail.to)
      return from && to ? { kind: 'renamed', from, to, by: byOf(detail) } : null
    }
    // A2's (i): where it was, and whether the app's AI kept any model (the models are never named).
    case 'ai.models_withdrawn': {
      const environment = detail.environment
      if (
        (environment !== 'sandbox' &&
          environment !== 'staging' &&
          environment !== 'production') ||
        typeof detail.revoked !== 'boolean'
      )
        return null
      return { kind: 'models-withdrawn', environment, revoked: detail.revoked }
    }
    case 'keeping.unreachable': {
      const from = text(detail.from)
      return from === undefined ? null : { kind: 'unreachable', from }
    }
    case 'keeping.answering': {
      const from = text(detail.from)
      const to = text(detail.to)
      return from && to ? { kind: 'answering-again', from, to } : null
    }
    // W7 (Rich, manifest 8e04181): our watch still answered once the platform stopped replacing a
    // live member. Decided down instead (W4's outage path told it), it is no happening.
    case 'keeping.short': {
      const from = text(detail.from)
      return from === undefined || detail.untold === true
        ? null
        : { kind: 'one-short', from }
    }
    default:
      return null
  }
}

/**
 * CONTRACT 1.9.0 (A1): PRODUCTION'S SET, AS ITS EVENTS SAY IT, read oldest first. The platform replaces
 * a live member that stops (`instance.exited`), and opens an Incident for it too; the Incident's
 * `cause` is on the record alone, which our watch token is refused for an app at `high` or above
 * (S9), so it is told by the order the platform publishes (W4, decided by `manifest-coord3`, manifest
 * `67fa118`; FE-62 asks for `cause` on the event): a deploy publishes `instance.failed` for its members
 * BEFORE its Incident, the exit watcher never does. And a replacement names nobody (§26: `actor` is null
 * exactly when no person's request caused it), so a deploy that names nobody is the platform's own —
 * including the replacements it starts with no exit heard (a member that stopped long ago, after a
 * person's deploy or its restart; W4's review, Issue 3). An event kept before store version 8 has no
 * `actor` at all, and is read as named.
 *
 * CONTRACT 1.10.0 (FE-62): the events now say it — `incident.opened` its `cause` and `replacing`, a
 * production deploy's `instance.*` its `replacing` — and are read so. The order and the actor are read
 * only for an event heard before 1.10.0 (kept, or replayed as recorded), which carries neither key.
 */
const REPLACING_MS = 10 * 60_000

type Cause = 'deploy' | 'exit' | 'exit_stopped'

/** FE-62: what an Incident is about, as its event says since 1.10.0; undefined before it. */
const causeOf = (detail: Detail): Cause | undefined =>
  detail.cause === 'deploy' || detail.cause === 'exit' || detail.cause === 'exit_stopped'
    ? detail.cause
    : undefined

/**
 * FE-62: whether a production deploy's event, or its Incident's, is the platform's replacement of a
 * member that stopped — its `replacing`, where it carries the key (null: a deploy a person asked for,
 * whoever it names); before 1.10.0, an event naming nobody (§26).
 */
const isReplacement = (entry: HistoryEntry): boolean => {
  const detail = detailOf(entry)
  return 'replacing' in detail
    ? text(detail.replacing) !== undefined
    : entry.actor === null
}

function productionSet() {
  /** Instances a deploy said failed: an Incident on one of them is that deploy's. */
  const failed = new Set<string>()
  /** Instances that stopped while they served, and when each did. */
  const exited = new Map<string, string>()
  /**
   * While the platform replaces: the moment of its last word on it (an exit's start, a replacement's
   * start, a try's end).
   */
  let replacing: number | null = null
  /** Each production instance's newest Incident; and the one that said replacing stopped (3a94028). */
  const incidentOf = new Map<string, string>()
  let stop: string | null = null
  /**
   * W7: the stop's FIRST Incident, and when its member stopped (the review's Minor 1: short since
   * then, though the stop is said after failed replacements): one stop lasts until something ends it,
   * so a second member stopping inside it is the same stop.
   */
  let since: { incidentId: string; at: string } | null = null
  const stopAt = (incidentId: string | null, at: string) => {
    stop = incidentId
    if (incidentId === null) since = null
    else since ??= { incidentId, at }
  }
  const nobody = (entry: HistoryEntry) => entry.actor === null
  const replacingAt = (at: number) => replacing !== null && at - replacing <= REPLACING_MS
  return {
    /**
     * A production Incident a person's change would answer for: a deploy's that replaced nothing, as
     * its event says (FE-62), whoever it names; before 1.10.0, a deploy's heard failing, and someone's.
     */
    isChange(entry: HistoryEntry): boolean {
      const detail = detailOf(entry)
      const cause = causeOf(detail)
      if (cause !== undefined) return cause === 'deploy' && !isReplacement(entry)
      const instanceId = text(detail.instanceId)
      return instanceId !== undefined && failed.has(instanceId) && !nobody(entry)
    },
    replacingAt,
    stopped: () => stop,
    shortSince: () => since,
    /**
     * Minors m202: every production member heard stopping (`instance.exited`, or since 1.10.0 its exit's
     * Incident: FE-62).
     */
    exitedIds: (): ReadonlySet<string> => new Set(exited.keys()),
    see(entry: HistoryEntry): void {
      if (entry.type === 'project.archived') {
        replacing = null
        stopAt(null, entry.at)
      }
      const detail = detailOf(entry)
      if (detail.environment !== 'production') return
      const instanceId = text(detail.instanceId)
      const at = Date.parse(entry.at)
      switch (entry.type) {
        case 'instance.failed':
          if (instanceId !== undefined) failed.add(instanceId)
          // A replacement that failed: the platform tries again after its backoff. Said so by its
          // event (FE-62); before 1.10.0, one naming nobody while the platform replaced.
          if (isReplacement(entry) && ('replacing' in detail || replacingAt(at)))
            replacing = at
          return
        case 'instance.provisioning':
        case 'instance.starting':
          // A deploy nobody asked for: the platform replacing a member that stopped.
          if (isReplacement(entry)) {
            replacing = at
            stopAt(null, entry.at)
          }
          return
        case 'instance.exited': {
          if (instanceId !== undefined) exited.set(instanceId, entry.at)
          const next = typeof detail.nextInSeconds === 'number' ? detail.nextInSeconds : 0
          replacing = detail.replacement === 'scheduled' ? at + next * 1000 : null
          // Stopped at the exit: its own Incident, opened just before it (`exit_stopped`).
          const own = instanceId === undefined ? undefined : incidentOf.get(instanceId)
          stopAt(detail.replacement === 'stopped' ? (own ?? null) : null, entry.at)
          // That Incident said the stop a moment before (FE-62): the stop is dated by the exit.
          if (since !== null && own !== undefined && since.incidentId === own)
            since = { incidentId: own, at: entry.at }
          return
        }
        case 'incident.opened': {
          const cause = causeOf(detail)
          const incidentId = text(detail.incidentId)
          // FE-62: an exit's Incident says so, its member heard stopping though its `instance.exited`
          // is missed; the exit itself, when heard, dates it after.
          if (
            (cause === 'exit' || cause === 'exit_stopped') &&
            instanceId !== undefined &&
            !exited.has(instanceId)
          )
            exited.set(instanceId, entry.at)
          // An exit the platform is replacing (`exit`): replacing from it, its `instance.exited`
          // missed or not, which says when the replacement starts (the review's M2).
          if (cause === 'exit') {
            replacing = at
            stopAt(null, entry.at)
          }
          // Replacing stopped (`exit_stopped`), as its Incident says (FE-62); before 1.10.0, an
          // Incident on the member that stopped: its own came before its `instance.exited`.
          const stops =
            cause !== undefined
              ? cause === 'exit_stopped'
              : instanceId !== undefined && exited.has(instanceId)
          if (stops) {
            replacing = null
            const exit = instanceId === undefined ? undefined : exited.get(instanceId)
            stopAt(incidentId ?? null, exit ?? entry.at)
          }
          if (instanceId !== undefined && incidentId !== undefined)
            incidentOf.set(instanceId, incidentId)
          return
        }
        case 'instance.healthy':
          replacing = null
          stopAt(null, entry.at)
          return
      }
    },
  }
}

/**
 * Whether the platform is replacing a live member that stopped, now: an exit said `scheduled`, or a
 * deploy nobody asked for starting; and since it nothing healthy on production, no stop, no
 * switch-off, and no more than ten minutes since its last word (so a missed event never holds the
 * offer back for ever: the longest backoff is 240 s).
 */
export function replacingOf(entries: HistoryEntry[], now: number): boolean {
  const set = productionSet()
  for (const entry of entries) set.see(entry)
  return set.replacingAt(now)
}

/**
 * CONTRACT 1.9.0 (manifest 3a94028): THE PLATFORM HAS STOPPED REPLACING A LIVE MEMBER — three
 * replacements this hour, or one refused — and the Incident that says so (`exit_stopped`): nothing more
 * starts until a person deploys. Null once something on production is healthy again, replacing starts
 * again, or the app is switched off.
 */
export function stoppedOf(entries: HistoryEntry[]): string | null {
  const set = productionSet()
  for (const entry of entries) set.see(entry)
  return set.stopped()
}

/**
 * W7 (Rich, manifest 8e04181): THE STOP A SET RUNS SHORT SINCE — the platform stopped replacing a live
 * member (`stoppedOf`'s signals) — named by its first Incident and dated by its member's exit; a
 * second member stopping inside it is the same stop. Null once `stoppedOf`'s ends end it. Whether the rest
 * still serves is our watch's to say (the keeper's look), never an event's.
 */
export function shortSinceOf(
  entries: HistoryEntry[],
): { incidentId: string; at: string } | null {
  const set = productionSet()
  for (const entry of entries) set.see(entry)
  return set.shortSince()
}

/** Minors m198: an exit that fails its health check is said about a minute in, before the outage. */
const EXIT_LEAD_MS = 2 * 60_000

/**
 * MINORS m198: THE INCIDENT OF A LIVE MEMBER HEARD STOPPING IN AN OUTAGE'S WINDOW (since A1 a live
 * member that exits has one, `cause: exit`), for its fix's lead to read as an incident's fix reads its
 * own; null when none was heard (a gap, or it hung without exiting). Since 1.10.0 (FE-62) the
 * Incident's event says it is an exit's, so its `instance.exited` need not be heard.
 */
export function exitIncidentIn(
  entries: HistoryEntry[],
  outage: { from: string; to: string },
): string | null {
  const start = Date.parse(outage.from) - EXIT_LEAD_MS
  const end = Date.parse(outage.to)
  const exits: string[] = []
  const incidents = new Map<string, string>()
  for (const entry of entries) {
    const detail = detailOf(entry)
    const instanceId = text(detail.instanceId)
    if (detail.environment !== 'production' || instanceId === undefined) continue
    const at = Date.parse(entry.at)
    const cause = entry.type === 'incident.opened' ? causeOf(detail) : undefined
    const exit =
      entry.type === 'instance.exited' || cause === 'exit' || cause === 'exit_stopped'
    if (exit && at >= start && at <= end && !exits.includes(instanceId))
      exits.push(instanceId)
    const incidentId = text(detail.incidentId)
    if (entry.type === 'incident.opened' && incidentId !== undefined && at <= end)
      incidents.set(instanceId, incidentId)
  }
  for (const instanceId of exits) {
    const incidentId = incidents.get(instanceId)
    if (incidentId !== undefined) return incidentId
  }
  return null
}

/**
 * Minors m202: the production members heard stopping. One that fails its health check but still runs
 * is an exit to the platform and is never killed, so the edge may still route it now and then.
 */
export function exitedOf(entries: HistoryEntry[]): ReadonlySet<string> {
  const set = productionSet()
  for (const entry of entries) set.see(entry)
  return set.exitedIds()
}

/** Whether a production Incident is a change that didn't go live, by what was heard before it. */
export function changeFailedIn(before: HistoryEntry[], entry: HistoryEntry): boolean {
  const set = productionSet()
  for (const one of before) set.see(one)
  return set.isChange(entry)
}

/**
 * A member's name, by the names kept (every member ever kept, m97); an id we never kept is nobody
 * named.
 */
function nameOf(
  members: Pick<KeptMember, 'userId' | 'displayName'>[],
  userId: string | null,
): string | null {
  if (userId === null) return null
  return members.find((member) => member.userId === userId)?.displayName ?? null
}

/** Decision 13's happenings: a person does them, and their line says who. */
type Done = Extract<
  Happening,
  { kind: 'member-added' | 'member-removed' | 'switched-off' | 'switched-on' | 'renamed' }
>
function saysWho(happening: Happening): happening is Done {
  switch (happening.kind) {
    case 'member-added':
    case 'member-removed':
    case 'switched-off':
    case 'switched-on':
    case 'renamed':
      return true
    default:
      return false
  }
}

/** Decision 13: who acted, for the happenings a person does (an answer's `by` is UBC's office). */
export function actorOf(happening: Happening): string | null {
  return saysWho(happening) ? happening.by : null
}

/**
 * THE ADOPTION NOTE'S QUESTION 10 (Rich, 2026-10-03): a platform administrator who is not a member,
 * acting with an owner's capability, as the platform sent it (`EventFrame.actor`: `asAdministrator`,
 * and the reason the platform requires then). Their name is the platform's, never read from the kept
 * members. A member, an agent, nobody, an event kept before version 8, or a shape we do not know:
 * null.
 */
export function administratorOf(entry: HistoryEntry): Administrator | null {
  const actor = entry.actor
  if (typeof actor !== 'object' || actor === null || Array.isArray(actor)) return null
  const { name, asAdministrator, reason } = actor as Detail
  const named = text(name)
  const why = text(reason)
  return asAdministrator === true && named !== undefined && why !== undefined
    ? { name: named, reason: why }
    : null
}

/**
 * One administrator's act is one line (Rich: *"one line per act"*): the platform names who started
 * the work on every event it publishes later (a deploy's instances, a build's end), so their events
 * with the same name and reason within this long of the last are the one act.
 */
const ONE_ACT_MS = 60 * 60_000

const whomOf = (happening: Happening): string | null =>
  happening.kind === 'member-added' || happening.kind === 'member-removed'
    ? happening.userId
    : null

/**
 * Decision 2: oldest first in, newest first out. The live address's own happenings count only once
 * the app went live (the held `project.launched`, else the kept app's `launchedAt`: a watch begun
 * after the replay of 50 stopped reaching the launch): before it, a production instance is the dry
 * run's (S1: M2), and a production incident is a first launch's try, which F5's page shows (and a
 * model withdrawn there, the dry run's: A2's (i)). A
 * production healthy is a new version only when its release differs from the one served before it
 * (the launch's, or the last healthy's): so the launch's own healthy is the launch's line, and a
 * restart, or a healthy with nothing held before it, is no line.
 */
export function linesOf(
  entries: HistoryEntry[],
  /** Minors m97: every member ever kept, by name (`namesOn`), so a former member is still named. */
  members: Pick<KeptMember, 'userId' | 'displayName'>[],
  launchedAt: string | null,
): Line[] {
  const launch = entries.find(
    (entry) => entry.type === 'project.launched' && happeningOf(entry) !== null,
  )
  const wentLive = launch?.at ?? launchedAt
  const isLive = (at: string) =>
    wentLive !== null && Date.parse(at) >= Date.parse(wentLive)

  const lines: Line[] = []
  let serving: string | null = null
  const set = productionSet()
  /** The question 10's acts: each administrator's and reason's last event, by its time. */
  const acts = new Map<string, number>()
  for (const entry of entries) {
    let happening = happeningOf(entry)
    // An exit's Incident, or a replacement's, is no change (contract 1.9.0).
    if (happening?.kind === 'change-failed' && !set.isChange(entry)) happening = null
    set.see(entry)
    if (happening?.kind === 'went-live') {
      serving = text(detailOf(entry).releaseId) ?? serving
    } else if (happening?.kind === 'reached-students') {
      const before = serving
      serving = happening.releaseId
      if (!isLive(entry.at) || before === null || before === happening.releaseId)
        happening = null
    } else if (
      (happening?.kind === 'change-failed' ||
        (happening?.kind === 'models-withdrawn' &&
          happening.environment === 'production')) &&
      !isLive(entry.at)
    ) {
      happening = null
    }
    // A line that says who did it names the administrator; any other act of theirs is a line of its
    // own, once per act, said before what it led to.
    const administrator = administratorOf(entry)
    const theirs = happening !== null && administrator !== null && saysWho(happening)
    if (administrator !== null) {
      const act = `${administrator.name}\n${administrator.reason}`
      const at = Date.parse(entry.at)
      const last = acts.get(act)
      acts.set(act, at)
      if (!theirs && !(last !== undefined && at - last <= ONE_ACT_MS))
        lines.push({
          id: `${entry.id}:administrator`,
          at: entry.at,
          happening: { kind: 'worked-on' },
          who: null,
          whom: null,
          administrator,
        })
    }
    if (happening === null) continue
    lines.push({
      id: entry.id,
      at: entry.at,
      happening,
      who: nameOf(members, actorOf(happening)),
      whom: nameOf(members, whomOf(happening)),
      administrator: theirs ? administrator : null,
    })
  }
  return lines.reverse()
}

/** Each gap the keeper recorded (`keeping.gap`, its detail `{ from, to }`), oldest first. */
export function gapsOf(entries: HistoryEntry[]): { from: string; to: string }[] {
  return entries.flatMap((entry) => {
    if (entry.type !== 'keeping.gap') return []
    const detail = detailOf(entry)
    const from = text(detail.from)
    const to = text(detail.to)
    return from && to ? [{ from, to }] : []
  })
}

/** The first event held that is the platform's, not ours: the history's *"From …"*. */
export function fromOf(entries: HistoryEntry[]): string | null {
  return entries.find((entry) => !entry.type.startsWith('keeping.'))?.at ?? null
}

/** F6b Decision 14: an agent's question waits a day (the platform's TTL; S1: M4), where its event says no end. */
const QUESTION_MS = 86_400_000
/**
 * What ends a question before its day: answered either way, or (FE-52, the platform's faculty-ready
 * Task 13) ended by a person's act on its token: revoked, its maker taken off, the app switched off
 * (`pending_action.expired`, its `cause` and `by`). None of them says a word of its own here: the
 * revoke, the removal and the switch-off are each said where they are done.
 */
const ANSWERED = new Set([
  'pending_action.confirmed',
  'pending_action.rejected',
  'pending_action.expired',
])

/**
 * MINORS m145: whom a question names, as the card says it (FE-5 (a), D15.2): a member by their name;
 * anyone else as the request named them, by CWL login or email; never a PUID or an id (null: we
 * cannot say who).
 */
export type Who = { name: string } | { login: string } | { email: string } | null

/** MINORS m145: what an agent's question would act on, read from the event as the card reads it. */
export type Asks =
  | { kind: 'member'; who: Who; role: Role; member: boolean }
  | { kind: 'member-removal'; who: Who }
  | { kind: 'deploy'; environment: 'sandbox' | 'staging' | 'production'; ours: boolean }

const isDetail = (value: unknown): value is Detail =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function whoOf(person: unknown): { who: Who; member: boolean } | undefined {
  if (!isDetail(person)) return undefined
  const member = person.member
  if (isDetail(member)) {
    const name = text(member.displayName)
    return name === undefined ? undefined : { who: { name }, member: true }
  }
  if (member !== null) return undefined
  const value = text(person.value)
  if (value !== undefined && person.namedBy === 'cwlLogin')
    return { who: { login: value }, member: false }
  if (value !== undefined && person.namedBy === 'email')
    return { who: { email: value }, member: false }
  return { who: null, member: false }
}

/** `pending_action.created`'s `object` (contract 1.8.0); null for none, or one we cannot read. */
export function asksOf(object: unknown): Asks | null {
  if (!isDetail(object)) return null
  switch (object.kind) {
    case 'member': {
      const person = whoOf(object.person)
      const asked = role(object.role)
      return person === undefined || asked === undefined
        ? null
        : { kind: 'member', who: person.who, role: asked, member: person.member }
    }
    case 'member-removal': {
      const person = whoOf(object.person)
      return person === undefined ? null : { kind: 'member-removal', who: person.who }
    }
    case 'deploy': {
      const environment = isDetail(object.environment)
        ? object.environment.kind
        : undefined
      const release = isDetail(object.release) ? object.release : undefined
      if (
        (environment !== 'sandbox' &&
          environment !== 'staging' &&
          environment !== 'production') ||
        release === undefined
      )
        return null
      return { kind: 'deploy', environment, ours: text(release.commitSha) !== undefined }
    }
    default:
      return null
  }
}

/** An agent's question still waiting, as `pending_action.created` said it. */
export interface WaitingQuestion {
  pendingActionId: string
  tokenId: string
  action: string
  at: string
  /**
   * When it stops waiting, as the event says since `1.8.0` (FE-53: the platform's own end, never
   * later than its token's); for an event recorded before it (a replay sends it as recorded), when it
   * was heard plus a day (S1: M4). Nothing our page was told shortens it (m131).
   */
  expiresAt: string
  /** Who made the agent that asked, as the event says since `1.8.0` (FE-53's `tokenMintedBy`); else null. */
  maker: string | null
  /** MINORS m145: what it would act on, as the event says since `1.8.0` (FE-5 (a)); else null. */
  object: Asks | null
}

/**
 * F6b TASK 12: THEIR AGENT'S QUESTIONS STILL WAITING (Decision 14), oldest first: each
 * `pending_action.created` with no answer (or lapse) for its id, and not past its end. Read from
 * history, which the keeper already writes: no table of its own. A question is a need, never a
 * line of what happened (`happeningOf` reads none).
 */
export function questionsOf(entries: HistoryEntry[], now: number): WaitingQuestion[] {
  const answered = new Set<string>()
  for (const entry of entries) {
    if (!ANSWERED.has(entry.type)) continue
    const id = text(detailOf(entry).pendingActionId)
    if (id !== undefined) answered.add(id)
  }
  return entries.flatMap((entry) => {
    if (entry.type !== 'pending_action.created') return []
    const detail = detailOf(entry)
    const pendingActionId = text(detail.pendingActionId)
    const tokenId = text(detail.tokenId)
    const action = text(detail.action)
    if (!pendingActionId || !tokenId || !action || answered.has(pendingActionId))
      return []
    const said = Date.parse(text(detail.expiresAt) ?? '')
    const expires = Number.isNaN(said) ? Date.parse(entry.at) + QUESTION_MS : said
    if (Number.isNaN(expires) || expires <= now) return []
    return [
      {
        pendingActionId,
        tokenId,
        action,
        at: entry.at,
        expiresAt: new Date(expires).toISOString(),
        maker: text(detail.tokenMintedBy) ?? null,
        object: asksOf(detail.object),
      },
    ]
  })
}

/**
 * MINORS m174: the request with the Manifest team or UBC is a change to production's live
 * registration (FE-47: sent from `active`, or filed with UBC as a change request), not a first
 * registration or a renewal: production's newest send or filing says.
 */
export function changeAskedOf(entries: HistoryEntry[]): boolean {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i]!
    const detail = detailOf(entry)
    // MINORS m178 (FE-59): a change an administrator filed with UBC from the live registration.
    if (
      entry.type === 'iam_registration.recorded' &&
      detail.environment === 'production' &&
      detail.state === 'change_requested' &&
      detail.changeRequestedFrom === 'active'
    )
      return true
    if (
      entry.type !== 'iam_registration.sent' &&
      entry.type !== 'iam_registration.submitted'
    )
      continue
    if (detail.environment !== 'production') continue
    if (entry.type === 'iam_registration.submitted') return detail.changeRequest === true
    if (detail.sentFrom === 'active') return true
    // The tenth round's review, Minor 8: sent back from UBC's questions is a change while the
    // registration is in force (the platform's rule), as production's last registration says.
    return detail.sentFrom === 'change_requested' && inForce(entries.slice(0, i))
  }
  return false
}

/** Production registered by UBC and not lapsed since, as the newest such record says. */
function inForce(entries: HistoryEntry[]): boolean {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i]!
    const detail = detailOf(entry)
    if (entry.type !== 'iam_registration.recorded' || detail.environment !== 'production')
      continue
    if (detail.state === 'active') return true
    if (detail.state === 'expired') return false
  }
  return false
}

/**
 * F6b TASK 14 (D14.3): a change to production's registration, with the Manifest team or UBC; and
 * (m177, FE-60, contract 1.9.0) what it asks UBC for, where its event names it.
 */
export type ChangeWaits = {
  on: 'team' | 'ubc'
  since: string
  requested?: string[]
} | null

/** MINORS m177 (FE-60): `requestedAttributes` on a send or a filing, where it names some. */
function requestedOf(detail: Detail): { requested?: string[] } {
  const named = detail.requestedAttributes
  return Array.isArray(named) && named.every((name) => typeof name === 'string')
    ? { requested: named as string[] }
    : {}
}

/**
 * MINORS m177 (FE-60): whether the change out asks UBC for every detail a round stopped for; one
 * that names nothing (an event from before 1.9.0) asks for all, as before. The wait is the same
 * either way (a draft is refused while one is out); what its person is told is not.
 */
export function asksFor(change: NonNullable<ChangeWaits>, details: string[]): boolean {
  const { requested } = change
  return requested === undefined || details.every((detail) => requested.includes(detail))
}

/**
 * F6b TASK 14 (D14.3): WHO HAS A CHANGE TO PRODUCTION'S REGISTRATION, from history, which the keeper
 * already writes, as `questionsOf` reads a question. Production's newest event says, a draft passed
 * over (it sends nothing): sent, the Manifest team's; filed with UBC (`submitted`), or recorded
 * `submitted`, UBC's; handed back or answered, nobody else's. A `recorded` `change_requested` names
 * no side (FE-47: UBC's questions, or a change filed directly), so it is the person's, as before.
 */
export function changeWaitsOf(entries: HistoryEntry[]): ChangeWaits {
  // Recorded `submitted` after the team filed it is UBC's since the filing: read on, older.
  let recordedAt: string | null = null
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i]!
    if (!entry.type.startsWith('iam_registration.')) continue
    const detail = detailOf(entry)
    if (detail.environment !== 'production' || entry.type === 'iam_registration.drafted')
      continue
    if (entry.type === 'iam_registration.submitted')
      return { on: 'ubc', since: entry.at, ...requestedOf(detail) }
    if (entry.type === 'iam_registration.recorded' && detail.state === 'submitted') {
      recordedAt = entry.at
      continue
    }
    // MINORS m178 (FE-59): an administrator filed a change with UBC (from `active`): UBC's to
    // answer. From `submitted` it is UBC's questions, the person's; before 1.9.0 it named neither.
    if (
      entry.type === 'iam_registration.recorded' &&
      detail.state === 'change_requested' &&
      detail.changeRequestedFrom === 'active'
    )
      return { on: 'ubc', since: entry.at }
    const sent = entry.type === 'iam_registration.sent'
    if (recordedAt !== null)
      return { on: 'ubc', since: recordedAt, ...(sent ? requestedOf(detail) : {}) }
    return sent ? { on: 'team', since: entry.at, ...requestedOf(detail) } : null
  }
  return recordedAt === null ? null : { on: 'ubc', since: recordedAt }
}
