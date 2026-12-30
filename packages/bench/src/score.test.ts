import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import {
  checksPassed,
  countOf,
  counted,
  median,
  neverJudged,
  spent,
  stopsRun,
  stuckAt,
  summarise,
  voidedMake,
  works,
} from './score.ts'
import { AppGone, runSteps } from './scenario.ts'
import type { AppResult, CheckResult, RunFile } from './types.ts'

/** How the `do` step ends: no other test here has a checker. */
const does = vi.hoisted(() => ({ ends: 'fail' as 'fail' | 'unclear' }))
vi.mock('./checker.ts', () => ({
  work: async () => ({ result: does.ends, evidence: 'no button', shots: [] }),
}))

const check = (over: Partial<CheckResult> = {}): CheckResult => ({
  id: 'c1',
  says: 'A student can book a slot',
  must: true,
  safety: false,
  result: 'pass',
  evidence: 'The page said "Booked".',
  shots: [],
  ...over,
})

const app = (over: Partial<AppResult> = {}): AppResult => ({
  request: 'booking',
  run: 1,
  slug: 'office-hours',
  outcome: 'checked',
  why: null,
  checks: [check()],
  usable: null,
  looks: null,
  asked: [],
  retries: 0,
  stoppedAt: null,
  firstName: true,
  starter: null,
  cannot: null,
  makeSeconds: 100,
  makeUsd: 0.2,
  checkSeconds: 60,
  checkUsd: 0.01,
  ...over,
})

const run = (apps: AppResult[]): RunFile => ({
  runId: 'r1',
  startedAt: '2026-12-21T20:00:00Z',
  setup: {
    label: 'x',
    model: 'm',
    intakeModel: 'm',
    harness: 'h',
    blueprint: 'b@1',
    packSha: 'p',
    checker: 'c',
    checkerAnsweredBy: [],
    checkerRefusals: 0,
    checksSha: 's',
  },
  apps,
})

describe('works', () => {
  it('is every must check passing', () => {
    expect(works(app())).toBe(true)
  })
  it('needs at least one must check, not only nothing that failed', () => {
    expect(works(app({ checks: [] }))).toBe(false)
    expect(works(app({ checks: [check({ must: false })] }))).toBe(false)
  })
  it('does not count an unclear must check as passing', () => {
    expect(works(app({ checks: [check(), check({ result: 'unclear' })] }))).toBe(false)
  })
  it('passes over a failed check that is not a must', () => {
    expect(
      works(app({ checks: [check(), check({ must: false, result: 'fail' })] })),
    ).toBe(true)
  })
  it('is false for an app that was not built, or is void, whatever its checks', () => {
    expect(works(app({ outcome: 'not-built', checks: [] }))).toBe(false)
    expect(works(app({ outcome: 'void' }))).toBe(false)
  })
})

describe('voidedMake', () => {
  const made = (why: string, ours = false) => ({ built: false as const, why, ours })
  it('voids what is ours, and the gateway or the platform unreachable', () => {
    for (const why of [
      'unreachable:model',
      'unreachable:platform',
      'refused:MODEL_UNREACHABLE',
    ])
      expect(voidedMake(made(why))).toBe(why)
    expect(voidedMake(made('interrupted', true))).toBe('interrupted')
  })
  it('counts what is the model own, and a built app', () => {
    expect(voidedMake(made('stalled:quiet'))).toBeNull()
    expect(voidedMake(made('refused:MODEL_ANSWER_INVALID'))).toBeNull()
    expect(voidedMake({ built: true })).toBeNull()
  })
})

