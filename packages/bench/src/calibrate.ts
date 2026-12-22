/**
 * CAN THE CHECKER BE TRUSTED? It must pass a hand-checked good app for each request, and
 * catch every deliberately broken copy, on every run. What deploys, checks and removes is
 * passed in. Nothing happens on import.
 */
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { DeployFailed } from './redeploy.ts'
import { NOT_REACHED, withoutProof } from './scenario.ts'
import { median, neverJudged } from './score.ts'
import type { CheckResult, LeftOut, Request, SetUp } from './types.ts'

type Id = Request['id']
type Files = Record<string, string>
const IDS: Id[] = ['reflections', 'booking', 'peer-feedback', 'quiz']
/** The runs of each row, and the fewest the bar can be met on. */
const TIMES = 3
/** A void is repeated at most twice. */
const ATTEMPTS = 3
/** Each copy is a running app with its own network, and UBC's gateway turns away a crowd. */
const MOST_AT_ONCE = 4

// ---- breaking a good app ----

const breakShape = z
  .object({
    says: z.string().min(1),
    mustFail: z.array(z.string().min(1)).min(1),
    edits: z
      .array(
        z
          .object({ path: z.string().min(1), find: z.string(), replace: z.string() })
          .strict(),
      )
      .min(1),
  })
  .strict()
export type Break = z.infer<typeof breakShape>

/** A copy of `files` with the break's edits made, each to the one place its `find` is. */
export function applyBreak(files: Files, { edits }: Break): Files {
  const copy = { ...files }
  for (const { path, find, replace } of edits) {
    if (find === '') throw new Error(`${path}: an edit's \`find\` is empty`)
    if (find === replace) throw new Error(`${path}: an edit changes nothing`)
    const text = Object.hasOwn(copy, path) ? copy[path]! : ''
    let met = 0
    for (let at = text.indexOf(find); at >= 0; at = text.indexOf(find, at + 1)) met++
    if (met !== 1)
      throw new Error(
        `${path}: \`find\` must be met exactly once, and was met ${met} times`,
      )
    const at = text.indexOf(find)
    copy[path] = text.slice(0, at) + replace + text.slice(at + find.length)
  }
  if (Object.keys(copy).every((path) => copy[path] === files[path]))
    throw new Error(
      `the edits to ${[...new Set(edits.map((edit) => edit.path))].join(', ')} leave the app as it was`,
    )
  return copy
}

// ---- golden/ and broken/ ----

export interface Suite {
  golden: Partial<Record<Id, Files>>
  broken: { request: Id; name: string; break: Break }[]
}

const entries = (dir: string) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.name !== '.DS_Store')
        .sort((a, b) => (a.name < b.name ? -1 : 1))
    : []

/** One directory for each request under `dir`. A misspelt one would be passed over. */
function requestsIn(dir: string): Id[] {
  return entries(dir).map((entry) => {
    if (!entry.isDirectory() || !IDS.includes(entry.name as Id))
      throw new Error(`${join(dir, entry.name)}: not a directory named for a request`)
    return entry.name as Id
  })
}

function treeOf(dir: string, under = ''): [string, string][] {
  return entries(join(dir, under)).flatMap((entry): [string, string][] => {
    const path = under ? `${under}/${entry.name}` : entry.name
    if (entry.name === 'node_modules') return []
    if (entry.isDirectory()) return treeOf(dir, path)
    const bytes = readFileSync(join(dir, path))
    const text = bytes.toString('utf8')
    // A deploy takes text: bytes that are not would arrive changed.
    if (!entry.isFile() || !Buffer.from(text, 'utf8').equals(bytes))
      throw new Error(`${join(dir, path)}: not text, and only text can be deployed`)
    return [[path, text]]
  })
}

function breakIn(path: string): Break {
  try {
    return breakShape.parse(JSON.parse(readFileSync(path, 'utf8')))
  } catch (error) {
    throw new Error(`${path}: ${(error as Error).message}`)
  }
}

