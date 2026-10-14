import type { Schemas } from '@manifest/contract'
import type { State } from '@manifest-app/ui'
import { words } from '../../words.js'
import { bandOf, stepsOf } from '../going-live/steps.js'
import { clockWords, dayWords } from '../keeping/lines.js'

/**
 * EVERY VALUE A CARD ON *YOUR APPS* SHOWS, derived here and nowhere else, and pure.
 */
export type Fact = { state: State; words: string }

const f = words.facts
const FACTS: Record<string, Fact> = {
  pending: { state: 'working', words: f.waitingItsTurn },
  building: { state: 'working', words: f.makingRoom },
  provisioning: { state: 'working', words: f.makingRoom },
  starting: { state: 'working', words: f.startingUp },
  waking: { state: 'working', words: f.wakingUp },
  failed: { state: 'attention', words: f.neverAnswered },
  hibernated: { state: 'notyet', words: f.asleep },
  destroying: { state: 'notyet', words: f.switchedOff },
  gone: { state: 'notyet', words: f.switchedOff },
}

/**
 * What a person reaches at an address. `instance` is the environment's own: *"the instance
 * the hostname reaches (§6 Route). Null before any deploy"* (FE-27: never `listInstances`,
 * whose value is the last attempt, and which the mock answers from the document's example).
 * The same reading serves all three addresses; for production, it is the students' fact,
 * which leads the card (moment 16).
 */
export function studentsFact(
  instance: Schemas['Instance'] | null | undefined,
  release: Schemas['Release'] | undefined,
  timeZone?: string,
): Fact {
  if (instance === null || instance === undefined)
    return { state: 'notyet', words: f.notLive }
  if (instance.state === 'healthy') {
    const version = release === undefined ? '' : versionWords(release.createdAt, timeZone)
    return {
      state: 'steady',
      words: version === '' ? f.answering : `${f.answering} · ${version}`,
    }
  }
  // A state from a newer contract is not yet, honestly (Review Focus 4).
  return FACTS[instance.state] ?? { state: 'notyet', words: f.cantTell }
}

/**
 * THE LIVE ADDRESS BEFORE A FIRST LAUNCH (Spec action 8 (c), the platform's 5b): the platform names
 * the newest instance as the environment's when no route serves one: a dry run's, taken down
 * (`gone`), or a start that failed inside it (`failed`, which the take-down leaves). Before a
 * launch, anything there but an answering one is nothing there: never "Switched off" or "It never
 * answered"; nobody was ever given the address. After a launch, each is said as it is. Every reader
 * of an address's instance takes the environment through this first.
 *
 * **AND WHAT SERVES IS A SET** (contract 1.9.0, A1): production runs its audience's count, and
 * `instance` is the set's first, which may be a member that stopped while the rest serve (it stays
 * in the set, `failed`, until its replacement serves). So `instance` here is the set's first
 * answering member, else its first: the platform's own rule for one member (`answeringMemberOf`).
 */
export function asServed(
  env: Schemas['Environment'],
  launched: boolean,
): Schemas['Environment'] {
  if (
    env.kind === 'production' &&
    !launched &&
    env.instance !== null &&
    env.instance.state !== 'healthy'
  )
    return { ...env, instance: null }
  const answering =
    (env.instances ?? []).find((member) => member.state === 'healthy') ?? env.instance
  return answering === env.instance ? env : { ...env, instance: answering }
}

/**
 * A LIVE MEMBER THAT STOPPED (contract 1.9.0, A1), read after `asServed`: the live address's
 * answering member is `failed`, so none answers. Before a launch `asServed` has said nothing is
 * there; after it, a member the address reaches answered before it stopped (a deploy's failed
 * members never serve), so it is never *"It never answered"*: nobody can reach it.
 */
export function stoppedServing(env: Schemas['Environment']): boolean {
  return env.kind === 'production' && env.instance?.state === 'failed'
}

/** "the version from 18 September, 9:00am": a date, never a digest (10-language.md). */
export function versionWords(createdAt: string, timeZone?: string): string {
  const date = new Date(createdAt)
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-US', {
    ...(timeZone === undefined ? {} : { timeZone }),
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? ''
  return `${f.versionFrom} ${part('day')} ${part('month')}, ${part('hour')}:${part('minute')}${part('dayPeriod').toLowerCase()}`
}

/** "one class, all arriving at once": §24's two answers in words. A value we do not know is left out. */
export function audienceWords(audience: Schemas['Project']['audience']): string {
  if (audience === null || audience === undefined) return ''
  const scale = (words.audience.scale as Record<string, string>)[audience.scale]
  const burst = (words.audience.burst as Record<string, string>)[audience.burst]
  return [scale, burst].filter((w) => w !== undefined).join(', ')
}

/**
 * An administrator's `listProjects` answers every project on the platform, so *Your apps*
 * keeps the ones they own (Review Focus 3). It cannot see the ones they were added to
 * without one `listMembers` per project (FE-10). A member's list is already theirs.
 */
export function mine(
  projects: Schemas['ProjectList'],
  me: Schemas['Me'],
): Schemas['ProjectList'] {
  return me.role === 'admin' ? projects.filter((p) => p.owner.id === me.id) : projects
}

