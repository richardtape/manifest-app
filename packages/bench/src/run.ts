/**
 * THE COMMAND: makes each request's app, uses it, and records what happened.
 *
 *   node packages/bench/src/run.ts --label <name> --expect-model gpt-6.2-sol
 *        [--requests reflections,booking] [--runs 3] [--keep] [--max-usd 15]
 *   node packages/bench/src/run.ts calibrate [--requests a,b] [--at-once 2]
 *   node packages/bench/src/run.ts recheck <results/*.json…> [--at-once 3]
 *   node packages/bench/src/run.ts report <results/*.json…>
 *
 * A run wants UBC_AI_GATEWAY_API_KEY, LITELLM_MASTER_KEY and NODE_EXTRA_CA_CERTS. The flow
 * (`runBench`) is handed all it touches; `main` hands it the real things.
 */
import { randomBytes } from 'node:crypto'
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs as parse } from 'node:util'
import { makeApp, type Made } from '../../../scripts/walk/making.ts'
import { launchChrome, signIn, type Person } from '../../../scripts/walk/index.ts'
import { calibrate, readSuite, table, type CopyResult, type Suite } from './calibrate.ts'
import { openContext, type BenchContext } from './context.ts'
import { CheckerDown, gateway, type Gateway } from './gateway.ts'
import { PEOPLE } from './people.ts'
import { persona, storiesFile } from './persona.ts'
import {
  CHECKER,
  again,
  checksSha,
  commitOf,
  deployFiles,
  forgetSlug,
  networksFree,
  platformUp,
  preflight,
  projectFiles,
  readSpend,
  recordProject,
  recordedSlugs,
  recordSlug,
  redeploy,
  removeProject,
  safe,
  spendRows,
  sweep,
  traceFellBack,
  traceRows,
  type Spend,
} from './platform.ts'
import { report } from './report.ts'
import type { runSteps } from './scenario.ts'
import { limitOf, spent, stopsRun, voidedMake } from './score.ts'
import type { AppResult, Asking, MakeRequest, Request, RunFile } from './types.ts'
import { looks, usable } from './usable.ts'

const IDS: Request['id'][] = ['reflections', 'booking', 'peer-feedback', 'quiz']
const EDGE = 'https://app.manifest.internal'
const BENCH = dirname(dirname(fileURLToPath(import.meta.url)))
const DATA = join(BENCH, '../../.data/bench')
/** A void app is made again twice. */
const ATTEMPTS = 3
/** What a run may spend unless told otherwise: the hard stop (Rich, 2026-12-22). */
const MAX_USD = 15
/** Rows of the build's own calls may start this long after it ends. */
const AFTER_BUILD_MS = 20_000
/** A page that does not answer is waited for no longer than this to be measured. */
const MEASURE_MS = 60_000

// ---- the command line ----

const RUN_FORM =
  'node packages/bench/src/run.ts --label <name> --expect-model <model> [--requests a,b] [--runs 3] [--keep] [--max-usd 15] [--uncalibrated]'
const CALIBRATE_FORM =
  'node packages/bench/src/run.ts calibrate [--requests a,b] [--at-once 1 to 4]'
const RECHECK_FORM =
  'node packages/bench/src/run.ts recheck <results/*.json…> [--requests a,b] [--at-once 1 to 4] [--uncalibrated]'
const REPORT_FORM = 'node packages/bench/src/run.ts report <results/*.json…>'

export type Command =
  | {
      command: 'run'
      label: string
      expectModel: string
      requests: Request['id'][]
      runs: number
      /** Leave the first run of each request up. */
      keep: boolean
      maxUsd: number
      /** Run even though the checker has not met its bar. */
      uncalibrated: boolean
    }
  | { command: 'report'; files: string[] }
  | { command: 'calibrate'; requests: Request['id'][]; atOnce: number }
  | {
      command: 'recheck'
      files: string[]
      requests: Request['id'][]
      atOnce: number
      uncalibrated: boolean
    }