/** `dir` holds `golden/<request>/**` and `broken/<request>/*.json`. */
export function readSuite(dir: string): Suite {
  const golden: Suite['golden'] = {}
  for (const request of requestsIn(join(dir, 'golden')))
    golden[request] = Object.fromEntries(treeOf(join(dir, 'golden', request)))
  const broken = requestsIn(join(dir, 'broken')).flatMap((request) =>
    entries(join(dir, 'broken', request)).map((entry) => {
      const path = join(dir, 'broken', request, entry.name)
      if (!entry.name.endsWith('.json'))
        throw new Error(`${path}: a break is a .json file`)
      return { request, name: entry.name.slice(0, -5), break: breakIn(path) }
    }),
  )
  return { golden, broken }
}

/** The must checks that no break names: nothing has shown that they can catch anything. */
export function neverTried({ broken }: Suite, request: (id: Id) => Request): string[] {
  return IDS.flatMap((id) => {
    const tried = broken
      .filter((one) => one.request === id)
      .flatMap((one) => one.break.mustFail)
    return request(id).steps.flatMap((step) =>
      'says' in step && step.must && !tried.includes(step.id) ? [`${id} ${step.id}`] : [],
    )
  })
}

// ---- calibrating ----

/** One thing to deploy and check. `name` is the break's, or null for the good app. */
export interface Copy {
  request: Id
  name: string | null
  run: number
}

export interface CopyResult extends Copy {
  outcome: 'judged' | 'not-deployed' | 'not-settled'
  /** Why it was not deployed, or not settled; null when judged. */
  why: string | null
  checks: CheckResult[]
  /** The checks that did not apply to this app, which is not the same as absent. */
  leftOut: LeftOut[]
  /** What each set-up came to; a result saved before they were kept has none. */
  setUps?: SetUp[]
  /** The reason of each attempt that was void. */
  voids: string[]
  /** Removals that failed: something may still be up. */
  leftBehind: string[]
  seconds: number
  /** Of the files deployed and `stamp`: an earlier result stands only while this is the same. */
  sha: string
}

export interface Calibrating<Target> {
  suite: Suite
  /** Those to calibrate: all four unless said. Each needs a golden app. */
  requests?: Id[]
  /** The request, built fresh: once for every attempt. */
  request(id: Id): Request
  /** What else a request's results depend on: the checker's model and its checks. */
  stamp(id: Id): string
  /**
   * Leaves nothing up when it throws. `DeployFailed` says the platform found that the build or
   * the start failed; anything else is ours, and a void.
   */
  deploy(files: Files, copy: Copy): Promise<Target>
  /** A void, or a throw, is ours and says nothing about the app. */
  check(
    target: Target,
    request: Request,
    copy: Copy,
  ): Promise<
    { checks: CheckResult[]; leftOut: LeftOut[]; setUps?: SetUp[] } | { void: string }
  >
  remove(target: Target): Promise<void>
  /** After each copy, to save it. Not called for what `earlier` settled. */
  onResult?(result: CopyResult): void | Promise<void>
  earlier?: CopyResult[]
  times?: number
  atOnce?: number
  now?: () => number
}

/** One line of the table: a good app, or one break, and what its runs came to. */
export interface Row {
  request: Id
  name: string | null
  says: string
  mustFail: string[]
  /** The request's must checks. */
  musts: string[]
  /** Those any of the request's breaks names: a good run is not excused one of them. */
  named: string[]
  times: number
  /** A good app that is not there. */
  missing: boolean
  /** A good app with no break: nothing shows that its checks can catch anything. */
  unbroken: boolean
  runs: CopyResult[]
}

export interface Miss extends Copy {
  problems: string[]
}
export interface Judged {
  met: boolean
  misses: Miss[]
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

export const shaOf = (stamp: string, files: Files) =>
  createHash('sha256')
    .update(
      JSON.stringify([stamp, Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))]),
    )
    .digest('hex')

