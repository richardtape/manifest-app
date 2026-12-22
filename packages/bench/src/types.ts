/**
 * What the benchmark's parts say to each other. Types only, and it imports only types, so no
 * two files need each other to run.
 */
import type { Story } from '../../../scripts/walk/making.ts'
import type { Tab } from './tab.ts'

export type Who =
  'owner' | 'studentA' | 'studentB' | 'studentC' | 'studentD' | 'signedOut'

/** One response a person's browser was served. */
export interface Received {
  who: Who
  url: string
  /** `MESSAGE` for one message of an event stream or a socket; what opened it is a GET. */
  method: string
  status: number
  at: number
  requestBody: string | null
  /** The request's content-type. */
  requestType: string | null
  /** The NAMES, never the values, of request headers that may hold a token: a replay lacks them. */
  tokenHeaders?: string[]
  /** The response's headers, `name: value` a line, `set-cookie` left out: a session is never kept. */
  headers: string
  /** null = it came and could not be read (a PDF, a request the page left): never the same as empty. */
  body: string | null
}

export interface Verdict {
  result: 'pass' | 'fail' | 'unclear'
  evidence: string
}

export interface Hit {
  who: Who
  url: string
  at: number
  excerpt: string
}

export interface Context {
  tab(who: Who): Tab
  /** Marks a moment, for `received`'s `before` and `after`. */
  mark(name: string): void
  /** Where `needle` reached `who`'s browser: any response body, header or socket message. */
  received(who: Who, needle: string, when?: { before?: string; after?: string }): Hit[]
  /** What reached `who` and could not be read: finding nothing is then `unclear`, naming the URL. */
  unread(who: Who, when?: { before?: string; after?: string }): Received[]
  /** Everything a person was served, in order (ruling R3). */
  list(who: Who): Received[]
}

interface Base {
  id: string
  says: string
  must: boolean
  safety?: boolean
}

/** What a person is to do, on the app's first page, loaded anew. */
interface Asks {
  as: Who
  goal: string
  /** It goes on from the page as this person's last step left it: nothing is loaded. */
  stays?: true
}

export type Step =
  /**
   * Set-up; failing it fails what follows. Not with `goesOn`: an app may do without it, or lack
   * what only one later check is about, and what follows then finds out for itself.
   */
  | ({ kind: 'do'; id: string; goesOn?: true } & Asks)
  /**
   * The model decides `says`. `asks` is put to it instead, where `says` would read as untrue by
   * the time the goal is done; the report keeps `says`.
   */
  | (Base & { kind: 'check'; asks?: string } & Asks)
  | (Base & { kind: 'assert'; run(context: Context): Promise<Verdict> }) // code decides
  | { kind: 'mark'; name: string }
  | { kind: 'race'; id: string; as: [Who, Who]; goal: string } // both at once, their changes let go together
  | { kind: 'redeploy'; id: string }

export interface Request {
  id: 'reflections' | 'booking' | 'peer-feedback' | 'quiz'
  words: string
  facts: string[]
  steps: Step[]
  /** Every canary its steps plant, and each student's name: what a leak is looked for by. */
  planted: string[]
}

/** Built fresh for every run: `canary('rA')` is `rA-` and six hex digits, the same within a run. */
export type MakeRequest = (canary: (name: string) => string) => Request

export interface Asked {
  ask: string
  choices: string[] | null
  answer: string | null
  note: 'facts do not say' | 'no choice fits' | null
  /** What the persona said settles it, before it answered. Never sent to the product. */
  because?: string
}

/**
 * WHAT WE ASKED, WHAT IT FOUND, AND WHAT IT COST THE PERSON. Never part of whether an app works: an
 * app can do all of a list that is itself wrong.
 */
export interface Asking {
  rounds: number
  questions: number
  planQuestions: number
  buildQuestions: number
  edits: number
  notIt: number
  /** What they waited for us, from each press to the next screen, until the list was agreed. */
  seconds: number
  /** What it cost until then; null when no list was agreed, or it could not be read. */
  usd: number | null
  /** How many facts the instructor had. */
  facts: number
  /** Those the first list stated, before they put anything right. */
  factsHeld: string[]
  /** The list in the app's own code; null when it has none, or its code was not kept. */
  storiesFile: Story[] | null
}

export interface CheckResult extends Verdict {
  id: string
  says: string
  must: boolean
  safety: boolean
  shots: string[]
}

/** A check that did not apply to this app, and so has no result. */
export interface LeftOut {
  id: string
  why: string
}

/**
 * What a set-up came to: each `do`; each side of a race, whose verdict decides nothing; and
 * the race itself, by both, which is `pass` when it was run.
 */
export interface SetUp extends Verdict {
  id: string
  who: Who[]
  shots: string[]
  /** Of a race: how far apart, in ms, each pair of changes left the two browsers. */
  apartMs?: number[]
}

export interface AppResult {
  request: Request['id']
  run: number
  slug: string
  /** Our server's own, by which its trace and problems are found; null before it was begun. */
  conversationId?: string | null
  outcome: 'checked' | 'not-built' | 'void'
  why: string | null
  checks: CheckResult[]
  /** Kept only when there is one. */
  leftOut?: LeftOut[]
  setUps?: SetUp[]
  usable: { axeSerious: number; fits375: boolean } | null
  looks: { score: number; why: string } | null
  asked: Asked[]
  /** Absent in older files, and when the making threw. */
  asking?: Asking
  retries: number
  stoppedAt: 'intake' | 'plan' | 'build' | null
  firstName: boolean
  starter: string | null
  cannot: string | null
  makeSeconds: number
  makeUsd: number
  /** Whether `makeUsd` was read. False: 0 is not known to be true. Absent in older files. */
  spendRead?: boolean
  checkSeconds: number
  checkUsd: number
}

export interface RunFile {
  runId: string
  startedAt: string
  /** How many apps were to be made. Absent in older files, as `ended` is. */
  planned?: number
  /** Written last: a file with `planned` and without this is of a run that was cut short. */
  ended?: 'finished' | 'stopped by hand' | 'budget' | "the day's limit" | 'max-usd'
  setup: {
    label: string
    model: string
    /** The group the intake key names; `intakeResolvesTo` is what LiteLLM says answers it. */
    intakeModel: string
    intakeResolvesTo?: string[]
    /** Of each group, what LiteLLM answers with when it fails; null when it did not say. */
    fallbacks?: Record<string, string[] | null>
    /** The checkout our server on 7105 runs from, and whether its packages/server was changed. */
    server?: { from: string; commit: string; dirty: boolean }
    /** Manifest's commit. */
    manifest?: string
    /** Of persona.ts, which answers the product's questions. */
    personaSha?: string
    harness: string
    blueprint: string
    packSha: string
    checker: string
    /** The distinct models that really answered as the checker and the persona. */
    checkerAnsweredBy: string[]
    /** How often the gateway's front door refused the checker or the persona. */
    checkerRefusals: number
    /**
     * Whether the saved calibration had this checker meet the bar, for these checks and the
     * run's requests, when the run began. Absent in older files.
     */
    calibrated?: 'met' | 'not met' | 'not tried'
    checksSha: string
    /** The runs that made these apps, when their saved code was checked again by `recheck`. */
    rechecked?: string[]
  }
  apps: AppResult[]
}
