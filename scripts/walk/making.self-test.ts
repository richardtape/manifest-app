/**
 * `making.ts`'S OWN PROOF: a pretend server, strict where ours is, plays one conversation
 * from the description to the built app, and `makeApp` drives it. Nothing of ours runs, and
 * our store is never read: the refusals are handed in.
 *
 *   node scripts/walk/making.self-test.ts [out-directory]
 */
import { mkdtempSync } from 'node:fs'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import {
  makeApp,
  removeProject,
  type Agreement,
  type Asking,
  type Listed,
  type Made,
  type Question,
  type Story,
} from './making.ts'
import { Report } from './report.ts'
import { signIn, type Person } from './sign-in.ts'

const out = process.argv[2] ?? mkdtempSync(join(tmpdir(), 'making-self-test-'))
const report = new Report(out)
const same = (name: string, got: unknown, want: unknown) =>
  report.check(name, isDeepStrictEqual(got, want), `got ${JSON.stringify(got)}`)

interface Script {
  starter: string | null
  /** How the first round ends, once its question is dealt with. */
  ending:
    | 'built'
    | 'stalled'
    | 'cannot'
    | 'secret'
    | 'interrupted'
    | 'stopped'
    | 'checkpoint'
    | 'unreachable'
  /** What an `unreachable` round needs, as the slower model's server says it; or its wait for a room. */
  needs?:
    | { what: 'model' | 'platform'; resumes?: true }
    | { kind: 'line'; place: number }
    | { kind: 'rooms' }
  /** An interrupted or stopped round that still has a secret question open. */
  withSecret?: true
  /**
   * The plan's step, said in frames of its own after the state: waiting for our models (in the
   * state's chunk, or its line cut across two), or at work (`now`), and then the plan arrives.
   */
  planStep?: 'waiting' | 'waiting-split' | 'now'
  /** A step refused, as the page says it, with [Try again]: which, and how many times. */
  refuse?: {
    at: 'describing' | 'questions' | 'stories' | 'planning' | 'blueprint'
    times: number
    /** The rule the model's answer broke, as our store keeps it. */
    reason?: string
    /** Default MODEL_ANSWER_INVALID. */
    code?: string
  }
  /** Reads of the conversation before each refusal is kept: 0, at once. */
  lands?: number
  /** Refusals kept against the conversation before this run. */
  old?: number
  /** One of our own server's answers is a 500. */
  broken?: 'intake' | 'events'
  /** The round never finishes. */
  endless?: boolean
  /** How many times the round's token is refused before it finishes. */
  tokenRefused?: number
  /** The intake answers nothing: its work was lost, with no problem kept. */
  lost?: boolean
  /** The conversation is found naming, its names offered: a run stopped there. */
  naming?: boolean
  /** Milliseconds after which the conversation can no longer be read. */
  dropsAfter?: number
  /** No slug given: `makeApp` takes an offered name's. */
  offered?: boolean
  /** The slugs that do not check free. */
  unavailable?: string[]
  onSlug?: (slug: string, posted: () => boolean) => Promise<void>
  /** How many rounds of questions before the list. Default 1. */
  rounds?: number
  /** An edit to the first list changes another line, so it is shown again. */
  revises?: true
}

const ADDRESS = 'https://reflect.apps.manifest.internal'
const CANNOT = 'We cannot send marks to Canvas.'
const PROJECT = '11111111-2222-4333-8444-555555555555'
/** The two sets of names our server offers, one for each time it is asked. */
const NAMES = [
  ['Reflections', 'Weekly', 'Journal'],
  ['Diary', 'Notebook', 'Margins'],
].map((set) => set.map((name) => ({ name, slug: name.toLowerCase() })))
const ALL = NAMES.flat().map((n) => n.slug)

const line = (id: string, text: string): Story => ({
  id,
  about: 'you',
  text,
  from: null,
  instead: null,
})
const LIST = [line('S1', 'Read them all.'), line('S2', 'Print them.')]

const read = (req: IncomingMessage) =>
  new Promise<string>((resolve) => {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => resolve(body))
  })

