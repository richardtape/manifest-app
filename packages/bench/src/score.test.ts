import { describe, expect, it } from 'vitest'
import { countOf, counted, median, summarise, voidedMake, works } from './score.ts'
import type { AppResult, CheckResult, RunFile } from './types.ts'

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
