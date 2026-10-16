import type { Schemas } from '@manifest/contract'
import type { FactTone } from '@manifest-app/ui'
import { words } from '../../words.js'
import { stoppedServing, studentsFact, versionWords } from '../your-apps/model.js'

/**
 * THE TWO FACTS FOR ONE ADDRESS (F4 Task 5, moment 7), derived here and nowhere else, and pure.
 * Words come from words.ts.
 */
export type Said = { words: string; tone: FactTone }
export type Attempt = Said & {
  failed: boolean
  instanceId: string
  /** Why a failed attempt did not start, when its incident is read (F4 Task 10's [What went wrong]). */
  incidentId: string | null
}

const f = words.preview.facts

/** The states an attempt passes through on its way up (§11). */
const UNDER_WAY = new Set<Schemas['Instance']['state']>([
  'pending',
  'building',
  'provisioning',
  'starting',
])

const TONE_OF = { steady: 'steady', working: 'working', attention: 'attention' } as const

/**
 * SERVING RIGHT NOW: the address's own `instance`, *"the instance the hostname reaches"*, never
 * `listInstances`' first entry (FE-27's rule, F1). A version is *"the version from <when>"*.
 */
export function servingFact(
  env: Schemas['Environment'],
  release: Schemas['Release'] | undefined,
  timeZone?: string,
): Said {
  const instance = env.instance
  // A live member that stopped while it served (1.9.0): it answered before, so never "never answered".
  if (stoppedServing(env)) return { words: words.facts.cantReach, tone: 'attention' }
  if (instance === null)
    return { words: env.kind === 'sandbox' ? f.nothingDraft : f.nothing, tone: 'neutral' }
  if (instance.state === 'healthy') {
    const version = release === undefined ? '' : versionWords(release.createdAt, timeZone)
    return {
      words:
        version === ''
          ? words.facts.answering
          : version.charAt(0).toUpperCase() + version.slice(1),
      tone: 'steady',
    }
  }
  // Asleep, starting, never answered…: F1's words for what an address reaches.
  const fact = studentsFact(instance, release, timeZone)
  return {
    words: fact.words,
    tone: (TONE_OF as Record<string, FactTone>)[fact.state] ?? 'neutral',
  }
}

/**
 * CONTRACT 1.10.0 (FE-63): the platform's replacement of a production member that stopped, which no
 * person asked for (`InstanceSummary.replacing`): never an attempt (W4's Decision 1: an exit replaced
 * is told by nothing; m199, m262). One that carries no `replacing` at all (an older mock's) is a
 * deploy's.
 */
const isReplacement = (i: Schemas['InstanceSummary']): boolean =>
  typeof i.replacing === 'string'

/**
 * FE-63: WHEN AN INSTANCE WAS PUT THERE, by the deploy a person made: a replacement's own date is the
 * platform's, so its `replacing` is followed back through the listed instances to one a deploy made.
 * Where the chain leaves the list, the last date read.
 */
function madeAt(
  instance: Pick<Schemas['Instance'], 'id' | 'createdAt'>,
  instances: Schemas['InstanceSummary'][],
): number {
  const byId = new Map(instances.map((i) => [i.id, i]))
  const seen = new Set([instance.id])
  let made = Date.parse(instance.createdAt)
  let next = byId.get(instance.id)
  while (next !== undefined && typeof next.replacing === 'string') {
    const replaced = byId.get(next.replacing)
    if (replaced === undefined || seen.has(replaced.id)) break
    seen.add(replaced.id)
    made = Date.parse(replaced.createdAt)
    next = replaced
  }
  return made
}

/**
 * Whether `failed` came after the one serving: by when each was made (FE-38, contract 1.5.0),
 * whatever their versions, so a version put back after a newer one failed reads as the last. **m22:**
 * with nothing serving (before a launch, a dry run taken down), after every other one made, whatever
 * its state: a failure is no last attempt once a newer one passed. A replacement is dated by the
 * deploy it began from (FE-63), there and as the one serving.
 */
function after(
  failed: Schemas['InstanceSummary'],
  serving: Schemas['Instance'] | null,
  instances: Schemas['InstanceSummary'][],
): boolean {
  if (serving === null)
    return instances.every(
      (i) => i.id === failed.id || Date.parse(failed.createdAt) > madeAt(i, instances),
    )
  if (failed.id === serving.id) return true
  return Date.parse(failed.createdAt) > madeAt(serving, instances)
}

