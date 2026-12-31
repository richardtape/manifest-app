import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { OURS_FOR_EVERYBODY } from '../builders/choice.js'
import { buildServer } from '../app.js'
import type { Config } from '../config.js'
import { ModelError, type Message, type Model } from '../model/client.js'
import { scripted } from '../model/scripted.js'
import type { AgentSessions } from '../platform/agent-sessions.js'
import type { Authoring } from '../platform/authoring.js'
import type { Projects } from '../platform/project.js'
import { idleKeeper, type Keeper } from '../keeping/keeper.js'
import { PlatformRefusal } from '../platform/refusal.js'
import type { Source } from '../platform/source.js'
import { openStore, type Store } from '../store/db.js'
import { dumpAll, scratchDir } from '../store/testing.js'
import type { AnswerRow, DraftView } from './progress.js'
import {
  ALICE,
  AS_ALICE,
  AS_BOB,
  AS_DANA,
  BOB,
  DANA,
  fakeControlPlane,
} from './testing.js'

/**
 * F5b TASK 5: THE ROUTES OF PRIVACY ANSWERS (Decisions 7, 8 and 10). The page drafts the assessment
 * in the person's session (our server may never read a launch record: `launch-actions.test.ts`),
 * mints our agent's token, and hands us both: we check the token is this project's, keep the
 * draft's gaps, and suggest on the person's agent session, which they pay for. The answers are kept
 * for the app's kept members, who edit them as they type. The platform is a set of recording fakes
 * (ORIENTATION §7: assert what was sent).
 */
const ORIGIN = 'https://app.manifest.internal'
const GATEWAY = 'http://127.0.0.1:7106/v1'
const PROJECT_ID = '22222222-2222-4222-8222-222222222222'
const OTHER_ID = '33333333-3333-4333-8333-333333333333'
const TOKEN_ID = '0f000000-0000-4000-8000-00000000000d'
const TOKEN = 'mft_0f00000000004000800000000000000d_the-agents-secret'
const KEY = 'sk-test-the-sessions-key'
const PROJECT = {
  id: PROJECT_ID,
  name: 'Reading responses',
  slug: 'reading-responses',
  blueprint: 'node-ts-mongo@1',
}
const GENERATED = '2026-10-03T16:30:00.000Z'
const COMMIT = 'c'.repeat(40)
const DRAFT: DraftView = {
  generatedAt: GENERATED,
  sections: [
    {
      id: 'collected',
      title: 'What personal information is collected',
      facts: ['Each person’s email address, to contact them.'],
      gaps: [
        { key: 'collected.app-data', ask: 'What the app keeps in its own database.' },
      ],
    },
    {
      id: 'stored',
      title: 'Where it is stored',
      facts: ['A database Manifest keeps for the app.'],
      gaps: [{ key: 'stored.staging-cover', ask: 'Whether this covers staging.' }],
    },
    {
      id: 'hosting',
      title: 'Hosting and jurisdiction',
      facts: [],
      gaps: [{ key: 'hosting.production', ask: 'Where UBC will host it.' }],
    },
  ],
}
const SUGGESTED = {
  answers: [
    { gap: 0, answer: 'Each student’s name and the responses they post.' },
    { gap: 1, answer: null },
    { gap: 2, answer: null },
  ],
}
const PLAN_MD = '# Reading responses\n\n## What it keeps\n\nThe text students write.'

let platform: Awaited<ReturnType<typeof fakeControlPlane>>
beforeAll(async () => {
  platform = await fakeControlPlane()
})
afterAll(() => platform.close())

const cleanups: (() => Promise<unknown> | void)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

type Call = [string, ...unknown[]]
type File = { path: string; size: number; binary?: boolean; content?: string }

/** The app's files at its newest commit (S1: M5's measured app: the starter, its manifest first). */
const STARTER: File[] = [
  { path: 'README.md', size: 900 },
  { path: 'auth/ubcshib.js', size: 4_000 },
  { path: 'package-lock.json', size: 40_000 },
  { path: 'server.js', size: 9_000 },
  { path: 'manifest.yaml', size: 700 },
  { path: 'docs/plan.md', size: 600 },
  { path: 'public/logo.png', size: 3_000, binary: true },
  { path: 'auth/attributes.js', size: 1_200 },
  { path: 'ai/llm.js', size: 2_000 },
  { path: 'package.json', size: 500 },
]