/** One address on a card: its hostname (mono; hostnames are not words) and its fact. */
export type Address = { hostname: string | undefined; fact: Fact }
export type AppCard = {
  id: string
  slug: string
  name: string
  audience: string
  /** Production: the students' fact, which leads the card. */
  students: Fact
  draft: Address
  tryingOut: Address
  /** Built, not launched, and a step not done (F5b): the line and [Going live] (Decision 3). */
  beforeStudents: boolean
  /** F6 (design §2): "Switched off, 12 December", for an app its owner switched off; else null. */
  switchedOff: string | null
  /** F6 (design §2, §4): "Your students can't reach it, since 10:03am", from our watch; else null. */
  unreachable: string | null
  /** F6 Task 11: when it went live, or null: switched back on, said as it is. */
  launchedAt: string | null
}

/**
 * A DRAFT BUILT, AND NOT LAUNCHED (F5 Decision 3): the only apps the band and *Your apps*' line
 * can be for, and so the only ones whose checklist is read. Built is the sandbox reaching an
 * instance; launched is `launchedAt`, which is never cleared.
 */
export function beforeLaunch(
  project: Pick<Schemas['Project'], 'launchedAt'>,
  sandbox: Schemas['Environment'] | undefined,
): boolean {
  return (project.launchedAt ?? null) === null && (sandbox?.instance ?? null) !== null
}

/**
 * Moment 16's card, without its needs-you band and history (F6). `project` is as
 * `getProject?expand=environments` answers it; `releases` holds the release each answering
 * address reaches; `launch` is its checklist and its three records, read only before launch
 * (`beforeLaunch`), and only when both were read (F5b: the steps read both).
 */
export function appCard(
  project: Schemas['Project'],
  releases: ReadonlyMap<string, Schemas['Release']>,
  timeZone?: string,
  launch?: {
    readiness: Schemas['LaunchReadiness']
    records: Schemas['LaunchRecords']
  },
  /** F6: since when our watch has found the students' address down (a `down` need's `from`). */
  downSince?: string,
): AppCard {
  const launched = (project.launchedAt ?? null) !== null
  const address = (kind: Schemas['Environment']['kind']): Address => {
    const found = project.environments?.find((e) => e.kind === kind)
    const environment = found === undefined ? undefined : asServed(found, launched)
    const instance = environment?.instance
    const release =
      instance === null || instance === undefined
        ? undefined
        : releases.get(instance.releaseId)
    return {
      hostname: environment?.hostname,
      fact:
        environment !== undefined && stoppedServing(environment)
          ? { state: 'attention', words: f.cantReach }
          : studentsFact(instance, release, timeZone),
    }
  }
  const k = words.keeping.card
  // Switched off says so first: nothing runs, whatever an address last reached.
  const switchedOff =
    project.state === 'archived' && (project.archivedAt ?? null) !== null
      ? k.switchedOff(dayWords(project.archivedAt!, timeZone))
      : null
  const unreachable =
    switchedOff === null && downSince !== undefined
      ? k.unreachable(clockWords(downSince, timeZone))
      : null
  return {
    id: project.id,
    slug: project.slug,
    // `Project.name` (sitting 5), or the slug before it has one.
    name: project.name ?? project.slug,
    audience: audienceWords(project.audience),
    students:
      switchedOff !== null
        ? { state: 'notyet', words: f.switchedOff }
        : unreachable !== null
          ? { state: 'attention', words: unreachable }
          : address('production').fact,
    draft: address('sandbox'),
    tryingOut: address('staging'),
    beforeStudents:
      launch !== undefined &&
      beforeLaunch(
        project,
        project.environments?.find((e) => e.kind === 'sandbox'),
      ) &&
      // Only whether a step is not done, which no clock decides: its words are not read here.
      bandOf(stepsOf({ ...launch, now: new Date(0), timeZone }), false) !== null,
    switchedOff,
    unreachable,
    launchedAt: project.launchedAt ?? null,
  }
}

/**
 * A card for an app whose project could not be read, when the others could: what the list
 * told us (its name and audience), and "We can't tell right now" for every address, which is
 * true, where "Not live yet" would not be.
 */
export function unreadableCard(project: Schemas['Project']): AppCard {
  const cantTell: Fact = { state: 'notyet', words: f.cantTell }
  return {
    id: project.id,
    slug: project.slug,
    name: project.name ?? project.slug,
    audience: audienceWords(project.audience),
    students: cantTell,
    draft: { hostname: undefined, fact: cantTell },
    tryingOut: { hostname: undefined, fact: cantTell },
    beforeStudents: false,
    switchedOff: null,
    unreachable: null,
    launchedAt: project.launchedAt ?? null,
  }
}

/** The releases worth a read: the ones an answering address reaches, each once. */
export function releasesToRead(projects: Schemas['Project'][]): string[] {
  const ids = projects.flatMap((p) =>
    (p.environments ?? []).flatMap((found) => {
      // The serving member's, though the set's first has stopped (1.9.0).
      const e = asServed(found, (p.launchedAt ?? null) !== null)
      return e.instance?.state === 'healthy' ? [e.instance.releaseId] : []
    }),
  )
  return [...new Set(ids)]
}