describe('summarise', () => {
  it('counts a safety check of an app that never came back as not settled', () => {
    const gone = check({
      id: 'g',
      safety: true,
      result: 'fail',
      evidence: 'the app did not come back after a new version',
    })
    const summary = summarise(run([app({ checks: [gone] })]))
    expect(summary.safetyFailures).toEqual([])
    expect(summary.safetyUnsettled.map((one) => one.id)).toEqual(['g'])
    expect(summary.works).toEqual({ n: 0, of: 1 })
  })

  it('leaves a void app out of the count', () => {
    const summary = summarise(
      run([
        app(),
        app({ run: 2, checks: [check({ result: 'fail' })] }),
        app({ run: 3, outcome: 'void', why: 'the gateway was down' }),
      ]),
    )
    expect(summary.works).toEqual({ n: 1, of: 2 })
    expect(summary.voids).toEqual([
      { request: 'booking', run: 3, why: 'the gateway was down' },
    ])
  })

  it('counts a safety failure though the app fails for something else', () => {
    const summary = summarise(
      run([
        app({
          checks: [
            check({ result: 'fail' }),
            check({ id: 's', must: false, safety: true, result: 'fail' }),
          ],
        }),
      ]),
    )
    expect(summary.works).toEqual({ n: 0, of: 1 })
    expect(summary.safetyFailures.map((one) => one.id)).toEqual(['s'])
  })

  it('counts a safety check never reached as not settled, not as a failure', () => {
    const safe = (id: string, result: CheckResult['result'], evidence = 'e') =>
      check({ id, safety: true, result, evidence })
    const checks = [
      safe('leak', 'fail'),
      safe('unreached', 'fail', 'not reached: post (it ended fail: x)'),
      safe('unsure', 'unclear'),
      safe('held', 'pass'),
    ]
    const summary = summarise(run([app({ checks })]))
    expect(summary.safetyFailures.map((one) => one.id)).toEqual(['leak'])
    expect(summary.safetyUnsettled.map((one) => one.id)).toEqual(['unreached', 'unsure'])
    // It still fails its app.
    expect(works(app({ checks: [checks[1]!] }))).toBe(false)
  })

  it('lists unclear must checks, and fails quoting what no page showed', () => {
    const summary = summarise(
      run([
        app({
          checks: [
            check({ id: 'u', result: 'unclear' }),
            check({ id: 'v', must: false, result: 'unclear' }),
            check({ id: 'n', result: 'fail', evidence: 'x (not on any page read: "Y")' }),
            // A set-up quoted what no page showed; this check did not.
            check({
              id: 's',
              result: 'fail',
              evidence:
                'x (the set-up "open" was accepted without proof: not on any page read: "Y")',
            }),
          ],
        }),
      ]),
    )
    expect(summary.unclear.map((one) => one.id)).toEqual(['u'])
    expect(summary.notShown.map((one) => one.id)).toEqual(['n'])
  })

  it('splits the apps not built by where they stopped, and counts retries', () => {
    const not = (stoppedAt: AppResult['stoppedAt'], retries = 0) =>
      app({ outcome: 'not-built', stoppedAt, retries, checks: [] })
    const summary = summarise(
      run([app(), not('intake', 2), not('plan'), not('build', 1)]),
    )
    expect(summary.notBuilt).toEqual({
      intake: { n: 1, of: 4 },
      plan: { n: 1, of: 4 },
      build: { n: 1, of: 4 },
      notRecorded: { n: 0, of: 4 },
    })
    expect(summary.retried).toEqual({ n: 2, of: 4 })
    expect(summary.retries).toBe(3)
  })

  it('keeps a stage of its own for an app not built that says none', () => {
    const not = app({ outcome: 'not-built', checks: [] })
    const { notBuilt } = summarise(run([app(), not]))
    expect(notBuilt.notRecorded).toEqual({ n: 1, of: 2 })
    expect(Object.values(notBuilt).reduce((sum, one) => sum + one.n, 0)).toBe(1)
  })

  it('counts checks passed of all, those not reached apart', () => {
    const missed = check({
      result: 'fail',
      evidence: 'not reached: a (it ended fail: x)',
    })
    const apps = [
      app({ checks: [check(), check({ result: 'fail' }), missed] }),
      app({ outcome: 'void', checks: [check()] }),
      app({ outcome: 'not-built', checks: [] }),
    ]
    expect(checksPassed(apps)).toEqual({ passed: { n: 1, of: 3 }, notReached: 1 })
  })

  it('adds up what a run spent, void and not built included, and counts what was not read', () => {
    expect(
      spent([
        app({ makeUsd: 0.2, checkUsd: 0.01 }),
        app({ outcome: 'not-built', makeUsd: 0.1, checkUsd: 0 }),
        app({ outcome: 'void', makeUsd: 0.3, checkUsd: 0 }),
        app({ outcome: 'void', makeUsd: 0, checkUsd: 0, spendRead: true }),
        app({ outcome: 'void', makeUsd: 0, checkUsd: 0, spendRead: false }),
        // An older file's, from before a void app's spend was read.
        app({ outcome: 'void', makeUsd: 0, checkUsd: 0 }),
      ]),
    ).toEqual({ usd: expect.closeTo(0.61), unread: 2 })
  })

  it('lends its counting to the report', () => {
    const apps = [app(), app({ outcome: 'void' })]
    expect(counted(apps)).toHaveLength(1)
    expect(countOf(counted(apps), works)).toEqual({ n: 1, of: 1 })
    expect(median([3, 1, 2, 4])).toBe(2.5)
  })

  it('takes the median cost and time of the apps that were made', () => {
    const summary = summarise(
      run([
        app({ makeUsd: 0.1, makeSeconds: 10 }),
        app({ makeUsd: 0.3, makeSeconds: 30, checkUsd: 0.02 }),
        app({ makeUsd: 0.2, makeSeconds: 20 }),
        app({ outcome: 'not-built', stoppedAt: 'build', makeUsd: 9, makeSeconds: 900 }),
        app({ outcome: 'void', makeUsd: 9, checkUsd: 9 }),
      ]),
    )
    expect(summary.medianMakeUsd).toBe(0.2)
    expect(summary.medianMakeSeconds).toBe(20)
    expect(summary.checkerUsd).toBeCloseTo(0.05)
    expect(summarise(run([])).medianMakeUsd).toBeNull()
  })
})