function fakes(
  options: {
    model?: Model
    /** What `getProject` answers this token: the project, another, or a refusal. */
    read?: () => Promise<typeof PROJECT>
    budget?: () => Promise<Awaited<ReturnType<AgentSessions['budget']>>>
    start?: () => Promise<Awaited<ReturnType<AgentSessions['start']>>>
    files?: File[]
    plan?: string | null
    /** The review's Minor 8: the tree at a named commit refused, as the platform no longer finds it. */
    lost?: boolean
  } = {},
) {
  const calls: Call[] = []
  const files = options.files ?? STARTER
  const sessions: AgentSessions = {
    budget: (token) => {
      calls.push(['budget', token])
      return (
        options.budget?.() ??
        Promise.resolve({
          monthlyUsd: 10,
          remainingUsd: 9,
          resetsAt: '2026-11-01T00:00:00.000Z',
        })
      )
    },
    start: (token, projectId, name) => {
      calls.push(['start', token, projectId, name])
      return (
        options.start?.() ??
        Promise.resolve({
          sessionId: 'session-privacy',
          key: KEY,
          baseUrl: GATEWAY,
          models: ['default-chat', 'default-chat-large'],
          expiresAt: '2026-10-03T18:00:00.000Z',
          capUsd: 2,
        })
      )
    },
    list: () => Promise.resolve([]),
    end: (token, sessionId) => {
      calls.push(['end', token, sessionId])
      return Promise.resolve()
    },
  }
  const projects: Projects = {
    read: (token, projectId) => {
      calls.push(['read', token, projectId])
      return options.read?.() ?? Promise.resolve(PROJECT)
    },
    launched: () => Promise.resolve(false),
    knowledgePack: (token, blueprint) => {
      calls.push(['knowledgePack', token, blueprint])
      return Promise.resolve({
        text: '## AGENTS.md\n\nHow apps on this blueprint are built.',
        optional: [],
        installed: [],
      })
    },
  }
  const authoring: Authoring = {
    tree: () => Promise.reject(new Error('not asked')),
    commitPlan: () => Promise.reject(new Error('not asked')),
    readPackage: () => Promise.reject(new Error('not asked')),
    readManifest: () => Promise.reject(new Error('not asked')),
    readStories: () => Promise.reject(new Error('not asked')),
    readPlan: (token, projectId, ref) => {
      calls.push(['readPlan', token, projectId, ref])
      return Promise.resolve(options.plan === undefined ? PLAN_MD : options.plan)
    },
  }
  const source: Source = {
    tree: (token, projectId, ref) => {
      calls.push(['sourceTree', token, projectId, ...(ref === undefined ? [] : [ref])])
      if (ref !== undefined && options.lost === true)
        return Promise.reject(new PlatformRefusal('SOURCE_COMMIT_NOT_FOUND', 404))
      return Promise.resolve({
        commitSha: COMMIT,
        paths: files.map(({ path, size, binary = false }) => ({ path, size, binary })),
        truncated: false,
      })
    },
    file: (token, projectId, path, ref) => {
      calls.push(['file', token, projectId, path, ref])
      const file = files.find((one) => one.path === path)
      return Promise.resolve(
        file === undefined
          ? { unreadable: 'not-found' as const }
          : {
              content:
                file.content ?? `// ${path}\n`.padEnd(Math.min(file.size, 200), '.'),
            },
      )
    },
    commit: () => Promise.reject(new Error('our agent never commits')),
  }
  const used: [string, string][] = []
  const model = options.model ?? scripted({ privacy: [SUGGESTED] })
  const planModel = (key: string, name: string): Model => {
    used.push([key, name])
    return model
  }
  return { calls, sessions, projects, authoring, source, planModel, used, model }
}

/** Said to the model when it is not shown the whole plan. */
const LEFT_OUT = 'The rest of the plan is not shown to you'
const CAPABLE_SESSION = {
  sessionId: 'session-privacy',
  key: KEY,
  baseUrl: GATEWAY,
  models: ['default-chat-large'],
  expiresAt: '2026-10-03T18:00:00.000Z',
  capUsd: 2,
}

function setUp(
  options: Parameters<typeof fakes>[0] & {
    kept?: boolean
    store?: (store: Store) => Store
    /** Minors m152: the keeper, for a stranger's members read again. */
    keeper?: (store: Store) => Keeper
  } = {},
) {
  const { dir, remove } = scratchDir()
  const file = join(dir, 'app.sqlite')
  const opened = openStore(file)
  const store = options.store?.(opened) ?? opened
  const config: Config = {
    mode: 'edge',
    port: 7105,
    origin: ORIGIN,
    platformOrigin: platform.origin,
    sessionOrigin: platform.origin,
    modelGateway: GATEWAY,
    planModel: 'default-chat',
    smtpUrl: 'smtp://127.0.0.1:7111',
    mailFrom: 'Manifest <manifest@app.manifest.internal>',
    builderChoice: OURS_FOR_EVERYBODY,
    piPlace: 'rooms',
  }
  const fake = fakes(options)
  const app = buildServer(config, () => undefined, {
    store,
    projects: fake.projects,
    sessions: fake.sessions,
    authoring: fake.authoring,
    source: fake.source,
    planModel: fake.planModel,
    ...(options.keeper === undefined ? {} : { keeper: options.keeper(opened) }),
  })
  cleanups.push(
    () => app.close(),
    () => opened.close(),
    remove,
  )
  for (const person of [ALICE, BOB, DANA]) opened.rememberPerson(person)
  if (options.kept !== false)
    opened.putMembers(PROJECT_ID, [
      {
        userId: ALICE.id,
        role: 'owner',
        displayName: ALICE.displayName,
        email: ALICE.email,
      },
      {
        userId: BOB.id,
        role: 'collaborator',
        displayName: BOB.displayName,
        email: BOB.email,
      },
    ])
  return { app, store: opened, file, ...fake }
}

const suggest = (
  app: ReturnType<typeof setUp>['app'],
  body: unknown,
  { as = AS_ALICE, origin = ORIGIN, project = PROJECT_ID } = {},
) =>
  app.inject({
    method: 'POST',
    url: `/api/apps/${project}/assessment/suggestions`,
    headers: { cookie: as, origin, 'content-type': 'application/json' },
    payload: JSON.stringify(body),
  })