/** The pretend server for one conversation: what it was sent is kept, and it moves only on it. */
async function pretend(script: Script) {
  const posted: { method: string; path: string; body: unknown; key: boolean }[] = []
  const row = (code: string) => ({
    reason: null as string | null,
    reference: 'R-1',
    code,
    operation: 'conversation',
  })
  const refusals = Array.from({ length: script.old ?? 0 }, () => row('OLD'))
  /** Refusals still to come, and the reads before the one on its way is kept. */
  let toRefuse = script.refuse?.times ?? 0
  let landing: number | undefined
  const keep = () =>
    refusals.push({
      ...row(script.refuse?.code ?? 'MODEL_ANSWER_INVALID'),
      reason: script.refuse?.reason ?? null,
      ...(script.refuse?.at === 'blueprint'
        ? { operation: 'conversation blueprint' }
        : {}),
    })
  /** Whether this press is refused. */
  const refusing = (at: string) => {
    if (script.refuse?.at !== at || toRefuse === 0) return false
    toRefuse--
    if (script.lands) landing = script.lands
    else keep()
    return true
  }
  let state = script.naming ? 'naming' : 'describing'
  const began = Date.now()
  let tokenRefused = script.tokenRefused ?? 0
  const intake: Record<string, unknown> = {
    round: null,
    understood: null,
    stories: null,
    names: null,
    namesAsked: 0,
    blueprint: null,
    project: null,
  }
  if (script.naming) {
    intake['names'] = NAMES[0]
    intake['namesAsked'] = 1
  }
  let plan: unknown = null
  /** The project as `createProject` was asked for it. */
  let created: Record<string, unknown> = {}
  let round: Record<string, unknown> | null = null
  /** Frames read since the round began, and since its question was answered. */
  let working = 0
  let after = 0
  let answered = false
  /** Reads of the conversation while its plan's step is at work. */
  let planReads = 0

  const question = (id: string, more: Record<string, unknown>) => ({
    id,
    ask: `Ask ${id}`,
    default: null,
    answer: null,
    answered: false,
    secret: false,
    ...more,
  })
  const ROUND = {
    status: 'working',
    needs: null,
    reference: null,
    questions: [] as unknown[],
    draft: { address: ADDRESS, serving: true, lastAttempt: 'healthy' },
  }

  /** Another round: its question, and one our second reader dropped. */
  const ask = () => {
    const round = Number(intake['round']) + 1
    state = 'questions'
    intake['round'] = round
    intake['understood'] = {
      questions: [{ id: 'q1', ask: `Round ${round}?`, choices: null }],
      dropped: [{ ask: `Which CWL, ${round}?`, why: 'known' }],
      audience: { scale: 'class', burst: 'steady' },
    }
  }
  const list = (changed: string[] = []) => {
    const before = intake['stories'] as { version: number } | null
    state = 'stories'
    intake['stories'] = { version: (before?.version ?? 0) + 1, list: LIST, changed }
  }
  /** The list, as our server takes an answer to it: only of the version it holds. */
  const stale = (body: Record<string, unknown> | undefined) =>
    state !== 'stories' ||
    body?.['version'] !== (intake['stories'] as { version: number }).version

  const written = () => {
    state = 'plan-ready'
    plan = {
      version: 2,
      plan: {
        studentsSee: 'A box to write in',
        onlyYouKnow: [{ id: 'p1', ask: 'Which day?' }],
      },
    }
  }

  /** One frame further on: the round's question arrives under an unchanged state. */
  const move = () => {
    if (landing !== undefined && --landing === 0) {
      landing = undefined
      keep()
    }
    if (state === 'planning' && script.planStep === 'now' && ++planReads === 3) written()
    if (state !== 'building' || round === null || script.endless) return
    const asks = [
      question('r-default', { default: 'Mondays' }),
      question('r-done', { answered: true, answer: 'Yes' }),
      question('r-open', { secret: script.ending === 'secret' }),
    ]
    if (!answered) {
      if (++working === 3) {
        round = { ...ROUND, questions: asks }
        if (script.withSecret)
          round = {
            ...ROUND,
            status: script.ending,
            questions: [question('r-open', { secret: true })],
          }
        // A round keeps problems of its own as it goes: no [Try again] answers them.
        refusals.push(row('BUILD_FAILED'))
      }
      if (script.ending === 'secret') return
    } else if (++after === 3) {
      // Until now the frame still showed the question unanswered.
      if (tokenRefused > 0) {
        tokenRefused--
        round = {
          ...ROUND,
          status: 'needs-you',
          needs: { kind: 'token' },
        }
      } else if (script.ending === 'checkpoint')
        round = {
          ...ROUND,
          status: 'needs-you',
          needs: { kind: 'checkpoint', capUsd: 2, monthLeftUsd: 5 },
        }
      else if (script.ending === 'interrupted' || script.ending === 'stopped')
        round = { ...ROUND, status: script.ending }
      else if (script.ending === 'unreachable')
        round = {
          ...ROUND,
          status: 'needs-you',
          needs: { kind: 'unreachable', ...script.needs },
        }
      else if (script.ending === 'stalled')
        round = {
          ...ROUND,
          status: 'needs-you',
          needs: { kind: 'stalled', why: 'quiet' },
          reference: 'ABCD-1234',
        }
      else {
        state = 'built'
        round = {
          ...ROUND,
          status: 'done',
          needs: script.ending === 'cannot' ? { kind: 'cannot', what: CANNOT } : null,
        }
      }
    }
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x')
    const path = url.pathname
    const method = req.method ?? 'GET'
    const text = await read(req)
    const body = (text === '' ? undefined : JSON.parse(text)) as
      Record<string, unknown> | undefined
    const json = (status: number, answer: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(answer))
    }
    if (path === '/auth/login' || path === '/auth/step-up') {
      if (path === '/auth/step-up') posted.push({ method, path, body, key: false })
      res.writeHead(302, { location: '/auth/done' })
      return res.end()
    }
    if (path === '/auth/done') {
      res.writeHead(200, { 'set-cookie': 'manifest_session=s1; Path=/' })
      return res.end('in')
    }
    if (method !== 'GET') {
      if (req.headers.origin !== origin) return json(403, { error: { code: 'ORIGIN' } })
      posted.push({ method, path, body, key: !!req.headers['idempotency-key'] })
    }
    const call = `${method} ${path}`
    if (method === 'GET' && path.startsWith('/v1/slugs/')) {
      const slug = path.slice('/v1/slugs/'.length)
      return json(200, { slug, available: !script.unavailable?.includes(slug) })
    }
    switch (call) {
      case 'GET /v1/me':
        return json(200, { displayName: 'Test Colleague' })
      case 'POST /api/conversations':
        return json(201, { id: 'c1' })
      case 'POST /v1/intake-sessions':
        return json(201, {
          session: { id: 'i1', model: 'm', expiresAt: '2030-01-01T00:00:00Z' },
          key: 'k',
          baseUrl: 'http://gateway',
        })
      case 'POST /api/conversations/c1/intake-key':
      case 'DELETE /v1/intake-sessions/i1':
        res.writeHead(204)
        return res.end()
      case 'GET /api/conversations/c1/events': {
        if (
          script.broken === 'events' ||
          Date.now() - began >= (script.dropsAfter ?? Infinity)
        )
          return json(500, { error: { code: 'INTERNAL' } })
        move()
        const frame = {
          conversation: {
            id: 'c1',
            title: 'First build',
            state,
            projectId: intake['project'] === null ? null : PROJECT,
          },
          intake,
          plan,
          round,
        }
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        const data = (one: unknown) => `data: ${JSON.stringify(one)}\n\n`
        if (state !== 'planning' || script.planStep === undefined)
          return res.write(data(frame))
        const step = data({
          kind: 'step',
          step: 'writing',
          ...(script.planStep === 'now'
            ? { state: 'now' }
            : { state: 'waiting', reference: 'WAIT-1234' }),
        })
        if (script.planStep !== 'waiting-split') return res.write(data(frame) + step)
        res.write(`${data(frame)}: keep-alive\n\n${step.slice(0, 20)}`)
        return setTimeout(() => res.write(step.slice(20)), 5)
      }
      case 'POST /api/conversations/c1/intake':
        if (script.broken === 'intake') return json(500, { error: { code: 'INTERNAL' } })
        if (script.lost) return json(202, {})
        if (state === 'questions' && body?.['round'] !== intake['round'])
          return json(409, { error: { code: 'QUESTIONS_CHANGED' } })
        if (refusing(state)) return json(202, {})
        if (state === 'describing') {
          state = 'questions'
          intake['round'] = 1
          intake['understood'] = {
            questions: [
              { id: 'q1', ask: 'How many?', choices: ['Thirty', 'A hundred'] },
              { id: 'q2', ask: 'When?', choices: null },
            ],
            audience: { scale: 'class', burst: 'steady' },
          }
        } else if (
          intake['stories'] === null &&
          Number(intake['round']) < (script.rounds ?? 1)
        )
          ask()
        else list()
        return json(202, {})
      case 'POST /api/conversations/c1/stories':
        if (stale(body)) return json(409, { error: { code: 'STORIES_CHANGED' } })
        if (refusing('stories')) return json(202, {})
        if (script.revises && body?.['version'] === 1) list(['S2'])
        else state = 'naming'
        return json(202, {})
      case 'POST /api/conversations/c1/stories/wrong':
        if (stale(body)) return json(409, { error: { code: 'STORIES_CHANGED' } })
        ask()
        return json(202, {})
      case 'POST /api/conversations/c1/names':
        // As ours: at most two rounds, and the state does not move.
        if (intake['namesAsked'] === 2)
          return json(409, { error: { code: 'NAMES_EXHAUSTED' } })
        intake['names'] = NAMES[intake['namesAsked'] as number]
        intake['namesAsked'] = (intake['namesAsked'] as number) + 1
        return json(202, {})
      case 'GET /v1/blueprints':
        // As ours: the first listed is a fixture with no CWL sign-in.
        return json(200, [
          { ref: 'fixture@1', provides: { authProviders: [] } },
          { ref: 'node-ts-mongo@1', provides: { authProviders: ['cwl'] } },
        ])
      case 'POST /api/conversations/c1/blueprint':
        if (refusing('blueprint')) return json(202, {})
        intake['blueprint'] = {
          blueprint: 'node-ts-mongo@1',
          starter: script.starter,
          why: 'It fits',
        }
        return json(202, {})
      case 'POST /v1/projects':
        created = body ?? {}
        return json(201, { id: PROJECT })
      case `POST /v1/projects/${PROJECT}/tokens`:
        return json(201, { secret: 't', token: { id: 't1' } })
      case 'POST /api/conversations/c1/project':
        // A token handed over for a project already tied moves nothing.
        if (intake['project'] !== null) {
          res.writeHead(204)
          return res.end()
        }
        state = 'making'
        intake['project'] = {
          id: PROJECT,
          name: created['name'],
          slug: created['slug'],
        }
        return json(202, {})
      case 'POST /api/conversations/c1/plan':
        // As ours: `planning` while it writes, and there still when it is refused.
        state = 'planning'
        if (refusing(state)) return json(202, {})
        if (script.planStep === undefined) written()
        // As the slower model's: a wait keeps its problem, though nothing is refused.
        else if (script.planStep !== 'now')
          refusals.push({ ...row('MODEL_UNREACHABLE'), reference: 'WAIT-1234' })
        return json(202, {})
      case 'POST /api/conversations/c1/plan/agree':
        state = 'building'
        round = ROUND
        return json(202, {})
      case 'POST /api/conversations/c1/build':
        // Refused again before any read saw it working, or carried on.
        if (tokenRefused > 0) tokenRefused--
        else {
          round = ROUND
          after = 0
        }
        return json(202, {})
      case 'POST /api/conversations/c1/answers':
        answered = true
        // The frame moves on before it says the question is answered: it must not be sent again.
        round = { ...round, status: 'paused' }
        return json(202, {})
      case `GET /v1/projects/${PROJECT}`:
        return json(200, { id: PROJECT })
      case `DELETE /v1/projects/${PROJECT}`:
        return json(200, { id: PROJECT, state: 'deleted' })
      case 'DELETE /v1/projects/launched':
        return json(409, { error: { code: 'PROJECT_LAUNCHED_NOT_DELETABLE' } })
    }
    return json(404, { error: { code: 'NOT_FOUND' } })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const owner: Person = await signIn({ app: origin, user: 'colleague' })
  return {
    origin,
    owner,
    posted,
    refusals,
    bodies: (path: string) => posted.filter((p) => p.path === path).map((p) => p.body),
    close: () => {
      server.closeAllConnections()
      server.close()
    },
  }
}

