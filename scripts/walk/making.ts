/**
 * MAKING AN APP THROUGH OUR OWN SERVER, AS THE PAGE DOES IT, for a caller that answers the
 * questions: `clocks-7100.ts` with its canned answers, and the benchmark. Nothing happens on
 * import. `making.self-test.ts` is its proof against a pretend server.
 */
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { Story, StoryEdits } from '../../packages/server/src/api/progress.ts'
import type { Person } from './sign-in.ts'

/** `MANIFEST_APP_DB`: the store of the server on 7105, when that is not the main checkout's. */
const DB =
  process.env['MANIFEST_APP_DB'] ??
  '/Users/rich/Developer/manifest-app/packages/server/.data/app.sqlite'
const EDGE = 'https://app.manifest.internal'
/**
 * Intake or planning with nothing new for this long has lost its work: nothing says so. It must
 * stay above six times our server's ASKING_DEADLINES ceiling (3 minutes,
 * packages/server/src/model/client.ts), or a slower model could be called lost: one press can be a
 * reading, the second reader and the list, each asked twice. And above twice PLAN_DEADLINES' (10): a
 * long plan, asked twice.
 */
const LOST_MS = 25 * 60_000
/** Reads failing for this long on end are a fault, not a restart of ours. */
const SILENT_MS = 5 * 60_000
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export type Answer = Awaited<ReturnType<Person['call']>>
export type Frame = Record<string, unknown>
export type Log = (line: string) => void

export const short = (body: unknown, n = 600) => JSON.stringify(body).slice(0, n)
/** A field of a body by its path, as text; `''` when absent. */
export function field(body: unknown, ...path: string[]): string {
  let at: unknown = body
  for (const key of path)
    at =
      at !== null && typeof at === 'object'
        ? (at as Record<string, unknown>)[key]
        : undefined
  if (at === undefined || at === null) return ''
  return typeof at === 'object'
    ? JSON.stringify(at)
    : String(at as string | number | boolean)
}
export const ok = (answer: Answer) => answer.status >= 200 && answer.status < 300
export function must(log: Log, what: string, answer: Answer): Answer {
  log(
    `${what}: ${answer.status} in ${answer.ms} ms${ok(answer) ? '' : ` ${short(answer.body)}`}`,
  )
  if (!ok(answer)) throw new Error(`${what}: ${answer.status} ${short(answer.body)}`)
  return answer
}

// ---- our API, as the page drives it ----

/**
 * The conversation's whole state: the first frame of its stream, as the page reads it. With
 * `quietMs`, a conversation that is planning is read on until that long passes with nothing new
 * (and never long): a plan's step that waits for our models is said only in a frame of its own,
 * after the state, and comes back here as `waiting`.
 */
export async function frame(
  person: Person,
  id: string,
  origin: string,
  quietMs?: number,
): Promise<Frame> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  const timer = setTimeout(abort, 8_000)
  let quiet: NodeJS.Timeout | undefined
  let bound: NodeJS.Timeout | undefined
  let state: Frame | undefined
  /** Each step's latest frame. */
  const steps = new Map<unknown, Frame>()
  try {
    const response = await fetch(`${origin}/api/conversations/${id}/events`, {
      headers: {
        cookie: person.jar.header(`${origin}/api/`),
        accept: 'text/event-stream',
      },
      signal: controller.signal,
    })
    const reader = response.body!.getReader()
    const decoder = new TextDecoder()
    let text = ''
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      // Only whole lines: a large state arrives in pieces (the walk's own first bug on 7100).
      const lines = (text + decoder.decode(value, { stream: true })).split('\n')
      text = lines.pop()!
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        const one = JSON.parse(line.slice('data: '.length)) as Frame
        if (state === undefined) state = one
        else if (one['kind'] === 'step') steps.set(one['step'], one)
      }
      if (state === undefined) continue
      if (quietMs === undefined || stateOf(state) !== 'planning') break
      clearTimeout(quiet)
      quiet = setTimeout(abort, quietMs)
      bound ??= setTimeout(abort, quietMs * 7)
    }
  } catch {
    // aborted, or between reads: the caller reads again
  } finally {
    for (const one of [timer, quiet, bound]) clearTimeout(one)
    abort()
  }
  const waiting = [...steps.values()].find((step) => step['state'] === 'waiting')
  if (state === undefined) return {}
  return waiting === undefined ? state : { ...state, waiting }
}
export const stateOf = (f: Frame) => field(f, 'conversation', 'state')

