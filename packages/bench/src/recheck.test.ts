import { describe, expect, it } from 'vitest'
import type { Gateway } from './gateway.ts'
import { gathered, runRecheck, type RecheckDeps } from './recheck.ts'
import { DeployFailed } from './redeploy.ts'
import { createStop } from './run.ts'
import type { Tab } from './tab.ts'
import type { AppResult, CheckResult, MakeRequest, Request, RunFile } from './types.ts'

const app = (request: Request['id'], run: number, over: Partial<AppResult> = {}) =>
  ({
    request,
    run,
    slug: 'old',
    outcome: 'checked',
    why: null,
    checks: [{ id: 'c', result: 'fail', evidence: 'old' }],
    setUps: [{ id: 'old' }],
    makeUsd: 0.3,
    makeSeconds: 200,
    ...over,
  }) as unknown as AppResult
const made = (runId: string, apps: AppResult[], setup: object = {}) =>
  ({
    runId,
    startedAt: 't',
    setup: { label: 'sol', model: 'm', packSha: 'p', blueprint: 'b', ...setup },
    apps,
  }) as unknown as RunFile
const files = { 'manifest.yaml': 'name: a' }
const passed = { id: 'c', result: 'pass', evidence: 'new' } as unknown as CheckResult

function harness(
  o: { missing?: string[]; fails?: Error[]; calibrated?: 'not met' } = {},
) {
  const did: string[] = []
  const written: RunFile[] = []
  const fails = [...(o.fails ?? [])]
  let projects = 0
  const request: MakeRequest = () => ({
    id: 'quiz',
    words: '',
    facts: [],
    planted: [],
    steps: [],
  })
  const deps: RecheckDeps = {
    ready: async () => ({ harness: 'h2', checker: 'q', checksSha: 's2' }),
    calibration: async () => ({ calibrated: o.calibrated ?? 'met', on: null }),
    sweep: async () => [],
    code: (runId, name) => (o.missing?.includes(`${runId} ${name}`) ? null : files),
    requests: {
      reflections: request,
      booking: request,
      'peer-feedback': request,
      quiz: request,
    },
    deploy: async (slug, _files, recordId) => {
      const projectId = `p${++projects}`
      recordId(slug, projectId)
      did.push(`deploy ${slug.replace(/-[0-9a-f]{6}$/, '')}`)
      const error = fails.shift()
      if (error) throw error
      return { projectId, address: 'https://n' }
    },
    recordId: () => {},
    remove: async (id) => void did.push(`delete ${id}`),
    forget: () => {},
    gateway: () =>
      ({
        spent: () => 0,
        refused: () => 1,
        answeredBy: () => ['q'],
      }) as unknown as Gateway,
    context: () => ({
      tab: () =>
        ({
          do: async () => '',
          setWidth: async () => {},
          shot: async () => 's',
        }) as unknown as Tab,
      mark: () => {},
      received: () => [],
      unread: () => [],
      list: () => [],
      close: async () => {},
    }),
    runSteps: async () => ({ checks: [passed], leftOut: [], setUps: [] }),
    redeploy: async () => {},
    usable: async () => ({ axeSerious: 0, fits375: true }),
    looks: async () => ({ score: 4, why: '' }),
    write: (run) => void written.push(structuredClone(run)),
    log: (line) => void did.push(line),
    now: () => 0,
    stop: createStop(),
  }
  const go = (runs: RunFile[], over: object = {}) =>
    runRecheck(
      {
        runId: 'r2',
        runs,
        requests: ['reflections', 'booking', 'peer-feedback', 'quiz'],
        atOnce: 2,
        uncalibrated: false,
        ...over,
      },
      deps,
    )
  return { go, did, written }
}

describe('gathered', () => {
  it('finds each attempt’s own code, keeps what was never checked, and joins runs without a clash', () => {
    const asked: string[] = []
    const runs = [
      made('a', [
        app('reflections', 1),
        app('quiz', 3, { outcome: 'void' }),
        app('quiz', 3),
      ]),
      made('b', [app('reflections', 1), app('quiz', 3)]),
    ]
    const items = gathered(runs, (runId, name) => {
      asked.push(`${runId} ${name}`)
      return runId === 'a' && name === 'reflections-1-1' ? null : files
    })
    expect(asked).toEqual([
      'a reflections-1-1',
      'a quiz-3-2',
      'b reflections-1-1',
      'b quiz-3-1',
    ])
    expect(
      items.map((one) => `${one.app.request} ${one.app.run} ${!!one.files}`),
    ).toEqual(['quiz 3 false', 'quiz 3 true', 'reflections 1 true', 'quiz 4 true'])
  })
})

describe('runRecheck', () => {
  it('puts the code up, checks it, removes it, and keeps what making it cost', async () => {
    const { go, did, written } = harness()
    const { run, code } = await go([made('a', [app('quiz', 1)])])
    expect(code).toBe(0)
    expect(did.slice(0, 1)).toEqual(['deploy quiz'])
    expect(did).toContain('delete p1')
    expect(run.apps).toEqual([
      expect.objectContaining({ outcome: 'checked', checks: [passed], makeUsd: 0.3 }),
    ])
    expect(run.apps[0]).not.toHaveProperty('setUps')
    expect(run).toMatchObject({
      ended: 'finished',
      planned: 1,
      setup: {
        label: 'sol-rechecked',
        rechecked: ['a'],
        checksSha: 's2',
        harness: 'h2',
        model: 'm',
        calibrated: 'met',
        checkerAnsweredBy: ['q'],
        checkerRefusals: 1,
      },
    })
    expect(written.at(-1)).toEqual(run)
  })

  it('tries again what was ours, and not an app that will not build', async () => {
    const ours = harness({ fails: [new Error('fetch failed')] })
    expect((await ours.go([made('a', [app('quiz', 1)])])).run.apps[0]!.outcome).toBe(
      'checked',
    )
    expect(ours.did.filter((one) => one.startsWith('delete'))).toHaveLength(2)
    const theirs = harness({ fails: [new DeployFailed('npm ci')] })
    const { run } = await theirs.go([made('a', [app('quiz', 1)])])
    expect(run.apps[0]).toMatchObject({ outcome: 'not-built', why: 'npm ci', checks: [] })
  })

  it('says what it left out, and refuses runs of different makers or an untried checker', async () => {
    const { go, did } = harness({ missing: ['a reflections-1-1'] })
    await go([made('a', [app('reflections', 1), app('quiz', 1)])])
    expect(did).toContain('1 left out: their code was not kept')
    await expect(go([made('a', []), made('b', [], { model: 'n' })])).rejects.toThrow(
      'their model differs',
    )
    const untried = harness({ calibrated: 'not met' })
    await expect(untried.go([made('a', [app('quiz', 1)])])).rejects.toThrow(
      'calibrate it',
    )
    const all = await untried.go([made('a', [app('quiz', 1)])], { uncalibrated: true })
    expect(all.run.setup.calibrated).toBe('not met')
  })
})