export function parseArgs(argv: string[]): Command {
  if (argv[0] === 'report') {
    if (argv.length < 2) throw new Error(`name the results files: ${REPORT_FORM}`)
    return { command: 'report', files: argv.slice(1) }
  }
  const calibrating = argv[0] === 'calibrate'
  const rechecking = argv[0] === 'recheck'
  const wrong = (why: string) =>
    new Error(
      `${why}: ${calibrating ? CALIBRATE_FORM : rechecking ? RECHECK_FORM : RUN_FORM}`,
    )
  const text = { type: 'string' } as const
  let values: Record<string, string | boolean | undefined>
  let files: string[] = []
  try {
    const read = parse({
      args: calibrating || rechecking ? argv.slice(1) : argv,
      allowPositionals: rechecking,
      options: calibrating
        ? { requests: text, 'at-once': text }
        : rechecking
          ? { requests: text, 'at-once': text, uncalibrated: { type: 'boolean' } }
          : {
              label: text,
              'expect-model': text,
              requests: text,
              runs: text,
              keep: { type: 'boolean' },
              'max-usd': text,
              uncalibrated: { type: 'boolean' },
            },
    })
    values = read.values
    files = read.positionals
  } catch (error) {
    throw wrong((error as Error).message)
  }
  const named = values['requests'] as string | undefined
  const requests = (named?.split(',') ?? IDS) as Request['id'][]
  const unknown = requests.filter((id) => !IDS.includes(id))
  if (unknown.length)
    throw wrong(`no request "${unknown.join(', ')}" (there are ${IDS.join(', ')})`)
  if (calibrating || rechecking) {
    const atOnce = Number(values['at-once'] ?? 1)
    if (!Number.isInteger(atOnce) || atOnce < 1 || atOnce > 4)
      throw wrong('--at-once is a whole number from 1 to 4')
    if (calibrating) return { command: 'calibrate', requests, atOnce }
    if (!files.length) throw wrong('name the results files')
    const uncalibrated = values['uncalibrated'] === true
    return { command: 'recheck', files, requests, atOnce, uncalibrated }
  }
  const label = values['label'] as string | undefined
  const expectModel = values['expect-model'] as string | undefined
  const keep = values['keep'] === true
  if (!label) throw wrong('give --label')
  if (!expectModel) throw wrong('give --expect-model')
  const runs = Number(values['runs'] ?? 3)
  if (!Number.isInteger(runs) || runs < 1) throw wrong('--runs is a whole number above 0')
  const maxUsd = Number(values['max-usd'] ?? MAX_USD)
  if (!Number.isFinite(maxUsd) || maxUsd <= 0)
    throw wrong('--max-usd is a number of dollars above 0')
  const uncalibrated = values['uncalibrated'] === true
  return {
    command: 'run',
    label,
    expectModel,
    requests,
    runs,
    keep,
    maxUsd,
    uncalibrated,
  }
}

const KEYS = ['UBC_AI_GATEWAY_API_KEY', 'LITELLM_MASTER_KEY'] as const
export type Keys = Record<(typeof KEYS)[number], string>

/** Taken out of the environment, so that no child process is handed them. */
export function takeKeys(env: Record<string, string | undefined>): Keys {
  const keys = {} as Keys
  for (const name of KEYS) {
    const value = env[name]
    if (!value) throw new Error(`set ${name} in the environment`)
    keys[name] = value
  }
  for (const name of KEYS) delete env[name]
  return keys
}

// ---- Ctrl-C ----

export class Interrupted extends Error {}

export interface Stop {
  stopped(): boolean
  signal(): void
  /** `work`, given up on the moment Ctrl-C is pressed, and not begun after it. */
  race<T>(work: () => Promise<T>): Promise<T>
}

export function createStop(): Stop {
  let stopped = false
  let give: (error: Error) => void
  const gone = new Promise<never>((_, reject) => (give = reject))
  gone.catch(() => {})
  return {
    stopped: () => stopped,
    signal() {
      stopped = true
      give(new Interrupted('stopped by Ctrl-C'))
    },
    race(work) {
      if (stopped) return Promise.reject(new Interrupted('stopped by Ctrl-C'))
      return Promise.race([work(), gone])
    },
  }
}

/** The first press stops the run tidily; a second ends it where it stands. */
export function interrupt(
  stop: Stop,
  log: (line: string) => void,
  exit: (code: number) => void,
  /** The slugs still recorded, read at that moment. */
  left: () => string[],
): void {
  if (!stop.stopped()) {
    log('stopping: the app under way is removed first (Ctrl-C again to end at once)')
    return stop.signal()
  }
  let what: string
  try {
    const slugs = left()
    what = slugs.length
      ? `${slugs.join(', ')} left for the next run's sweep`
      : 'nothing is recorded as left behind'
  } catch {
    what = 'what is left could not be read: look in .data/bench/slugs.txt'
  }
  log(`ended at once: ${what}`)
  exit(130)
}

/**
 * The walk library ends the process on Ctrl-C, and takes the signal as soon as a launch
 * begins; a run has an app to remove first, so it is taken back before the launch is waited for.
 */
export function launchKeeping<T>(
  launch: () => Promise<T>,
  onSigint: () => void,
  signals: Pick<NodeJS.EventEmitter, 'on' | 'removeAllListeners'> = process,
): Promise<T> {
  const starting = launch()
  signals.removeAllListeners('SIGINT')
  signals.on('SIGINT', onSigint)
  return starting
}

