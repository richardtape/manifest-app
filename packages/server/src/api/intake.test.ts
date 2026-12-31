import { join } from 'node:path'
import type { Schemas } from '@manifest/contract'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { OURS_FOR_EVERYBODY } from '../builders/choice.js'
import { TOPICS } from '../agents/asking.js'
import { buildServer } from '../app.js'
import { idleKeeper, type Keeper } from '../keeping/keeper.js'
import type { Config } from '../config.js'
import type { Model } from '../model/client.js'
import { scripted as fixed } from '../model/scripted.js'
import { openStore, type Conversation, type Store } from '../store/db.js'
import { dumpAll, scratchDir } from '../store/testing.js'
import { createHub, type Hub } from './events.js'
import { intakeOf } from './intake-state.js'
import type { Progress } from './progress.js'
import { ALICE, AS_ALICE, AS_BOB, fakeControlPlane } from './testing.js'

/**
 * MOMENTS 3 AND 4, ON OUR SERVER: the three intake agents wired to a conversation. Each
 * route answers 202 and works in the background; what it did arrives on the stream (Decision
 * 4), so these tests read the hub. The intake model is scripted; Task 6 hands over the key.
 */
let platform: Awaited<ReturnType<typeof fakeControlPlane>>
beforeAll(async () => {
  platform = await fakeControlPlane()
})
afterAll(() => platform.close())

const ORIGIN = 'https://app.manifest.internal'
const WORDS =
  "A page where students post a response to the week's reading. They shouldn't see anyone else's until they've posted their own. I want to be able to skim them all the night before the seminar. About 200 students."
const Q1 = {
  id: 'q1',
  topic: 'edges',
  ask: 'Can a student change a response after posting it?',
  choices: ['Yes', 'No'],
  usual: 'they can, until the seminar',
}
const Q2 = {
  id: 'q2',
  topic: 'sees',
  ask: 'Should a TA see everything you see?',
  choices: null,
  usual: 'only you do',
}
const Q3 = {
  id: 'q3',
  topic: 'amounts',
  ask: 'Does each week open on a set date?',
  choices: null,
  usual: 'every week is open',
}
const understood = (questions: object[]) => ({
  topics: TOPICS.map((topic) => ({ topic, state: 'open' })),
  questions,
  restatement: "A page where your students post a response to the week's reading.",
  audience: { scale: 'class', burst: 'synchronised', from: 'About 200 students' },
  cannot: [],
})
/** Scripted, with a second reader that passes every question: `asking.test.ts` holds what it drops. */
function scripted(answers: Record<string, unknown[]>) {
  const model = fixed(answers)
  const passing: Model = {
    complete: (agent, schema, messages, check) =>
      agent !== 'worth-asking'
        ? model.complete(agent, schema, messages, check)
        : Promise.resolve(
            schema.parse({
              verdicts: [...messages[1]!.content.matchAll(/^- (q\d+): /gm)].map((m) => ({
                id: m[1],
                verdict: 'ask',
              })),
            }),
          ),
  }
  return { ...passing, calls: model.calls }
}
/** A list as its model writes it: three lines, one of them our guess. */
const LINES = [
  { about: 'students', text: 'Post one response a week.', from: null, instead: null },
  { about: 'you', text: 'Read them all on one page.', from: null, instead: null },
  { about: 'edges', text: 'A late one is marked late.', from: null, instead: null },
]
const listed = (...texts: string[]) => ({
  stories: [
    ...LINES,
    ...texts.map((text) => ({ about: 'edges', text, from: null, instead: null })),
  ],
})
const NO_EDITS = { changed: {}, removed: [], added: [] }
/** What the page is given: each name with the address WE made from it (F4 Task 4). */
const NAMES = {
  names: [
    { name: 'Reading responses', slug: 'reading-responses' },
    { name: 'Weekly responses', slug: 'weekly-responses' },
    { name: 'Seminar reading log', slug: 'seminar-reading-log' },
  ],
}
/** What the model writes: names only. */
const MODEL_NAMES = { names: NAMES.names.map(({ name }) => ({ name })) }
const BLUEPRINTS: Schemas['BlueprintList'] = [
  {
    ref: 'node-ts-mongo@1',
    name: 'node-ts-mongo',
    majorVersion: 1,
    language: 'javascript',
    defaultPort: 3000,
    healthPath: '/healthz',
    schemaVersions: [1],
    provides: { services: ['mongodb'], authProviders: ['cwl', 'none'], ai: true },
    starters: [
      {
        name: 'proof-app',
        summary: 'A note-taking app with CWL sign-in and an AI answer.',
      },
    ],
  },
]

const cleanups: (() => Promise<unknown> | void)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

async function setUp(model: Model | undefined, keeper?: Keeper) {
  const { dir, remove } = scratchDir()
  const file = join(dir, 'app.sqlite')
  const store: Store = openStore(file)
  const hub: Hub = createHub()
  const config: Config = {
    mode: 'edge',
    port: 7105,
    origin: ORIGIN,
    platformOrigin: platform.origin,
    sessionOrigin: platform.origin,
    modelGateway: 'http://127.0.0.1:7106/v1',
    planModel: 'default-chat',
    smtpUrl: 'smtp://127.0.0.1:7111',
    mailFrom: 'Manifest <manifest@app.manifest.internal>',
    builderChoice: OURS_FOR_EVERYBODY,
    piPlace: 'rooms',
  }
  const app: FastifyInstance = buildServer(config, () => undefined, {
    store,
    hub,
    ...(model === undefined ? {} : { intakeModel: () => model }),
    ...(keeper === undefined ? {} : { keeper }),
  })
  cleanups.push(
    () => app.close(),
    () => store.close(),
    remove,
  )
  store.rememberPerson(ALICE)
  const conversation = store.createConversation(ALICE.id, WORDS)
  return { app, store, hub, file, conversation }
}