/** What is wrong with one run: nothing means it came out as it should. */
function problemsOf(row: Row, result: CopyResult): string[] {
  const broken = row.name !== null
  if (result.outcome === 'not-settled') return [`not settled: ${result.why}`]
  if (result.outcome === 'not-deployed')
    return [
      broken
        ? `an error in the break: it could not be deployed or never started: ${result.why}`
        : `the good app could not be deployed: ${result.why}`,
    ]
  const found = new Map(result.checks.map((check) => [check.id, check]))
  const problems = (broken ? row.mustFail : row.musts).flatMap((id) => {
    const check = found.get(id)
    if (!check) {
      const left = result.leftOut.find((one) => one.id === id)
      if (!left) return [`${id}: no result`]
      // In a broken app it is what was to catch the break.
      if (broken)
        return [`${id} was left out, so it was never put to the test: ${left.why}`]
      // A good app is excused it, unless some break is to be caught by it.
      return row.named.includes(id)
        ? [
            `${id} was left out, and a break names it, so it was never seen to pass: ${left.why}`,
          ]
        : []
    }
    const said = `${id} ${check.result}: ${check.evidence}`
    if (!broken) return check.result === 'pass' ? [] : [said]
    if (check.result !== 'fail') return [said]
    return neverJudged(check)
      ? [`${id} was never judged, so it caught nothing: ${check.evidence}`]
      : []
  })
  const stillWorks = row.musts.some(
    (id) => !row.mustFail.includes(id) && found.get(id)?.result === 'pass',
  )
  if (!broken && !stillWorks)
    problems.push('no must check passed, so nothing was seen to work')
  if (broken && !stillWorks)
    problems.push(
      'no other must check passed, so this copy may be broken altogether: an error in the break, not a catch',
    )
  return problems
}

const rightRuns = (row: Row) =>
  row.runs.filter((result) => problemsOf(row, result).length === 0).length

const enough = (row: Row) =>
  !row.missing && !row.unbroken && row.times >= TIMES && rightRuns(row) === row.times

function judged(rows: Row[]): Judged {
  const misses = rows.flatMap((row) =>
    row.runs.flatMap((result) => {
      const problems = problemsOf(row, result)
      const { request, name, run } = result
      return problems.length ? [{ request, name, run, problems }] : []
    }),
  )
  return { met: rows.length > 0 && rows.every(enough), misses }
}

/** The rows, with no runs yet. Everything that can be wrong with the suite is thrown here. */
function planned<Target>(o: Calibrating<Target>, times: number) {
  const { suite, requests = IDS } = o
  return requests.flatMap((request) => {
    const golden = suite.golden[request]
    const breaks = suite.broken.filter((one) => one.request === request)
    const steps = o
      .request(request)
      .steps.flatMap((step) => ('says' in step ? [step] : []))
    const ids = steps.map((step) => step.id)
    const twice = ids.find((id, at) => ids.indexOf(id) !== at)
    if (twice !== undefined) throw new Error(`${request}: two checks are named ${twice}`)
    const musts = steps.filter((step) => step.must).map((step) => step.id)
    const named = [...new Set(breaks.flatMap((one) => one.break.mustFail))]
    const row = {
      request,
      musts,
      named,
      times,
      unbroken: false,
      runs: [] as CopyResult[],
    }
    const good = {
      row: {
        ...row,
        name: null,
        says: '',
        mustFail: [],
        missing: !golden,
        unbroken: breaks.length === 0,
      },
      files: golden,
    }
    return [
      good,
      ...breaks.map(({ name, break: one }) => {
        const where = `${request}/${name}`
        if (!golden) throw new Error(`${where}: ${request} has no golden app to break`)
        // Only a must check is known, from the good app's runs, to pass when nothing is broken.
        const unknown = one.mustFail.filter((id) => !musts.includes(id))
        if (unknown.length)
          throw new Error(
            `${where}: ${request} has no must check ${unknown.join(', ')}. Its must checks are ${musts.join(', ')}`,
          )
        let files: Files
        try {
          files = applyBreak(golden, one)
        } catch (error) {
          throw new Error(`${where}: ${messageOf(error)}`)
        }
        const { says, mustFail } = one
        const own = { ...row, runs: [] as CopyResult[] }
        return { row: { ...own, name, says, mustFail, missing: false }, files }
      }),
    ]
  })
}

