import { DeployFailed } from './redeploy.ts'
import { EventEmitter } from 'node:events'
import { describe, expect, it } from 'vitest'
import type { Agreement, Made, Story } from '../../../scripts/walk/making.ts'
import { CheckerDown, type Gateway } from './gateway.ts'
import {
  createStop,
  interrupt,
  launchKeeping,
  parseArgs,
  runBench,
  runCalibration,
  savedCalibration,
  type CalibrateDeps,
  takeKeys,
  writeReport,
  type Deps,
} from './run.ts'
import { calibrate, type CopyResult, type Suite } from './calibrate.ts'
import type { Tab } from './tab.ts'
import type { CheckResult, MakeRequest, Request, RunFile, SetUp } from './types.ts'

const asking = (over: object = {}) => ({
  rounds: 2,
  questions: 5,
  planQuestions: 0,
  buildQuestions: 1,
  edits: 1,
  notIt: 0,
  waits: [4.2, 6.1, 8],
  agreedAt: Date.parse('2026-12-21T10:00:30Z'),
  readings: [],
  ...over,
})
const built = (over: object = {}) =>
  ({
    built: true,
    asking: asking(),
    conversationId: 'c1',
    projectId: 'p1',
    name: 'N',
    address: 'https://n.manifest.internal/',
    starter: null,
    cannot: null,
    slug: 'n',
    firstName: true,
    retries: 0,
    ...over,
  }) as Made
const notBuilt = (why: string, over: object = {}) =>
  ({
    built: false,
    asking: asking({ agreedAt: null }),
    conversationId: 'c1',
    projectId: null,
    why,
    ours: false,
    starter: null,
    slug: null,
    firstName: false,
    retries: 2,
    stoppedAt: 'plan',
    ...over,
  }) as Made

const passed: CheckResult = {
  id: 'c',
  says: 's',
  must: true,
  safety: false,
  result: 'pass',
  evidence: 'e',
  shots: [],
}

const request =
  (id: Request['id']): MakeRequest =>
  (canary) => ({
    id,
    words: `words ${canary('x')} ${canary('x')} ${canary('y')}`,
    facts: [],
    steps: [],
    planted: [],
  })

const said: SetUp = {
  id: 'open',
  who: ['owner'],
  result: 'pass',
  evidence: 'It said "Open".',
  shots: [],
}

interface Script {
  /** What each making comes to, in turn; the last is repeated. */
  made?: (Made | Error | 'hang')[]
  checks?: (Error | CheckResult[])[]
  leftOut?: { id: string; why: string }[]
  setUps?: SetUp[]
  fellBack?: boolean
  traced?: boolean
  removeFails?: boolean
  calibrated?: 'met' | 'not met' | 'not tried'
  unnamed?: number
  /** What each making cost, in turn; the last is repeated, and an error is thrown. */
  usd?: (number | Error)[]
  /** The persona's model: the making then asks it one question. */
  asks?: Pick<Gateway, 'chat'>
  /** The list the making reads to the instructor. */
  list?: Story[]
  facts?: string[]
  /** The made app's code. */
  code?: Record<string, string> | Error
}