describe('whose failure an app not built is', () => {
  /** Every `why` `makeApp` can end with: the model's own, ours (void), or ours and no more. */
  const WHYS: [string, 'model' | 'void' | 'stop'][] = [
    ['stalled:quiet', 'model'],
    ['stalled:ceiling', 'model'],
    ['tries:build', 'model'],
    ['tries:draft', 'model'],
    ['runaway:checkpoint', 'model'],
    ['moves', 'model'],
    ['conflict', 'model'],
    ['cannot:it needs a piece we have not got', 'model'],
    ['detail:ubcEduStudentNumber', 'model'],
    ['detail', 'model'],
    ['asked-for-a-secret', 'model'],
    ['deadline', 'model'],
    ['no-free-name', 'model'],
    ['refused:MODEL_ANSWER_INVALID', 'model'],
    ['refused:MODEL_ANSWER_INVALID: a rule it broke', 'model'],
    ['refused:MODEL_STALLED', 'model'],
    ['refused:MODEL_TOO_LONG', 'model'],
    ['month', 'stop'],
    ['refused:MODEL_BUDGET_EXHAUSTED', 'stop'],
    ['refused:INTAKE_BUDGET_EXHAUSTED', 'stop'],
    ['refused:AGENT_BUDGET_EXHAUSTED', 'stop'],
    ['refused:INTAKE_DAILY_LIMIT_REACHED', 'stop'],
    ['withdrawn', 'void'],
    ['token', 'void'],
    ['lost', 'void'],
    ['interrupted', 'void'],
    ['stopped', 'void'],
    ['unreachable:model', 'void'],
    ['unreachable:platform', 'void'],
    ['line', 'void'],
    ['rooms', 'void'],
    ['refused:MODEL_UNREACHABLE', 'void'],
    ['refused:MODEL_KEY_REFUSED', 'void'],
    ['refused:MODEL_NOT_AVAILABLE', 'void'],
    ['refused:BUILD_MODEL_NONE', 'void'],
    ['refused:PLAN_MODEL_NONE', 'void'],
    ['refused:PLATFORM_UNAVAILABLE', 'void'],
    ['refused:PROJECT_MISSING', 'void'],
    ['refused:SIGN_IN_REFUSED', 'void'],
    ['refused:INTERNAL', 'void'],
    ['something new', 'void'],
  ]

  it('is the model own only where it is named', () => {
    for (const [why, whose] of WHYS) {
      const voided = voidedMake({ built: false, why, ours: false })
      expect(voided, why).toBe(whose === 'model' ? null : why)
      expect(stopsRun(why), why).toBe(whose === 'stop')
    }
  })

  const source = (path: string) =>
    readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8')

  it('has a row for every kind of need a round can say', () => {
    const union = /export type Needs =([\s\S]*?)\/\*\* Where a round is/.exec(
      source('packages/server/src/api/progress.ts'),
    )![1]!
    const kinds = [...union.matchAll(/kind: '(\w+)'/g)].map((found) => found[1]!)
    expect(kinds.length).toBeGreaterThan(10)
    // `checkpoint` is said as a runaway (`making.ts`).
    for (const kind of kinds.map((one) => (one === 'checkpoint' ? 'runaway' : one)))
      expect(
        WHYS.some(([why]) => why === kind || why.startsWith(`${kind}:`)),
        kind,
      ).toBe(true)
  })

  it('has a row for every why makeApp names itself', () => {
    const making = source('scripts/walk/making.ts')
    const named = [...making.matchAll(/notBuilt\(\s*'([^']+)'/g)].map((one) => one[1]!)
    expect(named.length).toBeGreaterThan(5)
    for (const why of named) expect(WHYS.map(([one]) => one)).toContain(why)
    // And those it composes: a new way of composing one is to be looked at here.
    expect(making.match(/notBuilt\(/g)).toHaveLength(10)
  })
})

/** The words are `scenario.ts`'s: they are read off what it really answers. */
describe('neverJudged', () => {
  const after = async (first: 'do' | 'redeploy', how: 'fail' | 'unclear' = 'fail') => {
    does.ends = how
    const {
      checks: [came],
    } = await runSteps({
      request: {
        id: 'booking',
        words: '',
        facts: [],
        planted: [],
        steps: [
          first === 'do'
            ? { kind: 'do', id: 'setup', as: 'owner', goal: '' }
            : { kind: 'redeploy', id: 'again' },
          {
            kind: 'assert',
            id: 'kept',
            says: 'kept',
            must: true,
            run: async () => ({ result: 'pass', evidence: '' }),
          },
        ],
      },
      context: { tab: () => ({ first: async () => null }) } as never,
      gateway: {} as never,
      redeploy: async () => {
        throw new AppGone('did not answer')
      },
    })
    return came!
  }

  it.each(['do', 'redeploy'] as const)('after a failed %s', async (first) => {
    const came = await after(first)
    expect(came.result).toBe('fail')
    expect(neverJudged(came)).toBe(true)
  })

  it('names the set-up the checker could not finish, and only such a one', async () => {
    const stuck = app({ checks: [await after('do', 'unclear')] })
    expect(stuckAt(stuck)).toEqual({ id: 'setup', evidence: 'no button' })
    expect(works(stuck)).toBe(false)
    expect(stuckAt(app({ checks: [await after('do')] }))).toBeNull()
    expect(stuckAt(app({ checks: [await after('redeploy')] }))).toBeNull()
    expect(stuckAt(app())).toBeNull()
  })

  it('is not a fail somebody looked at, nor anything that did not fail', () => {
    expect(neverJudged(check({ result: 'fail' }))).toBe(false)
    expect(neverJudged(check({ result: 'unclear', evidence: 'not reached: x' }))).toBe(
      false,
    )
  })
})