/**
 * THE LAST ATTEMPT. **Never read from the list's order**: `listInstances` is "the one seen most
 * recently first" (F4 M3: a new instance was listed second while it started). Each instance
 * carries when the deploy made it (FE-38, contract 1.5.0). So:
 * - one on its way up is under way;
 * - else the newest failure made after the one serving (or with nothing serving) is the last
 *   attempt; its time is its incident's, once written;
 * - else the one serving was the last to go there.
 * The platform's replacement of a member that stopped is none of these (FE-63).
 * Null when nothing was ever tried.
 */
export function attemptFact(
  env: Schemas['Environment'],
  instances: Schemas['InstanceSummary'][],
  incidents: Schemas['Incident'][],
  now: Date,
  timeZone?: string,
): Attempt | null {
  const rising = instances.find((i) => !isReplacement(i) && UNDER_WAY.has(i.state))
  if (rising !== undefined)
    return {
      words: f.underWay,
      tone: 'working',
      failed: false,
      instanceId: rising.id,
      incidentId: null,
    }
  // A member that stopped while it served (contract 1.9.0: its Incident's `cause`, read in the
  // person's session) is no attempt: the deploy that put it there answered.
  const stopped = new Set(
    incidents
      .filter((i) => i.cause === 'exit' || i.cause === 'exit_stopped')
      .map((i) => i.instanceId),
  )
  const latest = instances
    .filter(
      (i) =>
        i.state === 'failed' &&
        !isReplacement(i) &&
        !stopped.has(i.id) &&
        after(i, env.instance, instances),
    )
    .reduce<Schemas['InstanceSummary'] | undefined>(
      (newest, i) =>
        newest === undefined || Date.parse(i.createdAt) > Date.parse(newest.createdAt)
          ? i
          : newest,
      undefined,
    )
  if (latest !== undefined) {
    const incident = incidents.find((i) => i.instanceId === latest.id)
    const when =
      incident === undefined
        ? null
        : agoWords(new Date(incident.createdAt), now, timeZone)
    return {
      words: f.failed(when),
      tone: 'attention',
      failed: true,
      instanceId: latest.id,
      incidentId: incident?.id ?? null,
    }
  }
  if (env.instance === null) return null
  if (stopped.has(env.instance.id))
    return {
      words: f.stopped,
      tone: 'steady',
      failed: false,
      instanceId: env.instance.id,
      incidentId: null,
    }
  return {
    words: f.same,
    tone: 'steady',
    failed: false,
    instanceId: env.instance.id,
    incidentId: null,
  }
}

/** The version the facts must date: the one serving (a failure is dated by its instance, FE-38). */
export function releasesToRead(env: Schemas['Environment']): string[] {
  return env.instance === null ? [] : [env.instance.releaseId]
}

/** Whether an incident must be read to say when: a failure that is the last attempt. */
export function needsIncidents(
  env: Schemas['Environment'],
  instances: Schemas['InstanceSummary'][],
): boolean {
  const serving = env.instance
  // The one serving, failed, is read whatever made it: a replacement that served, then stopped, is
  // told by its Incident (the review's I1).
  return (
    !instances.some((i) => !isReplacement(i) && UNDER_WAY.has(i.state)) &&
    instances.some(
      (i) =>
        i.state === 'failed' &&
        (i.id === serving?.id || (!isReplacement(i) && after(i, serving, instances))),
    )
  )
}

/** "4 minutes ago"; past a day, "on 26 September, 3:12pm" in their own time zone. */
export function agoWords(then: Date, now: Date, timeZone?: string): string {
  const a = words.preview.ago
  const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000)
  if (minutes < 1) return a.moment
  if (minutes < 2) return a.minute
  if (minutes < 60) return a.minutes(minutes)
  const hours = Math.floor(minutes / 60)
  if (hours < 2) return a.hour
  if (hours < 24) return a.hours(hours)
  // versionWords' date and time, without "the version from".
  return a.on(
    versionWords(then.toISOString(), timeZone).replace(`${words.facts.versionFrom} `, ''),
  )
}
