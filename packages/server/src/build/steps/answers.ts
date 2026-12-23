import { heardIn } from '../../api/round-state.js'
import type { failures } from '../failures.js'
import type { Rounding } from '../round/context.js'
import { needs, STOPPED, type Outcome } from '../round/endings.js'
import { detail, type Live } from '../round/live.js'
import type { draftStep } from './draft.js'

const OUTPUT_LINES = 50

/** The fifth step. */
export function answersStep(
  r: Rounding,
  parts: {
    failures: ReturnType<typeof failures>
    draft: ReturnType<typeof draftStep>
  },
) {
  const { deps, record, call } = r
  const { store, instances } = deps
  const { backToWriting } = parts.failures
  const { draftFailed } = parts.draft

  /** CHECKING IT ANSWERS: the sandbox's instance serving, and what it printed read (FE-24). */
  async function answers(live: Live): Promise<Outcome> {
    const d = detail(live)
    const sandbox = live.sandbox!
    const instanceId = d.instanceId!
    const listed = await call(live, 'listInstances', 'sandbox', () =>
      instances.list(live.token, sandbox.environmentId),
    )
    if (live.stopped) return STOPPED
    const mine = listed.find((instance) => instance.id === instanceId)
    if (mine === undefined || !mine.serving || mine.state !== 'healthy')
      return draftFailed(live)
    const output = await call(live, 'getInstanceOutput', instanceId, () =>
      instances.output(live.token, live.projectId, instanceId, OUTPUT_LINES),
    )
    if (live.stopped) return STOPPED
    if ('unavailable' in output) return draftFailed(live)
    d.steps.answers = { note: null, changed: null, exact: output.lines }
    d.draft = { address: sandbox.url, serving: true, lastAttempt: 'healthy' }
    // Their words while it built: acted on now, in the same session.
    if (heardIn(store, live.conversation.id, live.run.round).length > d.heard)
      return backToWriting(live, live.run.last, false)
    // FE-37: "It started and answered" only if signing in to it starts too. A refusal is the
    // platform's to put right (the IdP refused the app's request), never the lead's.
    const signIn = await deps.signIn.starts(sandbox.url)
    record(
      live,
      'signIn',
      'sandbox',
      signIn === 'ok'
        ? null
        : signIn === 'refused'
          ? 'SIGN_IN_REFUSED'
          : 'SIGN_IN_UNKNOWN',
    )
    if (live.stopped) return STOPPED
    if (signIn === 'refused')
      return needs({ kind: 'refused', code: 'SIGN_IN_REFUSED' }, 'SIGN_IN_REFUSED')
    return { kind: 'done' }
  }

  return { answers }
}