type Setup = Awaited<ReturnType<typeof setUp>>

/** POST a route, and wait for the stream's answer: the next state or refusal frame. */
async function post(
  { app, hub, store, conversation }: Setup,
  route: 'intake' | 'names' | 'blueprint' | 'stories' | 'stories/wrong',
  body: unknown,
  headers: Record<string, string> = {},
) {
  const frames: Progress[] = []
  let settled!: () => void
  const done = new Promise<void>((resolve) => (settled = resolve))
  const unsubscribe = hub.subscribe(conversation.id, (frame) => {
    frames.push(frame)
    if (frame.kind === 'state' || frame.kind === 'refusal') settled()
  })
  // As the page sends it: the round on screen, unless a test says another.
  const answering = route === 'intake' && typeof body === 'object' && 'answers' in body!
  const sent =
    answering && !('round' in body)
      ? { round: intakeOf(store, conversation.id).round, ...body }
      : body
  const response = await app.inject({
    method: 'POST',
    url: `/api/conversations/${conversation.id}/${route}`,
    headers: {
      cookie: AS_ALICE,
      origin: ORIGIN,
      'content-type': 'application/json',
      ...headers,
    },
    payload: JSON.stringify(sent),
  })
  if (response.statusCode === 202)
    await Promise.race([
      done,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`no answer: ${JSON.stringify(frames)}`)), 2000),
      ),
    ])
  unsubscribe()
  const state = frames.filter((f) => f.kind === 'state').at(-1)
  return {
    status: response.statusCode,
    body: response.body === '' ? undefined : (response.json() as unknown),
    frames,
    state: state?.kind === 'state' ? state : undefined,
  }
}

describe('POST /api/conversations/:id/intake: round 1 (moment 3)', () => {
  it('reads their words and asks its questions: 202, the step, then the state, in questions', async () => {
    const model = scripted({ understanding: [understood([Q1, Q2])] })
    const s = await setUp(model)
    const answer = await post(s, 'intake', {})
    expect(answer.status).toBe(202)
    expect(answer.frames.slice(0, 2)).toEqual([
      { kind: 'step', step: 'understanding', state: 'now' },
      { kind: 'step', step: 'understanding', state: 'done' },
    ])
    expect(answer.state?.conversation.state).toBe('questions')
    expect(answer.state?.intake).toMatchObject({
      round: 1,
      understood: understood([Q1, Q2]),
      namesAsked: 0,
    })
    expect(model.calls[0]!.messages[1]!.content).toContain(WORDS)
  })

  it('when the work ends, the keeper is told, with the conversation as it is now (F6 Decision 14)', async () => {
    const ended: Conversation[] = []
    const keeper: Keeper = {
      ...idleKeeper,
      workEnded: (conversation) => ended.push(conversation),
    }
    const s = await setUp(scripted({ understanding: [understood([Q1])] }), keeper)
    await post(s, 'intake', {})
    await new Promise((resolve) => setImmediate(resolve))
    expect(ended.map((conversation) => [conversation.id, conversation.state])).toEqual([
      [s.conversation.id, 'questions'],
    ])
  })

  it('asking nothing goes straight to the list: both steps, then what we understood, to agree', async () => {
    const s = await setUp(
      scripted({ understanding: [understood([])], stories: [listed()] }),
    )
    const answer = await post(s, 'intake', {})
    expect(answer.frames.slice(0, 4)).toEqual([
      { kind: 'step', step: 'understanding', state: 'now' },
      { kind: 'step', step: 'understanding', state: 'done' },
      { kind: 'step', step: 'stories', state: 'now' },
      { kind: 'step', step: 'stories', state: 'done' },
    ])
    expect(answer.state?.conversation.state).toBe('stories')
    expect(answer.state?.intake.stories).toEqual({
      version: 1,
      list: LINES.map((line, n) => ({ id: `S${n + 1}`, ...line })),
      changed: [],
      removed: [],
      cannot: [],
      couldNot: [],
      agreed: false,
      again: false,
      sent: null,
    })
  })

  it('a model that answers badly twice: the step halted, a refusal with its reference, and nothing moved (Review Focus 2)', async () => {
    const bad = understood([{ ...Q1, ask: 'No' }])
    const s = await setUp(scripted({ understanding: [bad, bad] }))
    const answer = await post(s, 'intake', {})
    expect(answer.status).toBe(202)
    const refusal = answer.frames.find((f) => f.kind === 'refusal')
    expect(answer.frames).toContainEqual({
      kind: 'step',
      step: 'understanding',
      state: 'halted',
    })
    expect(refusal).toEqual({
      kind: 'refusal',
      code: 'MODEL_ANSWER_INVALID',
      reference: expect.stringMatching(/^[0-9A-F]{4}-[0-9A-F]{4}$/),
    })
    expect(s.store.getConversation(s.conversation.id, ALICE.id)?.state).toBe('describing')
    expect(dumpAll(s.file)['problems']).toContain(
      (refusal as { reference: string }).reference,
    )
    expect(dumpAll(s.file)['problems']).toContain(s.conversation.id)
    // 6836-BFB8: which rule refused it, in the row alone; the frame above is as it was.
    expect(JSON.parse(dumpAll(s.file)['problems']!)).toEqual([
      expect.objectContaining({ reason: 'a question is not a question' }),
    ])
  })

  it('with no intake model (the platform gives none) is a refusal, MODEL_NOT_AVAILABLE', async () => {
    const s = await setUp(undefined)
    const answer = await post(s, 'intake', {})
    expect(answer.frames.at(-1)).toMatchObject({
      kind: 'refusal',
      code: 'MODEL_NOT_AVAILABLE',
    })
  })

  it('a second press while the first is working is 409 CONVERSATION_BUSY', async () => {
    let release!: () => void
    const slow: Model = {
      complete: async (_agent, schema) => {
        await new Promise<void>((resolve) => (release = resolve))
        return schema.parse(understood([]))
      },
    }
    const s = await setUp(slow)
    const first = s.app.inject({
      method: 'POST',
      url: `/api/conversations/${s.conversation.id}/intake`,
      headers: { cookie: AS_ALICE, origin: ORIGIN, 'content-type': 'application/json' },
      payload: '{}',
    })
    expect((await first).statusCode).toBe(202)
    const second = await post(s, 'intake', {})
    expect([second.status, second.body]).toEqual([
      409,
      { error: { code: 'CONVERSATION_BUSY' } },
    ])
    release()
  })
})