/** One copy: deployed, checked and removed, and again while the check is void. */
async function once<Target>(
  o: Calibrating<Target>,
  copy: Copy,
  files: Files,
  sha: string,
): Promise<CopyResult> {
  const { now = Date.now } = o
  const began = now()
  const voids: string[] = []
  const leftBehind: string[] = []
  const done = (
    outcome: CopyResult['outcome'],
    why: string | null,
    checks: CheckResult[] = [],
    leftOut: LeftOut[] = [],
  ): CopyResult => {
    const seconds = (now() - began) / 1000
    return { ...copy, outcome, why, checks, leftOut, voids, leftBehind, seconds, sha }
  }
  while (voids.length < ATTEMPTS) {
    const request = o.request(copy.request)
    let target: Target
    try {
      target = await o.deploy({ ...files }, copy)
    } catch (error) {
      if (error instanceof DeployFailed) return done('not-deployed', error.message)
      voids.push(messageOf(error))
      continue
    }
    let came: Awaited<ReturnType<Calibrating<Target>['check']>>
    try {
      came = await o.check(target, request, copy)
    } catch (error) {
      came = { void: messageOf(error) }
    } finally {
      try {
        await o.remove(target)
      } catch (error) {
        leftBehind.push(messageOf(error))
      }
    }
    if (!('void' in came)) {
      const { checks, leftOut, setUps = [] } = came
      return { ...done('judged', null, checks, leftOut), setUps }
    }
    voids.push(came.void)
  }
  return done('not-settled', voids.at(-1)!)
}

/**
 * Every good app and every broken copy, `times` times each: one of everything first, so that
 * a weak check shows early.
 */
export async function calibrate<Target>(
  o: Calibrating<Target>,
): Promise<{ rows: Row[]; verdict: Judged }> {
  const { times = TIMES, atOnce = 1, earlier = [] } = o
  if (!Number.isInteger(atOnce) || atOnce < 1 || atOnce > MOST_AT_ONCE)
    throw new RangeError(`atOnce is a whole number from 1 to ${MOST_AT_ONCE}`)
  if (!Number.isInteger(times) || times < 1)
    throw new RangeError('times is a whole number, 1 or more')
  const plan = planned(o, times)
  const runs = Array.from({ length: times }, (_, at) => at + 1)
  const queue = runs.flatMap((run) =>
    plan.flatMap(({ row, files }) => {
      if (!files) return []
      const { request, name } = row
      return [
        { row, files, copy: { request, name, run }, sha: shaOf(o.stamp(request), files) },
      ]
    }),
  )
  let next = 0
  let stopped = false
  const worker = async () => {
    while (!stopped && next < queue.length) {
      const { row, files, copy, sha } = queue[next++]!
      // A miss stands: doing it again until it passes would be no bar at all.
      const kept = earlier.filter(
        (one) =>
          one.outcome === 'judged' &&
          one.sha === sha &&
          one.request === copy.request &&
          one.name === copy.name &&
          one.run === copy.run,
      )
      let result = kept.find((one) => problemsOf(row, one).length > 0) ?? kept[0]
      try {
        if (!result) {
          result = await once(o, copy, files, sha)
          await o.onResult?.(result)
        }
      } catch (error) {
        stopped = true
        throw error
      }
      row.runs.push(result)
    }
  }
  // Settled, so that nothing is left running, and every copy removed, before an error is told.
  const ended = await Promise.allSettled(Array.from({ length: atOnce }, worker))
  const failed = ended.find((one) => one.status === 'rejected')
  if (failed) throw failed.reason
  const rows = plan.map(({ row }) => row)
  for (const row of rows) row.runs.sort((a, b) => a.run - b.run)
  return { rows, verdict: judged(rows) }
}

// ---- the table ----

const duration = (seconds: number) => {
  const whole = Math.round(seconds)
  const h = Math.floor(whole / 3600)
  const min = Math.floor((whole % 3600) / 60)
  return `${h ? `${h} h ` : ''}${h || min ? `${min} min ` : ''}${whole % 60} s`
}

const nameOf = ({ request, name }: { request: Id; name: string | null }) =>
  `${request} ${name ?? 'good app'}`

/** A run that stopped early fails every check after with one long reason: said once. */
function told(problems: string[]): string[] {
  const stopped = new Map<string, number>()
  const rest = problems.filter((problem) => {
    const at = problem.indexOf(NOT_REACHED)
    if (at < 0) return true
    const why = problem.slice(at + NOT_REACHED.length).trim()
    stopped.set(why, (stopped.get(why) ?? 0) + 1)
    return false
  })
  return [
    ...[...stopped].map(([why, n]) => {
      const [, step, how] = /^(\S+) \((.*)\)$/s.exec(why) ?? []
      const at = step ? `stopped at ${step}: ${how}` : `stopped: ${why}`
      return `${at}; ${n} ${n === 1 ? 'check' : 'checks'} not reached`
    }),
    ...rest,
  ]
}