const read = (
  app: ReturnType<typeof setUp>['app'],
  { as = AS_ALICE, draft = GENERATED, project = PROJECT_ID } = {},
) =>
  app.inject({
    method: 'GET',
    url: `/api/apps/${project}/assessment?draft=${encodeURIComponent(draft)}`,
    headers: { cookie: as },
  })
const save = (
  app: ReturnType<typeof setUp>['app'],
  body: unknown,
  { as = AS_ALICE, origin = ORIGIN, project = PROJECT_ID } = {},
) =>
  app.inject({
    method: 'PUT',
    url: `/api/apps/${project}/assessment/answers`,
    headers: { cookie: as, origin, 'content-type': 'application/json' },
    payload: JSON.stringify(body),
  })

const BODY = { token: TOKEN, tokenId: TOKEN_ID, draft: DRAFT }
const codeOf = (response: { json: () => unknown }) =>
  (response.json() as { error: { code: string } }).error.code
const rowsOf = (file: string) => dumpAll(file)['assessment_answers']

/** A promise the test settles itself: a model still at work. */
function held<T>() {
  let settle!: (value: T) => void
  const promise = new Promise<T>((resolve) => (settle = resolve))
  return { promise, settle }
}

describe('POST …/assessment/suggestions: guarded, and held to its shape', () => {
  it('a change from another origin is refused, nothing stored, nothing asked', async () => {
    const { app, calls, file } = setUp()
    const response = await suggest(app, BODY, {
      origin: 'https://reading-responses.staging.manifest.internal',
    })
    expect(response.statusCode).toBe(403)
    expect(codeOf(response)).toBe('ORIGIN_REFUSED')
    expect(calls).toEqual([])
    expect(rowsOf(file)).toBe('[]')
  })

  it.each([
    ['nothing', undefined],
    ['no token', { draft: DRAFT }],
    ['no draft', { token: TOKEN }],
    ['a field more', { ...BODY, note: 'x' }],
    ['a token id its secret does not name', { ...BODY, tokenId: OTHER_ID }],
    ['a draft with no day', { ...BODY, draft: { ...DRAFT, generatedAt: 'yesterday' } }],
    [
      'seven sections',
      { ...BODY, draft: { ...DRAFT, sections: Array(7).fill(DRAFT.sections[2]) } },
    ],
    [
      'nine gaps in a section',
      {
        ...BODY,
        draft: {
          ...DRAFT,
          sections: [
            {
              ...DRAFT.sections[0]!,
              gaps: Array.from({ length: 9 }, (_, n) => ({
                key: `collected.${n}`,
                ask: 'Ask.',
              })),
            },
          ],
        },
      },
    ],
    [
      'a gap of 1,001 characters',
      {
        ...BODY,
        draft: {
          ...DRAFT,
          sections: [
            {
              ...DRAFT.sections[0]!,
              gaps: [{ key: 'collected.app-data', ask: 'x'.repeat(1_001) }],
            },
          ],
        },
      },
    ],
    [
      'a gap’s id twice',
      {
        ...BODY,
        draft: {
          ...DRAFT,
          sections: [
            {
              ...DRAFT.sections[0]!,
              gaps: [
                { key: 'collected.app-data', ask: 'One.' },
                { key: 'collected.app-data', ask: 'Two.' },
              ],
            },
          ],
        },
      },
    ],
  ])('%s: 400 REQUEST_INVALID, nothing stored, nothing asked', async (_, body) => {
    const { app, calls, file } = setUp()
    const response = await suggest(app, body)
    expect(response.statusCode).toBe(400)
    expect(codeOf(response)).toBe('REQUEST_INVALID')
    expect(calls).toEqual([])
    expect(rowsOf(file)).toBe('[]')
  })

  // MINORS m159: one fact too many, or too long, never sinks the request: the facts our agent is
  // given are the first 40 of a section, each at most 500 characters, the longer dropped.
  it('a section of 41 facts and a fact of 501 characters: suggested, the facts clipped and the long one dropped (minors m159)', async () => {
    const model = scripted({ privacy: [SUGGESTED] })
    const { app } = setUp({ model })
    const facts = ['x'.repeat(501), ...Array.from({ length: 41 }, (_, n) => `Fact ${n}.`)]
    const response = await suggest(app, {
      ...BODY,
      draft: {
        ...DRAFT,
        sections: [{ ...DRAFT.sections[0]!, facts }, ...DRAFT.sections.slice(1)],
      },
    })
    expect(response.statusCode).toBe(200)
    const said = model.calls[0]!.messages[1]!.content
    expect(said).toContain('Fact 39.')
    expect(said).not.toContain('Fact 40.')
    expect(said).not.toContain('x'.repeat(501))
  })

  it('a token whose project is another: 400 TOKEN_NOT_FOR_PROJECT, nothing stored and no session started', async () => {
    const { app, calls, file } = setUp({
      read: () => Promise.resolve({ ...PROJECT, id: OTHER_ID }),
    })
    const response = await suggest(app, BODY)
    expect(response.statusCode).toBe(400)
    expect(codeOf(response)).toBe('TOKEN_NOT_FOR_PROJECT')
    expect(calls.map(([name]) => name)).toEqual(['read'])
    expect(rowsOf(file)).toBe('[]')
    expect(dumpAll(file)['minted']).toBe('[]')
  })

  it.each([401, 403, 404])(
    'a token the platform refuses (%i): 400 TOKEN_NOT_FOR_PROJECT, with the platform’s request id',
    async (status) => {
      const { app, file } = setUp({
        read: () => Promise.reject(new PlatformRefusal('FORBIDDEN', status, 'req-1')),
      })
      const response = await suggest(app, BODY)
      expect(response.statusCode).toBe(400)
      expect(response.json()).toEqual({
        error: { code: 'TOKEN_NOT_FOR_PROJECT', platformRequestId: 'req-1' },
      })
      expect(rowsOf(file)).toBe('[]')
    },
  )

  it('the platform failing the read: 502 PLATFORM_UNAVAILABLE, nothing stored', async () => {
    const { app, file } = setUp({
      read: () => Promise.reject(new PlatformRefusal('INTERNAL', 500, 'req-2')),
    })
    const response = await suggest(app, BODY)
    expect(response.statusCode).toBe(502)
    expect(response.json()).toEqual({
      error: { code: 'PLATFORM_UNAVAILABLE', platformRequestId: 'req-2' },
    })
    expect(rowsOf(file)).toBe('[]')
  })
})