/** `makeApp` against one script, its answers naming the question each is for. */
async function run(
  script: Script,
  more: {
    resume?: string
    deadlineMs?: number
    pace?: number
    stopAt?: 'stories'
    /** What is said to each list, in turn; the last is said again. */
    says?: Agreement[]
  } = {},
) {
  const { says, stopAt, ...rest } = more
  const server = await pretend(script)
  const asked: Question[][] = []
  const heard: string[] = []
  const lines: string[] = []
  // A run that never ends fails the checks that read it, by name.
  const lists: Story[][] = []
  const options = {
    owner: server.owner,
    app: server.origin,
    ...(script.offered ? {} : { slug: 'making-self-test' }),
    onSlug: async (slug: string) => {
      heard.push(`slug ${slug}`)
      await script.onSlug?.(slug, () => server.bodies('/v1/projects').length > 0)
    },
    words: 'A page for reflections',
    answer: async (questions: Question[]) => {
      asked.push(questions)
      return Object.fromEntries(questions.map((q) => [q.id, `My ${q.id}`]))
    },
    ...(says === undefined
      ? {}
      : {
          agreeStories: async (stories: Story[]) => {
            lists.push(stories)
            return says[Math.min(lists.length, says.length) - 1]!
          },
        }),
    log: (line: string) => void lines.push(line),
    onConversation: (id: string) => void heard.push(`conversation ${id}`),
    onProject: (id: string, name: string) => void heard.push(`project ${id} ${name}`),
    onPlan: (words: string) => void heard.push(`plan ${words}`),
    problems: () => server.refusals,
    pace: 0.005,
    deadlineMs: 3_000,
    ...rest,
  }
  const making: Promise<Made | Listed> =
    stopAt === undefined ? makeApp(options) : makeApp({ ...options, stopAt })
  const ended = await making
    .catch((e: Error) => ({ error: e.message }))
    .finally(server.close)
  // What it asked is checked by itself: its waits are never the same twice.
  let asking: Asking | undefined
  let made: Omit<Made, 'asking'> | { error: string } | undefined
  let listed: Listed | undefined
  if ('error' in ended) made = ended
  else {
    asking = ended.asking
    if ('list' in ended) listed = ended
    else {
      const { asking: _asked, ...without } = ended
      void _asked
      made = without
    }
  }
  return {
    ...server,
    made: (made ?? { error: 'stopped at the list' }) as
      | (Made extends infer M ? (M extends Made ? Omit<M, 'asking'> : never) : never)
      | { error: string },
    listed,
    asking,
    lists,
    asked,
    heard,
    lines,
  }
}