// ---- the flow ----

export interface Deps {
  /** `keeps`: how many of the `apps` will be left running. */
  preflight(apps: number, keeps: number): Promise<RunFile['setup']>
  sweep(): Promise<string[]>
  requests: Record<Request['id'], MakeRequest>
  /** A new one for each app, so that what it spent is that app's. */
  gateway(): Gateway
  make(o: {
    words: string
    answer: Parameters<typeof makeApp>[0]['answer']
    agreeStories: NonNullable<Parameters<typeof makeApp>[0]['agreeStories']>
    log(line: string): void
    onConversation(conversationId: string): void
    onSlug(slug: string): void
    onProject(projectId: string): void
  }): Promise<Made>
  /** Whether the checker has met its bar for these requests' checks, from what was saved. */
  calibration(requests: Request['id'][]): Promise<Calibrated>
  /**
   * `also`: groups that may answer beside the usual ones. `agreed`: when the list was, for what was
   * spent before it, `askingUsd`.
   */
  spend(
    from: Date,
    to: Date,
    also: string[],
    agreed?: Date,
  ): Promise<Spend & { askingUsd?: number }>
  traceFellBack(conversationId: string): boolean
  /** `name` is the app's own folder for pictures. */
  context(o: { address: string; name: string }): BenchContext
  runSteps: typeof runSteps
  redeploy(projectId: string): Promise<void>
  usable: typeof usable
  looks: typeof looks
  /** Keeps a made app's code, for `recheck`, and answers it: the project is deleted once checked. */
  keepCode(name: string, projectId: string): Promise<Record<string, string>>
  remove(projectId: string): Promise<void>
  slugs: {
    record(slug: string): void
    project(slug: string, projectId: string): void
    forget(slug: string): void
  }
  write(run: RunFile): void
  log(line: string): void
  /** A line of an app's own log. */
  note(name: string, line: string): void
  now(): number
  sleep(ms: number): Promise<void>
  stop: Stop
}

export const took = (ms: number) => {
  const s = Math.round(ms / 1000)
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`
}

export const reason = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  return safe(error instanceof CheckerDown ? `the checker: ${message}` : message).slice(
    0,
    500,
  )
}

export function canaries(): (name: string) => string {
  const made = new Map<string, string>()
  return (name) => {
    let canary = made.get(name)
    if (!canary) made.set(name, (canary = `${name}-${randomBytes(3).toString('hex')}`))
    return canary
  }
}

const within = <T>(ms: number, work: Promise<T>): Promise<T> => {
  let timer: NodeJS.Timeout
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(reject, ms, new Error(`no answer in ${took(ms)}`))
  })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}

/** The owner's and studentA's main pages: how usable, and how they look. Advisory. */
export async function mainPages(
  deps: Pick<Deps, 'usable' | 'looks' | 'log'>,
  context: BenchContext,
  judge: Gateway,
): Promise<Pick<AppResult, 'usable' | 'looks'>> {
  const shots: string[] = []
  const measured: NonNullable<AppResult['usable']>[] = []
  for (const who of ['owner', 'studentA'] as const) {
    try {
      const tab = context.tab(who)
      await tab.do({ act: 'open', path: '/' })
      measured.push(await within(MEASURE_MS, deps.usable(tab)))
      for (const width of [1440, 375]) {
        await tab.setWidth(width)
        shots.push(await tab.shot(`${who}-main`))
      }
      await tab.setWidth(1280)
    } catch (error) {
      deps.log(`  ${who}'s main page could not be measured: ${reason(error)}`)
    }
  }
  return {
    usable:
      measured.length === 2
        ? {
            axeSerious: Math.max(...measured.map((one) => one.axeSerious)),
            fits375: measured.every((one) => one.fits375),
          }
        : null,
    looks: shots.length ? await deps.looks(judge, shots) : null,
  }
}

type Checked = Awaited<ReturnType<typeof runSteps>>

/**
 * An app that is up, used as its request's people: the one way a made app and a calibration's
 * copy are both checked. `then` has the browser while it is still open.
 */
export async function checkApp(
  deps: Pick<Deps, 'context' | 'runSteps' | 'redeploy' | 'stop'>,
  o: {
    request: ReturnType<MakeRequest>
    judge: Gateway
    address: string
    projectId: string
    name: string
  },
  then: (context: BenchContext, checked: Checked) => Promise<void> = async () => {},
): Promise<Checked> {
  const context = deps.context({ address: o.address, name: o.name })
  try {
    const checked = await deps.stop.race(() =>
      deps.runSteps({
        request: o.request,
        context,
        gateway: o.judge,
        redeploy: () => deps.redeploy(o.projectId),
      }),
    )
    await then(context, checked)
    return checked
  } finally {
    await context.close()
  }
}