export async function until(
  person: Person,
  id: string,
  origin: string,
  log: Log,
  what: string,
  test: (f: Frame) => boolean,
  ms: number,
  every = 3_000,
): Promise<Frame> {
  const end = Date.now() + ms
  let last: Frame = {}
  while (Date.now() < end) {
    last = await frame(person, id, origin)
    if (test(last)) return last
    const needs = field(last, 'round', 'needs')
    if (needs !== '') {
      log(
        `${what}: the round needs them: ${needs} (reference ${field(last, 'round', 'reference')})`,
      )
      return last
    }
    await sleep(every)
  }
  throw new Error(
    `never ${what} in ${ms / 1000} s; the state is ${stateOf(last)} ${short(last['round'] ?? {})}`,
  )
}

/** A token the page mints for a conversation: its secret and its id. */
export async function mint(person: Person, projectId: string, name: string, log: Log) {
  const minted = must(
    log,
    `mintToken "${name}"`,
    await person.change('POST', `/v1/projects/${projectId}/tokens`, {
      name: name.slice(0, 64),
      capabilities: [
        'project:read',
        'source:write',
        'secret:write',
        'build:create',
        'release:create',
        'release:deploy',
        'output:read',
        'agent:session',
        'agent:room',
      ],
      expiresInDays: 7,
    }),
  )
  return {
    token: field(minted.body, 'secret'),
    tokenId: field(minted.body, 'token', 'id'),
  }
}

/** Our store, read behind our server's back (read-only), as the acceptance scripts read it. */
export function sql<T>(query: string, ...params: string[]): T[] {
  const require = createRequire(import.meta.url)
  const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite')
  const db = new DatabaseSync(DB, { readOnly: true })
  return db.prepare(query).all(...params) as T[]
}

/** A refusal our server kept against a conversation. */
export interface Problem {
  reference: string
  code: string
  operation: string
  /** The rule a model's answer broke, in our own words. */
  reason: string | null
}
const storedProblems = (conversationId: string) =>
  sql<Problem>(
    'select reference, code, operation, reason from problems where conversation_id = ? order by at',
    conversationId,
  )

/** The plan's words, every part, for C3 (m143: every part of a change's plan). */
export const planWords = (plan: Record<string, unknown>) =>
  [
    plan['studentsSee'],
    plan['youSee'],
    plan['itKeeps'],
    plan['whoGetsIn'],
    plan['ai'],
    ...((plan['assumed'] as string[]) ?? []),
    ...((plan['onlyYouKnow'] as { ask: string }[]) ?? []).map((q) => q.ask),
  ]
    .filter((x) => typeof x === 'string')
    .join(' · ')

/** The state frame's plan: `{ version, plan }`, null until one is written. */
export const planOf = (f: Frame) =>
  ((f['plan'] as { plan?: Record<string, unknown> } | null)?.plan ?? {}) as Record<
    string,
    unknown
  >

/** A question of ours, at the intake, on the plan, or in a round (those two have no choices). */
export interface Question {
  id: string
  ask: string
  choices: string[] | null
  /** At the intake: what we go with if it is left blank, as the page says under it. */
  usual?: string
}
/** The caller's words for each question, by its id. At the intake one left out is a blank. */
export type Answers = (questions: Question[]) => Promise<Record<string, string>>

export type { Story, StoryEdits }
/** What is done to a list: edits, agreeing to the rest; or, with `wrong`, *That's not it*. */
export type Agreement = StoryEdits & { wrong?: string }

/** A question not put, as our server keeps it. `by`: our own rules, or the second reader. */
export interface Dropped {
  ask: string
  why: string
  by?: 'us' | 'reader'
}