describe('POST …/assessment/suggestions: on the person’s agent session (Decision 8)', () => {
  it('suggests, keeps and answers each gap in the draft’s order; the session named, used once, and ended', async () => {
    const { app, calls, used, store } = setUp()
    const response = await suggest(app, BODY)
    expect(response.statusCode).toBe(200)
    const { answers } = response.json() as { answers: AnswerRow[] }
    expect(answers).toEqual([
      expect.objectContaining({
        key: 'collected.app-data',
        section: 'collected',
        ask: 'What the app keeps in its own database.',
        suggested: 'Each student’s name and the responses they post.',
        answer: null,
        editedBy: null,
      }),
      expect.objectContaining({ key: 'stored.staging-cover', suggested: null }),
      expect.objectContaining({ key: 'hosting.production', suggested: null }),
    ])
    expect(store.answersFor(PROJECT_ID, GENERATED)).toEqual(answers)
    expect(store.suggestedFor(PROJECT_ID, GENERATED)).toBe(true)
    expect(calls).toContainEqual(['start', TOKEN, PROJECT_ID, 'Privacy answers'])
    expect(calls.filter(([name]) => name === 'start')).toHaveLength(1)
    expect(calls.at(-1)).toEqual(['end', TOKEN, 'session-privacy'])
    // Config's model, which the session offers, on the session's key.
    expect(used).toEqual([[KEY, 'default-chat']])
  })

  it('the agent’s token is kept by its id alone, as ours (F6b D5: Agents words it), never the secret', async () => {
    const { app, store, file } = setUp()
    await suggest(app, BODY)
    expect(store.mintedOn(PROJECT_ID)).toEqual([
      expect.objectContaining({
        tokenId: TOKEN_ID,
        purpose: 'privacy',
        personId: ALICE.id,
        conversationId: null,
      }),
    ])
    // No credential at rest, the answers' table included.
    const all = JSON.stringify(dumpAll(file))
    expect(all).not.toContain('the-agents-secret')
    expect(all).not.toContain(KEY)
    expect(all).not.toMatch(/\bmft_[A-Za-z0-9]|\bsk-[A-Za-z0-9]/)
  })

  it('the model is given the gaps, the facts, the plan, the app’s files and the pack, and never a token or a key', async () => {
    const model = scripted({ privacy: [SUGGESTED] })
    const { app, calls } = setUp({ model })
    await suggest(app, BODY)
    const text = model.calls[0]!.messages.map((m: Message) => m.content).join('\n')
    expect(text).toContain(
      '0. (What personal information is collected) What the app keeps',
    )
    expect(text).toContain('A database Manifest keeps for the app.')
    expect(text).toContain(PLAN_MD)
    expect(text).toContain('--- manifest.yaml begins ---')
    expect(text).toContain('How apps on this blueprint are built.')
    expect(text).not.toMatch(/mft_|sk-/)
    expect(calls).toContainEqual(['readPlan', TOKEN, PROJECT_ID, COMMIT])
    expect(calls).toContainEqual(['knowledgePack', TOKEN, PROJECT.blueprint])
  })

  it('a session that does not offer Config’s model: the most capable it lists (A1), as the plan step chooses', async () => {
    const { app, used } = setUp({
      start: () =>
        Promise.resolve({
          sessionId: 'session-privacy',
          key: KEY,
          baseUrl: GATEWAY,
          models: ['default-chat-onprem', 'default-chat-onprem-reasoning'],
          expiresAt: '2026-10-03T18:00:00.000Z',
          capUsd: 2,
        }),
    })
    expect((await suggest(app, BODY)).statusCode).toBe(200)
    expect(used).toEqual([[KEY, 'default-chat-onprem']])
  })

  it('a session that offers no model we can ask: 409 SUGGEST_MODEL_NONE (ours, as the plan’s and the round’s: the review of m154), the session ended, the gaps kept to answer', async () => {
    const { app, calls, store } = setUp({
      start: () =>
        Promise.resolve({
          sessionId: 'session-privacy',
          key: KEY,
          baseUrl: GATEWAY,
          models: ['default-embed'],
          expiresAt: '2026-10-03T18:00:00.000Z',
          capUsd: 2,
        }),
    })
    const response = await suggest(app, BODY)
    expect(response.statusCode).toBe(409)
    expect(codeOf(response)).toBe('SUGGEST_MODEL_NONE')
    expect(calls.at(-1)).toEqual(['end', TOKEN, 'session-privacy'])
    expect(store.answersFor(PROJECT_ID, GENERATED).map((row) => row.key)).toEqual([
      'collected.app-data',
      'stored.staging-cover',
      'hosting.production',
    ])
    expect(store.suggestedFor(PROJECT_ID, GENERATED)).toBe(false)
  })

  it('a session’s gateway that is not ours: refused, its key never used, the session ended', async () => {
    const { app, calls, used } = setUp({
      start: () =>
        Promise.resolve({
          sessionId: 'session-privacy',
          key: KEY,
          baseUrl: 'https://elsewhere.example/v1',
          models: ['default-chat'],
          expiresAt: '2026-10-03T18:00:00.000Z',
          capUsd: 2,
        }),
    })
    const response = await suggest(app, BODY)
    expect(response.statusCode).toBe(502)
    expect(codeOf(response)).toBe('MODEL_GATEWAY_REFUSED')
    expect(used).toEqual([])
    expect(calls.at(-1)).toEqual(['end', TOKEN, 'session-privacy'])
  })

  it('a spent month: 409 MODEL_BUDGET_EXHAUSTED with whose allowance and when it resets, no session started', async () => {
    const { app, calls } = setUp({
      budget: () =>
        Promise.resolve({
          monthlyUsd: 10,
          remainingUsd: 0,
          resetsAt: '2026-11-01T00:00:00.000Z',
        }),
    })
    const response = await suggest(app, BODY)
    expect(response.statusCode).toBe(409)
    expect(response.json()).toEqual({
      error: {
        code: 'MODEL_BUDGET_EXHAUSTED',
        allowance: { monthlyUsd: 10, resetsAt: '2026-11-01T00:00:00.000Z' },
      },
    })
    expect(calls.map(([name]) => name)).not.toContain('start')
  })

  it('the model failing: its code, the session ended, the gaps kept to answer, nothing suggested', async () => {
    const failing: Model = {
      complete: () => Promise.reject(new ModelError('MODEL_UNREACHABLE', 503)),
    }
    const { app, calls, store } = setUp({ model: failing })
    const response = await suggest(app, BODY)
    expect(response.statusCode).toBe(502)
    expect(codeOf(response)).toBe('MODEL_UNREACHABLE')
    expect(calls.at(-1)).toEqual(['end', TOKEN, 'session-privacy'])
    expect(store.answersFor(PROJECT_ID, GENERATED)).toHaveLength(3)
    expect(store.suggestedFor(PROJECT_ID, GENERATED)).toBe(false)
  })

  it('an answer refused twice: why is kept in a problem of ours, and the page is told the code alone (6836-BFB8)', async () => {
    const bad = { answers: [{ gap: 'zanzibar-9917', answer: null }] }
    const { app, file } = setUp({ model: scripted({ privacy: [bad, bad] }) })
    const response = await suggest(app, BODY)
    expect(response.statusCode).toBe(502)
    expect(response.json()).toEqual({ error: { code: 'MODEL_ANSWER_INVALID' } })
    expect(JSON.parse(dumpAll(file)['problems']!)).toEqual([
      expect.objectContaining({
        code: 'MODEL_ANSWER_INVALID',
        operation: 'privacy answers',
        person_id: ALICE.id,
        reason: 'these parts do not fit the form: answers.0.gap (invalid_type)',
      }),
    ])
    expect(JSON.stringify(dumpAll(file))).not.toContain('zanzibar')
  })

  it('the store failing as it keeps the suggestions: ours, said, and the session still ended', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    cleanups.push(() => said.mockRestore())
    const { app, calls } = setUp({
      store: (store) =>
        Object.assign(Object.create(store) as Store, {
          keepSuggestions: () => {
            throw new Error('database is locked')
          },
        }),
    })
    const response = await suggest(app, BODY)
    expect(response.statusCode).toBe(500)
    expect(codeOf(response)).toBe('INTERNAL')
    expect(said).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'database is locked' }),
    )
    expect(calls.at(-1)).toEqual(['end', TOKEN, 'session-privacy'])
  })

  it('a second press for the same draft while one runs: 409 SUGGESTING, one session; after it, the kept answers and no second call', async () => {
    const answer = held<unknown>()
    let asked = 0
    const slow: Model = {
      complete: (agent, schema) => {
        asked++
        return answer.promise.then((value) => schema.parse(value))
      },
    }
    const { app, calls } = setUp({ model: slow })
    const first = suggest(app, BODY)
    await new Promise((resolve) => setTimeout(resolve, 50))
    const second = await suggest(app, BODY)
    expect(second.statusCode).toBe(409)
    expect(codeOf(second)).toBe('SUGGESTING')
    expect((await read(app)).json()).toMatchObject({ suggesting: true, suggested: false })
    answer.settle(SUGGESTED)
    expect((await first).statusCode).toBe(200)
    const again = await suggest(app, BODY)
    expect(again.statusCode).toBe(200)
    expect((again.json() as { answers: AnswerRow[] }).answers[0]?.suggested).toBe(
      'Each student’s name and the responses they post.',
    )
    expect(asked).toBe(1)
    expect(calls.filter(([name]) => name === 'start')).toHaveLength(1)
    expect((await read(app)).json()).toMatchObject({ suggesting: false, suggested: true })
  })
})