interface Slot {
  id: Request['id']
  run: number
  attempt: number
}

/** One making of one app, used and removed. `limit` says that, and why, the whole run is to stop. */
async function attempt(
  deps: Deps,
  { id, run, attempt }: Slot,
  keep: boolean,
  setup: RunFile['setup'],
): Promise<{ result: AppResult; limit: ReturnType<typeof limitOf> | null }> {
  const { stop } = deps
  const name = `${id}-${run}-${attempt}`
  const say = (line: string) => deps.log(`${id} run ${run}: ${line}`)
  const request = deps.requests[id](canaries())
  const judge = deps.gateway()
  const { name: full, login, email, puid } = PEOPLE.owner
  const person = persona({
    gateway: judge,
    words: request.words,
    facts: request.facts,
    who: `You are ${full}, CWL login ${login}, ${email}, PUID ${puid}. You are asking for this app, and you are its only instructor.`,
  })
  const result: AppResult = {
    request: id,
    run,
    slug: '',
    conversationId: null,
    outcome: 'void',
    why: null,
    checks: [],
    usable: null,
    looks: null,
    asked: person.asked,
    retries: 0,
    stoppedAt: null,
    firstName: false,
    starter: null,
    cannot: null,
    makeSeconds: 0,
    makeUsd: 0,
    spendRead: false,
    checkSeconds: 0,
    checkUsd: 0,
  }
  let projectId: string | null = null
  const voided = (why: string) => {
    result.outcome = 'void'
    result.why = why
  }
  const began = deps.now()
  /** When their list was agreed. */
  let agreed: number | null = null
  /** When the making ended, however it did. */
  let ended: number | null = null

  /** What it spent, once the rows of its last calls can be there. */
  async function readSpent(race: <T>(work: () => Promise<T>) => Promise<T>) {
    const until = (ended ?? deps.now()) + AFTER_BUILD_MS
    await race(() => deps.sleep(Math.max(0, until - deps.now())))
    const spend = await race(() =>
      deps.spend(
        new Date(began),
        new Date(until),
        [setup.intakeModel],
        ...(agreed === null ? [] : [new Date(agreed)]),
      ),
    )
    if (result.asking) result.asking.usd = spend.askingUsd ?? null
    result.makeUsd = spend.usd
    result.spendRead = true
    return spend
  }

  async function makeAndCheck() {
    const made = await stop.race(() =>
      deps.make({
        words: request.words,
        answer: person.answer,
        agreeStories: person.list,
        log: (line) => deps.note(name, line),
        onConversation: (made) => (result.conversationId = made),
        onSlug(slug) {
          // A throw here makes no project: nothing is begun after Ctrl-C.
          if (stop.stopped()) throw new Interrupted('stopped by Ctrl-C')
          result.slug = slug
          deps.slugs.record(slug)
        },
        onProject(made) {
          if (!made) throw new Error('createProject answered without an id')
          projectId = made
          deps.slugs.project(result.slug, made)
        },
      }),
    )
    const built = (ended = deps.now())
    const { rounds, questions, planQuestions, buildQuestions, edits, notIt } = made.asking
    agreed = made.asking.agreedAt
    const asking: Asking = (result.asking = {
      rounds,
      questions,
      planQuestions,
      buildQuestions,
      edits,
      notIt,
      seconds: Math.round(made.asking.waits.reduce((sum, one) => sum + one, 0)),
      usd: null,
      facts: request.facts.length,
      factsHeld: person.held() ?? [],
      storiesFile: null,
    })
    result.makeSeconds = Math.round((built - began) / 1000)
    projectId = made.projectId ?? projectId
    result.slug = made.slug ?? result.slug
    Object.assign(result, {
      conversationId: made.conversationId,
      retries: made.retries,
      firstName: made.firstName,
      starter: made.starter,
      cannot: made.built ? made.cannot : null,
      stoppedAt: made.built ? null : made.stoppedAt,
    })
    say(`${made.built ? 'built' : `not built (${made.why})`} in ${took(built - began)}`)
    const ours = voidedMake(made)
    if (ours !== null) return voided(ours)

    const reading = deps.now()
    const spend = await readSpent(stop.race)
    const unnamed = spend.unnamed ? `, ${spend.unnamed} rows with no group` : ''
    say(`spend $${spend.usd.toFixed(2)}, read in ${took(deps.now() - reading)}${unnamed}`)
    if (spend.fellBack) return voided(`a fallback answered: ${spend.by}`)
    if (deps.traceFellBack(made.conversationId))
      return voided('a fallback answered, by our own trace')
    if (!made.built) {
      result.outcome = 'not-built'
      result.why = made.why
      return
    }

    try {
      const files = await stop.race(() => deps.keepCode(name, made.projectId))
      asking.storiesFile = storiesFile(files)
    } catch (error) {
      if (error instanceof Interrupted) throw error
      say(`its code was not kept: ${reason(error)}`)
    }
    const checking = deps.now()
    const app = {
      request,
      judge,
      address: made.address,
      projectId: made.projectId,
      name,
    }
    try {
      await checkApp(deps, app, async (context, { checks, leftOut, setUps }) => {
        result.checks = checks
        if (leftOut.length) result.leftOut = leftOut
        if (setUps.length) result.setUps = setUps
        const passed = checks.filter((check) => check.result === 'pass').length
        say(
          `checked, ${passed} of ${checks.length} passed, in ${took(deps.now() - checking)}`,
        )
        const looking = deps.now()
        Object.assign(result, await stop.race(() => mainPages(deps, context, judge)))
        say(`main pages looked at in ${took(deps.now() - looking)}`)
        result.outcome = 'checked'
      })
    } finally {
      result.checkSeconds = Math.round((deps.now() - checking) / 1000)
    }
  }

  try {
    await makeAndCheck()
  } catch (error) {
    ended ??= deps.now()
    voided(error instanceof Interrupted ? error.message : reason(error))
  }
  const limit =
    result.why !== null && result.outcome === 'void' && stopsRun(result.why)
      ? limitOf(result.why)
      : null
  result.checkUsd = judge.spent()
  setup.checkerRefusals += judge.refused()
  setup.checkerAnsweredBy = [
    ...new Set([...setup.checkerAnsweredBy, ...judge.answeredBy()]),
  ]
  if (result.outcome === 'void') say(`void (${result.why})`)

  // Only an app there is something to look at, of a run that was let finish.
  if (keep && run === 1 && result.outcome === 'checked' && !stop.stopped()) {
    if (projectId !== null) {
      // With no line, no sweep removes it.
      deps.slugs.forget(result.slug)
      say(`kept ${result.slug}: delete it by hand when done`)
    }
  } else if (projectId !== null) {
    const removing = deps.now()
    try {
      await deps.remove(projectId)
      deps.slugs.forget(result.slug)
      say(`deleted in ${took(deps.now() - removing)}`)
    } catch (error) {
      say(`left ${result.slug} for the next run's sweep: ${reason(error)}`)
    }
  } else if (stop.stopped() && result.slug) {
    say(`left ${result.slug} for the next run's sweep, if its project was made`)
  }

  // A void app spent money too, and one stopped by Ctrl-C. Our server may go on reading an
  // answer that was streaming when the app was removed, and its row can come minutes later: what
  // is read here is then too little, so the report says "at least" of a run stopped by hand.
  if (!result.spendRead) {
    say('reading what it spent, which takes about 40 s')
    try {
      const { usd } = await readSpent((work) => work())
      say(`spend $${usd.toFixed(2)}`)
    } catch (error) {
      say(`its spend could not be read: ${reason(error)}`)
    }
  }
  return { result, limit }
}

