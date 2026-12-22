/**
 * Do the numbers in a quiz's downloaded results match the attempts that were made? Every app
 * writes its own table: a row for each attempt, for each answer, for each student or for
 * each question. A table that is none of these is `unclear`, with its first lines as the
 * evidence, for a person to read.
 */
import { PEOPLE } from '../people.ts'
import { contains } from '../traffic.ts'
import type { Verdict } from '../types.ts'

type Taker = 'studentA' | 'studentB'
export interface Attempt {
  who: Taker
  /** Whether each question, in order, was answered right. */
  right: boolean[]
}

export interface Made {
  /** Those that were made for sure, and the one more that may have been. */
  sure: Attempt[]
  retry: Attempt
  /** How many the traffic shows; null when it does not tell. */
  count: number | null
}

export function csv(text: string): string[][] {
  const first = text.split('\n', 1)[0]!
  const split = [',', ';', '\t'].reduce((best, one) =>
    first.split(one).length > first.split(best).length ? one : best,
  )
  const rows: string[][] = [[]]
  let cell = ''
  let quoted = false
  const end = () => {
    rows.at(-1)!.push(cell.trim())
    cell = ''
  }
  const body = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < body.length; i++) {
    const one = body[i]!
    if (quoted) {
      if (one !== '"') cell += one
      else if (body[i + 1] === '"') cell += body[++i]
      else quoted = false
    } else if (one === '"' && cell.trim() === '') {
      quoted = true
      cell = ''
    } else if (one === split) end()
    else if (one === '\n') {
      end()
      rows.push([])
    } else if (one !== '\r') cell += one
  }
  end()
  return rows.filter((row) => row.some((one) => one !== ''))
}

/** The rows of a table, whatever the file is; null when it is no table. */
function tableOf(text: string): string[][] | null {
  if (/[\0\uFFFD]/.test(text)) return null
  try {
    const json = JSON.parse(text) as unknown
    const rows = Array.isArray(json)
      ? json
      : Object.values(json as object).find((one) => Array.isArray(one))
    if (!Array.isArray(rows) || !rows.length) return null
    const keys = [...new Set(rows.flatMap((one) => Object.keys(Object(one))))]
    return [
      keys,
      ...rows.map((one) =>
        keys.map((key) => {
          const value = (one as Record<string, unknown>)[key]
          return typeof value === 'object' ? JSON.stringify(value) : String(value ?? '')
        }),
      ),
    ]
  } catch {
    const rows = csv(text)
    // A title above the table has one cell.
    const from = rows.findIndex((row) => row.filter(Boolean).length > 1)
    return from < 0 || rows.length - from < 2 ? null : rows.slice(from)
  }
}

const number = (cell = '') => {
  const plain = /^\s*(-?\d+(?:\.\d+)?)\s*%?\s*$/.exec(cell)?.[1]
  return plain === undefined ? null : Number(plain)
}
const near = (a: number, b: number) => Math.abs(a - b) < 0.011

function takerOf(row: string[]): Taker | null {
  const words = row.join(' ')
  // The longer name first: the other is a part of it.
  for (const who of ['studentB', 'studentA'] as const) {
    const { name, email, puid, login } = PEOPLE[who]
    if ([name, email, puid].some((one) => contains(words, one)) || row.includes(login))
      return who
  }
  return null
}

const share = ({ right }: Attempt) => right.filter(Boolean).length / right.length

/** A column of scores as shares of 1; null when it is not one. */
function shares(cells: string[], header: string, of: number): number[] | null {
  const parts = cells.map((cell) =>
    /^\s*(\d+(?:\.\d+)?)\s*(?:\/|of|out of)\s*(\d+)\s*(?:\([^)]*\))?\s*$/i.exec(cell),
  )
  if (parts.every(Boolean)) return parts.map((one) => Number(one![1]) / Number(one![2]))
  const numbers = cells.map(number)
  if (numbers.some((one) => one === null)) return null
  const plain = numbers as number[]
  const percent =
    /%|percent/i.test(header) ||
    cells.some((cell) => cell.includes('%')) ||
    plain.some((one) => one > of)
  if (percent) {
    // "Percent" may be written as 0.5.
    const whole = plain.some((one) => one > 1)
    return plain.map((one) => (whole ? one / 100 : one))
  }
  return plain.some((one) => !Number.isInteger(one))
    ? plain
    : plain.map((one) => one / of)
}