const ANSWERS = '/api/conversations/c1/answers'

// ---- built, with a starter, after one refusal ----

const built = await run({
  starter: 'reflections',
  ending: 'built',
  refuse: { at: 'describing', times: 1 },
})
same('answer is asked the intake, the plan, then the round, once each', built.asked, [
  [
    { id: 'q1', ask: 'How many?', choices: ['Thirty', 'A hundred'] },
    { id: 'q2', ask: 'When?', choices: null },
  ],
  [{ id: 'p1', ask: 'Which day?', choices: null }],
  [{ id: 'r-open', ask: 'Ask r-open', choices: null }],
])
same(
  'the intake posts what answer returned, after [Try again]',
  built.bodies('/api/conversations/c1/intake'),
  [{}, {}, { round: 1, answers: { q1: 'My q1', q2: 'My q2' } }],
)
same(
  'a refusal hands the intake key again',
  built.bodies('/api/conversations/c1/intake-key').length,
  2,
)
same(
  'the plan is agreed with what answer returned',
  built.bodies('/api/conversations/c1/plan/agree'),
  [{ version: 2, answers: { p1: 'My p1' } }],
)
same(
  "the round's question is sent once, with what answer returned",
  built.bodies(ANSWERS),
  [{ questionId: 'r-open', words: 'My r-open' }],
)
same('the starter the blueprint agent chose is sent', built.bodies('/v1/projects'), [
  {
    slug: 'making-self-test',
    name: 'Reflections',
    blueprint: 'node-ts-mongo@1',
    starter: 'reflections',
    audience: { scale: 'class', burst: 'steady' },
  },
])
same('built, at the draft’s address', built.made, {
  built: true,
  conversationId: 'c1',
  projectId: PROJECT,
  name: 'Reflections',
  address: ADDRESS,
  starter: 'reflections',
  cannot: null,
  slug: 'making-self-test',
  firstName: false,
  retries: 1,
})
same(
  'the caller hears the conversation, the slug, the project and the plan',
  built.heard,
  [
    'conversation c1',
    'slug making-self-test',
    `project ${PROJECT} Reflections`,
    'plan A box to write in · Which day?',
  ],
)

