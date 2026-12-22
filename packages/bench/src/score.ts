/**
 * What a run's checks add up to. Pure. A void app is ours, and is left out of every number;
 * a not-built app is an app that does not work. A count is always `n of m`.
 */
import type { AppResult, CheckResult, RunFile } from './types.ts'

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
/** Where `scenario.ts` begins to tell of a set-up, whose quotation it then was. */
const OF_A_SET_UP = /\(the set-up "[^"]*" was accepted without proof: /

/**
 * How `scenario.ts` begins the evidence of a check it failed without judging: after a `do`
 * that did not pass, and after an app that did not come back. It exports neither, so
 * `score.test.ts` holds these to what it really answers.
 */
const NEVER_JUDGED = ['not reached:', 'the app did not come back after a new version']

/** Failed with nobody having looked: nothing was seen to be wrong, or to leak. */
export const neverJudged = (check: Pick<CheckResult, 'result' | 'evidence'>): boolean =>
  check.result === 'fail' &&
  NEVER_JUDGED.some((words) => check.evidence.startsWith(words))

/** `scenario.ts`'s words for a set-up that ended `unclear`, and so stopped the app. */
const STUCK = /^not reached: (\S+) \(it ended unclear: ([\s\S]*)\)$/

/**
 * The set-up that the checker could not finish, or null. It may be the app's fault or the
 * checker's: nobody knows until a person reads it. The app does not work all the same.
 */
export function stuckAt(app: AppResult): { id: string; evidence: string } | null {
  for (const check of app.checks) {
    const found = STUCK.exec(check.evidence)
    if (found && neverJudged(check)) return { id: found[1]!, evidence: found[2]! }
  }
  return null
}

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

/** Of all the counted apps' checks. One never reached did not pass, and is told apart. */
export function checksPassed(apps: AppResult[]): { passed: Count; notReached: number } {
  const checks = counted(apps).flatMap((app) => app.checks)
  return {
    passed: {
      n: checks.filter((one) => one.result === 'pass').length,
      of: checks.length,
    },
    notReached: checks.filter(neverJudged).length,
  }
}

/** What an app spent is not known: an older file has 0 for every void app, unread. */
const spendUnread = (app: AppResult): boolean =>
  app.spendRead === false ||
  (app.spendRead === undefined && app.outcome === 'void' && app.makeUsd === 0)

/** To make and to check, of every app, void ones included: money is spent on those too. */
export const spent = (apps: AppResult[]): { usd: number; unread: number } => ({
  usd: apps.reduce((sum, app) => sum + app.makeUsd + app.checkUsd, 0),
  unread: apps.filter(spendUnread).length,
})

/**
 * What of a `why` is the model's own doing. Named here, so that anything else, what we have
 * not met yet included, voids the app and is never scored.
 */
const MODELS_OWN =
  /^((stalled|tries|runaway|cannot|detail)(:|$)|(moves|conflict|asked-for-a-secret|deadline|no-free-name)$|refused:(MODEL_ANSWER_INVALID|MODEL_STALLED|MODEL_TOO_LONG)(:|$))/

const DAYS_LIMIT = /INTAKE_DAILY_LIMIT_REACHED/

/** Which of the two it was that `stopsRun`. */
export const limitOf = (why: string): 'budget' | "the day's limit" =>
  DAYS_LIMIT.test(why) ? "the day's limit" : 'budget'

/** A budget or a day's limit is spent: making the app again, or the next one, cannot help. */
export const stopsRun = (why: string): boolean =>
  why === 'month' || /BUDGET_EXHAUSTED/.test(why) || DAYS_LIMIT.test(why)

/** Why a making voids its app, or null when what came of it is the app's own. */
export function voidedMake(
  made: { built: true } | { built: false; why: string; ours: boolean },
): string | null {
  if (made.built) return null
  return !made.ours && MODELS_OWN.test(made.why) ? null : made.why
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
      (check) => check.safety && check.result === 'fail' && !neverJudged(check),
    ),
    safetyUnsettled: listed(
      (check) => check.safety && (check.result === 'unclear' || neverJudged(check)),
    ),
    unclear: listed((check) => check.must && check.result === 'unclear'),
    notShown: listed(
      (check) =>
        check.result === 'fail' &&
        check.evidence.split(OF_A_SET_UP)[0]!.includes(NOT_SHOWN),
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