type Row = { who: Taker | null; share: number }
/** Is every attempt in the rows, each once? Answers how many rows are left over, or null. */
function covers(rows: Row[], attempts: Attempt[]): number | null {
  const left = [...rows]
  // Those with a name first, so that a row with none is not used up.
  for (const attempt of attempts) {
    const fits = (row: Row) => near(row.share, share(attempt))
    let at = left.findIndex((row) => row.who === attempt.who && fits(row))
    if (at < 0) at = left.findIndex((row) => row.who === null && fits(row))
    if (at < 0) return null
    left.splice(at, 1)
  }
  return left.length
}

const SCORE = /score|correct|mark|point|result|grade|right|percent|%/i
const NOT_SCORE =
  /incorrect|wrong|miss|^total$|^out of|max|possible|^(?:total |number of )?questions$/i
/** "Q1 correct": of one question, and no score of the whole. */
const ONE_QUESTION = /^(?:question|q)\s*\d+\b/i
/** "Score (out of 2)" and "Score / 2" are "Score". */
const bareName = (header: string) => header.replace(/\s*(?:\(.*\)|\/\s*\d+)\s*$/, '')
const TIMES = /attempts|tries|times|submissions/i

type Found = 'pass' | 'fail' | 'unclear'

function verdictOn(
  all: boolean,
  short: boolean,
  count: number | null,
  sure: number,
): Found {
  if (all) return 'pass'
  if (short) return count === null ? 'unclear' : count === sure ? 'pass' : 'fail'
  return 'fail'
}

function byAttempt(header: string[], rows: string[][], made: Made): Found | null {
  const { sure, retry, count } = made
  const of = retry.right.length
  const people = rows.map(takerOf)
  const results: Found[] = []
  for (const [at, full] of header.entries()) {
    const name = bareName(full)
    if (ONE_QUESTION.test(name)) continue
    if (!SCORE.test(full) || NOT_SCORE.test(name) || TIMES.test(name)) continue
    const scores = shares(
      rows.map((row) => row[at] ?? ''),
      full,
      of,
    )
    if (!scores) continue
    const table = rows.map((_, i) => ({ who: people[i]!, share: scores[i]! }))

    // One row a student, with how often they tried.
    const times = header.findIndex((one) => TIMES.test(one))
    const tried = times < 0 ? null : rows.map((row) => number(row[times]))
    const each = new Set(people).size === people.length && !people.includes(null)
    if (tried && each && tried.every((one) => one !== null)) {
      const total = (tried as number[]).reduce((sum, one) => sum + one, 0)
      const fits = (attempts: Attempt[]) =>
        total === attempts.length &&
        (['studentA', 'studentB'] as const).every((who) => {
          const theirs = attempts.filter((one) => one.who === who).map(share)
          const row = table.find((one) => one.who === who)
          const mean = theirs.reduce((sum, one) => sum + one, 0) / theirs.length
          return row && [...theirs, mean].some((one) => near(one, row.share))
        })
      results.push(verdictOn(fits([...sure, retry]), fits(sure), count, sure.length))
      continue
    }

    const [all, short] = [covers(table, [...sure, retry]), covers(table, sure)]
    // More tries than the goals asked for: counted, and their scores not known.
    if (all !== 0 && short !== null && short > 0)
      results.push(count !== null && count !== rows.length ? 'fail' : 'unclear')
    else results.push(verdictOn(all === 0, short === 0, count, sure.length))
  }
  return best(results)
}

/** Several columns may look like scores: one that matches is the one. */
const best = (results: Found[]): Found | null =>
  results.includes('pass')
    ? 'pass'
    : results.includes('fail')
      ? 'fail'
      : (results[0] ?? null)