export async function runBench(
  o: {
    runId: string
    requests: Request['id'][]
    runs: number
    keep: boolean
    maxUsd: number
    uncalibrated?: boolean
  },
  deps: Deps,
): Promise<{ run: RunFile; code: number }> {
  const startedAt = new Date(deps.now()).toISOString()
  const { calibrated, on } = await deps.stop.race(() => deps.calibration(o.requests))
  if (calibrated === 'met') deps.log(`the checker met the bar for these checks on ${on}`)
  else {
    const why = `the checker ${calibrated === 'not met' ? 'has not met the bar' : 'has never been tried'} for these checks`
    const calibrate = `node packages/bench/src/run.ts calibrate --requests ${o.requests.join(',')}`
    if (!o.uncalibrated)
      throw new Error(
        `${why}: calibrate it (${calibrate}), or pass --uncalibrated to run all the same`,
      )
    deps.log(`${why}: going on, as --uncalibrated says`)
  }
  const planned = o.requests.length * o.runs
  const keeps = o.keep ? o.requests.length : 0
  const setup = {
    ...(await deps.stop.race(() => deps.preflight(planned, keeps))),
    calibrated,
  }
  for (const line of await deps.stop.race(() => deps.sweep())) deps.log(line)
  const run: RunFile = { runId: o.runId, startedAt, planned, setup, apps: [] }
  const finish = (ended: NonNullable<RunFile['ended']>, code: number) => {
    run.ended = ended
    deps.write(run)
    return { run, code }
  }
  /** Why one more app may not be made: the dearest so far is what the next is taken to cost. */
  function tooDear(): string | null {
    const { usd, unread } = spent(run.apps)
    const dearest = Math.max(0, ...run.apps.map((app) => app.makeUsd + app.checkUsd))
    const sofar = usd + unread * dearest
    if (sofar < o.maxUsd && sofar + dearest <= o.maxUsd) return null
    return `it has spent $${sofar.toFixed(2)}, the next app may cost $${dearest.toFixed(2)}, and it may spend --max-usd ${o.maxUsd}`
  }
  // Every request once, then every request again: a run stopped early still covers all.
  const slots = Array.from({ length: o.runs }, (_, at) =>
    o.requests.map((id) => ({ id, run: at + 1 })),
  ).flat()
  for (const slot of slots) {
    for (let n = 1; n <= ATTEMPTS && !deps.stop.stopped(); n++) {
      const dear = tooDear()
      if (dear) {
        deps.log(`stopping the run: ${dear}`)
        return finish('max-usd', 1)
      }
      const { result, limit } = await attempt(
        deps,
        { ...slot, attempt: n },
        o.keep,
        setup,
      )
      run.apps.push(result)
      deps.write(run)
      if (limit) {
        deps.log(`stopping the run, which repeating cannot help: ${result.why}`)
        return finish(limit, 1)
      }
      if (result.outcome !== 'void') break
    }
    if (deps.stop.stopped()) return finish('stopped by hand', 130)
  }
  return finish('finished', 0)
}