describe('two presses at once (Review Focus 4’s kin)', () => {
  // It holds "one winner" under concurrent presses. It CANNOT show the race that `mine` being
  // synchronous closes: measured, it passed against the async version too, because each
  // press's guard finishes its own platform call at its own moment. The code closes that
  // race by construction, and says so where it does.
  it('exactly one is 202, the other 409 CONVERSATION_BUSY, and the model is asked once', async () => {
    let asked = 0
    let release!: () => void
    const slow: Model = {
      complete: async (_agent, schema) => {
        asked++
        await new Promise<void>((resolve) => (release = resolve))
        return schema.parse(understood([]))
      },
    }
    const s = await setUp(slow)
    const press = () =>
      s.app.inject({
        method: 'POST',
        url: `/api/conversations/${s.conversation.id}/intake`,
        headers: { cookie: AS_ALICE, origin: ORIGIN, 'content-type': 'application/json' },
        payload: '{}',
      })
    const codes = (await Promise.all([press(), press(), press()])).map(
      (r) => r.statusCode,
    )
    expect(codes.sort()).toEqual([202, 409, 409])
    expect(asked).toBe(1)
    release()
  })
})

describe('the answers, and as many rounds as it takes, to a ceiling', () => {
  const at = (n: number, id = 'q1') => ({
    ...Q1,
    id,
    ask: `Does matter ${n} change what we build?`,
  })

  it('answers open round 2, which reads each question with its answer; a blank is left to us, with our guess', async () => {
    const model = scripted({ understanding: [understood([Q1, Q2]), understood([Q3])] })
    const s = await setUp(model)
    await post(s, 'intake', {})
    const answer = await post(s, 'intake', { answers: { q1: 'No', q2: '' } })
    expect(answer.status).toBe(202)
    expect(model.calls[1]!.messages[1]!.content).toContain(`${Q1.ask} No`)
    expect(answer.state?.conversation.state).toBe('questions')
    expect(answer.state?.intake).toMatchObject({
      round: 2,
      understood: understood([Q3]),
      answers: { [Q1.ask]: 'No' },
      skipped: [Q2.ask],
      asked: [
        { ask: Q1.ask, answer: 'No', usual: Q1.usual },
        { ask: Q2.ask, answer: null, usual: Q2.usual },
      ],
    })
  })

  it('six rounds of two questions, and a seventh is never asked: the list', async () => {
    const model = scripted({
      understanding: [1, 2, 3, 4, 5, 6].map((n) =>
        understood([at(2 * n - 1), at(2 * n, 'q2')]),
      ),
      stories: [listed()],
    })
    const s = await setUp(model)
    await post(s, 'intake', {})
    const states: (string | undefined)[] = []
    for (let n = 1; n <= 6; n++)
      states.push(
        (await post(s, 'intake', { answers: { q1: 'Yes', q2: 'No' } })).state
          ?.conversation.state,
      )
    expect(states).toEqual([...Array(5).fill('questions'), 'stories'])
    expect(model.calls.filter((c) => c.agent === 'understanding')).toHaveLength(6)
    expect(intakeOf(s.store, s.conversation.id).asked).toHaveLength(12)
  })

  /** Five rounds of three: all fifteen asked, and answered. */
  async function fifteen(more: Record<string, unknown[]>) {
    const model = scripted({
      ...more,
      understanding: [
        ...[0, 1, 2, 3, 4].map((n) =>
          understood([at(3 * n + 1), at(3 * n + 2, 'q2'), at(3 * n + 3, 'q3')]),
        ),
        ...(more['understanding'] ?? []),
      ],
    })
    const s = await setUp(model)
    await post(s, 'intake', {})
    let last!: Awaited<ReturnType<typeof post>>
    for (let n = 0; n < 5; n++)
      last = await post(s, 'intake', { answers: { q1: 'Yes', q2: 'No', q3: 'Yes' } })
    return { s, model, last }
  }
  const asksOf = (model: ReturnType<typeof scripted>) =>
    model.calls.filter((c) => c.agent === 'understanding')

  it('the sixteenth question is never asked', async () => {
    const { model, last } = await fifteen({ stories: [listed()] })
    expect(last.state?.conversation.state).toBe('stories')
    expect(asksOf(model)).toHaveLength(5)
  })

  it('after fifteen, That’s not it asks one round of up to three more, then the list again; said again, one more, given every wrong so far', async () => {
    const { s, model } = await fifteen({
      stories: [listed(), listed('It is for TAs.'), listed('And for you.')],
      understanding: [
        understood([at(16), at(17, 'q2'), at(18, 'q3')]),
        understood([at(19)]),
      ],
    })
    const wrong = (version: number, words: string) =>
      post(s, 'stories/wrong', { version, words, ...NO_EDITS })
    const first = await wrong(1, 'It is for my TAs.')
    expect(first.state?.conversation.state).toBe('questions')
    expect(first.state?.intake.understood?.questions).toHaveLength(3)
    const again = await post(s, 'intake', { answers: { q1: 'Yes' } })
    expect(again.state?.conversation.state).toBe('stories')
    expect(again.state?.intake.stories).toMatchObject({ version: 2, again: true })

    expect((await wrong(2, 'And I grade them.')).state?.conversation.state).toBe(
      'questions',
    )
    const user = asksOf(model).at(-1)!.messages[1]!.content
    expect(user).toContain('It is for my TAs.')
    expect(user).toContain('And I grade them.')
    const third = await post(s, 'intake', { answers: { q1: 'No' } })
    expect(third.state?.intake.stories?.version).toBe(3)
    expect(asksOf(model)).toHaveLength(7)
    expect(model.calls.at(-1)!.messages[1]!.content).toContain('It is for my TAs.')
  })

  it('nothing answered goes to the list, and asks nothing more', async () => {
    const model = scripted({
      understanding: [understood([Q1, Q2])],
      stories: [listed()],
    })
    const s = await setUp(model)
    await post(s, 'intake', {})
    const answer = await post(s, 'intake', { answers: {} })
    expect(answer.state?.conversation.state).toBe('stories')
    expect(answer.state?.intake.skipped).toEqual([Q1.ask, Q2.ask])
    expect(asksOf(model)).toHaveLength(1)
  })

  it('That’s enough keeps the answer they had typed; the blank reaches the list’s writer with our guess', async () => {
    const model = scripted({
      understanding: [understood([Q1, Q2])],
      stories: [listed()],
    })
    const s = await setUp(model)
    await post(s, 'intake', {})
    const answer = await post(s, 'intake', { enough: true, answers: { q1: 'No' } })
    expect(answer.state?.conversation.state).toBe('stories')
    expect(answer.state?.intake.asked).toEqual([
      { ask: Q1.ask, answer: 'No', usual: Q1.usual, choices: Q1.choices },
      { ask: Q2.ask, answer: null, usual: Q2.usual },
    ])
    const user = model.calls.at(-1)!.messages[1]!.content
    expect(user).toContain(`${Q1.ask} No`)
    expect(user).toContain(`${Q2.ask} (left to us: ${Q2.usual})`)
  })

  it('the list failing after round 2 leaves round 2 open; the same answers again reach the list, each question once', async () => {
    const s = await setUp(
      scripted({
        understanding: [
          understood([Q1]),
          understood([Q3]),
          understood([]),
          understood([]),
        ],
        stories: [{ stories: [] }, { stories: [] }, listed()],
      }),
    )
    await post(s, 'intake', {})
    await post(s, 'intake', { answers: { q1: 'No' } })
    const failed = await post(s, 'intake', { answers: { q3: 'Mondays' } })
    expect(failed.frames.at(-1)).toMatchObject({
      kind: 'refusal',
      code: 'MODEL_ANSWER_INVALID',
    })
    expect(failed.frames).toContainEqual({
      kind: 'step',
      step: 'stories',
      state: 'halted',
    })
    expect(s.store.getConversation(s.conversation.id, ALICE.id)?.state).toBe('questions')
    expect(intakeOf(s.store, s.conversation.id)).toMatchObject({
      round: 2,
      understood: { questions: [Q3] },
    })
    const answer = await post(s, 'intake', { answers: { q3: 'Mondays' } })
    expect(answer.state?.conversation.state).toBe('stories')
    expect(answer.state?.intake.asked.map((a) => a.ask)).toEqual([Q1.ask, Q3.ask])
  })

  it('a skip ("name it yourself") goes to naming, every question skipped, with no list', async () => {
    const model = scripted({ understanding: [understood([Q1, Q2])] })
    const s = await setUp(model)
    await post(s, 'intake', {})
    const answer = await post(s, 'intake', { skip: true })
    expect(answer.state?.conversation.state).toBe('naming')
    expect(answer.state?.intake).toMatchObject({
      skipped: [Q1.ask, Q2.ask],
      stories: null,
    })
  })

  it('a skip after a reading that failed keeps the answers they had given: only the blank is left to us', async () => {
    const bad = understood([{ ...Q1, ask: 'No' }])
    const s = await setUp(scripted({ understanding: [understood([Q1, Q2]), bad, bad] }))
    await post(s, 'intake', {})
    await post(s, 'intake', { answers: { q1: 'No, never' } })
    await post(s, 'intake', { skip: true })
    expect(intakeOf(s.store, s.conversation.id)).toMatchObject({
      answers: { [Q1.ask]: 'No, never' },
      skipped: [Q2.ask],
      asked: [
        { ask: Q1.ask, answer: 'No, never', usual: Q1.usual },
        { ask: Q2.ask, answer: null, usual: Q2.usual },
      ],
    })
  })

  it('answers to a round that is over are 409 QUESTIONS_CHANGED, never taken for the next one’s', async () => {
    const s = await setUp(
      scripted({ understanding: [understood([Q1]), understood([{ ...Q3, id: 'q1' }])] }),
    )
    await post(s, 'intake', {})
    await post(s, 'intake', { answers: { q1: 'No' } })
    const before = dumpAll(s.file)['messages']
    const late = await post(s, 'intake', {
      round: 1,
      answers: { q1: 'Yes, until Friday' },
    })
    expect([late.status, late.body]).toEqual([
      409,
      { error: { code: 'QUESTIONS_CHANGED' } },
    ])
    expect(dumpAll(s.file)['messages']).toBe(before)
  })

  it('skipping before anything is read goes to naming, with no understanding', async () => {
    const model = scripted({})
    const s = await setUp(model)
    const answer = await post(s, 'intake', { skip: true })
    expect(answer.state?.conversation.state).toBe('naming')
    expect(answer.state?.intake.understood).toBeNull()
    expect(model.calls).toHaveLength(0)
  })

  it.each([
    ['an answer to a question not asked', { answers: { q9: 'Yes' } }],
    ['answers and a skip together', { answers: { q1: 'No' }, skip: true }],
    ['an answer that is not words', { answers: { q1: 7 } }],
    ['an answer over 500 characters', { answers: { q1: 'x'.repeat(501) } }],
    ['a key we do not know', { answers: { q1: 'No' }, also: 3 }],
    ['no round', { answers: { q1: 'No' }, round: undefined }],
    ['a round that is no number', { answers: { q1: 'No' }, round: '1' }],
    ['enough, and no answers', { enough: true }],
    ['enough that is not', { enough: false, answers: {} }],
  ])('%s is 400 INTAKE_INVALID', async (_, body) => {
    const s = await setUp(scripted({ understanding: [understood([Q1])] }))
    await post(s, 'intake', {})
    const answer = await post(s, 'intake', body)
    expect([answer.status, answer.body]).toEqual([
      400,
      { error: { code: 'INTAKE_INVALID' } },
    ])
  })

  it('reading their words again once naming has begun is 409 CONVERSATION_STATE', async () => {
    const s = await setUp(scripted({}))
    await post(s, 'intake', { skip: true })
    const again = await post(s, 'intake', {})
    expect([again.status, again.body]).toEqual([
      409,
      { error: { code: 'CONVERSATION_STATE' } },
    ])
  })
})