/** WHAT WE ASKED OF THE PERSON, as the page puts it to them, and how long they waited for it. */
export interface Asking {
  /** Screens of questions answered at the intake. */
  rounds: number
  questions: number
  planQuestions: number
  /** Every question the first round of building put, with a default or without. */
  buildQuestions: number
  /** Lines changed, left out and added. */
  edits: number
  /** How many times it was *That's not it*. */
  notIt: number
  /** Seconds from each press to the next screen, until the list was agreed. To within a second or so. */
  waits: number[]
  /** When the list was agreed; null if it never was. */
  agreedAt: number | null
  /** What our model made of their words each time: the questions put, and those dropped, with why. */
  readings: { round: number; questions: Question[]; dropped: Dropped[] }[]
}

/** Agree to the plan, each of its questions answered by the caller. */
export async function agree(
  person: Person,
  id: string,
  f: Frame,
  answer: Answers,
  log: Log,
) {
  const asked = (
    (planOf(f)['onlyYouKnow'] as { id: string; ask: string }[] | undefined) ?? []
  ).map((q) => ({ id: q.id, ask: q.ask, choices: null }))
  const answers = asked.length === 0 ? {} : await answer(asked)
  return must(
    log,
    'Yes, make that',
    await person.call('POST', `/api/conversations/${id}/plan/agree`, {
      version: Number(field(f, 'plan', 'version') || 1),
      answers,
    }),
  )
}

// ---- making it, and removing it ----

export interface MakeOptions {
  owner: Person
  /**
   * An edited address: the first offered name, made at this slug. Without it, as the page offers
   * them: the first offered name whose own slug checks free, with that slug.
   */
  slug?: string
  words: string
  answer: Answers
  /** The list, read before anything has a name. Default: agreed as it stands. */
  agreeStories?(stories: Story[]): Promise<Agreement>
  log: Log
  /** Default 90 minutes. */
  deadlineMs?: number
  /** A conversation id: carried on, never begun again. */
  resume?: string
  /** Our server's origin, the one `owner` signed in at (`signIn`'s `app`). Default `APP`, else the edge's. */
  app?: string
  /** A new conversation, before anything else is asked of it: what `resume` takes. */
  onConversation?(conversationId: string): void
  /** Awaited before the project is made, so it can be written down first: a throw makes none. */
  onSlug?(slug: string): void | Promise<void>
  onProject?(projectId: string, name: string): void
  /** The plan's words, before it is agreed. */
  onPlan?(words: string): void
  /** The refusals kept against a conversation. Default: read from our store. */
  problems?(conversationId: string): Problem[]
  /** What every wait between reads is multiplied by. Default 1. */
  pace?: number
}

/** Stopped at the first list (`stopAt`): nothing is agreed, and no project is made. */
export interface Listed {
  conversationId: string
  list: Story[]
  /** What we said we cannot do. */
  cannot: string[]
  asking: Asking
  retries: number
}

export type Made =
  | {
      built: true
      asking: Asking
      conversationId: string
      projectId: string
      name: string
      address: string
      starter: string | null
      /** What the round said it could not do. */
      cannot: string | null
      slug: string | null
      /** The first offered name's own slug was used. */
      firstName: boolean
      /** How many times a refusal was asked again. */
      retries: number
    }
  | {
      built: false
      asking: Asking
      conversationId: string
      projectId: string | null
      why: string
      starter: string | null
      slug: string | null
      firstName: boolean
      retries: number
      stoppedAt: 'intake' | 'plan' | 'build'
      /** Our machinery's fault, not the app's: a run that says so is void, never scored. */
      ours: boolean
    }

/** The states an intake key is for. */
const INTAKE = ['describing', 'questions', 'stories', 'naming']
/** Where a conversation in this state is. */
function stageOf(state: string): 'intake' | 'plan' | 'build' {
  if (INTAKE.includes(state)) return 'intake'
  if (['making', 'planning', 'plan-ready', 'choosing'].includes(state)) return 'plan'
  return 'build'
}

/** What a frame says of the project, on either arm of `Made`: null and false until it is made. */
function projectOf(f: Frame) {
  const projectId =
    field(f, 'conversation', 'projectId') || field(f, 'intake', 'project', 'id') || null
  const slug = field(f, 'intake', 'project', 'slug') || null
  const offered = JSON.parse(field(f, 'intake', 'names') || '[]') as { slug: string }[]
  return {
    projectId,
    slug,
    starter:
      projectId === null ? null : field(f, 'intake', 'blueprint', 'starter') || null,
    // A second set of names means no slug of the first was free.
    firstName: Number(field(f, 'intake', 'namesAsked')) <= 1 && offered[0]?.slug === slug,
  }
}