// ---- calibrating ----

export interface Calibrated {
  calibrated: NonNullable<RunFile['setup']['calibrated']>
  /** The day it was met, or null. */
  on: string | null
}

/** A saved result, with when it was saved: older ones do not say. */
type Saved = CopyResult & { at?: string }

/**
 * The saved calibration judged by `calibrate`'s own rules, deploying nothing: a copy with no
 * result that stands is one not tried.
 */
export async function savedCalibration(
  requests: Request['id'][],
  o: {
    requests: Deps['requests']
    suite: Suite
    stamp(id: Request['id']): string
    earlier: Saved[]
    /** When the file was last written: for results that do not say when. */
    savedAt: string | null
  },
): Promise<Calibrated> {
  const { rows, verdict } = await calibrate<never>({
    suite: o.suite,
    requests,
    request: (id) => o.requests[id](canaries()),
    stamp: o.stamp,
    earlier: o.earlier,
    deploy: async () => {
      throw new Error('not tried')
    },
    check: async () => ({ void: 'not tried' }),
    remove: async () => {},
  })
  const used = rows
    .flatMap((row) => row.runs as Saved[])
    .filter((result) => result.outcome === 'judged')
  if (!verdict.met) return { calibrated: used.length ? 'not met' : 'not tried', on: null }
  const last = used
    .flatMap((result) => result.at ?? [])
    .sort()
    .at(-1)
  const when = last ?? o.savedAt
  return {
    calibrated: 'met',
    on: when ? new Date(when).toLocaleDateString('en-CA') : 'a day it did not keep',
  }
}

const CALIBRATION = join(BENCH, 'results', 'calibration.jsonl')

function savedResults(): Saved[] {
  if (!existsSync(CALIBRATION)) return []
  return readFileSync(CALIBRATION, 'utf8')
    .split('\n')
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as Saved]
      } catch {
        // Empty, or half written when a run was killed: that copy is done again.
        return []
      }
    })
}

/** What a request's calibration depends on, beside the files deployed. */
const stampOf = (id: Request['id']) => `${CHECKER} ${checksSha(undefined, undefined, id)}`

export interface CalibrateDeps extends Pick<
  Deps,
  'context' | 'runSteps' | 'redeploy' | 'stop' | 'gateway' | 'log' | 'requests'
> {
  /** Refuses unless the platform may be used. */
  ready(): Promise<void>
  /** What a request's results depend on, beside the files deployed. */
  stamp(id: Request['id']): string
  sweep(): Promise<string[]>
  suite(): Suite
  /** `recordId` as soon as the project exists, before anything that can fail. */
  deploy(
    slug: string,
    files: Record<string, string>,
    recordId: (slug: string, projectId: string) => void,
  ): Promise<{ projectId: string; address: string }>
  recordId(slug: string, projectId: string): void
  remove(projectId: string): Promise<void>
  forget(slug: string): void
  /** The results saved before. */
  earlier(): CopyResult[]
  save(result: CopyResult): void
}

interface Deployed {
  projectId: string
  address: string
  slug: string
}