// ---- the questions, and the list ----

const STORIES = '/api/conversations/c1/stories'
const NO_EDITS = { changed: {}, removed: [], added: [] }
const counts = (r: Awaited<ReturnType<typeof run>>) => {
  const { waits, agreedAt, readings, ...rest } = r.asking!
  return {
    ...rest,
    waits: waits.length,
    agreed: agreedAt !== null,
    readings: readings.length,
  }
}
same('with nobody to read it, the list is agreed as it stands', built.bodies(STORIES), [
  { version: 1, ...NO_EDITS },
])
same(
  'what it asked is counted: at intake, on the plan, and in the build',
  counts(built),
  {
    rounds: 1,
    questions: 2,
    planQuestions: 1,
    buildQuestions: 3,
    edits: 0,
    notIt: 0,
    waits: 3,
    agreed: true,
    readings: 1,
  },
)

const EDITS = {
  changed: { S1: 'Read them by week.' },
  removed: ['S2'],
  added: [{ about: 'you' as const, text: 'Mark them.' }],
}
const edited = await run({ starter: null, ending: 'built' }, { says: [EDITS] })
same('the list is read, and its edits are posted as they were made', edited.lists, [LIST])
same('to the version that was read', edited.bodies(STORIES), [{ version: 1, ...EDITS }])
same('and counted', edited.asking?.edits, 3)

const reread = await run(
  { starter: null, ending: 'built', revises: true },
  { says: [EDITS, NO_EDITS] },
)
same(
  'a list that comes back is read again, and agreed at its new version',
  [reread.lists.length, reread.bodies(STORIES), reread.asking?.edits],
  [
    2,
    [
      { version: 1, ...EDITS },
      { version: 2, ...NO_EDITS },
    ],
    3,
  ],
)

const four = await run({ starter: null, ending: 'built', rounds: 4 })
same(
  'a fourth round is answered',
  [four.bodies('/api/conversations/c1/intake').at(-1), counts(four).rounds],
  [{ round: 4, answers: { q1: 'My q1' } }, 4],
)
same(
  'each reading is kept, with what it dropped and why',
  four.asking?.readings.map((r) => [r.round, r.questions.length, r.dropped]),
  [
    [1, 2, []],
    [2, 1, [{ ask: 'Which CWL, 2?', why: 'known' }]],
    [3, 1, [{ ask: 'Which CWL, 3?', why: 'known' }]],
    [4, 1, [{ ask: 'Which CWL, 4?', why: 'known' }]],
  ],
)

const wrong = await run(
  { starter: null, ending: 'built' },
  { says: [{ ...NO_EDITS, wrong: 'It is for my TAs.' }, NO_EDITS] },
)
same(
  'That’s not it is posted once, with its words; its round is answered, and the new list agreed',
  [
    wrong.bodies(`${STORIES}/wrong`),
    wrong.bodies('/api/conversations/c1/intake').at(-1),
    wrong.bodies(STORIES),
    [wrong.asking?.notIt, wrong.asking?.rounds, wrong.asking?.questions],
  ],
  [
    [{ version: 1, words: 'It is for my TAs.', ...NO_EDITS }],
    { round: 2, answers: { q1: 'My q1' } },
    [{ version: 2, ...NO_EDITS }],
    [1, 2, 3],
  ],
)

const again = await run(
  { starter: null, ending: 'built', refuse: { at: 'stories', times: 1 } },
  { says: [EDITS] },
)
same(
  'a list refused is pressed again with the same edits, read once and counted once',
  [again.bodies(STORIES), again.lists.length, again.asking?.edits],
  [
    [
      { version: 1, ...EDITS },
      { version: 1, ...EDITS },
    ],
    1,
    3,
  ],
)

const stopped = await run(
  { starter: null, ending: 'built', rounds: 2 },
  { stopAt: 'stories', says: [EDITS] },
)
same(
  'stopAt answers the list, and what came before it',
  [
    stopped.listed?.conversationId,
    stopped.listed?.list,
    stopped.listed?.retries,
    stopped.asking?.rounds,
    stopped.asking?.waits.length,
  ],
  ['c1', LIST, 0, 2, 3],
)
same(
  'and it agrees nothing, names nothing and makes no project, and its intake session is ended',
  [STORIES, '/api/conversations/c1/names', '/v1/projects', '/v1/intake-sessions/i1'].map(
    (path) => stopped.bodies(path).length,
  ),
  [0, 0, 0, 1],
)

