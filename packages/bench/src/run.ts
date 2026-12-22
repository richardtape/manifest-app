/**
 * THE COMMAND: makes each request's app, uses it, and records what happened.
 *
 *   node packages/bench/src/run.ts --label <name> --expect-model gpt-6.2-sol
 *        [--requests reflections,booking] [--runs 3] [--keep]
 *   node packages/bench/src/run.ts report <results/*.json…>
 *
 * A run wants UBC_AI_GATEWAY_API_KEY, LITELLM_MASTER_KEY and NODE_EXTRA_CA_CERTS. The flow
 * (`runBench`) is handed all it touches; `main` hands it the real things.
 */
import { randomBytes } from 'node:crypto'
import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs as parse } from 'node:util'
import { makeApp, removeProject, type Made } from '../../../scripts/walk/making.ts'
import { launchChrome, signIn, type Person } from '../../../scripts/walk/index.ts'
import { openContext, type BenchContext } from './context.ts'
import { CheckerDown, gateway, type Gateway } from './gateway.ts'
import { PEOPLE } from './people.ts'
import { persona } from './persona.ts'
import {
  CHECKER,
  forgetSlug,
  preflight,
  readSpend,
  recordProject,
  recordSlug,
  redeploy,
  safe,
  spendRows,
  sweep,
  traceFellBack,
  traceRows,
  type Spend,
} from './platform.ts'
import { report } from './report.ts'
import type { runSteps } from './scenario.ts'
import { voidedMake } from './score.ts'
import type { AppResult, MakeRequest, Request, RunFile } from './types.ts'
import { looks, usable } from './usable.ts'

const IDS: Request['id'][] = ['reflections', 'booking', 'peer-feedback', 'quiz']
const EDGE = 'https://app.manifest.internal'
const BENCH = dirname(dirname(fileURLToPath(import.meta.url)))
const DATA = join(BENCH, '../../.data/bench')
const LIMIT = 'INTAKE_DAILY_LIMIT_REACHED'
/** A void app is made again twice. */
const ATTEMPTS = 3
/** Rows of the build's own calls may start this long after it ends. */
const AFTER_BUILD_MS = 20_000
/** A page that does not answer is waited for no longer than this to be measured. */
const MEASURE_MS = 60_000

// ---- the command line ----

const RUN_FORM =
  'node packages/bench/src/run.ts --label <name> --expect-model <model> [--requests a,b] [--runs 3] [--keep]'
const REPORT_FORM = 'node packages/bench/src/run.ts report <results/*.json…>'

export type Command =
  | {
      command: 'run'
      label: string
      expectModel: string
      requests: Request['id'][]
      runs: number
      keep: boolean
    }
  | { command: 'report'; files: string[] }
  | { command: 'calibrate' }

export function parseArgs(argv: string[]): Command {
  if (argv[0] === 'report') {
    if (argv.length < 2) throw new Error(`name the results files: ${REPORT_FORM}`)
    return { command: 'report', files: argv.slice(1) }
  }
  if (argv[0] === 'calibrate') return { command: 'calibrate' }
  const wrong = (why: string) => new Error(`${why}: ${RUN_FORM}`)
  let values
  try {
    values = parse({
      args: argv,
      options: {
        label: { type: 'string' },
        'expect-model': { type: 'string' },
        requests: { type: 'string' },
        runs: { type: 'string' },
        keep: { type: 'boolean' },
      },
    }).values
  } catch (error) {
    throw wrong((error as Error).message)
  }
  const { label, 'expect-model': expectModel, keep = false } = values
  if (!label) throw wrong('give --label')
  if (!expectModel) throw wrong('give --expect-model')
  const requests = (values.requests?.split(',') ?? IDS) as Request['id'][]
  const unknown = requests.filter((id) => !IDS.includes(id))
  if (unknown.length)
    throw wrong(`no request "${unknown.join(', ')}" (there are ${IDS.join(', ')})`)
  const runs = Number(values.runs ?? 3)
  if (!Number.isInteger(runs) || runs < 1) throw wrong('--runs is a whole number above 0')
  return { command: 'run', label, expectModel, requests, runs, keep }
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
  /** The slug of the app under way. */
  underWay: string | null
}