export async function runCalibration(
  o: { requests: Request['id'][]; atOnce: number },
  deps: CalibrateDeps,
): Promise<number> {
  const { stop } = deps
  await stop.race(() => deps.ready())
  for (const line of await stop.race(() => deps.sweep())) deps.log(line)

  async function remove({ projectId, slug }: Pick<Deployed, 'projectId' | 'slug'>) {
    await deps.remove(projectId)
    deps.forget(slug)
  }
  try {
    const { rows, verdict } = await calibrate<Deployed>({
      suite: deps.suite(),
      requests: o.requests,
      atOnce: o.atOnce,
      request: (id) => deps.requests[id](canaries()),
      stamp: deps.stamp,
      earlier: deps.earlier(),
      async deploy(files, copy) {
        // Not the break's name: the checker reads the app.
        const slug = `cal-${copy.request}-${randomBytes(3).toString('hex')}`
        let projectId = ''
        try {
          const app = await stop.race(() =>
            deps.deploy(slug, files, (named, id) => {
              projectId = id
              deps.recordId(named, id)
            }),
          )
          return { ...app, slug }
        } catch (error) {
          // The project is made before it is built: a failed deploy leaves one.
          if (projectId)
            await remove({ projectId, slug }).catch((left) =>
              deps.log(`left ${slug} for the next run's sweep: ${reason(left)}`),
            )
          throw error
        }
      },
      check: (target, request, copy) =>
        checkApp(deps, {
          request,
          judge: deps.gateway(),
          address: target.address,
          projectId: target.projectId,
          name: `${copy.request}-${copy.name ?? 'good'}-${copy.run}-${target.slug.slice(-6)}`,
        }),
      remove,
      onResult(result) {
        // What Ctrl-C cut short is no result; what was judged before it is.
        if (!stop.stopped() || result.outcome === 'judged') deps.save(result)
        deps.log(
          `${result.request} ${result.name ?? 'good app'}, run ${result.run}: ${result.outcome} in ${took(result.seconds * 1000)}`,
        )
        if (stop.stopped()) throw new Interrupted('stopped by Ctrl-C')
      },
    })
    deps.log(table(rows))
    return verdict.met ? 0 : 1
  } catch (error) {
    if (error instanceof Interrupted) return 130
    throw error
  }
}

// ---- the report ----

export function writeReport(
  files: string[],
  io: {
    read(file: string): string
    write(file: string, text: string): void
    report: typeof report
  } = {
    read: (file) => readFileSync(file, 'utf8'),
    write: writeFileSync,
    report,
  },
): string {
  const paths = files.map((file) => resolve(file))
  const runs = paths.map((path) => JSON.parse(io.read(path)) as RunFile)
  const dir = dirname(paths[0]!)
  const out = `${paths[0]!.replace(/\.json$/, '')}.html`
  io.write(out, io.report(runs, dir))
  return out
}

// ---- the real things ----

async function realDeps(
  command: Extract<Command, { command: 'run' }>,
  runId: string,
  keys: Keys,
  stop: Stop,
  onSigint: () => void,
): Promise<Deps> {
  const { REQUESTS } = await import('./requests/index.ts')
  const { runSteps } = await import('./scenario.ts')
  const out = join(DATA, runId)
  const results = join(BENCH, 'results')
  // Signed in afresh for each app: a run outlasts a session.
  let owner: Person
  const signedIn = async () =>
    (owner = await again('signing in', () => signIn({ app: EDGE, user: 'colleague' })))
  const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
  return {
    calibration: (requests) =>
      savedCalibration(requests, {
        requests: REQUESTS,
        suite: readSuite(BENCH),
        stamp: stampOf,
        earlier: savedResults(),
        savedAt: existsSync(CALIBRATION)
          ? statSync(CALIBRATION).mtime.toISOString()
          : null,
      }),
    preflight: (apps, keeps) =>
      preflight(command.expectModel, {
        env: keys,
        apps,
        keeps,
        label: command.label,
        owner: signedIn,
      }),
    sweep: async () => sweep(await signedIn()),
    requests: REQUESTS,
    gateway: () => gateway({ model: CHECKER, key: keys.UBC_AI_GATEWAY_API_KEY }),
    make: async (o) => makeApp({ ...o, owner: await signedIn() }),
    async spend(from, to, also, agreed) {
      const rows = await spendRows()
      const all = readSpend(rows, from, to, also)
      if (agreed === undefined) return all
      return { ...all, askingUsd: readSpend(rows, from, agreed, also).usd }
    },
    traceFellBack: (id) => traceFellBack(traceRows(id)),
    context: ({ address, name }) =>
      openContext({
        origin: address,
        out: join(out, name),
        launch: () => launchKeeping(() => launchChrome(), onSigint),
      }),
    runSteps,
    redeploy: (projectId) => redeploy(owner, projectId),
    usable,
    looks,
    async keepCode(name, projectId) {
      const files = await projectFiles(owner, projectId)
      mkdirSync(join(out, 'code'), { recursive: true })
      writeFileSync(join(out, 'code', `${name}.json`), JSON.stringify(files))
      return files
    },
    remove: (projectId) => removeProject(owner, projectId),
    slugs: { record: recordSlug, project: recordProject, forget: forgetSlug },
    write(run) {
      mkdirSync(results, { recursive: true })
      const file = join(results, `${run.runId}.json`)
      writeFileSync(`${file}.new`, `${JSON.stringify(run, null, 2)}\n`)
      renameSync(`${file}.new`, file)
    },
    log: (line) => console.log(line),
    note(name, line) {
      mkdirSync(out, { recursive: true })
      appendFileSync(join(out, `${name}.log`), `${safe(line)}\n`)
    },
    now: Date.now,
    sleep,
    stop,
  }
}