describe('the files our agent reads (S1: M5’s rule and cap: 20 files, 64 KiB; Review Focus 5)', () => {
  const readPaths = (calls: Call[]) =>
    calls.filter(([name]) => name === 'file').map((call) => call[3] as string)

  it('manifest.yaml first, the skeleton’s five last; never a lockfile, Markdown or a binary file', async () => {
    const { app, calls } = setUp()
    await suggest(app, BODY)
    expect(readPaths(calls)).toEqual([
      'manifest.yaml',
      'server.js',
      'package.json',
      'auth/ubcshib.js',
      'auth/attributes.js',
      'ai/llm.js',
    ])
    for (const call of calls.filter(([name]) => name === 'file'))
      expect(call[4]).toBe(COMMIT)
  })

  it('the 21st file is never read', async () => {
    const files = Array.from({ length: 25 }, (_, n) => ({
      path: `lib/part-${String(n).padStart(2, '0')}.js`,
      size: 100,
    }))
    const { app, calls } = setUp({ files })
    await suggest(app, BODY)
    expect(readPaths(calls)).toHaveLength(20)
    expect(readPaths(calls)).not.toContain('lib/part-20.js')
  })

  it('the 65th KiB is never read, and a 5 MB file is never read at all', async () => {
    const files = [
      { path: 'manifest.yaml', size: 1_000 },
      { path: 'data/huge.json', size: 5 * 1024 * 1024 },
      { path: 'lib/a.js', size: 40 * 1024 },
      { path: 'lib/b.js', size: 30 * 1024 },
      { path: 'lib/c.js', size: 20 * 1024 },
    ]
    const { app, calls } = setUp({ files })
    await suggest(app, BODY)
    expect(readPaths(calls)).toEqual(['manifest.yaml', 'lib/a.js', 'lib/c.js'])
  })

  it('never a committed .env, nor anything named like a key (minors m161)', async () => {
    const files = [
      { path: 'manifest.yaml', size: 100 },
      { path: '.env', size: 100 },
      { path: '.env.local', size: 100 },
      { path: 'config/.env.production', size: 100 },
      { path: 'certs/server.pem', size: 100 },
      { path: 'keys/app.key', size: 100 },
      { path: 'keys/app.p12', size: 100 },
      { path: '.ssh/id_rsa', size: 100 },
      { path: '.ssh/id_ed25519.pub', size: 100 },
      { path: '.npmrc', size: 100 },
      // The review's Minor 7: the rest of .env*, and what is named like a credential.
      { path: '.envrc', size: 100 },
      { path: '.env-local', size: 100 },
      { path: 'config/credentials.json', size: 100 },
      { path: 'config/secrets.yaml', size: 100 },
      { path: 'gcp/service-account-prod.json', size: 100 },
      { path: 'android/release.keystore', size: 100 },
      { path: 'certs/app.jks', size: 100 },
      { path: '.netrc', size: 100 },
      { path: '.pgpass', size: 100 },
      { path: 'lib/environment.js', size: 100 },
      { path: 'lib/keyboard.js', size: 100 },
      { path: 'lib/secretary.js', size: 100 },
    ]
    const { app, calls } = setUp({ files })
    await suggest(app, BODY)
    expect(readPaths(calls)).toEqual([
      'manifest.yaml',
      'lib/environment.js',
      'lib/keyboard.js',
      'lib/secretary.js',
    ])
  })

  // MINORS m158: our agent reads the app as the draft was drawn from it, never a newer version.
  it('the draft’s own commit, handed by the page: the app read there (minors m158)', async () => {
    const DRAWN = 'd'.repeat(40)
    const { app, calls } = setUp()
    const response = await suggest(app, {
      ...BODY,
      draft: { ...DRAFT, fromCommit: DRAWN },
    })
    expect(response.statusCode).toBe(200)
    expect(calls.filter(([name]) => name === 'sourceTree')).toEqual([
      ['sourceTree', TOKEN, PROJECT_ID, DRAWN],
    ])
  })

  it('no commit handed (a page from before it): the newest, as before (minors m158)', async () => {
    const { app, calls } = setUp()
    expect((await suggest(app, BODY)).statusCode).toBe(200)
    expect(calls.filter(([name]) => name === 'sourceTree')).toEqual([
      ['sourceTree', TOKEN, PROJECT_ID],
    ])
  })

  it('a commit that is not one: never the request refused, the newest read (the review’s Minor 8)', async () => {
    const { app, calls } = setUp()
    const response = await suggest(app, {
      ...BODY,
      draft: { ...DRAFT, fromCommit: 'main' },
    })
    expect(response.statusCode).toBe(200)
    expect(calls.filter(([name]) => name === 'sourceTree')).toEqual([
      ['sourceTree', TOKEN, PROJECT_ID],
    ])
  })

  it('a commit the platform no longer finds: the newest read, never a failure (the review’s Minor 8)', async () => {
    const DRAWN = 'd'.repeat(40)
    const { app, calls } = setUp({ lost: true })
    const response = await suggest(app, {
      ...BODY,
      draft: { ...DRAFT, fromCommit: DRAWN },
    })
    expect(response.statusCode).toBe(200)
    expect(calls.filter(([name]) => name === 'sourceTree')).toEqual([
      ['sourceTree', TOKEN, PROJECT_ID, DRAWN],
      ['sourceTree', TOKEN, PROJECT_ID],
    ])
  })

  it('no plan written down: suggested all the same, told so', async () => {
    const model = scripted({ privacy: [SUGGESTED] })
    const { app } = setUp({ model, plan: null })
    expect((await suggest(app, BODY)).statusCode).toBe(200)
    expect(model.calls[0]!.messages[1]!.content).toContain(
      'There is no plan written down for this app.',
    )
  })

  // THE WHOLE-BRANCH REVIEW'S M1, raised by Review Focus 5 (what the agent reads is huge: the read is
  // bounded): the plan is read up to 32 KiB, as the files are capped, never whole into the prompt.
  // Rich, 2026-12-22: no working limit on a plan. Whole on the capable model, up to the most a plan
  // may be; on a smaller one 32 KiB still, and said, so it never answers from what it was not shown.
  it('a long plan reaches the capable model whole', async () => {
    const model = scripted({ privacy: [SUGGESTED] })
    const plan = `# The plan\n${'x'.repeat(100 * 1024)}\nTHE PLAN'S LAST LINE`
    const { app } = setUp({ model, plan, start: () => Promise.resolve(CAPABLE_SESSION) })
    expect((await suggest(app, BODY)).statusCode).toBe(200)
    const said = model.calls[0]!.messages[1]!.content
    expect(said).toContain("THE PLAN'S LAST LINE")
    expect(said).not.toContain(LEFT_OUT)
  })

  it('one past the most a plan may be is not, on any model, and it is told so', async () => {
    const model = scripted({ privacy: [SUGGESTED] })
    const plan = `# The plan\n${'x'.repeat(200_000)}\nTHE PLAN'S LAST LINE`
    const { app } = setUp({ model, plan, start: () => Promise.resolve(CAPABLE_SESSION) })
    expect((await suggest(app, BODY)).statusCode).toBe(200)
    const said = model.calls[0]!.messages[1]!.content
    expect(said).not.toContain("THE PLAN'S LAST LINE")
    expect(said).toContain(LEFT_OUT)
  })

  it('a plan of 100 KiB on a smaller model: its first 32 KiB alone, and it is told so', async () => {
    const model = scripted({ privacy: [SUGGESTED] })
    const plan = `# The plan\n${'x'.repeat(100 * 1024)}\nTHE PLAN'S LAST LINE`
    const { app } = setUp({ model, plan })
    expect((await suggest(app, BODY)).statusCode).toBe(200)
    const said = model.calls[0]!.messages[1]!.content
    expect(said).toContain('# The plan')
    expect(said).not.toContain("THE PLAN'S LAST LINE")
    const run = Math.max(...said.match(/x+/g)!.map((xs) => xs.length))
    expect(run).toBeGreaterThan(30 * 1024)
    expect(run).toBeLessThanOrEqual(32 * 1024)
    expect(said).toContain(LEFT_OUT)
  })
})