interface Needs {
  kind: string
  step?: string
  why?: string
  code?: string
  what?: string
  details?: string[]
}
/** The kind, and its detail where it has one: `stalled:quiet`, `tries:build`. */
function whyOf(needs: Needs): string {
  const detail =
    needs.step ?? needs.why ?? needs.code ?? needs.what ?? needs.details?.join(',')
  return detail ? `${needs.kind}:${detail}` : needs.kind
}

interface RoundQuestion {
  id: string
  ask: string
  default: string | null
  answered: boolean
  secret: boolean
}

/**
 * MAKING IT, AS THE PAGE DRIVES IT, by the conversation's state, so a run that stops is resumed
 * (`resume`) and never begun again. Each state's press is the page's: the questions answered, as
 * many rounds as there are, the list read and agreed or put right, names asked, a blueprint, the project made in their session (a REAL repository), the plan
 * asked and agreed, the first round built for real and its own questions answered.
 *
 * A REFUSAL is read from our problems, on every read of the conversation until it has a round
 * (a round says its own in `needs`): it can land long after the press. It is asked again as the
 * page's [Try again] does (describe.tsx's redo), twice at most. A refused blueprint is not asked
 * again: a listed one is taken, as Make it does. A round's refused token is replaced once, as
 * building.tsx does.
 *
 * Running out, of retries, names or time, is `built: false`, and so is work of ours that is
 * interrupted, stopped or lost, or that waits for our models, the platform or a room (`ours`). A fault of
 * our own calls throws.
 */