async function realCalibration(
  keys: Keys,
  stop: Stop,
  onSigint: () => void,
  /** Where the pictures go. */
  out = 'calibration',
): Promise<CalibrateDeps & Deps> {
  // All but making an app is as a run has it.
  const run = await realDeps(
    {
      command: 'run',
      label: '',
      expectModel: '',
      requests: [],
      runs: 1,
      keep: false,
      maxUsd: MAX_USD,
      uncalibrated: false,
    },
    out,
    keys,
    stop,
    onSigint,
  )
  // Signed in afresh each time: a check outlasts a session, and copies may run together.
  const signedIn = () =>
    again('signing in', () => signIn({ app: EDGE, user: 'colleague' }))
  return {
    ...run,
    async ready() {
      await platformUp()
      networksFree()
    },
    stamp: stampOf,
    suite: () => readSuite(BENCH),
    deploy: async (slug, files, recordId) =>
      deployFiles(await signedIn(), slug, files, { recordId }),
    recordId: recordProject,
    redeploy: async (projectId) => redeploy(await signedIn(), projectId),
    remove: async (projectId) => removeProject(await signedIn(), projectId),
    forget: forgetSlug,
    earlier: savedResults,
    save(result) {
      mkdirSync(dirname(CALIBRATION), { recursive: true })
      const saved: Saved = { ...result, at: new Date().toISOString() }
      appendFileSync(CALIBRATION, `${safe(JSON.stringify(saved))}\n`)
    },
  }
}

async function main(argv: string[]): Promise<number> {
  const command = parseArgs(argv)
  if (command.command === 'report') {
    console.log(writeReport(command.files))
    return 0
  }
  const keys = takeKeys(process.env)
  const stop = createStop()
  const onSigint = () =>
    interrupt(
      stop,
      (line) => console.log(line),
      (code) => process.exit(code),
      () => recordedSlugs(),
    )
  process.on('SIGINT', onSigint)
  if (command.command === 'calibrate') {
    try {
      const deps = await realCalibration(keys, stop, onSigint)
      return await runCalibration(command, deps)
    } catch (error) {
      if (error instanceof Interrupted) return 130
      throw error
    }
  }
  // Sorts by time, and is a file's name.
  const runId = new Date().toISOString().replace(/[:.]/g, '-')
  if (command.command === 'recheck') {
    const { runRecheck } = await import('./recheck.ts')
    const run = await realCalibration(keys, stop, onSigint, runId)
    const runs = command.files.map(
      (file) => JSON.parse(readFileSync(file, 'utf8')) as RunFile,
    )
    try {
      const { code } = await runRecheck(
        { ...command, runId, runs },
        {
          ...run,
          async ready() {
            await run.ready()
            return { harness: commitOf(), checker: CHECKER, checksSha: checksSha() }
          },
          code(id, name) {
            const file = join(DATA, id, 'code', `${name}.json`)
            return existsSync(file)
              ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>)
              : null
          },
        },
      )
      console.log(`results: ${join(BENCH, 'results', `${runId}.json`)}`)
      return code
    } catch (error) {
      if (error instanceof Interrupted) return 130
      throw error
    }
  }
  try {
    const deps = await realDeps(command, runId, keys, stop, onSigint)
    const { code } = await runBench({ ...command, runId }, deps)
    console.log(`results: ${join(BENCH, 'results', `${runId}.json`)}`)
    return code
  } catch (error) {
    if (error instanceof Interrupted) return 130
    throw error
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main(process.argv.slice(2)).then(
    // Ended here: work given up on at Ctrl-C would hold the process open.
    (code) => process.exit(code),
    (error) => {
      console.error(reason(error))
      process.exit(1)
    },
  )