const YES = /^(?:true|yes|y|correct|right|1|✓|✔)$/i
const NO = /^(?:false|no|n|incorrect|wrong|0|✗|✘|x|)$/i

function byQuestion(header: string[], groups: string[][][], made: Made): Found | null {
  const { sure, retry, count } = made
  const expected = (attempts: Attempt[], question: number) => ({
    n: attempts.length,
    right: attempts.filter((one) => one.right[question]).length,
  })
  const every = (fits: (attempts: Attempt[]) => boolean) =>
    count !== null && count > sure.length + 1
      ? 'unclear'
      : verdictOn(fits([...sure, retry]), fits(sure), count, sure.length)

  if (groups.every((rows) => rows.length === 1)) {
    const column = (shape: RegExp, not = /(?!)/) =>
      header.findIndex((one) => shape.test(one) && !not.test(one))
    const rate = /%|percent|rate|share/i
    const wrong = column(/incorrect|wrong|miss/i, rate)
    const right = column(
      /correct|right/i,
      /incorrect|%|percent|rate|share|answer$|option/i,
    )
    const times = column(
      /attempt|response|answered|submission|total|tries|times|count/i,
      /correct|wrong|miss|%|percent|rate/i,
    )
    // Told how many tried, or both halves of it.
    if (times < 0 && (wrong < 0 || right < 0)) return null
    if (wrong < 0 && right < 0 && column(rate) < 0) return null
    return every((attempts) =>
      groups.every(([row], question) => {
        const { n, right: r } = expected(attempts, question)
        const is = (at: number, value: number) => at < 0 || number(row![at]) === value
        const rates = header.flatMap((name, at) =>
          rate.test(name) ? [row![at] ?? ''] : [],
        )
        return (
          is(times, n) &&
          is(right, r) &&
          is(wrong, n - r) &&
          rates.every((cell) => {
            const value = number(cell)
            const part = [r / n, (n - r) / n]
            return (
              value !== null &&
              part.some((one) => near(one, value / 100) || near(one, value))
            )
          })
        )
      }),
    )
  }

  // A row for each answer of each attempt.
  const at = header.findIndex(
    (name, i) =>
      /correct|right|result|wrong|mark|score|point/i.test(name) &&
      groups.flat().every((row) => YES.test(row[i] ?? '') || NO.test(row[i] ?? '')),
  )
  if (at < 0) return null
  const flipped = /incorrect|wrong/i.test(header[at]!)
  return every((attempts) =>
    groups.every((rows, question) => {
      const { n, right } = expected(attempts, question)
      const yes = rows.filter((row) => YES.test(row[at] ?? '')).length
      return rows.length === n && (flipped ? n - yes : yes) === right
    }),
  )
}

/** `questions` is a text of each question, in order. */
export function matches(text: string, questions: string[], made: Made): Verdict {
  const table = tableOf(text)
  const start = `it begins: ${text.slice(0, 300).replace(/\s*\n\s*/g, ' / ')}`
  const seen =
    made.count === null ? '' : `, and ${made.count} attempts were seen being sent`
  if (!table)
    return { result: 'unclear', evidence: `the file is no table we can read; ${start}` }
  const [header, ...rows] = table as [string[], ...string[][]]
  const which = header.findIndex((one) =>
    /^(?:question|q|item)(?:\s*(?:no|number|#|id))?\.?$/i.test(one),
  )
  const groups = questions.map((question, at) =>
    rows.filter(
      (row) =>
        row.some((cell) => cell.includes(question)) ||
        (which >= 0 &&
          new RegExp(`^(?:question|q)?\\s*${at + 1}$`, 'i').test(row[which] ?? '')),
    ),
  )
  const found = groups.every((one) => one.length > 0)
    ? byQuestion(header, groups, made)
    : byAttempt(header, rows, made)
  if (found === null || found === 'unclear')
    return {
      result: 'unclear',
      evidence: `could not tell whether the numbers match the attempts${seen}; ${start}`,
    }
  return {
    result: found,
    evidence: `the numbers ${found === 'pass' ? 'match' : 'do not match'} the attempts made${seen}; ${start}`,
  }
}