function harness(script: Script = {}) {
  const did: string[] = []
  const logs: string[] = []
  const written: RunFile[] = []
  const words: string[] = []
  const windows: [number, number][] = []
  const allowed: string[][] = []
  const asked: (Date | undefined)[] = []
  const agreements: Agreement[] = []
  const stop = createStop()
  let clock = Date.parse('2026-12-21T10:00:00Z')
  let makes = 0
  let runs = 0
  let spends = 0
  const next = <T>(list: T[], at: number) => list[Math.min(at, list.length - 1)]!
  const tab = (who: string) =>
    ({
      do: async () => 'Opened /.',
      setWidth: async (width: number) => void did.push(`${who} width ${width}`),
      shot: async (name: string) => `/shots/${who}-${name}.png`,
    }) as unknown as Tab

  const deps: Deps = {
    calibration: async (requests) => {
      did.push(`calibration ${requests.join(',')}`)
      const calibrated = script.calibrated ?? 'met'
      return { calibrated, on: calibrated === 'met' ? '2026-12-22' : null }
    },
    preflight: async (apps, keeps) => {
      did.push(`preflight ${apps}${keeps ? ` keeping ${keeps}` : ''}`)
      return {
        label: 'l',
        model: 'm',
        intakeModel: 'i',
        harness: 'h',
        blueprint: 'b@1',
        packSha: 'p',
        checker: 'q',
        checkerAnsweredBy: [],
        checkerRefusals: 0,
        checksSha: 's',
      }
    },
    sweep: async () => {
      did.push('sweep')
      return ['removed old-one']
    },
    requests: {
      reflections: (canary) => ({
        ...request('reflections')(canary),
        facts: script.facts ?? [],
      }),
      booking: request('booking'),
      'peer-feedback': request('peer-feedback'),
      quiz: request('quiz'),
    },
    gateway: () =>
      ({
        spent: () => 0.01,
        refused: () => 2,
        answeredBy: () => ['qwen'],
        ...script.asks,
      }) as unknown as Gateway,
    make: async (o) => {
      words.push(o.words)
      if (script.asks) await o.answer([{ id: 'q', ask: 'Who?', choices: null }])
      if (script.list) agreements.push(await o.agreeStories(script.list))
      o.onConversation('c1')
      const one = next(script.made ?? [built()], makes++)
      if (one instanceof Error) throw one
      o.onSlug('n')
      clock += 60_000
      if (one === 'hang') {
        o.onProject('p1')
        did.push('building')
        stop.signal()
        return new Promise<Made>(() => {})
      }
      if (one.built || one.projectId) o.onProject(one.projectId!)
      return one
    },
    spend: async (from, to, also, agreed) => {
      asked.push(agreed)
      windows.push([from.getTime(), to.getTime()])
      allowed.push(also)
      did.push('spend')
      const usd = next(script.usd ?? [0.2], spends++)
      if (usd instanceof Error) throw usd
      return {
        usd,
        fellBack: script.fellBack ?? false,
        by: script.fellBack ? 'ubc-terra' : null,
        unnamed: script.unnamed ?? 0,
        ...(agreed === undefined ? {} : { askingUsd: 0.03 }),
      }
    },
    traceFellBack: () => script.traced ?? false,
    context: () => ({
      tab,
      mark: () => {},
      received: () => [],
      unread: () => [],
      list: () => [],
      close: async () => void did.push('closed'),
    }),
    runSteps: async () => {
      did.push('checks')
      const one = next(script.checks ?? [[passed]], runs++)
      if (one instanceof Error) throw one
      return { checks: one, leftOut: script.leftOut ?? [], setUps: script.setUps ?? [] }
    },
    redeploy: async () => {},
    usable: async () => ({ axeSerious: 1, fits375: true }),
    looks: async (_gateway, shots) => ({ score: 4, why: String(shots.length) }),
    keepCode: async (name, projectId) => {
      did.push(`code ${name} ${projectId}`)
      if (script.code instanceof Error) throw script.code
      return script.code ?? {}
    },
    remove: async (projectId) => {
      did.push(`delete ${projectId}`)
      if (script.removeFails) throw new Error('deleteProject p1: 500')
    },
    slugs: {
      record: (slug) => void did.push(`record ${slug}`),
      project: (slug, id) => void did.push(`project ${slug} ${id}`),
      forget: (slug) => void did.push(`forget ${slug}`),
    },
    write: (run) => void written.push(structuredClone(run)),
    log: (line) => void logs.push(line),
    note: () => {},
    now: () => clock,
    sleep: async (ms) => void (clock += ms),
    stop,
  }
  const go = (o: Partial<Parameters<typeof runBench>[0]> = {}) =>
    runBench(
      {
        runId: 'r',
        requests: ['reflections'],
        runs: 1,
        keep: false,
        maxUsd: 5,
        ...o,
      },
      deps,
    )
  const count = (what: string) => did.filter((one) => one.startsWith(what)).length
  return { go, did, logs, written, words, windows, allowed, asked, agreements, count }
}