describe('GET …/assessment (Decision 10): the app’s kept members alone', () => {
  it('a kept member, owner or helper: what is kept for the draft, and whether it is being suggested', async () => {
    const { app } = setUp()
    await suggest(app, BODY)
    for (const as of [AS_ALICE, AS_BOB]) {
      const response = await read(app, { as })
      expect(response.statusCode).toBe(200)
      const body = response.json() as {
        suggesting: boolean
        suggested: boolean
        answers: AnswerRow[]
      }
      expect(body.suggesting).toBe(false)
      expect(body.suggested).toBe(true)
      expect(body.answers.map((row) => row.key)).toEqual([
        'collected.app-data',
        'stored.staging-cover',
        'hosting.production',
      ])
    }
  })

  it('a draft never held: nothing kept, nothing suggested', async () => {
    const { app } = setUp()
    expect((await read(app)).json()).toEqual({
      suggesting: false,
      suggested: false,
      answers: [],
    })
  })

  it('someone the kept members do not name, or an app with none kept: 404, as one that does not exist', async () => {
    const { app } = setUp()
    expect((await read(app, { as: AS_DANA })).statusCode).toBe(404)
    const none = setUp({ kept: false })
    expect((await read(none.app)).statusCode).toBe(404)
  })

  it('no draft asked, or one that is not a moment: 400', async () => {
    const { app } = setUp()
    expect((await read(app, { draft: 'yesterday' })).statusCode).toBe(400)
  })
})