describe('the list, to agree or put right', () => {
  async function atTheList(more: Record<string, unknown[]> = {}) {
    const model = scripted({
      ...more,
      understanding: [understood([]), ...(more['understanding'] ?? [])],
      stories: [listed(), ...(more['stories'] ?? [])],
    })
    const s = await setUp(model)
    await post(s, 'intake', {})
    return { s, model }
  }
  const revised = (over: object = {}) => ({ changes: [], cannot: [], ...over })
  const S2 = 'Read them all, by  name?? '

  it('yes, with no edits, asks no model and goes on to its name, from the lines agreed', async () => {
    const { s, model } = await atTheList({ naming: [MODEL_NAMES] })
    const asked = model.calls.length
    const answer = await post(s, 'stories', { version: 1, ...NO_EDITS })
    expect(answer.state?.conversation.state).toBe('naming')
    expect(answer.state?.intake.stories).toMatchObject({ version: 1, agreed: true })
    expect(model.calls).toHaveLength(asked)
    await post(s, 'names', { taken: [] })
    const user = model.calls.at(-1)!.messages[1]!.content
    expect(user).toContain(`${LINES[0]!.text}\n${LINES[1]!.text}\n${LINES[2]!.text}`)
    expect(user).not.toContain(understood([]).restatement)
  })

  it('an edit that alters nothing else goes on in one press, and is agreed as typed', async () => {
    const { s } = await atTheList({ 'stories-revise': [revised()] })
    const answer = await post(s, 'stories', {
      version: 1,
      ...NO_EDITS,
      changed: { S2 },
    })
    expect(answer.frames[0]).toEqual({ kind: 'step', step: 'stories', state: 'now' })
    expect(answer.state?.conversation.state).toBe('naming')
    expect(answer.state?.intake.stories).toMatchObject({ version: 2, agreed: true })
    expect(answer.state?.intake.stories?.list[1]!.text).toBe('Read them all, by  name??')
  })

  it('an edit that alters another line shows the list again, that line marked; what it took out is said', async () => {
    const { s } = await atTheList({
      'stories-revise': [
        revised({
          changes: [
            { id: 'S3', about: 'edges', text: 'A late one is refused.' },
            { id: 'S1', about: 'students', text: null },
          ],
        }),
      ],
    })
    const answer = await post(s, 'stories', { version: 1, ...NO_EDITS, changed: { S2 } })
    expect(answer.state?.conversation.state).toBe('stories')
    expect(answer.state?.intake.stories).toMatchObject({
      version: 2,
      changed: ['S3'],
      removed: [LINES[0]!.text],
      agreed: false,
      again: false,
      sent: null,
    })
  })

  it('That’s not it gives both models the list it is about, as they had left it; a line written again as it was keeps its number and where it came from', async () => {
    const { s, model } = await atTheList({
      understanding: [understood([Q1])],
      stories: [
        {
          stories: [
            { ...LINES[0]!, from: 'post a response' },
            { ...LINES[2]!, text: 'A late one is refused.' },
            LINES[1],
          ],
        },
      ],
    })
    const asked = model.calls.length
    await post(s, 'stories/wrong', {
      version: 1,
      ...NO_EDITS,
      removed: ['S2'],
      words: 'The last line is backwards, the rest is right.',
    })
    const answer = await post(s, 'intake', { answers: { q1: 'No' } })
    const [reading, writing] = model.calls.slice(asked).map((c) => c.messages[1]!.content)
    for (const user of [reading!, writing!]) {
      expect(user).toContain(LINES[0]!.text)
      expect(user.indexOf(LINES[2]!.text)).toBeLessThan(user.indexOf('is backwards'))
    }
    // What they took out is not in the list they left.
    expect(reading).not.toContain(LINES[1]!.text)
    expect(answer.state?.intake.stories?.list).toEqual([
      { id: 'S1', ...LINES[0] },
      { id: 'S4', ...LINES[1] },
      { id: 'S5', ...LINES[2], text: 'A late one is refused.' },
    ])
  })

  it('a line only partly beyond us is shown as taken out, in their words, beside what we cannot do', async () => {
    const { s } = await atTheList({
      'stories-revise': [revised({ cannot: [{ id: 'S2', what: 'send an email' }] })],
    })
    const mine = 'Read them all on one page, and be emailed when one is late.'
    const answer = await post(s, 'stories', {
      version: 1,
      ...NO_EDITS,
      changed: { S2: mine },
    })
    expect(answer.state?.intake.stories).toMatchObject({
      cannot: ['send an email'],
      couldNot: [mine],
      changed: [],
      removed: [],
    })
  })

  it('a line of theirs we cannot do leaves the list, and is said at once', async () => {
    const { s } = await atTheList({
      'stories-revise': [revised({ cannot: [{ id: 'S4', what: 'send you an email' }] })],
    })
    const answer = await post(s, 'stories', {
      version: 1,
      ...NO_EDITS,
      added: [{ about: 'you', text: 'Email me when somebody posts' }],
    })
    expect(answer.state?.conversation.state).toBe('stories')
    expect(answer.state?.intake.stories?.cannot).toEqual(['send you an email'])
    expect(answer.state?.intake.stories?.list.map((l) => l.id)).toEqual([
      'S1',
      'S2',
      'S3',
    ])
  })

  it('a failure while it is worked out leaves their list on screen with what they sent, and the same again works', async () => {
    const bad = revised({ cannot: [{ id: 'S1', what: 'x' }] })
    const { s } = await atTheList({ 'stories-revise': [bad, bad, revised()] })
    const body = { version: 1, ...NO_EDITS, changed: { S2 } }
    expect((await post(s, 'stories', body)).frames.at(-1)).toMatchObject({
      kind: 'refusal',
      code: 'MODEL_ANSWER_INVALID',
    })
    expect(intakeOf(s.store, s.conversation.id).stories).toMatchObject({
      version: 1,
      agreed: false,
      sent: { words: null, edits: { ...NO_EDITS, changed: { S2 } } },
    })
    expect((await post(s, 'stories', body)).state?.conversation.state).toBe('naming')
  })

  it('That’s not it keeps a line they had changed, word for word, and never writes again one they took out; with nothing left open it asks nothing', async () => {
    const { s, model } = await atTheList({
      understanding: [understood([])],
      stories: [{ stories: [LINES[2]] }],
    })
    const answer = await post(s, 'stories/wrong', {
      version: 1,
      words: 'It is for my TAs.',
      ...NO_EDITS,
      changed: { S2 },
      removed: ['S1'],
    })
    expect(answer.state?.conversation.state).toBe('stories')
    expect(answer.state?.intake.stories).toMatchObject({ version: 2, again: true })
    expect(answer.state?.intake.stories?.list[0]).toMatchObject({
      id: 'S2',
      text: 'Read them all, by  name??',
    })
    expect(model.calls.at(-1)!.messages[1]!.content).toContain(
      `never write one of them again.\n- ${LINES[0]!.text}`,
    )
  })

  it('the reading failing after That’s not it leaves the list, their words kept, and the same again works', async () => {
    const bad = understood([{ ...Q1, ask: 'No' }])
    const { s, model } = await atTheList({
      understanding: [bad, bad, understood([Q1])],
    })
    const body = { version: 1, words: 'It is for my TAs.', ...NO_EDITS }
    expect((await post(s, 'stories/wrong', body)).frames.at(-1)).toMatchObject({
      kind: 'refusal',
    })
    expect(s.store.getConversation(s.conversation.id, ALICE.id)?.state).toBe('stories')
    expect(intakeOf(s.store, s.conversation.id).stories).toMatchObject({
      version: 1,
      sent: { words: 'It is for my TAs.' },
    })
    const answer = await post(s, 'stories/wrong', body)
    expect(answer.state?.conversation.state).toBe('questions')
    // Said once, though it was sent twice.
    expect(
      model.calls.at(-1)!.messages[1]!.content.split('It is for my TAs.'),
    ).toHaveLength(2)
  })

  it('a list they never agreed is no list: name it yourself from there names it from what we understood', async () => {
    const { s, model } = await atTheList({ naming: [MODEL_NAMES] })
    const answer = await post(s, 'intake', { skip: true })
    expect(answer.state?.conversation.state).toBe('naming')
    expect(answer.state?.intake.stories?.agreed).toBe(false)
    await post(s, 'names', { taken: [] })
    expect(model.calls.at(-1)!.messages[1]!.content).toContain(understood([]).restatement)
  })

  it.each(['stories', 'stories/wrong'] as const)(
    '%s to a list another window has moved on from is 409 STORIES_CHANGED, and nothing is saved',
    async (route) => {
      const { s } = await atTheList({
        'stories-revise': [
          revised({ changes: [{ id: 'S3', about: 'edges', text: 'A new one.' }] }),
        ],
      })
      await post(s, 'stories', { version: 1, ...NO_EDITS, changed: { S2 } })
      const before = dumpAll(s.file)['messages']
      const answer = await post(s, route, {
        version: 1,
        ...NO_EDITS,
        ...(route === 'stories' ? {} : { words: 'Not it.' }),
      })
      expect([answer.status, answer.body]).toEqual([
        409,
        { error: { code: 'STORIES_CHANGED' } },
      ])
      expect(dumpAll(s.file)['messages']).toBe(before)
    },
  )

  const LONG = 'x'.repeat(64_001)
  it.each([
    ['a line that is not there', { changed: { S9: 'Read.' } }],
    ['a line taken out that is not there', { removed: ['S9'] }],
    ['a line changed and taken out', { changed: { S1: 'Read.' }, removed: ['S1'] }],
    ['a line of nothing', { changed: { S1: '  ' } }],
    ['a line longer than a list may be', { changed: { S1: LONG } }],
    ['an added one', { added: [{ about: 'you', text: LONG }] }],
    ['an added line under no heading', { added: [{ about: 'x', text: 'Read.' }] }],
    [
      'a list too long with what is added',
      { added: Array(3).fill({ about: 'you', text: 'x'.repeat(30_000) }) },
    ],
    ['nothing left', { removed: ['S1', 'S2', 'S3'] }],
    ['no version', { version: undefined }],
    ['a key we do not know', { also: true }],
  ])('%s is 400 STORIES_INVALID', async (_, over) => {
    const { s } = await atTheList()
    const answer = await post(s, 'stories', { version: 1, ...NO_EDITS, ...over })
    expect([answer.status, answer.body]).toEqual([
      400,
      { error: { code: 'STORIES_INVALID' } },
    ])
  })

  it('no working limit on a line, or on how many (Rich, 2026-12-22): kept as typed', async () => {
    const { s } = await atTheList({ 'stories-revise': [revised()] })
    const long = 'It says why, in as many words as it takes. '.repeat(40).trim()
    const added = Array.from({ length: 25 }, (_, n) => ({
      about: 'you' as const,
      text: `${n}. ${long}`,
    }))
    const answer = await post(s, 'stories', {
      version: 1,
      changed: { S1: long },
      removed: [],
      added,
    })
    const list = answer.state!.intake.stories!.list
    expect(list).toHaveLength(28)
    expect(list[0]!.text).toBe(long)
    expect(list.map((one) => one.text)).toEqual(
      expect.arrayContaining(added.map((one) => one.text)),
    )
  })

  it.each([
    ['no words', { words: ' ' }],
    ['over 2,000 characters', { words: 'x'.repeat(2001) }],
  ])('That’s not it with %s is 400 STORIES_INVALID', async (_, over) => {
    const { s } = await atTheList()
    const answer = await post(s, 'stories/wrong', { version: 1, ...NO_EDITS, ...over })
    expect(answer.status).toBe(400)
  })

  it('every line taken out, then That’s not it, is theirs to say: the list is written again', async () => {
    const { s } = await atTheList({
      understanding: [understood([])],
      stories: [listed()],
    })
    const answer = await post(s, 'stories/wrong', {
      version: 1,
      words: 'None of this.',
      ...NO_EDITS,
      removed: ['S1', 'S2', 'S3'],
    })
    expect(answer.state?.intake.stories?.version).toBe(2)
  })

  it('before there is a list, both are 409 CONVERSATION_STATE', async () => {
    const s = await setUp(scripted({}))
    expect((await post(s, 'stories', { version: 1, ...NO_EDITS })).status).toBe(409)
  })
})

