import type { failures } from '../failures.js'
import type { Rounding } from '../round/context.js'
import { INCIDENT_MS } from '../rounds.js'
import { needs, NEXT, STOPPED, type Outcome } from '../round/endings.js'
import { detail, type Live } from '../round/live.js'
import type { signals } from '../round/signals.js'

/** The fourth step, and what a draft that did not start becomes. */
export function draftStep(
  r: Rounding,
  parts: {
    signals: ReturnType<typeof signals>
    failures: ReturnType<typeof failures>
  },
) {
  const { deps, waits, save, call } = r
  const { releases, instances } = deps
  const { waitFor, reread, servingNow } = parts.signals
  const { next, failed } = parts.failures

  /** What the platform kept of a start that failed. */
  async function incidentOf(live: Live, instanceId: string | null) {
    const incidents = await call(live, 'listIncidents', 'sandbox', () =>
      instances.incidents(live.token, live.sandbox!.environmentId),
    )
    return incidents.find((incident) => incident.instanceId === instanceId)
  }

  /**
   * Whether the platform stopped in the middle of a deploy, whose instance it then gave up (its boot's own recovery): that
   * leaves no incident, and the app did nothing wrong, so it is put there again with no try counted. An app that failed has
   * one, but a moment later.
   */
  async function wasCut(live: Live, instanceId: string) {
    if ((await incidentOf(live, instanceId)) !== undefined) return false
    // Or until they press Stop.
    await waitFor(live, () => undefined, waits.incidentMs ?? INCIDENT_MS)
    return (await incidentOf(live, instanceId)) === undefined
  }

  /** PUTTING IT ON THE DRAFT ADDRESS: the sandbox's instance, healthy (Decision 5). */
  async function draft(live: Live): Promise<Outcome> {
    const d = detail(live)
    const sandbox = live.sandbox!
    const buildId = d.buildId!
    // A leg that finds its release made, but no instance, follows a deploy cut before it answered.
    const resumed = d.releaseId !== null
    if (d.releaseId === null) {
      const summary = (d.account ?? d.line ?? 'The pages we wrote').slice(0, 500)
      const release = await call(live, 'createRelease', buildId, () =>
        releases.create(live.token, live.projectId, buildId, summary),
      )
      d.releaseId = release.id
      save(live)
      if (live.stopped) return STOPPED
    }
    const releaseId = d.releaseId
    if (d.instanceId === null && resumed) {
      // Minors m55: our deadline, or a restart, cut the deploy, and the platform may have made its
      // instance: one read adopts it, rather than a second instance of the same release.
      const listed = await call(live, 'listInstances', 'sandbox', () =>
        instances.list(live.token, sandbox.environmentId),
      )
      const its = listed.filter(
        (one) =>
          one.releaseId === releaseId &&
          one.state !== 'gone' &&
          one.state !== 'destroying',
      )
      const made = its.find((one) => one.state !== 'failed') ?? its[0]
      const isCut = made?.state === 'failed' && (await wasCut(live, made.id))
      if (made !== undefined && !isCut) {
        d.instanceId = made.id
        if (made.state === 'healthy' || made.state === 'failed')
          live.instances.set(made.id, made.state === 'healthy')
        save(live)
      }
      if (live.stopped) return STOPPED
    }
    /** The platform answered this deploy: so it was not cut, and a start that failed is the app's, incident or none. */
    let isAnswered = false
    if (d.instanceId === null) {
      const instance = await call(live, 'deploy', 'sandbox', () =>
        releases.deploy(live.token, live.projectId, releaseId),
      )
      d.instanceId = instance.id
      isAnswered = true
      if (instance.state === 'healthy' || instance.state === 'failed')
        live.instances.set(instance.id, instance.state === 'healthy')
      save(live)
      // Review Focus 4: a Stop pressed while the deploy was in flight wins when it answers.
      if (live.stopped) return STOPPED
    } else await reread(live)
    const instanceId = d.instanceId
    let outcome = await waitFor(live, () => live.instances.get(instanceId), waits.draftMs)
    if (outcome === 'late') {
      // As for a build: away for all that time, this throws.
      await reread(live)
      outcome = live.instances.get(instanceId) ?? 'late'
    }
    if (outcome === 'stopped') return STOPPED
    if (outcome === 'refused') return needs({ kind: 'token' })
    if (outcome === 'late')
      return needs({ kind: 'unreachable', what: 'platform' }, 'ROUND_DRAFT_WAIT')
    if (outcome) {
      d.draft = { address: sandbox.url, serving: true, lastAttempt: 'healthy' }
      d.steps.draft = { note: null, changed: null, exact: null }
      return next(live, 'answers')
    }
    if (!isAnswered) {
      const isCut = await wasCut(live, instanceId)
      // They may press Stop while we look again: no try is theirs then, and the session has gone.
      if (live.stopped) return STOPPED
      if (isCut) {
        d.instanceId = null
        save(live)
        return NEXT
      }
    }
    return draftFailed(live)
  }

  async function draftFailed(live: Live): Promise<Outcome> {
    const d = detail(live)
    const sandbox = live.sandbox!
    const incident = await incidentOf(live, d.instanceId)
    const words =
      incident === undefined
        ? ['The app was put on the draft address, and did not start serving.']
        : [incident.exitReason, incident.failedCheck, incident.logTail]
    d.draft = {
      address: sandbox.url,
      serving: await servingNow(live),
      lastAttempt: 'failed',
    }
    const forLead =
      incident === undefined
        ? []
        : [
            `What the platform wrote for an agent to work from: ${incident.prompt}`,
            `What changed since it last started: ${incident.diffSinceHealthy}`,
          ]
    return failed(live, 'draft', words, forLead)
  }

  return { draft, draftFailed }
}