/**
 * MINORS m152 (m82's kind, Rich's "Re-read on a stranger"): someone our kept members do not name
 * yet (just added; or before the keeper read them) who asks our agent has shown, by its token's read
 * of the project, that they are on it: the members are read again with that token, so what is kept
 * for the draft is theirs to read and save.
 */
describe('POST …/assessment/suggestions by someone our kept members do not name (minors m152)', () => {
  function reading(then: 'keeps' | Error) {
    const asked: string[] = []
    const keeperOf = (store: Store): Keeper => ({
      ...idleKeeper,
      readMembers: async (projectId, token) => {
        asked.push(`${projectId} ${token}`)
        if (then instanceof Error) throw then
        store.putMembers(projectId, [
          ...store.members(projectId),
          {
            userId: DANA.id,
            role: 'collaborator',
            displayName: DANA.displayName,
            email: DANA.email,
          },
        ])
      },
    })
    return { asked, keeperOf }
  }

  it('reads the members again with its token, so the draft’s answers are theirs to read and save', async () => {
    const r = reading('keeps')
    const { app } = setUp({ keeper: r.keeperOf })
    expect((await read(app, { as: AS_DANA })).statusCode).toBe(404)
    expect((await suggest(app, BODY, { as: AS_DANA })).statusCode).toBe(200)
    expect(r.asked).toEqual([`${PROJECT_ID} ${TOKEN}`])
    expect((await read(app, { as: AS_DANA })).statusCode).toBe(200)
    const saved = await save(
      app,
      { draft: GENERATED, key: 'collected.app-data', answer: 'Their words.' },
      { as: AS_DANA },
    )
    expect(saved.statusCode).toBe(204)
  })

  it('a kept member: never read again', async () => {
    const r = reading('keeps')
    const { app } = setUp({ keeper: r.keeperOf })
    expect((await suggest(app, BODY)).statusCode).toBe(200)
    expect(r.asked).toEqual([])
  })

  it('the read failing: the suggestion still answers, and what is kept stays 404 to them until the next read', async () => {
    const r = reading(new PlatformRefusal('PLATFORM_UNAVAILABLE', null))
    const { app } = setUp({ keeper: r.keeperOf })
    expect((await suggest(app, BODY, { as: AS_DANA })).statusCode).toBe(200)
    expect(r.asked).toHaveLength(1)
    expect((await read(app, { as: AS_DANA })).statusCode).toBe(404)
  })
})