// ---- built, no starter, something it could not do ----

const cannot = await run({ starter: null, ending: 'cannot' })
report.check(
  'no starter: the key is left out',
  cannot.bodies('/v1/projects').length === 1 &&
    !('starter' in (cannot.bodies('/v1/projects')[0] as object)),
  JSON.stringify(cannot.bodies('/v1/projects')),
)
same('built with a `cannot` is built, and says what', cannot.made, {
  built: true,
  conversationId: 'c1',
  projectId: PROJECT,
  name: 'Reflections',
  address: ADDRESS,
  starter: null,
  cannot: CANNOT,
  slug: 'making-self-test',
  firstName: false,
  retries: 0,
})

// ---- not built ----

const stalled = await run({ starter: 'reflections', ending: 'stalled' })
same('a round that needs them is not built, and says why', stalled.made, {
  built: false,
  conversationId: 'c1',
  projectId: PROJECT,
  why: 'stalled:quiet',
  ours: false,
  starter: 'reflections',
  slug: 'making-self-test',
  firstName: false,
  retries: 0,
  stoppedAt: 'build',
})

const secret = await run({ starter: null, ending: 'secret' })
same('a secret is not ours to answer', secret.made, {
  built: false,
  conversationId: 'c1',
  projectId: PROJECT,
  why: 'asked-for-a-secret',
  ours: false,
  starter: null,
  slug: 'making-self-test',
  firstName: false,
  retries: 0,
  stoppedAt: 'build',
})
same('and nothing is sent for it', secret.bodies(ANSWERS), [])

// ---- the slug, when none is given ----

/** What was asked for: the project's name and slug, and the names' `taken` each time. */
const chose = (r: Awaited<ReturnType<typeof run>>) => ({
  project: r
    .bodies('/v1/projects')
    .map((b) => b as { name: string; slug: string })
    .map((b) => `${b.name} at ${b.slug}`),
  taken: r
    .bodies('/api/conversations/c1/names')
    .map((b) => (b as { taken: string[] }).taken),
  made:
    'error' in r.made
      ? r.made.error
      : { built: r.made.built, slug: r.made.slug, firstName: r.made.firstName },
})
const offered = (unavailable: string[]) =>
  run({ starter: null, ending: 'built', offered: true, unavailable })

same('the first offered name is free: its own slug', chose(await offered([])), {
  project: ['Reflections at reflections'],
  taken: [[]],
  made: { built: true, slug: 'reflections', firstName: true },
})
same(
  'the first is taken: the next free name, with its own slug',
  chose(await offered(['reflections'])),
  {
    project: ['Weekly at weekly'],
    taken: [[]],
    made: { built: true, slug: 'weekly', firstName: false },
  },
)
same(
  'all are taken: asked again with them as `taken`, and the new names are seen',
  chose(await offered(['reflections', 'weekly', 'journal'])),
  {
    project: ['Diary at diary'],
    taken: [[], ['reflections', 'weekly', 'journal']],
    made: { built: true, slug: 'diary', firstName: false },
  },
)
const none = await offered(ALL)
same('names run out after two rounds: not built, and says so', none.made, {
  built: false,
  conversationId: 'c1',
  projectId: null,
  why: 'no-free-name',
  ours: false,
  starter: null,
  slug: null,
  firstName: false,
  retries: 0,
  stoppedAt: 'intake',
})
same('no third round is asked, and nothing is created', chose(none), {
  project: [],
  taken: [[], ['reflections', 'weekly', 'journal']],
  made: { built: false, slug: null, firstName: false },
})
same(
  'a given slug wins over every offered one, with the first offered name',
  chose(await run({ starter: null, ending: 'built', unavailable: ALL })),
  {
    project: ['Reflections at making-self-test'],
    taken: [[]],
    made: { built: true, slug: 'making-self-test', firstName: false },
  },
)

let postedDuring: boolean | undefined
await run({
  starter: null,
  ending: 'built',
  offered: true,
  onSlug: async (_slug, posted) => {
    await new Promise((resolve) => setTimeout(resolve, 100))
    postedDuring = posted()
  },
})
same('onSlug is awaited before the project is made', postedDuring, false)

const unwritten = await run({
  starter: null,
  ending: 'built',
  offered: true,
  onSlug: () => Promise.reject(new Error('could not write it down')),
})
same('onSlug throws: no project is made', chose(unwritten), {
  project: [],
  taken: [[]],
  made: 'could not write it down',
})

// ---- refusals, the deadline, and our own faults ----

const count = (r: Awaited<ReturnType<typeof run>>, path: string) => r.bodies(path).length
const INTAKE = '/api/conversations/c1/intake'
const outcome = (r: Awaited<ReturnType<typeof run>>) =>
  'error' in r.made ? r.made.error : r.made.built ? 'built' : r.made.why
const retried = (r: Awaited<ReturnType<typeof run>>) =>
  'error' in r.made ? r.made.error : r.made.retries
