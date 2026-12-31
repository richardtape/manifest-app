import type { failures } from '../failures.js'
import type { Rounding } from '../round/context.js'
import { needs, NEXT, STOPPED, type Outcome } from '../round/endings.js'
import { detail, type Live } from '../round/live.js'
import { INTERRUPTED, type signals } from '../round/signals.js'

/** F6b Decision 9: `build.failed`'s `machineDetail.code` for a detail UBC has not registered (S1: M1). */
const NOT_REGISTERED = 'SPEC_ATTRIBUTE_NOT_REGISTERED'
/** Decision 8: a failed build's telling lines are about 50 from the end (M4). */
const LOG_TAIL = 200
/**
 * So many builds in a row that the platform's restart ended are no chance: it may be this very build that brings it down. A
 * restart, and one more while it is being mended, are common enough.
 */
const MOST_INTERRUPTED = 3

/** The third step. */
export function buildStep(
  r: Rounding,
  parts: {
    signals: ReturnType<typeof signals>
    failures: ReturnType<typeof failures>
  },
) {
  const { deps, waits, save, call } = r
  const { builds, instances } = deps
  const { waitFor, streamReady, reread } = parts.signals
  const { next, failed } = parts.failures

  /**
   * F6b DECISION 9: WHAT THE BUILT MANIFEST ASKS THAT PRODUCTION HAS NOT REGISTERED, from the
   * platform's parse of it (`getSpec`) and the registration (`getLaunchRecords`), never from the
   * failure's free-text reason. `[]` when the manifest read is not the one built (the build's own
   * commit, never the round's base, which a resume reads from the tree: the review's M3), or a read
   * fails: the page says a new detail generically.
   */
  async function missingDetails(live: Live, buildId: string): Promise<string[]> {
    try {
      const [built, asked, registered] = await Promise.all([
        call(live, 'getBuild', buildId, () => builds.get(live.token, buildId)),
        call(live, 'getSpec', null, () => deps.details.asked(live.token, live.projectId)),
        call(live, 'getLaunchRecords', 'production', () =>
          deps.details.registered(live.token, live.projectId),
        ),
      ])
      if (asked.commitSha !== built.commitSha || registered === null) return []
      return asked.attributes.filter((attribute) => !registered.includes(attribute))
    } catch {
      return []
    }
  }

  /** BUILDING IT: build.succeeded for the build startBuild answered, by its id (Decision 5). */
  async function build(live: Live): Promise<Outcome> {
    const d = detail(live)
    // m54: nothing committed since it last answered: check it answers again, never build it twice.
    const answering = d.answering
    if (d.buildId === null && answering != null && answering.base === live.base) {
      d.answering = null
      // The review's Minor 4: only while that instance still serves the draft (their agent may
      // have put another there); else built afresh, never a failed try of ours.
      const listed = await call(live, 'listInstances', 'sandbox', () =>
        instances.list(live.token, live.sandbox!.environmentId),
      )
      if (live.stopped) return STOPPED
      const still = listed.find((one) => one.id === answering.instanceId)
      if (still?.serving === true && still.state === 'healthy') {
        d.buildId = answering.buildId
        d.releaseId = answering.releaseId
        d.instanceId = answering.instanceId
        return next(live, 'answers')
      }
    }
    if (d.buildId === null) {
      const ready = await streamReady(live)
      if (ready === 'refused') return needs({ kind: 'token' })
      if (ready === 'silent')
        return needs({ kind: 'unreachable', what: 'platform' }, 'PLATFORM_UNAVAILABLE')
      const base = live.base
      const started = await call(live, 'startBuild', base, () =>
        builds.start(live.token, live.projectId, base),
      )
      d.buildId = started.id
      save(live)
    } else {
      // Resumed: read the build it started, and never build that commit twice (Review Focus 3).
      await reread(live)
    }
    if (live.stopped) return STOPPED
    const buildId = d.buildId
    let outcome = await waitFor(live, () => live.builds.get(buildId), waits.buildMs)
    if (outcome === 'late') {
      // Away for all that time is no build that does not end: then this throws, and we go on by ourselves.
      await reread(live)
      outcome = live.builds.get(buildId) ?? 'late'
    }
    if (outcome === 'stopped') return STOPPED
    if (outcome === 'refused') return needs({ kind: 'token' })
    if (outcome === 'late')
      return needs({ kind: 'unreachable', what: 'platform' }, 'ROUND_BUILD_WAIT')
    d.interrupted =
      outcome.ok || outcome.code !== INTERRUPTED ? 0 : (d.interrupted ?? 0) + 1
    if (outcome.ok) {
      d.steps.build = { note: null, changed: null, exact: null }
      d.releaseId = null
      d.instanceId = null
      return next(live, 'draft')
    }
    if (outcome.code === INTERRUPTED) {
      // The platform's own restart ended it: no try of theirs, and nothing to explain. Built again, by ourselves only so
      // often; then once for each Carry on, since the count goes on.
      d.buildId = null
      save(live)
      return d.interrupted < MOST_INTERRUPTED
        ? NEXT
        : needs({ kind: 'unreachable', what: 'platform' }, INTERRUPTED)
    }
    // F6b Decision 9: a detail UBC has not registered fails every build: stop, and never retry.
    // The failed build is forgotten (the review's M2): carried on, or carried on after a Stop, the
    // round builds anew (UBC may have agreed meanwhile), never reads this one again as a try.
    // A failure only read, never heard (no code: the review's M1), is the new detail too when the
    // built manifest asks one production has not registered: the platform fails every such build.
    const details =
      outcome.code === NOT_REGISTERED || outcome.code === null
        ? await missingDetails(live, buildId)
        : []
    if (outcome.code === NOT_REGISTERED || details.length > 0) {
      d.buildId = null
      // An earlier try's note is not this stop's (minors m100): the card says what this is.
      d.steps.build = { note: null, changed: null, exact: null }
      return needs({ kind: 'detail', details })
    }
    const log = await call(live, 'getBuildLog', buildId, () =>
      builds.log(live.token, buildId, LOG_TAIL),
    )
    const read = await call(live, 'getBuild', buildId, () =>
      builds.get(live.token, buildId),
    )
    const words = [
      ...log,
      ...(read.error === null ? [] : [read.error]),
      ...(outcome.reason === null ? [] : [outcome.reason]),
    ]
    return failed(live, 'build', words, [])
  }

  return { build }
}