describe('POST /api/conversations/:id/names (moment 4)', () => {
  /** The list skipped: names come from the restatement, as they did before there was one. */
  async function naming(model: ReturnType<typeof scripted>) {
    const s = await setUp(model)
    await post(s, 'intake', {})
    await post(s, 'intake', { skip: true })
    return s
  }

  it('suggests names from the restatement, naming the addresses the browser found taken (Review Focus 3)', async () => {
    const model = scripted({ understanding: [understood([Q1])], naming: [MODEL_NAMES] })
    const s = await naming(model)
    const answer = await post(s, 'names', { taken: ['mock-app'] })
    expect(answer.status).toBe(202)
    expect(answer.frames[0]).toEqual({ kind: 'step', step: 'naming', state: 'now' })
    expect(answer.state?.intake).toMatchObject({ names: NAMES.names, namesAsked: 1 })
    const user = model.calls[1]!.messages[1]!.content
    expect(user).toContain(understood([]).restatement)
    expect(user).toContain('mock-app')
  })

  it('from their own words when they skipped the understanding', async () => {
    const model = scripted({ naming: [MODEL_NAMES] })
    const s = await setUp(model)
    await post(s, 'intake', { skip: true })
    await post(s, 'names', { taken: [] })
    expect(model.calls[0]!.messages[1]!.content).toContain(WORDS)
  })

  it('a second round is allowed, and a third is 409 NAMES_EXHAUSTED', async () => {
    const more = {
      names: [
        { name: 'Response board' },
        { name: 'Reading circle' },
        { name: 'Week by week' },
      ],
    }
    const s = await naming(
      scripted({ understanding: [understood([Q1])], naming: [MODEL_NAMES, more] }),
    )
    expect((await post(s, 'names', { taken: [] })).state?.intake.namesAsked).toBe(1)
    expect(
      (await post(s, 'names', { taken: NAMES.names.map((n) => n.slug).slice(0, 2) }))
        .state?.intake.namesAsked,
    ).toBe(2)
    const third = await post(s, 'names', { taken: [] })
    expect([third.status, third.body]).toEqual([
      409,
      { error: { code: 'NAMES_EXHAUSTED' } },
    ])
  })

  it.each([
    ['taken that is not a list', { taken: 'mock-app' }],
    ['an address that is not one', { taken: ['Bad Name'] }],
    ['no taken', {}],
  ])('%s is 400 NAMES_INVALID', async (_, body) => {
    const s = await naming(scripted({ understanding: [understood([Q1])] }))
    const answer = await post(s, 'names', body)
    expect([answer.status, answer.body]).toEqual([
      400,
      { error: { code: 'NAMES_INVALID' } },
    ])
  })

  it('before naming has begun is 409 CONVERSATION_STATE', async () => {
    const s = await setUp(scripted({}))
    expect((await post(s, 'names', { taken: [] })).status).toBe(409)
  })
})

