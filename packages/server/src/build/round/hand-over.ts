import type { Builder } from '../../builders/builder.js'
import { canWorkWith, OURS } from '../../builders/choice.js'
import type { caps } from '../cap.js'
import type { Rounding } from './context.js'
import type { Live } from './live.js'

/**
 * AN APP WHOSE SESSION DOES NOT OFFER ITS BUILDER'S ONE MODEL IS BUILT BY OURS (Rich, 2026-12-30). Which models it offers is
 * known only once a session has started, so that is where the run changes hands; and only while its builder has made
 * nothing. After that, what it has not saved is in its place alone, and would be lost: the work stays its own.
 */
export function handingOver(r: Rounding, cap: Pick<ReturnType<typeof caps>, 'handed'>) {
  const { deps, builderOf, tell } = r
  const { store, trace, builderNamed } = deps

  /** Whether a model has answered it: by our trace, or by what it kept itself, since an answer may be lost to our trace. */
  function hasBegun({ run }: Live, { places }: Builder): boolean {
    if (trace.list(run.id).some(({ kind }) => kind === 'model')) return true
    const place = store.getRun(run.id)?.place ?? null
    return place !== null && places?.begun(place) !== false
  }

  /** The run is ours' from now on, and is stored so. `name`: the model that it will be built with. */
  return function toOurs(live: Live, offered: string[], name: string): boolean {
    const from = builderOf(live)
    if (canWorkWith(from, offered) || hasBegun(live, from)) return false
    const to = builderNamed(OURS)
    store.giveToBuilder(live.run.id, to.name)
    live.run.builder = to.name
    // The other's, and nothing to ours. A room it may have had is empty, and the platform clears it.
    live.memory = undefined
    live.run.place = null
    cap.handed(live, to.limits.capUsd)
    store.saveRun(live.run)
    tell(live, { kind: 'builder', from: from.name, to: to.name, offered: name })
    return true
  }
}