const AGAIN = { round: 1, answers: { q1: 'My q1', q2: 'My q2' } }

// Walk 4 on 7100: round 2 refused after the first look.
const late = await run({
  starter: null,
  ending: 'built',
  lands: 3,
  refuse: { at: 'questions', times: 1 },
})
same(
  'a refusal that lands late is retried with the same answers, and it is built',
  [outcome(late), late.bodies(INTAKE).slice(1), late.asked.length],
  ['built', [AGAIN, AGAIN], 3],
)
same('and it says it was asked again once', retried(late), 1)
const twice = await run({
  starter: null,
  ending: 'built',
  lands: 3,
  refuse: { at: 'describing', times: 2 },
})
same(
  'each refusal is counted once: two are retried, one press each',
  [outcome(twice), count(twice, INTAKE), retried(twice)],
  ['built', 4, 2],
)
const thrice = await run({
  starter: null,
  ending: 'built',
  lands: 3,
  refuse: { at: 'describing', times: 3 },
})
same('a third refusal is not built, and says its code', thrice.made, {
  built: false,
  conversationId: 'c1',
  projectId: null,
  why: 'refused:MODEL_ANSWER_INVALID',
  ours: false,
  starter: null,
  slug: null,
  firstName: false,
  retries: 2,
  stoppedAt: 'intake',
})
same('after two retries and no more', count(thrice, INTAKE), 3)
const planned = await run({
  starter: null,
  ending: 'built',
  lands: 3,
  refuse: { at: 'planning', times: 1 },
})
same(
  'a refused plan is asked again',
  [outcome(planned), count(planned, '/api/conversations/c1/plan'), retried(planned)],
  ['built', 2, 1],
)
const unplanned = await run({
  starter: null,
  ending: 'built',
  refuse: { at: 'planning', times: 3 },
})
same(
  'a plan refused three times stopped at the plan',
  'error' in unplanned.made || unplanned.made.built
    ? unplanned.made
    : [unplanned.made.why, unplanned.made.stoppedAt],
  ['refused:MODEL_ANSWER_INVALID', 'plan'],
)
const resumed = await run({ starter: null, ending: 'built', old: 3 }, { resume: 'c1' })
same(
  'a resume starts from the refusals it finds',
  [outcome(resumed), retried(resumed), count(resumed, '/api/conversations')],
  ['built', 0, 0],
)
same(
  "a round's own problems press nothing again",
  [count(cannot, '/api/conversations/c1/intake-key'), count(cannot, INTAKE)],
  [1, 2],
)

const endless = await run(
  { starter: 'reflections', ending: 'built', endless: true },
  { deadlineMs: 600 },
)
same('the deadline is an outcome, with what was made', endless.made, {
  built: false,
  conversationId: 'c1',
  projectId: PROJECT,
  why: 'deadline',
  ours: false,
  starter: 'reflections',
  slug: 'making-self-test',
  firstName: false,
  retries: 0,
  stoppedAt: 'build',
})
const faulty = await run({ starter: null, ending: 'built', broken: 'intake' })
report.check(
  'a 500 on our own call still throws',
  outcome(faulty).includes('500'),
  outcome(faulty),
)
const silent = await run(
  { starter: null, ending: 'built', broken: 'events' },
  { deadlineMs: 600 },
)
report.check(
  'a server that never says the state throws, not a deadline',
  outcome(silent).includes('no state'),
  outcome(silent),
)

// ---- our faults, and what the page does ----

const short_ = (r: Awaited<ReturnType<typeof run>>) =>
  'error' in r.made
    ? r.made.error
    : r.made.built
      ? { built: true, retries: r.made.retries, starter: r.made.starter }
      : {
          why: r.made.why,
          ours: r.made.ours,
          at: r.made.stoppedAt,
          retries: r.made.retries,
        }

for (const ending of ['interrupted', 'stopped'] as const)
  same(
    `a round ${ending} is our fault, and ends at once`,
    short_(await run({ starter: null, ending })),
    { why: ending, ours: true, at: 'build', retries: 0 },
  )
same(
  'intake that never moves is lost',
  short_(await run({ starter: null, ending: 'built', lost: true }, { pace: 0.001 })),
  { why: 'lost', ours: true, at: 'intake', retries: 0 },
)

const fallen = await run({
  starter: 'reflections',
  ending: 'built',
  refuse: { at: 'blueprint', times: 1 },
})
same(
  'a refused blueprint: the first that provides CWL, no starter, no retry',
  [
    short_(fallen),
    fallen
      .bodies('/v1/projects')
      .map((b) => b as { blueprint: string; starter?: string })
      .map((b) => [b.blueprint, 'starter' in b]),
    count(fallen, '/api/conversations/c1/blueprint'),
  ],
  [{ built: true, retries: 0, starter: null }, [['node-ts-mongo@1', false]], 1],
)