describe('POST /api/conversations/:id/blueprint (moment 4, D3)', () => {
  it('chooses from the blueprints the browser read, and keeps the choice', async () => {
    const choice = {
      blueprint: 'node-ts-mongo@1',
      starter: null,
      why: 'Students write, and you read.',
    }
    const s = await setUp(
      scripted({ understanding: [understood([Q1])], blueprint: [choice] }),
    )
    await post(s, 'intake', {})
    await post(s, 'intake', { skip: true })
    const answer = await post(s, 'blueprint', { blueprints: BLUEPRINTS })
    expect(answer.status).toBe(202)
    expect(answer.frames[0]).toEqual({ kind: 'step', step: 'blueprint', state: 'now' })
    expect(answer.state?.intake.blueprint).toEqual(choice)
  })

  it('a blueprint it was not given, twice, is a refusal: a model cannot invent one', async () => {
    const invented = { blueprint: 'python-flask@1', starter: null, why: 'x' }
    const s = await setUp(
      scripted({ understanding: [understood([Q1])], blueprint: [invented, invented] }),
    )
    await post(s, 'intake', {})
    await post(s, 'intake', { skip: true })
    const answer = await post(s, 'blueprint', { blueprints: BLUEPRINTS })
    expect(answer.frames.at(-1)).toMatchObject({
      kind: 'refusal',
      code: 'MODEL_ANSWER_INVALID',
    })
  })

  it.each([
    ['no blueprints', { blueprints: [] }],
    ['a blueprint with no ref', { blueprints: [{ starters: [] }] }],
    ['not a list', { blueprints: 'node-ts-mongo@1' }],
  ])('%s is 400 BLUEPRINTS_INVALID', async (_, body) => {
    const s = await setUp(scripted({ understanding: [understood([Q1])] }))
    await post(s, 'intake', {})
    await post(s, 'intake', { skip: true })
    const answer = await post(s, 'blueprint', body)
    expect([answer.status, answer.body]).toEqual([
      400,
      { error: { code: 'BLUEPRINTS_INVALID' } },
    ])
  })
})