describe('PUT …/assessment/answers (Decision 11): saved as they type', () => {
  it('a kept member’s answer is kept with who wrote it; the field’s own words, as typed', async () => {
    const { app, store } = setUp()
    await suggest(app, BODY)
    const response = await save(
      app,
      {
        draft: GENERATED,
        key: 'stored.staging-cover',
        answer: 'Asked them: it covers it.',
      },
      { as: AS_BOB },
    )
    expect(response.statusCode).toBe(204)
    expect(store.answersFor(PROJECT_ID, GENERATED)[1]).toMatchObject({
      answer: 'Asked them: it covers it.',
      editedBy: BOB.id,
    })
  })

  it('an answer of 2,001 characters: 400, never cut, and nothing kept', async () => {
    const { app, store } = setUp()
    await suggest(app, BODY)
    const response = await save(app, {
      draft: GENERATED,
      key: 'collected.app-data',
      answer: 'x'.repeat(2_001),
    })
    expect(response.statusCode).toBe(400)
    expect(codeOf(response)).toBe('ANSWER_INVALID')
    expect(store.answersFor(PROJECT_ID, GENERATED)[0]?.answer).toBeNull()
  })

  it('a gap the draft does not hold, or a draft never held: 404', async () => {
    const { app } = setUp()
    await suggest(app, BODY)
    expect(
      (
        await save(app, {
          draft: GENERATED,
          key: 'flows.unknown-model',
          answer: 'Words.',
        })
      ).statusCode,
    ).toBe(404)
    expect(
      (
        await save(app, {
          draft: '2026-10-04T09:00:00.000Z',
          key: 'collected.app-data',
          answer: 'Words.',
        })
      ).statusCode,
    ).toBe(404)
  })

  it('someone the kept members do not name: 404, and nothing kept', async () => {
    const { app, store } = setUp()
    await suggest(app, BODY)
    const response = await save(
      app,
      { draft: GENERATED, key: 'collected.app-data', answer: 'Words.' },
      { as: AS_DANA },
    )
    expect(response.statusCode).toBe(404)
    expect(store.answersFor(PROJECT_ID, GENERATED)[0]?.answer).toBeNull()
  })

  it.each([
    [
      'a field more',
      { draft: GENERATED, key: 'collected.app-data', answer: 'x', by: 'me' },
    ],
    ['no key', { draft: GENERATED, answer: 'x' }],
    [
      'an answer that is not words',
      { draft: GENERATED, key: 'collected.app-data', answer: 3 },
    ],
  ])('%s: 400', async (_, body) => {
    const { app } = setUp()
    await suggest(app, BODY)
    expect((await save(app, body)).statusCode).toBe(400)
  })

  it('a change from another origin is refused', async () => {
    const { app } = setUp()
    const response = await save(
      app,
      { draft: GENERATED, key: 'collected.app-data', answer: 'x' },
      { origin: 'https://reading-responses.staging.manifest.internal' },
    )
    expect(response.statusCode).toBe(403)
  })
})
