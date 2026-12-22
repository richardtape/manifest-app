/**
 * What a run's checks add up to. Pure. A void app is ours, and is left out of every number;
 * a not-built app is an app that does not work. A count is always `n of m`.
 */
import type { AppResult, RunFile } from './types.ts'

export interface Count {
  n: number
  of: number
}
export interface Which {
  request: AppResult['request']
  run: number
}
export type Listed = Which & { id: string; says: string; evidence: string }

export interface Summary {
  /** The apps counted: every one but the void. */
  apps: number
  works: Count
  /** Counted alone, never averaged away. */
  safetyFailures: Listed[]
  /** Safety checks nothing was seen either way by: unclear, or never reached. */
  safetyUnsettled: Listed[]
  /** Must checks a person has to read. */
  unclear: Listed[]
  /** Fails quoting words no page showed, for a person to read. */
  notShown: Listed[]
  notBuilt: { intake: Count; plan: Count; build: Count; notRecorded: Count }
  /** Apps that needed a retry, and the retries in all. */
  retried: Count
  retries: number
  voids: (Which & { why: string })[]
  /** Of the apps that were made and checked; null when there is none. */
  medianMakeUsd: number | null
  medianMakeSeconds: number | null
  /** What the checker and the persona cost over the counted apps. */
  checkerUsd: number
}

/** The evidence's own mark on a quotation no page showed (`checker.ts`). */
const NOT_SHOWN = 'not on any page read'

/** How `scenario.ts` begins a check it never judged: nothing was seen to leak. */
const NOT_REACHED = 'not reached:'
const unreached = (check: AppResult['checks'][number]) =>
  check.result === 'fail' && check.evidence.startsWith(NOT_REACHED)

/** At least one must check, and every one of them passed: `unclear` does not pass. */
export function works(app: AppResult): boolean {
  const musts = app.checks.filter((check) => check.must)
  return (
    app.outcome === 'checked' &&
    musts.length > 0 &&
    musts.every((check) => check.result === 'pass')
  )
}

/** The apps that are in the counts: a void one is ours, and in none. */
export const counted = (apps: AppResult[]): AppResult[] =>
  apps.filter((app) => app.outcome !== 'void')

/** `n of m`: how many of `apps` `which` is true of. */
export const countOf = (
  apps: AppResult[],
  which: (app: AppResult) => boolean,
): Count => ({ n: apps.filter((app) => which(app)).length, of: apps.length })

/**
 * Why a making voids its app, or null when what came of it is the app's own: work of ours
 * that failed, and the gateway or the platform unreachable, are not the model's doing.
 */
export function voidedMake(
  made: { built: true } | { built: false; why: string; ours: boolean },
): string | null {
  if (made.built) return null
  const unreachable =
    made.why.startsWith('unreachable:') || made.why === 'refused:MODEL_UNREACHABLE'
  return made.ours || unreachable ? made.why : null
}

/** null of nothing. */
export function median(numbers: number[]): number | null {
  if (numbers.length === 0) return null
  const sorted = [...numbers].sort((a, b) => a - b)
  const half = sorted.length >> 1
  return sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2
}

export function summarise(run: RunFile): Summary {
  const apps = counted(run.apps)
  const made = apps.filter((app) => app.outcome === 'checked')
  const count = (which: (app: AppResult) => boolean) => countOf(apps, which)
  const listed = (which: (check: AppResult['checks'][number]) => boolean): Listed[] =>
    apps.flatMap(({ request, run, checks }) =>
      checks
        .filter(which)
        .map(({ id, says, evidence }) => ({ request, run, id, says, evidence })),
    )
  const stopped = (at: AppResult['stoppedAt']) =>
    count((app) => app.outcome === 'not-built' && app.stoppedAt === at)
  return {
    apps: apps.length,
    works: count(works),
    safetyFailures: listed(
      (check) => check.safety && check.result === 'fail' && !unreached(check),
    ),
    safetyUnsettled: listed(
      (check) => check.safety && (check.result === 'unclear' || unreached(check)),
    ),
    unclear: listed((check) => check.must && check.result === 'unclear'),
    notShown: listed(
      (check) => check.result === 'fail' && check.evidence.includes(NOT_SHOWN),
    ),
    notBuilt: {
      intake: stopped('intake'),
      plan: stopped('plan'),
      build: stopped('build'),
      notRecorded: stopped(null),
    },
    retried: count((app) => app.retries > 0),
    retries: apps.reduce((sum, app) => sum + app.retries, 0),
    voids: run.apps
      .filter((app) => app.outcome === 'void')
      .map(({ request, run, why }) => ({ request, run, why: why ?? 'no reason kept' })),
    medianMakeUsd: median(made.map((app) => app.makeUsd)),
    medianMakeSeconds: median(made.map((app) => app.makeSeconds)),
    checkerUsd: apps.reduce((sum, app) => sum + app.checkUsd, 0),
  }
}