/** Plain text for a terminal. */
export function table(rows: Row[]): string {
  const wide = (words: string[]) => Math.max(0, ...words.map((word) => word.length))
  const cells = rows.map((row) => ({
    row,
    request: row.request,
    name: row.name ?? 'good app',
    must: row.name === null ? 'every must check passes' : row.mustFail.join(', '),
  }))
  const first = wide(cells.map((cell) => cell.request))
  const second = wide(cells.map((cell) => cell.name))
  const third = wide(cells.map((cell) => cell.must))
  const lines = cells.map(({ row, request, name, must }) => {
    const came = [
      row.missing ? 'there is none' : `${rightRuns(row)} of ${row.times}`,
      ...(row.unbroken ? ['there is no break for it'] : []),
      ...(row.name === null && !row.musts.length ? ['it has no must check'] : []),
    ].join('; ')
    const also = [
      ...new Set(
        (row.name === null ? [] : row.runs).flatMap((result) =>
          result.checks
            .filter((one) => one.result === 'fail' && !row.mustFail.includes(one.id))
            .map((one) => one.id),
        ),
      ),
    ]
    const excused = new Map(
      (row.name === null ? row.runs : []).flatMap((result) =>
        result.leftOut.map((one) => [one.id, one.why]),
      ),
    )
    const beside = [
      ...(also.length ? [`also failed: ${also.join(', ')}`] : []),
      ...[...excused].map(([id, why]) => `left out: ${id} (${why})`),
    ]
      .map((note) => `  (${note})`)
      .join('')
    return `${request.padEnd(first)}  ${name.padEnd(second)}  ${must.padEnd(third)}  ${came}${beside}`
  })

  const { met, misses } = judged(rows)
  if (misses.length) {
    lines.push('', 'Misses:')
    for (const miss of misses) {
      const problems = told(miss.problems)
      const { setUps = [] } = rows
        .flatMap((row) => row.runs)
        .find((one) => nameOf(one) === nameOf(miss) && one.run === miss.run)!
      // A check that did not pass says so itself; one that passed, or caught nothing, does not.
      const unsaid = withoutProof(setUps).filter(
        (one) => !problems.some((problem) => problem.includes(one)),
      )
      lines.push(
        `  ${nameOf(miss)}, run ${miss.run}`,
        ...[...problems, ...unsaid].map((one) => `    ${one.replace(/\s+/g, ' ')}`),
      )
    }
  }
  const results = rows.flatMap((row) => row.runs)
  const left = results.flatMap((result) =>
    result.leftBehind.map((why) => `  ${nameOf(result)}, run ${result.run}: ${why}`),
  )
  if (left.length) lines.push('', 'Left behind, not removed:', ...left)
  const seconds = results.map((result) => result.seconds)
  const middle = median(seconds)
  if (middle !== null)
    lines.push(
      '',
      `Time of all copies added up: ${duration(seconds.reduce((a, b) => a + b, 0))}; median copy: ${duration(middle)}`,
    )
  const tried = [...new Set(rows.map((row) => row.request))]
  const untried = IDS.filter((id) => !tried.includes(id))
  if (untried.length)
    lines.push(
      '',
      `The bar covers only ${tried.join(', ') || 'nothing'}. Not tried: ${untried.join(', ')}.`,
    )
  const short = rows.find((row) => row.times < TIMES)
  if (short)
    lines.push(
      '',
      `This was a shorter trial, of ${short.times} a row: the bar needs at least ${TIMES} runs.`,
    )
  lines.push(
    '',
    met
      ? 'The bar is met: every must check passed on every run of the good apps, and every break failed its named checks on every run.'
      : `The bar is NOT met. It needs, for each request, a good app with must checks and at least one break, and ${TIMES} or more runs of each: every good run passing every must check, and every break failing its named checks on every run.`,
  )
  return lines.join('\n')
}