export function createStop(): Stop {
  let stopped = false
  let give: (error: Error) => void
  const gone = new Promise<never>((_, reject) => (give = reject))
  gone.catch(() => {})
  return {
    underWay: null,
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
): void {
  if (!stop.stopped()) {
    log('stopping: the app under way is removed first (Ctrl-C again to end at once)')
    return stop.signal()
  }
  log(
    stop.underWay
      ? `ended at once: ${stop.underWay} is left for the next run's sweep`
      : 'ended at once: no app is left behind',
  )
  exit(130)
}

// ---- the flow ----

export interface Deps {
  preflight(apps: number): Promise<RunFile['setup']>
  sweep(): Promise<string[]>
  requests: Record<Request['id'], MakeRequest>
  /** A new one for each app, so that what it spent is that app's. */
  gateway(): Gateway
  make(o: {
    words: string
    answer: Parameters<typeof makeApp>[0]['answer']
    log(line: string): void
    onSlug(slug: string): void
    onProject(projectId: string): void
  }): Promise<Made>
  spend(from: Date, to: Date): Promise<Spend>
  traceFellBack(conversationId: string): boolean
  /** `name` is the app's own folder for pictures. */
  context(o: { address: string; name: string }): BenchContext
  runSteps: typeof runSteps
  redeploy(projectId: string): Promise<void>
  usable: typeof usable
  looks: typeof looks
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

const took = (ms: number) => {
  const s = Math.round(ms / 1000)
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`
}

const reason = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  return safe(error instanceof CheckerDown ? `the checker: ${message}` : message).slice(
    0,
    500,
  )
}

function canaries(): (name: string) => string {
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
async function mainPages(
  deps: Deps,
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

interface Slot {
  id: Request['id']
  run: number
  attempt: number
}

/** One making of one app, used and removed. `limit` says the whole run is to stop. */
async function attempt(
  deps: Deps,
  { id, run, attempt }: Slot,
  keep: boolean,
  setup: RunFile['setup'],
): Promise<{ result: AppResult; limit: boolean }> {
  const { stop } = deps
  const name = `${id}-${run}-${attempt}`
  const say = (line: string) => deps.log(`${id} run ${run}: ${line}`)
  const request = deps.requests[id](canaries())
  const judge = deps.gateway()
  const person = persona({
    gateway: judge,
    words: request.words,
    facts: request.facts,
    who: `${PEOPLE.owner.name}, an instructor at UBC`,
  })
  const result: AppResult = {
    request: id,
    run,
    slug: '',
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
    checkSeconds: 0,
    checkUsd: 0,
  }
  let projectId: string | null = null
  const voided = (why: string) => {
    result.outcome = 'void'
    result.why = why
  }
  const began = deps.now()

  async function makeAndCheck() {
    const made = await stop.race(() =>
      deps.make({
        words: request.words,
        answer: person.answer,
        log: (line) => deps.note(name, line),
        onSlug(slug) {
          // A throw here makes no project: nothing is begun after Ctrl-C.
          if (stop.stopped()) throw new Interrupted('stopped by Ctrl-C')
          result.slug = stop.underWay = slug
          deps.slugs.record(slug)
        },
        onProject(made) {
          if (!made) throw new Error('createProject answered without an id')
          projectId = made
          deps.slugs.project(result.slug, made)
        },
      }),
    )
    const built = deps.now()
    result.makeSeconds = Math.round((built - began) / 1000)
    projectId = made.projectId ?? projectId
    result.slug = made.slug ?? result.slug
    Object.assign(result, {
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
    const until = built + AFTER_BUILD_MS
    await stop.race(() => deps.sleep(Math.max(0, until - deps.now())))
    const spend = await stop.race(() => deps.spend(new Date(began), new Date(until)))
    result.makeUsd = spend.usd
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

    const checking = deps.now()
    const context = deps.context({ address: made.address, name })
    try {
      result.checks = await stop.race(() =>
        deps.runSteps({
          request,
          context,
          gateway: judge,
          redeploy: () => deps.redeploy(made.projectId),
        }),
      )
      const passed = result.checks.filter((check) => check.result === 'pass').length
      say(
        `checked, ${passed} of ${result.checks.length} passed, in ${took(deps.now() - checking)}`,
      )
      const looking = deps.now()
      Object.assign(result, await stop.race(() => mainPages(deps, context, judge)))
      say(`main pages looked at in ${took(deps.now() - looking)}`)
      result.outcome = 'checked'
    } finally {
      result.checkSeconds = Math.round((deps.now() - checking) / 1000)
      await context.close()
    }
  }

  let limit = false
  try {
    await makeAndCheck()
  } catch (error) {
    voided(error instanceof Interrupted ? error.message : reason(error))
  }
  limit = result.why?.includes(LIMIT) ?? false
  result.checkUsd = judge.spent()
  setup.checkerRefusals += judge.refused()
  setup.checkerAnsweredBy = [
    ...new Set([...setup.checkerAnsweredBy, ...judge.answeredBy()]),
  ]
  if (result.outcome === 'void') say(`void (${result.why})`)

  if (keep) {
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
  stop.underWay = null
  return { result, limit }
}

export async function runBench(
  o: { runId: string; requests: Request['id'][]; runs: number; keep: boolean },
  deps: Deps,
): Promise<{ run: RunFile; code: number }> {
  const startedAt = new Date(deps.now()).toISOString()
  const setup = await deps.stop.race(() => deps.preflight(o.requests.length * o.runs))
  for (const line of await deps.stop.race(() => deps.sweep())) deps.log(line)
  const run: RunFile = { runId: o.runId, startedAt, setup, apps: [] }
  // Every request once, then every request again: a run stopped early still covers all.
  const slots = Array.from({ length: o.runs }, (_, at) =>
    o.requests.map((id) => ({ id, run: at + 1 })),
  ).flat()
  for (const slot of slots) {
    for (let n = 1; n <= ATTEMPTS && !deps.stop.stopped(); n++) {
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
        return { run, code: 1 }
      }
      if (result.outcome !== 'void') break
    }
    if (deps.stop.stopped()) return { run, code: 130 }
  }
  return { run, code: 0 }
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
  const signedIn = async () => (owner = await signIn({ app: EDGE, user: 'colleague' }))
  const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
  return {
    preflight: (apps) =>
      preflight(command.expectModel, {
        env: keys,
        apps,
        label: command.label,
        owner: signedIn,
      }),
    sweep: async () => sweep(await signedIn()),
    requests: REQUESTS,
    gateway: () => gateway({ model: CHECKER, key: keys.UBC_AI_GATEWAY_API_KEY }),
    make: async (o) => makeApp({ ...o, owner: await signedIn() }),
    spend: async (from, to) => readSpend(await spendRows(), from, to),
    traceFellBack: (id) => traceFellBack(traceRows(id)),
    context: ({ address, name }) =>
      openContext({
        origin: address,
        out: join(out, name),
        async launch() {
          const chrome = await launchChrome()
          // The walk library ends the process on Ctrl-C; a run has an app to remove first.
          process.removeAllListeners('SIGINT').on('SIGINT', onSigint)
          return chrome
        },
      }),
    runSteps,
    redeploy: (projectId) => redeploy(owner, projectId),
    usable,
    looks,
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

/** Task 7 writes it: the golden apps and their broken copies, through `deployFiles`. */
function calibrate(): number {
  console.error('calibrate is not built yet')
  return 1
}

async function main(argv: string[]): Promise<number> {
  const command = parseArgs(argv)
  if (command.command === 'calibrate') return calibrate()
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
    )
  process.on('SIGINT', onSigint)
  // Sorts by time, and is a file's name.
  const runId = new Date().toISOString().replace(/[:.]/g, '-')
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