describe('who, and from where', () => {
  it("another person's conversation is 404; a student app's post is 403; nothing runs", async () => {
    const model = scripted({})
    const s = await setUp(model)
    expect((await post(s, 'intake', {}, { cookie: AS_BOB })).status).toBe(404)
    s.store.setState(s.conversation.id, 'stories')
    const edits = { version: 1, ...NO_EDITS }
    for (const [route, body] of [
      ['stories', edits],
      ['stories/wrong', { ...edits, words: 'Not it.' }],
    ] as const)
      expect((await post(s, route, body, { cookie: AS_BOB })).status, route).toBe(404)
    s.store.setState(s.conversation.id, 'describing')
    expect(
      (await post(s, 'intake', {}, { origin: 'https://evil.staging.manifest.internal' }))
        .status,
    ).toBe(403)
    expect(model.calls).toHaveLength(0)
    const unchanged: Conversation | undefined = s.store.getConversation(
      s.conversation.id,
      ALICE.id,
    )
    expect(unchanged?.state).toBe('describing')
  })
})

describe('the intake folded from what was said (the final review)', () => {
  it('a round of answers posted again after a failure never counts a skipped question twice', async () => {
    const s = await setUp(undefined)
    const said = {
      kind: 'answers',
      round: 1,
      answers: { 'Can a student change a response after posting it?': 'No' },
      skipped: ['Should a TA see everything you see?'],
    }
    s.store.addMessage(s.conversation.id, 'person', said)
    s.store.addMessage(s.conversation.id, 'person', said)
    expect(intakeOf(s.store, s.conversation.id).skipped).toEqual([
      'Should a TA see everything you see?',
    ])
  })

  it('a conversation begun before there was a list still folds: no list, its answers asked, and names suggested', async () => {
    const s = await setUp(scripted({ naming: [MODEL_NAMES] }))
    const old = {
      questions: [{ id: 'q1', ask: Q1.ask, choices: Q1.choices }],
      restatement: 'A page where your students post.',
      audience: understood([]).audience,
      cannot: [],
    }
    s.store.addMessage(s.conversation.id, 'we', {
      kind: 'understood',
      round: 1,
      understood: old,
    })
    s.store.addMessage(s.conversation.id, 'person', {
      kind: 'answers',
      round: 1,
      answers: { [Q1.ask]: 'No' },
      skipped: [Q2.ask],
    })
    s.store.setState(s.conversation.id, 'naming')
    const answer = await post(s, 'names', { taken: [] })
    expect(answer.state?.intake).toMatchObject({
      stories: null,
      asked: [
        { ask: Q1.ask, answer: 'No', usual: '' },
        { ask: Q2.ask, answer: null, usual: '' },
      ],
      names: NAMES.names,
    })
  })
})