const BUILD = '/api/conversations/c1/build'
const HANDED = '/api/conversations/c1/project'
const renewed = await run({ starter: null, ending: 'built', tokenRefused: 1 })
same(
  'a refused token: another minted, handed over and carried on',
  [
    short_(renewed),
    count(renewed, `/v1/projects/${PROJECT}/tokens`),
    renewed.bodies(HANDED).map((b) => (b as { projectId: string }).projectId),
    renewed.bodies(BUILD),
  ],
  [{ built: true, retries: 0, starter: null }, 2, [PROJECT, PROJECT], [{}]],
)
const refusedAgain = await run({ starter: null, ending: 'built', tokenRefused: 2 })
same(
  'a token refused twice is our fault',
  [short_(refusedAgain), count(refusedAgain, BUILD)],
  [{ why: 'token', ours: true, at: 'build', retries: 0 }, 1],
)

const midway = await run(
  { starter: null, ending: 'built', naming: true, offered: true },
  { resume: 'c1' },
)
same(
  'a resume while naming needs a slug, and makes no project',
  [
    'error' in midway.made && midway.made.error.includes('slug'),
    count(midway, '/v1/projects'),
  ],
  [true, 0],
)

same(
  'one failed read at the deadline is the deadline, not a fault',
  short_(
    await run(
      { starter: null, ending: 'built', endless: true, dropsAfter: 500 },
      { deadlineMs: 600 },
    ),
  ),
  { why: 'deadline', ours: false, at: 'build', retries: 0 },
)
const from = Date.now()
const cut = await run(
  { starter: null, ending: 'built', endless: true, dropsAfter: 200 },
  { pace: 0.001 },
)
report.check(
  'reads failing for a long stretch throw, before the deadline',
  outcome(cut).includes('no state') && Date.now() - from < 2_000,
  outcome(cut),
)

same(
  'a checkpoint is a runaway, and the app’s own',
  short_(await run({ starter: null, ending: 'checkpoint' })),
  { why: 'runaway:checkpoint', ours: false, at: 'build', retries: 0 },
)
const broke = await run({
  starter: null,
  ending: 'built',
  refuse: { at: 'describing', times: 3, reason: 'an address twice' },
})
same(
  'a refusal with a reason says the rule that was broken',
  outcome(broke),
  'refused:MODEL_ANSWER_INVALID: an address twice',
)

// ---- a wait for our models is ours, seen at once ----

for (const [name, needs] of [
  ['that resumes by itself', { what: 'model', resumes: true }],
  ['that does not resume', { what: 'model' }],
  ['for the platform', { what: 'platform' }],
] as const)
  same(
    `a round unreachable ${name} is ours, and ends at once`,
    short_(await run({ starter: null, ending: 'unreachable', needs })),
    { why: `unreachable:${needs.what}`, ours: true, at: 'build', retries: 0 },
  )
for (const needs of [{ kind: 'line', place: 2 }, { kind: 'rooms' }] as const)
  same(
    `a round that waits for a room (${needs.kind}) is ours, and ends at once`,
    short_(await run({ starter: null, ending: 'unreachable', needs })),
    { why: needs.kind, ours: true, at: 'build', retries: 0 },
  )
for (const [name, planStep, more] of [
  ['in the state’s chunk', 'waiting', {}],
  // A slower pace: the quiet spell must outlast the gap between the two chunks.
  ['cut across two chunks', 'waiting-split', { pace: 0.05 }],
] as const) {
  const waiting = await run({ starter: null, ending: 'built', planStep }, more)
  same(
    `a plan step waiting, ${name}, is ours, and nothing is pressed again`,
    [short_(waiting), count(waiting, '/api/conversations/c1/plan')],
    [{ why: 'unreachable:model', ours: true, at: 'plan', retries: 0 }, 1],
  )
  report.check(
    `the waiting step’s reference is logged, ${name}`,
    waiting.lines.some((line) => /^the plan waits .*WAIT-1234/.test(line)),
    waiting.lines.at(-1) ?? '',
  )
}
same(
  'a plan step at work is no wait, and the app is built',
  short_(await run({ starter: null, ending: 'built', planStep: 'now' })),
  { built: true, retries: 0, starter: null },
)
same(
  'models unreachable at a third refusal are ours',
  short_(
    await run({
      starter: null,
      ending: 'built',
      refuse: { at: 'describing', times: 3, code: 'MODEL_UNREACHABLE' },
    }),
  ),
  { why: 'refused:MODEL_UNREACHABLE', ours: true, at: 'intake', retries: 2 },
)
for (const ending of ['interrupted', 'stopped'] as const) {
  const cut = await run({ starter: null, ending, withSecret: true })
  same(
    `a round ${ending} with a secret question open is our fault, not the secret’s`,
    short_(cut),
    { why: ending, ours: true, at: 'build', retries: 0 },
  )
}

// ---- removing the project ----

const removing = await pretend({ starter: null, ending: 'built' })
await removeProject(removing.owner, PROJECT)
same(
  'removeProject steps up, then deletes with an idempotency key',
  removing.posted.map((p) => `${p.method} ${p.path} ${p.key}`),
  ['GET /auth/step-up false', `DELETE /v1/projects/${PROJECT} true`],
)
const refused = await removeProject(removing.owner, 'launched').then(
  () => 'resolved',
  (e: Error) => e.message,
)
report.check(
  'a refused removal throws, saying why',
  refused.includes('PROJECT_LAUNCHED_NOT_DELETABLE'),
  refused,
)
removing.close()

report.finish()