export function makeApp(options: MakeOptions): Promise<Made>
/** With `stopAt`, as far as the first list, unless it ends before. */
export function makeApp(
  options: MakeOptions & { stopAt: 'stories' },
): Promise<Made | Listed>
export async function makeApp(
  options: MakeOptions & { stopAt?: 'stories' },
): Promise<Made | Listed> {
  const { owner, slug, log, answer, resume, pace = 1 } = options
  const origin = options.app ?? process.env['APP'] ?? EDGE
  const problemsOf = options.problems ?? storedProblems
  const deadlineMs = options.deadlineMs ?? 90 * 60_000
  const wait = (ms: number) => sleep(ms * pace)
  if (slug !== undefined && !/^[a-z][a-z0-9-]{2,40}$/.test(slug))
    throw new Error(`a slug, please, not '${slug}'`)
  /** A repository a truncation left: the platform calls its slug free, then refuses it. */
  const left = (candidate: string) =>
    existsSync(`/Users/rich/Developer/manifest/.manifest/repos/${candidate}.git`)
  let id = resume ?? ''
  if (id === '') {
    if (slug !== undefined) {
      if (left(slug))
        throw new Error(
          `a repository named ${slug} is left from a truncation: pick another slug`,
        )
      const free = await owner.call('GET', `/v1/slugs/${slug}`)
      log(`checkSlug ${slug}: ${short(free.body)}`)
    }
    const started = must(
      log,
      'describe it',
      await owner.call('POST', '/api/conversations', { description: options.words }),
    )
    id = field(started.body, 'id')
    options.onConversation?.(id)
  } else log(`resuming ${id}`)
  /** A fresh intake key handed over, as the page does at the start and on a refusal it renews. */
  let intakeId = ''
  const handKey = async () => {
    const intake = must(
      log,
      'an intake session',
      await owner.change('POST', '/v1/intake-sessions'),
    )
    intakeId = field(intake.body, 'session', 'id')
    must(
      log,
      'the intake key, handed over',
      await owner.call('POST', `/api/conversations/${id}/intake-key`, {
        key: field(intake.body, 'key'),
        baseUrl: field(intake.body, 'baseUrl'),
        model: field(intake.body, 'session', 'model'),
        expiresAt: field(intake.body, 'session', 'expiresAt'),
      }),
    )
  }
  // The key only while the intake runs: past it, there is nothing to hand.
  const first = stateOf(await frame(owner, id, origin))
  if (first === '' || INTAKE.includes(first)) await handKey()
  let last = ''
  /** The refusals already answered, or kept before this run: a resume starts from them. */
  let seen = problemsOf(id).length
  let retries = 0
  /** The words given, by what was asked: a press made again sends the same ones. */
  const given = new Map<string, Record<string, string>>()
  /** What was said to each version of the list: a press made again sends the same. */
  const agreements = new Map<number, Agreement>()
  const asking: Asking = {
    rounds: 0,
    questions: 0,
    planQuestions: 0,
    buildQuestions: 0,
    edits: 0,
    notIt: 0,
    waits: [],
    agreedAt: null,
    readings: [],
  }
  /** The press they are waiting on, and the screen it was made on. */
  let pressed: { at: number; screen: string } | undefined
  const screenOf = (f: Frame) =>
    [
      stateOf(f),
      field(f, 'intake', 'round'),
      field(f, 'intake', 'stories', 'version'),
    ].join(':')
  /** The latest state read, and since when reads have failed, one after another. */
  let at: Frame = {}
  let silentSince: number | undefined
  const noState = () => new Error(`no state from our server for conversation ${id}`)
  /** What the loop last saw change, and when. */
  let watched = ''
  let changed = Date.now()
  /** The blueprint agent was refused: Make it takes a listed one. */
  let unchosen = false
  /** The round's token has been replaced. */
  let renewed = false
  /** The round's questions already answered: the next frame can still show one open. */
  const sent = new Set<string>()
  /** Every offered slug found not free, as the page sends them when it asks for names again. */
  const taken = new Set<string>()
  /** The name and address the project is made with, once the offered names have settled. */
  let pick: { name: string; slug: string } | undefined
  const free = async (candidate: string) => {
    if (left(candidate)) {
      log(`${candidate}: a repository is left from a truncation, so it is passed over`)
      return false
    }
    const check = must(
      log,
      `checkSlug ${candidate}`,
      await owner.call('GET', `/v1/slugs/${candidate}`),
    )
    return field(check.body, 'available') === 'true'
  }
  /** A token of theirs for the project, handed to our server for this conversation. */
  const handOver = async (projectId: string, title: string) => {
    const { token, tokenId } = await mint(owner, projectId, `Building — ${title}`, log)
    must(
      log,
      'the project, handed over',
      await owner.call('POST', `/api/conversations/${id}/project`, {
        projectId,
        token,
        tokenId,
      }),
    )
  }
  /** name-it.tsx's blueprintToUse: the first listed that provides CWL, with no starter. */
  const listedBlueprint = async () => {
    const list = must(log, 'the blueprints', await owner.call('GET', '/v1/blueprints'))
      .body as { ref: string; provides: { authProviders: string[] } }[]
    const one = list.find((b) => b.provides.authProviders.includes('cwl')) ?? list[0]
    if (one === undefined) throw new Error('no blueprint is listed')
    return { blueprint: one.ref, starter: null }
  }
  const notBuilt = (why: string, ours = false): Made => {
    log(
      `not built: ${why} ${field(at, 'round', 'needs')} (reference ${field(at, 'round', 'reference')})`,
    )
    return {
      built: false,
      conversationId: id,
      why,
      ours,
      asking,
      retries,
      stoppedAt: stageOf(stateOf(at)),
      ...projectOf(at),
    }
  }
  const deadline = Date.now() + deadlineMs
  while (Date.now() < deadline) {
    const f = await frame(owner, id, origin, 300 * pace)
    const now = stateOf(f)
    if (now === '') {
      silentSince ??= Date.now()
      if (Date.now() - silentSince >= SILENT_MS * pace) throw noState()
      await wait(2_000)
      continue
    }
    silentSince = undefined
    // A project can be made and not yet handed over: another name would make a second.
    if (stateOf(at) === '' && resume && slug === undefined && now === 'naming')
      throw new Error(`resuming ${id} while it is naming needs its slug`)
    at = f
    const screen = screenOf(f)
    if (pressed !== undefined && screen !== pressed.screen) {
      asking.waits.push((Date.now() - pressed.at) / 1000)
      pressed = undefined
      if (now === 'naming') asking.agreedAt = Date.now()
    }
    const reading = JSON.parse(field(f, 'intake', 'understood') || 'null') as {
      questions?: Question[]
      dropped?: Dropped[]
    } | null
    const nth = Number(field(f, 'intake', 'round'))
    if (reading !== null && !asking.readings.some((one) => one.round === nth))
      asking.readings.push({
        round: nth,
        questions: reading.questions ?? [],
        dropped: reading.dropped ?? [],
      })
    // Before the refusals: the wait keeps a problem too, and [Try again] would cut it short.
    if (f['waiting'] !== undefined) {
      log(`the plan waits for our models (reference ${field(f, 'waiting', 'reference')})`)
      return notBuilt('unreachable:model', true)
    }
    const names = field(f, 'intake', 'names')
    const blueprint = field(f, 'intake', 'blueprint')
    // W5B on 7100: a second round of questions is the same state with new questions (moment 3's
    // round 2), so its round and the questions asked are part of the key (the review's M5: a
    // round 2 asking the same words again), or round 2 is never answered.
    const asked = (
      JSON.parse(field(f, 'intake', 'understood', 'questions') || '[]') as {
        ask: string
      }[]
    )
      .map((q) => q.ask)
      .join('|')
    // The build's own questions, as the page's card shows them: those that wait on the person.
    // They arrive while the state and the round's status say nothing new.
    const put = JSON.parse(field(f, 'round', 'questions') || '[]') as RoundQuestion[]
    const open = put.filter((q) => !q.answered && q.default === null && !sent.has(q.id))
    asking.buildQuestions = Math.max(asking.buildQuestions, put.length)
    // Names asked again leave the state as it was: how many times is what says they are new.
    const namesAsked = field(f, 'intake', 'namesAsked')
    const offered = JSON.parse(names || '[]') as { name: string; slug: string }[]
    const key = `${now}|${names !== ''}:${namesAsked}|${blueprint !== ''}|${field(f, 'round', 'status')}|${field(f, 'intake', 'round')}|${field(f, 'intake', 'stories', 'version')}|${asked}|${open.map((q) => q.id).join(',')}`
    const refused = f['round'] ? [] : problemsOf(id).slice(seen)
    seen += refused.length
    // The page never asks for a blueprint again, so it is no retry.
    const retried = refused.filter((p) => p.operation !== 'conversation blueprint')
    if (retried.length < refused.length) {
      unchosen = true
      log(`no blueprint chosen: ${short(refused)}; a listed one, as Make it takes`)
    }
    const again = retried.length > 0
    if (again) {
      log(`refused: ${short(refused)}; the page says it, with [Try again]`)
      const { code, reason } = retried.at(-1)!
      if (retries === 2)
        return notBuilt(
          reason ? `refused:${code}: ${reason}` : `refused:${code}`,
          code === 'MODEL_UNREACHABLE',
        )
      retries++
      if (stageOf(now) === 'intake') await handKey()
    }
    if (key !== watched || refused.length > 0) {
      watched = key
      changed = Date.now()
    } else if (stageOf(now) !== 'build' && Date.now() - changed >= LOST_MS * pace)
      return notBuilt('lost', true)
    if (key === last && refused.length === 0) {
      await wait(
        now === 'building' || now === 'agreed' ? 10_000 : pressed ? 1_000 : 3_000,
      )
      continue
    }
    last = key
    log(`state ${key}`)
    /** `count` is told how many, the first time these are answered. */
    const answerOnce = async (questions: Question[], count: (n: number) => void) => {
      const which = `${field(f, 'intake', 'round')}:${JSON.stringify(questions)}`
      const before = given.get(which)
      if (before !== undefined) return before
      const words = await answer(questions)
      given.set(which, words)
      count(questions.length)
      return words
    }
    const press = () => {
      pressed = { at: Date.now(), screen }
    }
    const needs = (f['round'] as { needs?: Needs | null } | null)?.needs ?? null
    if (now === 'describing') {
      press()
      must(
        log,
        retries === 0 ? 'understood' : `[Try again] ${retries}`,
        await owner.call('POST', `/api/conversations/${id}/intake`, {}),
      )
    } else if (now === 'questions') {
      const questions = JSON.parse(
        field(f, 'intake', 'understood', 'questions') || '[]',
      ) as Question[]
      const answers = await answerOnce(questions, (n) => {
        asking.rounds++
        asking.questions += n
      })
      log(`questions: ${short(questions.map((q) => q.ask))}; answered ${short(answers)}`)
      log(
        `restated: ${field(f, 'intake', 'understood', 'restatement')}; audience ${field(f, 'intake', 'understood', 'audience')}; cannot ${field(f, 'intake', 'understood', 'cannot')}`,
      )
      press()
      must(
        log,
        'the answers',
        await owner.call('POST', `/api/conversations/${id}/intake`, {
          round: Number(field(f, 'intake', 'round')),
          answers,
        }),
      )
    } else if (now === 'stories') {
      const { version, list, cannot } = (
        f['intake'] as { stories: { version: number; list: Story[]; cannot?: string[] } }
      ).stories
      log(`the list, version ${version}: ${short(list, 3_000)}`)
      if (options.stopAt === 'stories') {
        if (intakeId !== '')
          await owner.change('DELETE', `/v1/intake-sessions/${intakeId}`)
        return { conversationId: id, list, cannot: cannot ?? [], asking, retries }
      }
      let said = agreements.get(version)
      if (said === undefined) {
        said = (await options.agreeStories?.(list)) ?? {
          changed: {},
          removed: [],
          added: [],
        }
        agreements.set(version, said)
        asking.edits +=
          Object.keys(said.changed).length + said.removed.length + said.added.length
        if (said.wrong !== undefined) asking.notIt++
      }
      const { wrong, ...edits } = said
      press()
      must(
        log,
        wrong === undefined ? `the list, agreed: ${short(edits)}` : `not it: ${wrong}`,
        wrong === undefined
          ? await owner.call('POST', `/api/conversations/${id}/stories`, {
              version,
              ...edits,
            })
          : await owner.call('POST', `/api/conversations/${id}/stories/wrong`, {
              version,
              words: wrong,
              ...edits,
            }),
      )
    } else if (now === 'naming' && names === '') {
      must(
        log,
        'names',
        await owner.call('POST', `/api/conversations/${id}/names`, { taken: [] }),
      )
    } else if (now === 'naming' && pick === undefined) {
      log(`names offered: ${names}`)
      if (slug !== undefined) pick = { name: offered[0]?.name ?? slug, slug }
      else
        for (const one of offered) {
          if (await free(one.slug)) {
            pick = one
            break
          }
          taken.add(one.slug)
        }
      if (pick !== undefined) {
        // Nothing was sent, so nothing on the stream moves: the next read acts on the pick.
        last = ''
        continue
      }
      // The page's limit: two rounds of names.
      if (Number(namesAsked) >= 2) return notBuilt('no-free-name')
      must(
        log,
        'names, again',
        await owner.call('POST', `/api/conversations/${id}/names`, {
          taken: [...taken],
        }),
      )
    } else if (now === 'naming' && blueprint === '' && !unchosen) {
      const blueprints = must(
        log,
        'the blueprints',
        await owner.call('GET', '/v1/blueprints'),
      )
      must(
        log,
        'a blueprint',
        await owner.call('POST', `/api/conversations/${id}/blueprint`, {
          blueprints: blueprints.body,
        }),
      )
    } else if (now === 'naming' && pick !== undefined) {
      const audience = JSON.parse(
        field(f, 'intake', 'understood', 'audience') || '{}',
      ) as {
        scale?: string
        burst?: string
      }
      const chosen =
        blueprint === ''
          ? await listedBlueprint()
          : {
              blueprint: field(f, 'intake', 'blueprint', 'blueprint'),
              starter: field(f, 'intake', 'blueprint', 'starter') || null,
            }
      log(`the blueprint: ${short(chosen)}; ours: "${pick.name}" at ${pick.slug}`)
      await options.onSlug?.(pick.slug)
      const created = must(
        log,
        'createProject (their session, as the page)',
        await owner.change('POST', '/v1/projects', {
          slug: pick.slug,
          name: pick.name,
          blueprint: chosen.blueprint,
          ...(chosen.starter === null ? {} : { starter: chosen.starter }),
          audience: {
            scale: audience.scale ?? 'class',
            burst: audience.burst ?? 'steady',
          },
        }),
      )
      const madeId = field(created.body, 'id')
      options.onProject?.(madeId, pick.name)
      if (intakeId !== '') await owner.change('DELETE', `/v1/intake-sessions/${intakeId}`)
      await handOver(madeId, 'First build')
    } else if (now === 'making' || (now === 'planning' && again)) {
      must(
        log,
        'the plan, asked',
        await owner.call('POST', `/api/conversations/${id}/plan`, {}),
      )
    } else if (now === 'plan-ready') {
      const words = planWords(planOf(f))
      log(`the plan: ${words}`)
      options.onPlan?.(words)
      await agree(
        owner,
        id,
        f,
        (questions) => answerOnce(questions, (n) => (asking.planQuestions += n)),
        log,
      )
    } else if (now === 'built') {
      const { projectId, ...project } = projectOf(f)
      if (projectId === null) throw new Error(`built, with no project: ${short(f)}`)
      const cannot = needs?.kind === 'cannot' ? (needs.what ?? null) : null
      log(
        `the first round: built; ${field(f, 'round', 'status')}; the draft ${field(f, 'round', 'draft')}`,
      )
      if (cannot !== null) log(`what it could not do: ${cannot}`)
      const read = await owner.call('GET', `/v1/projects/${projectId}`)
      log(`the project: ${short(read.body, 900)}`)
      return {
        built: true,
        conversationId: id,
        projectId,
        name: field(f, 'intake', 'project', 'name'),
        address: field(f, 'round', 'draft', 'address'),
        cannot,
        asking,
        retries,
        ...project,
      }
    } else if (['interrupted', 'stopped'].includes(field(f, 'round', 'status'))) {
      return notBuilt(field(f, 'round', 'status'), true)
    } else if (['unreachable', 'line', 'rooms'].includes(needs?.kind ?? '')) {
      // Ours, whether or not our server tries again by itself (`resumes`, and for a room): not waited out.
      return notBuilt(whyOf(needs!), true)
    } else if (open.some((q) => q.secret)) {
      return notBuilt('asked-for-a-secret')
    } else if (needs?.kind === 'token') {
      if (renewed) return notBuilt('token', true)
      renewed = true
      log('the token was refused: another, handed over, and carried on')
      await handOver(projectOf(f).projectId!, field(f, 'conversation', 'title'))
      must(
        log,
        'carry on',
        await owner.call('POST', `/api/conversations/${id}/build`, {}),
      )
      // Refused again, it reads the same: the next read is acted on.
      last = ''
    } else if (needs !== null) {
      // A checkpoint is a round that spent its cap: named apart from the other not-built.
      return notBuilt(needs.kind === 'checkpoint' ? 'runaway:checkpoint' : whyOf(needs))
    } else if (open.length > 0) {
      const answers = await answer(
        open.map((q) => ({ id: q.id, ask: q.ask, choices: null })),
      )
      log(`the round asks: ${short(open.map((q) => q.ask))}; answered ${short(answers)}`)
      for (const q of open) {
        const words = answers[q.id]
        if (words === undefined) throw new Error(`no answer to the round's "${q.ask}"`)
        sent.add(q.id)
        must(
          log,
          'the answer',
          await owner.call('POST', `/api/conversations/${id}/answers`, {
            questionId: q.id,
            words,
          }),
        )
      }
    }
    await wait(pressed === undefined ? 4_000 : 1_000)
  }
  if (stateOf(at) === '') throw noState()
  return notBuilt('deadline')
}

/** Delete a project that never launched: the platform asks the second sign-in first. */
export async function removeProject(owner: Person, projectId: string): Promise<void> {
  await owner.stepUp('/')
  const answer = await owner.change('DELETE', `/v1/projects/${projectId}`)
  if (!ok(answer))
    throw new Error(`deleteProject ${projectId}: ${answer.status} ${short(answer.body)}`)
}