describe('runBench', () => {
  it('keeps with an app what its checks left out, and why', async () => {
    const leftOut = [{ id: 'staff-actions-closed', why: 'no change was sent' }]
    const { go } = harness({ leftOut })
    const { run } = await go()
    expect(run.apps[0]!.leftOut).toEqual(leftOut)
  })

  it('keeps with an app what each set-up said', async () => {
    const { run } = await harness({ setUps: [said] }).go()
    expect(run.apps[0]!.setUps).toEqual([said])
  })

  it('runs every request once, then every request again', async () => {
    const { go, did, logs, written, words, windows, count } = harness()
    const { run, code } = await go({ requests: ['reflections', 'booking'], runs: 1 })
    expect(code).toBe(0)
    expect(did.slice(0, 3)).toEqual([
      'calibration reflections,booking',
      'preflight 2',
      'sweep',
    ])
    expect(logs).toContain('removed old-one')
    expect(run.apps.map((app) => [app.request, app.run, app.outcome])).toEqual([
      ['reflections', 1, 'checked'],
      ['booking', 1, 'checked'],
    ])
    expect(run.apps[0]).toMatchObject({
      slug: 'n',
      checks: [passed],
      usable: { axeSerious: 1, fits375: true },
      looks: { score: 4, why: '4' },
      makeUsd: 0.2,
      makeSeconds: 60,
      checkUsd: 0.01,
    })
    expect(run.setup).toMatchObject({
      checkerAnsweredBy: ['qwen'],
      checkerRefusals: 4,
    })
    expect(written.map((one) => one.apps.length)).toEqual([1, 2, 2])
    expect(count('delete p1')).toBe(2)
    expect(count('closed')).toBe(2)
    // Canaries: the same within an app, new for the next.
    const [first, second] = words.map((one) => one.split(' ').slice(1))
    expect(first![0]).toMatch(/^x-[0-9a-f]{6}$/)
    expect(first![0]).toBe(first![1])
    expect(second![0]).not.toBe(first![0])
    // The window runs to 20 s after the build, and is read before the checks begin.
    expect(windows[0]![1] - windows[0]![0]).toBe(80_000)
    expect(did.indexOf('spend')).toBeLessThan(did.indexOf('checks'))
    expect(did.filter((one) => one.startsWith('owner width'))).toEqual(
      ['1440', '375', '1280', '1440', '375', '1280'].map((w) => `owner width ${w}`),
    )
    expect(did.indexOf('project n p1')).toBeGreaterThan(did.indexOf('record n'))
    expect(did.indexOf('forget n')).toBeGreaterThan(did.indexOf('delete p1'))
  })

  it('keeps a made app’s code, by its attempt, before it is used and deleted', async () => {
    const { go, did } = harness()
    await go()
    const kept = did.indexOf('code reflections-1-1 p1')
    expect(kept).toBeGreaterThan(-1)
    expect(kept).toBeLessThan(did.indexOf('checks'))
  })

  it('keeps with an app what it was asked, what our questions found, and the list it was built to', async () => {
    const line = { id: 'S1', about: 'you' as const, text: 'See who has one.' }
    const list = [{ ...line, from: null, instead: null }]
    const held = {
      held: { f1: { because: 'b', line: 'S1' }, f2: { because: 'b', line: null } },
    }
    const read = {
      lines: { S1: { fact: null, instead: null } },
      missing: { f2: 'students' },
    }
    const answers = [held, read].map((one) => JSON.stringify(one))
    const first = ['{"answers":{"q":{"answer":"x"}}}']
    const { go, asked, agreements } = harness({
      facts: ['a list for the day', 'they can cancel'],
      list,
      asks: {
        // The first is the question every making here asks.
        chat: async () => ({
          message: { content: first.shift() ?? answers.shift()! },
          usd: 0,
        }),
      },
      code: {
        'docs/stories.md':
          '# N: what we agreed it does\n\n## What you can do\n\n- S1. See who has one. (our guess)\n',
      },
    })
    const { run } = await go()
    expect(agreements).toEqual([
      {
        changed: {},
        removed: [],
        added: [{ about: 'students', text: 'they can cancel' }],
      },
    ])
    expect(run.apps[0]!.asking).toEqual({
      rounds: 2,
      questions: 5,
      planQuestions: 0,
      buildQuestions: 1,
      edits: 1,
      notIt: 0,
      seconds: 18,
      usd: 0.03,
      facts: 2,
      factsHeld: ['a list for the day'],
      storiesFile: list,
    })
    // Its cost is what was spent until the list was agreed.
    expect(asked).toEqual([new Date('2026-12-21T10:00:30Z')])
  })

  it('an app that never came to its list keeps what it was asked, with no cost of its own and no list', async () => {
    const { go, asked } = harness({ made: [notBuilt('stalled:quiet')] })
    const { run } = await go()
    expect(run.apps[0]!.asking).toMatchObject({
      questions: 5,
      usd: null,
      storiesFile: null,
    })
    expect(asked).toEqual([undefined])
  })

  it('code that could not be kept leaves the list unknown, and the app is still checked', async () => {
    const { run } = await harness({ code: new Error('getTree: 500') }).go()
    expect(run.apps[0]).toMatchObject({
      outcome: 'checked',
      asking: { storiesFile: null },
    })
  })

  it('orders two runs of two requests request by request', async () => {
    const { go } = harness()
    const { run } = await go({ requests: ['reflections', 'booking'], runs: 2 })
    expect(run.apps.map((app) => `${app.request} ${app.run}`)).toEqual([
      'reflections 1',
      'booking 1',
      'reflections 2',
      'booking 2',
    ])
  })

  it('makes a void app again, and keeps both attempts', async () => {
    const { go } = harness({
      made: [notBuilt('unreachable:model', { ours: true }), built()],
    })
    const { run } = await go()
    expect(run.apps.map((app) => [app.outcome, app.why])).toEqual([
      ['void', 'unreachable:model'],
      ['checked', null],
    ])
  })

  it('allows the group the intake session itself names, and no other', async () => {
    const { go, allowed } = harness()
    await go()
    expect(allowed).toEqual([['i']])
  })

  it('keeps the conversation an app came of, also when its making threw', async () => {
    const { go } = harness({ made: [new Error('no state'), built()] })
    const { run } = await go()
    expect(run.apps.map((app) => app.conversationId)).toEqual(['c1', 'c1'])
  })

  it('reads what a void app spent, after the same settle, and once it is removed', async () => {
    const { go, did, windows } = harness({
      made: [notBuilt('interrupted', { ours: true, projectId: 'p1' }), built()],
      usd: [0.3, 0.2],
    })
    const { run } = await go()
    expect(run.apps[0]).toMatchObject({ outcome: 'void', makeUsd: 0.3, spendRead: true })
    expect(did.indexOf('spend')).toBeGreaterThan(did.indexOf('delete p1'))
    expect(windows[0]![1] - windows[0]![0]).toBe(80_000)
  })

  it('reads what an app stopped by Ctrl-C spent', async () => {
    const { run } = await harness({ made: ['hang'], usd: [0.4] }).go()
    expect(run.apps[0]).toMatchObject({ outcome: 'void', makeUsd: 0.4, spendRead: true })
  })

  it('says so when what an app spent could not be read', async () => {
    const { go, logs } = harness({ usd: [new Error('psql answered nothing')] })
    const { run } = await go()
    expect(run.apps[0]).toMatchObject({ outcome: 'void', spendRead: false })
    expect(logs.join('\n')).toContain('its spend could not be read')
  })

  it('stops before an app that could pass --max-usd, taking the dearest so far as its price', async () => {
    // 0.21 and 0.51 with their checks: a third at 0.51 would pass 1.2, though 0.21 would not.
    const { go, logs, written } = harness({ usd: [0.2, 0.5, 0.2] })
    const { run, code } = await go({ runs: 4, maxUsd: 1.2 })
    expect(run.apps).toHaveLength(2)
    expect(code).toBe(1)
    expect(run.ended).toBe('max-usd')
    expect(written.at(-1)).toMatchObject({ planned: 4, ended: 'max-usd' })
    expect(logs.join('\n')).toMatch(/stopping the run.*\$0\.72.*--max-usd 1\.2/)
  })

  it('counts what void apps spent towards --max-usd, one never read as the dearest', async () => {
    const read = harness({ fellBack: true, usd: [0.5] })
    expect((await read.go({ maxUsd: 1.2 })).run.apps).toHaveLength(2)
    const unread = harness({ usd: [0.5, new Error('x')] })
    expect((await unread.go({ runs: 3, maxUsd: 1.6 })).run.apps).toHaveLength(3)
  })

  it('goes on while the next app still fits in --max-usd', async () => {
    const { run, code } = await harness().go({ runs: 3, maxUsd: 0.64 })
    expect([run.apps.length, run.ended, code]).toEqual([3, 'finished', 0])
  })

  it.each([
    ['finished', {}, 0],
    ['stopped by hand', { made: ['hang'] }, 130],
    ['budget', { made: [notBuilt('month')] }, 1],
    ["the day's limit", { made: [new Error('429 INTAKE_DAILY_LIMIT_REACHED')] }, 1],
  ] as [string, Script, number][])(
    'keeps how many apps were planned, and that it ended: %s',
    async (ended, script, code) => {
      const { go, written } = harness(script)
      const came = await go({ requests: ['reflections', 'booking'], runs: 3 })
      expect(came.code).toBe(code)
      expect(written.at(-1)).toMatchObject({ planned: 6, ended })
      // A file with no ending is of a run that was killed.
      expect(written[0]).toMatchObject({ planned: 6 })
      expect(written[0]!.ended).toBeUndefined()
    },
  )

  it('voids an app whose deploy the platform failed: a network it could not make', async () => {
    const { go } = harness({ made: [notBuilt('refused:INTERNAL', { projectId: 'p1' })] })
    expect((await go()).run.apps[0]!.outcome).toBe('void')
  })

  it('stops at three voids', async () => {
    const { go, written } = harness({ fellBack: true })
    const { run, code } = await go()
    expect(run.apps.map((app) => app.outcome)).toEqual(['void', 'void', 'void'])
    expect(run.apps[0]!.why).toContain('ubc-terra')
    expect(written.at(-1)!.apps).toHaveLength(3)
    expect(code).toBe(0)
  })

  it('voids for a fallback our own trace saw', async () => {
    const { go, count } = harness({ traced: true })
    const { run } = await go()
    expect(run.apps[0]).toMatchObject({ outcome: 'void', makeUsd: 0.2 })
    expect(count('checks')).toBe(0)
  })

  it('records an app not built, and does not make it again', async () => {
    const { go, count } = harness({ made: [notBuilt('stalled:quiet')] })
    const { run } = await go()
    expect(run.apps).toMatchObject([
      { outcome: 'not-built', why: 'stalled:quiet', stoppedAt: 'plan', retries: 2 },
    ])
    expect(count('delete')).toBe(0)
  })

  it('voids an app whose checker went down half-way, and deletes it', async () => {
    const { go, did } = harness({ checks: [new CheckerDown('q: HTTP 503'), [passed]] })
    const { run } = await go()
    expect(run.apps.map((app) => app.outcome)).toEqual(['void', 'checked'])
    expect(run.apps[0]!.why).toContain('HTTP 503')
    expect(did.indexOf('delete p1')).toBeGreaterThan(did.indexOf('closed'))
  })

  it('voids an app whose tab was lost', async () => {
    const { go } = harness({ checks: [new Error('Chrome closed the connection')] })
    const { run } = await go()
    expect(run.apps[0]!.why).toContain('Chrome closed the connection')
    expect(run.apps).toHaveLength(3)
  })

  it('stops the whole run at the daily intake limit', async () => {
    const limit = new Error('an intake session: 429 INTAKE_DAILY_LIMIT_REACHED')
    const { go, logs } = harness({ made: [limit] })
    const { run, code } = await go({ requests: ['reflections', 'booking'] })
    expect(run.apps).toMatchObject([{ outcome: 'void' }])
    expect(code).toBe(1)
    expect(logs.join('\n')).toMatch(/stopping the run.*INTAKE_DAILY_LIMIT_REACHED/)
  })

  it('on Ctrl-C during a build, deletes the app, keeps what was done, and begins no more', async () => {
    const { go, count, written } = harness({ made: [built(), 'hang'] })
    const { run, code } = await go({ requests: ['reflections', 'booking', 'quiz'] })
    expect(code).toBe(130)
    expect(count('building')).toBe(1)
    expect(count('delete p1')).toBe(2)
    expect(run.apps.map((app) => [app.request, app.outcome, app.why])).toEqual([
      ['reflections', 'checked', null],
      ['booking', 'void', 'stopped by Ctrl-C'],
    ])
    expect(written.at(-1)!.apps).toHaveLength(2)
  })

  it('keeps the app with --keep, and forgets its line so no sweep removes it', async () => {
    const { go, count, logs } = harness()
    await go({ keep: true })
    expect(count('delete')).toBe(0)
    expect(count('forget n')).toBe(1)
    expect(logs.join('\n')).toContain('kept n')
  })

  it('keeps only the first run of each request, and tells preflight how many', async () => {
    const { go, did, count } = harness()
    await go({ requests: ['reflections', 'booking'], runs: 3, keep: true })
    expect(did[1]).toBe('preflight 6 keeping 2')
    expect(count('delete')).toBe(4)
  })

  it('voids a making whose project came with no id', async () => {
    const { go, count } = harness({ made: [built({ projectId: '' }), built()] })
    const { run } = await go()
    expect(run.apps[0]).toMatchObject({
      outcome: 'void',
      why: 'createProject answered without an id',
    })
    expect(count('project n')).toBe(1)
  })

  it('says how many spend rows named no group', async () => {
    const { go, logs } = harness({ unnamed: 2 })
    await go()
    expect(logs.join('\n')).toContain('2 rows with no group')
  })

  it('keeps nothing but an app that was checked', async () => {
    for (const made of [
      notBuilt('lost', { ours: true, projectId: 'p1' }),
      notBuilt('stalled:quiet', { projectId: 'p1' }),
    ]) {
      const { go, count } = harness({ made: [made] })
      const { run } = await go({ keep: true })
      expect(count('delete p1')).toBe(run.apps.length)
    }
    const interrupted = harness({ made: ['hang'] })
    await interrupted.go({ keep: true })
    expect(interrupted.count('delete p1')).toBe(1)
  })

  it('stops the whole run when a budget is spent', async () => {
    for (const why of ['month', 'refused:AGENT_BUDGET_EXHAUSTED']) {
      const { go, logs } = harness({ made: [notBuilt(why, { projectId: 'p1' })] })
      const { run, code } = await go({ requests: ['reflections', 'booking'] })
      expect(run.apps).toMatchObject([{ outcome: 'void', why }])
      expect(code).toBe(1)
      expect(logs.join('\n')).toContain('stopping the run')
    }
  })

  it('says a delete that fails, leaves it for sweep, and goes on', async () => {
    const { go, count, logs } = harness({ removeFails: true })
    const { run, code } = await go({ requests: ['reflections', 'booking'] })
    expect(run.apps).toHaveLength(2)
    expect(code).toBe(0)
    expect(count('forget')).toBe(0)
    expect(logs.join('\n')).toMatch(/left n for the next run's sweep.*500/)
  })
})

describe('a run and its checker’s bar', () => {
  it('says when the bar was met, and keeps that with the run', async () => {
    const { go, logs } = harness()
    const { run, code } = await go()
    expect(code).toBe(0)
    expect(logs).toContain('the checker met the bar for these checks on 2026-12-22')
    expect(run.setup.calibrated).toBe('met')
  })

  it.each([
    ['not met', 'has not met the bar'],
    ['not tried', 'has never been tried'],
  ] as const)(
    'refuses a checker that is %s, before anything',
    async (calibrated, why) => {
      const { go, did, written } = harness({ calibrated })
      const refused = await go({ requests: ['quiz', 'booking'] }).catch(String)
      expect(refused).toContain(why)
      expect(refused).toContain(
        'node packages/bench/src/run.ts calibrate --requests quiz,booking',
      )
      expect(refused).toContain('--uncalibrated')
      expect(did).toEqual(['calibration quiz,booking'])
      expect(written).toEqual([])
    },
  )

  it.each(['not met', 'not tried'] as const)(
    'goes on when told to, and says in the file that it was %s',
    async (calibrated) => {
      const { go, logs } = harness({ calibrated })
      const { run } = await go({ uncalibrated: true })
      expect(run.setup.calibrated).toBe(calibrated)
      expect(logs.join('\n')).toContain('--uncalibrated')
      expect(run.apps).toHaveLength(1)
    },
  )
})

describe('savedCalibration', () => {
  const must = (id: string) => ({
    kind: 'check' as const,
    id,
    says: id,
    must: true,
    as: 'owner' as const,
    goal: id,
  })
  const request: MakeRequest = () => ({
    id: 'quiz',
    words: '',
    facts: [],
    planted: [],
    steps: [must('a'), must('b')],
  })
  const requests = {
    reflections: request,
    booking: request,
    'peer-feedback': request,
    quiz: request,
  }
  const suite: Suite = {
    golden: { quiz: { 'x.js': 'SAFE' } },
    broken: [
      {
        request: 'quiz',
        name: 'leak',
        break: {
          says: 'x',
          mustFail: ['a'],
          edits: [{ path: 'x.js', find: 'SAFE', replace: 'LEAK' }],
        },
      },
    ],
  }
  /** What a calibration saves, its broken copies caught or not. */
  async function sitting(caught: boolean, stamp = 'q s') {
    const saved: CopyResult[] = []
    await calibrate<string>({
      suite,
      requests: ['quiz'],
      request: () => request(() => ''),
      stamp: () => stamp,
      deploy: async (files) => files['x.js']!,
      check: async (target) => ({
        checks: ['a', 'b'].map((id) => ({
          id,
          says: id,
          must: true,
          safety: false,
          result: caught && target === 'LEAK' && id === 'a' ? 'fail' : 'pass',
          evidence: 'seen',
          shots: [],
        })),
        leftOut: [],
      }),
      remove: async () => {},
      onResult: (one) => void saved.push(one),
    })
    return saved
  }
  const judge = (earlier: CopyResult[], o: { savedAt?: string; stamp?: string } = {}) =>
    savedCalibration(['quiz'], {
      requests,
      suite,
      stamp: () => o.stamp ?? 'q s',
      earlier,
      savedAt: o.savedAt ?? null,
    })
  const dated = (all: CopyResult[], at: string) => all.map((one) => ({ ...one, at }))

  it('is met, on the day the last result it rests on was saved', async () => {
    const saved = dated(await sitting(true), '2026-12-20T20:00:00Z')
    saved[3] = { ...saved[3]!, at: '2026-12-21T20:00:00Z' }
    expect(await judge(saved, { savedAt: '2026-12-25T20:00:00Z' })).toEqual({
      calibrated: 'met',
      on: '2026-12-21',
    })
  })

  it('takes the file’s own date for results saved without one', async () => {
    expect(await judge(await sitting(true), { savedAt: '2026-12-25T20:00:00Z' })).toEqual(
      {
        calibrated: 'met',
        on: '2026-12-25',
      },
    )
  })

  it('is not met by a miss, nor by part of it', async () => {
    const missed = { calibrated: 'not met', on: null }
    expect(await judge(await sitting(false))).toEqual(missed)
    expect(await judge((await sitting(true)).slice(1))).toEqual(missed)
    // A miss stands beside a later pass.
    expect(await judge([...(await sitting(true)), ...(await sitting(false))])).toEqual(
      missed,
    )
  })

  it('was never tried with nothing, or nothing for these checks and this checker', async () => {
    const never = { calibrated: 'not tried', on: null }
    expect(await judge([])).toEqual(never)
    expect(await judge(await sitting(true), { stamp: 'q other' })).toEqual(never)
  })
})

describe('parseArgs', () => {
  it('reads a run, with its defaults', () => {
    expect(parseArgs(['--label', 'a', '--expect-model', 'm'])).toEqual({
      command: 'run',
      label: 'a',
      expectModel: 'm',
      requests: ['reflections', 'booking', 'peer-feedback', 'quiz'],
      runs: 3,
      keep: false,
      uncalibrated: false,
      maxUsd: 15,
    })
    expect(
      parseArgs('--label a --expect-model m --max-usd 2.5'.split(' ')),
    ).toMatchObject({ maxUsd: 2.5 })
    expect(
      parseArgs(
        '--label a --expect-model m --requests quiz,booking --runs 1 --keep'.split(' '),
      ),
    ).toMatchObject({ requests: ['quiz', 'booking'], runs: 1, keep: true })
    expect(
      parseArgs('--label a --expect-model m --uncalibrated'.split(' ')),
    ).toMatchObject({ uncalibrated: true })
    expect(parseArgs(['report', 'a.json', 'b.json'])).toEqual({
      command: 'report',
      files: ['a.json', 'b.json'],
    })
    expect(parseArgs(['calibrate'])).toEqual({
      command: 'calibrate',
      requests: ['reflections', 'booking', 'peer-feedback', 'quiz'],
      atOnce: 1,
    })
    expect(parseArgs('calibrate --requests quiz --at-once 3'.split(' '))).toEqual({
      command: 'calibrate',
      requests: ['quiz'],
      atOnce: 3,
    })
    for (const bad of ['calibrate --at-once 0', 'calibrate --at-once 5'])
      expect(() => parseArgs(bad.split(' '))).toThrow(/run\.ts calibrate/)
  })

  it('reads a recheck, and wants a results file', () => {
    expect(parseArgs(['recheck', 'a.json', 'b.json', '--at-once', '3'])).toEqual({
      command: 'recheck',
      files: ['a.json', 'b.json'],
      requests: ['reflections', 'booking', 'peer-feedback', 'quiz'],
      atOnce: 3,
      uncalibrated: false,
    })
    expect(() => parseArgs(['recheck'])).toThrow(/name the results files.*recheck/)
  })

  it('names the right form for each mistake', () => {
    for (const bad of [
      [],
      ['--label', 'a'],
      ['--expect-model', 'm'],
      ['--label', 'a', '--expect-model', 'm', '--requests', 'chess'],
      ['--label', 'a', '--expect-model', 'm', '--runs', '0'],
      ['--label', 'a', '--expect-model', 'm', '--runs', 'two'],
      ['--label', 'a', '--expect-model', 'm', '--nope'],
      ['--label', 'a', '--expect-model', 'm', '--max-usd', '0'],
      ['--label', 'a', '--expect-model', 'm', '--max-usd', 'lots'],
      ['report'],
    ])
      expect(() => parseArgs(bad)).toThrow(/run\.ts (--label|report)/)
  })
})

describe('takeKeys', () => {
  it('takes both keys out of the environment', () => {
    const env = { UBC_AI_GATEWAY_API_KEY: 'g', LITELLM_MASTER_KEY: 'l', HOME: '/h' }
    expect(takeKeys(env)).toEqual({
      UBC_AI_GATEWAY_API_KEY: 'g',
      LITELLM_MASTER_KEY: 'l',
    })
    expect(env).toEqual({ HOME: '/h' })
    expect(() => takeKeys({ LITELLM_MASTER_KEY: 'l' })).toThrow('UBC_AI_GATEWAY_API_KEY')
    expect(() => takeKeys({ UBC_AI_GATEWAY_API_KEY: 'g' })).toThrow('LITELLM_MASTER_KEY')
  })
})

describe('writeReport', () => {
  it('writes the page beside the first results file', () => {
    const wrote: [string, string][] = []
    const path = writeReport(['/a/results/r1.json', '/b/r2.json'], {
      read: (file) => JSON.stringify({ runId: file }),
      write: (file, text) => void wrote.push([file, text]),
      report: (runs, dir) => `${runs.map((run) => run.runId).join(' ')} in ${dir}`,
    })
    expect(path).toBe('/a/results/r1.html')
    expect(wrote).toEqual([[path, '/a/results/r1.json /b/r2.json in /a/results']])
  })
})

describe('interrupt', () => {
  const pressed = (left: () => string[]) => {
    const stop = createStop()
    const logs: string[] = []
    const codes: number[] = []
    const press = () =>
      interrupt(
        stop,
        (line) => logs.push(line),
        (code) => codes.push(code),
        left,
      )
    press()
    expect([stop.stopped(), codes]).toEqual([true, []])
    press()
    expect(codes).toEqual([130])
    return logs.at(-1)!
  }

  it('stops tidily once, and ends at once the second time, saying what the file holds', () => {
    expect(pressed(() => ['office-hours', 'quiz-b'])).toContain(
      'office-hours, quiz-b left',
    )
    expect(pressed(() => [])).toContain('nothing is recorded')
    expect(
      pressed(() => {
        throw new Error('damaged')
      }),
    ).toContain('slugs.txt')
  })
})

describe('launchKeeping', () => {
  it('keeps Ctrl-C ours from the moment Chrome begins to start', async () => {
    const signals = new EventEmitter()
    const ours = () => {}
    let started: (value: string) => void = () => {}
    const launching = launchKeeping(
      () => {
        // As the walk library does, before its first wait.
        signals.on('SIGINT', () => {})
        return new Promise<string>((resolve) => (started = resolve))
      },
      ours,
      signals,
    )
    expect(signals.listeners('SIGINT')).toEqual([ours])
    started('chrome')
    expect(await launching).toBe('chrome')
  })
})

describe('runCalibration', () => {
  const checking: MakeRequest = () => ({
    id: 'reflections',
    words: 'w',
    facts: [],
    planted: [],
    steps: [{ kind: 'check', id: 'c', says: 's', must: true, as: 'owner', goal: 'g' }],
  })

  function calibrating(
    o: { fails?: boolean; hang?: boolean; saved?: CopyResult[] } = {},
  ) {
    const did: string[] = []
    const logs: string[] = []
    const saved: CopyResult[] = [...(o.saved ?? [])]
    const stop = createStop()
    const deps: CalibrateDeps = {
      ready: async () => {},
      stamp: () => 'stamp',
      sweep: async () => ['removed old-one'],
      suite: () => ({
        golden: { reflections: { 'manifest.yaml': 'name: a' } },
        broken: [],
      }),
      requests: {
        reflections: checking,
        booking: checking,
        'peer-feedback': checking,
        quiz: checking,
      },
      deploy: async (slug, _files, recordId) => {
        did.push('deploy')
        expect(slug).toMatch(/^cal-reflections-[0-9a-f]{6}$/)
        recordId(slug, 'p1')
        if (o.fails) throw new DeployFailed('the build failed: npm ci')
        if (o.hang) {
          stop.signal()
          return new Promise(() => {})
        }
        return { projectId: 'p1', address: 'https://n.manifest.internal' }
      },
      recordId: () => {},
      remove: async (id) => void did.push(`delete ${id}`),
      forget: () => void did.push('forget'),
      gateway: () => ({}) as Gateway,
      context: () => ({
        tab: () => ({}) as Tab,
        mark: () => {},
        received: () => [],
        unread: () => [],
        list: () => [],
        close: async () => void did.push('closed'),
      }),
      runSteps: async () => {
        did.push('checks')
        return { checks: [passed], leftOut: [], setUps: [] }
      },
      redeploy: async () => {},
      earlier: () => [...saved],
      save: (result) => void saved.push(result),
      log: (line) => void logs.push(line),
      stop,
    }
    const go = () => runCalibration({ requests: ['reflections'], atOnce: 1 }, deps)
    const count = (what: string) => did.filter((one) => one.startsWith(what)).length
    return { go, did, logs, saved, count, deps }
  }

  it('carries what was left out to the calibration', async () => {
    const { go, logs, saved, deps } = calibrating()
    deps.runSteps = async () => ({
      checks: [passed],
      leftOut: [{ id: 'staff-actions-closed', why: 'no change was sent' }],
      setUps: [said],
    })
    await go()
    expect(saved[0]!.setUps).toEqual([said])
    expect(saved[0]!.leftOut).toEqual([
      { id: 'staff-actions-closed', why: 'no change was sent' },
    ])
    expect(logs.join('\n')).toContain(
      'left out: staff-actions-closed (no change was sent)',
    )
  })

  it('deploys, checks as a made app is checked, removes and saves each copy', async () => {
    const { go, did, logs, saved } = calibrating()
    // With no break to catch, the bar is not met: nothing shows the check can fail.
    expect(await go()).toBe(1)
    expect(did.slice(0, 5)).toEqual(['deploy', 'checks', 'closed', 'delete p1', 'forget'])
    expect(saved.map((one) => one.outcome)).toEqual(['judged', 'judged', 'judged'])
    expect(logs).toContain('removed old-one')
    expect(logs.join('\n')).toContain('there is no break for it')
  })

  it('removes the project of a deploy that throws', async () => {
    const { go, count, saved } = calibrating({ fails: true })
    expect(await go()).toBe(1)
    expect(saved[0]!.why).toContain('npm ci')
    expect(count('delete p1')).toBe(3)
    expect(count('forget')).toBe(3)
  })

  it('goes on from what was saved', async () => {
    const first = calibrating()
    await first.go()
    const { go, count } = calibrating({ saved: first.saved.slice(0, 2) })
    expect(await go()).toBe(1)
    expect(count('deploy')).toBe(1)
  })

  it('on Ctrl-C, removes what it was deploying, saves no half result and begins no more', async () => {
    const { go, count, saved } = calibrating({ hang: true })
    expect(await go()).toBe(130)
    expect(count('deploy')).toBe(1)
    expect(count('delete p1')).toBe(1)
    expect(saved).toEqual([])
  })
})

describe('the instructor', () => {
  it('is told who they are: name, CWL login, email and PUID', async () => {
    const asked: unknown[] = []
    const { go } = harness({
      asks: {
        chat: async (body: unknown) => {
          asked.push(body)
          return { message: { content: '{"answers":{"q":{"answer":"x"}}}' }, usd: 0 }
        },
      },
    })
    await go()
    expect(JSON.stringify(asked[0])).toContain(
      'You are Test Colleague, CWL login colleague, colleague@ubc.ca, PUID col000001. You are asking for this app, and you are its only instructor.',
    )
  })
})
