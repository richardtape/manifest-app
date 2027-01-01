import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { TOPICS } from '../agents/asking.js'
import { buildServer } from '../app.js'
import { OURS_FOR_EVERYBODY } from '../builders/choice.js'
import type { Config } from '../config.js'
import { briefOf } from '../draw/orders.js'
import { scripted } from '../model/scripted.js'
import { openStore, type ConversationState } from '../store/db.js'
import { scratchDir } from '../store/testing.js'
import { createHub, publishLine, publishState } from './events.js'
import { intakeOf } from './intake-state.js'
import { LIMITS, type Progress } from './progress.js'
import { ALICE, AS_ALICE, AS_BOB, fakeControlPlane } from './testing.js'

/** *Anything in mind for how it looks?*, on our server: who is asked, what is found, and what they say. */
let platform: Awaited<ReturnType<typeof fakeControlPlane>>
beforeAll(async () => {
  platform = await fakeControlPlane()
})
afterAll(() => platform.close())
const cleanups: (() => unknown)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

const ORIGIN = 'https://app.manifest.internal'
const WORDS =
  'Somewhere to book film gear. Calm and dark, like a cinema. About 30 students.'
const FOUND = 'Calm and dark, like a cinema.'
const UNDERSTOOD = {
  topics: TOPICS.map((topic) => ({ topic, state: 'open' })),
  questions: [
    {
      ...{ id: 'q1', topic: 'edges', ask: 'May a loan be extended?' },
      ...{ choices: null, usual: 'it may, once' },
    },
  ],
  restatement: 'A page where your students book film gear.',
  audience: { scale: 'class', burst: 'steady', from: 'About 30 students' },
  cannot: [],
  looks: FOUND,
}

function setUp({
  builder = 'pi',
  piPlace = 'rooms' as Config['piPlace'],
  mode = 'edge' as Config['mode'],
} = {}) {
  const { dir, remove } = scratchDir()
  const store = openStore(join(dir, 'app.sqlite'))
  const hub = createHub()
  const model = scripted({
    understanding: [UNDERSTOOD, { ...UNDERSTOOD, looks: null }],
    'worth-asking': [1, 2].map(() => ({ verdicts: [{ id: 'q1', verdict: 'ask' }] })),
  })
  const app = buildServer(
    {
      ...{ mode, port: 7105, origin: ORIGIN, platformOrigin: platform.origin },
      ...{ sessionOrigin: platform.origin, modelGateway: 'http://127.0.0.1:7106/v1' },
      ...{ planModel: 'default-chat', smtpUrl: 'smtp://127.0.0.1:7111', mailFrom: 'M' },
      builderChoice: { ...OURS_FOR_EVERYBODY, everybody: builder },
      piPlace,
    },
    () => undefined,
    { store, hub, intakeModel: () => model },
  )
  cleanups.push(
    remove,
    () => store.close(),
    () => app.close(),
  )
  store.rememberPerson(ALICE)
  const { id } = store.createConversation(ALICE.id, WORDS)
  const post = (route: string, body: unknown, cookie = AS_ALICE) =>
    app.inject({
      ...{ method: 'POST', url: `/api/conversations/${id}/${route}` },
      headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' },
      payload: JSON.stringify(body),
    })
  /** What the page is sent, as it is now. */
  function sent() {
    let last: Progress | undefined
    const off = hub.subscribe(id, (frame) => (last = frame))
    publishState(hub, store, store.conversationById(id)!)
    off()
    if (last?.kind !== 'state') throw new Error('no state was sent')
    return last.intake
  }
  return {
    ...{ store, hub, id, model, sent },
    read: async () => {
      const done = new Promise<void>((is) => {
        const off = hub.subscribe(id, (frame) => {
          if (frame.kind === 'step') return
          off()
          is()
        })
      })
      await post('intake', {})
      await done
    },
    looks: (words: unknown, cookie?: string) => post('looks', { words }, cookie),
    send: (body: unknown) => post('looks', body),
    at: (state: ConversationState) => store.setState(id, state),
    drawn: () => briefOf(store, id, WORDS).brief,
  }
}

describe('who is asked', () => {
  it('whoever will have mock-ups: a first app that pi builds in a room', async () => {
    const s = setUp()
    expect(s.sent()).toMatchObject({ asksLooks: true, looks: null })
    await s.read()
    expect(s.sent()).toMatchObject({ asksLooks: true, looks: FOUND })
  })

  it.each([
    ['ours', { builder: 'ours' }],
    ['pi, outside a room', { piPlace: 'docker' as const }],
  ])(
    'not somebody whose builder is %s: nothing is looked for, or found',
    async (_, over) => {
      const s = setUp(over)
      await s.read()
      expect(s.sent()).toMatchObject({ asksLooks: false, looks: null })
      expect(s.model.calls[0]!.messages[0]!.content).not.toContain('"looks"')
    },
  )

  it('a second reading that finds none leaves what the first found', async () => {
    const s = setUp()
    await s.read()
    s.at('describing')
    await s.read()
    expect(s.sent()).toMatchObject({ round: 2, looks: FOUND })
  })

  it('each that waits in an app’s line is told the same as anybody', () => {
    const s = setUp()
    s.hub.asksLooksBy(() => true)
    s.store.setState(s.id, 'waiting', { projectId: 'p-1' })
    const asks: unknown[] = []
    s.hub.subscribe(s.id, (one) =>
      asks.push(one.kind === 'state' && one.intake.asksLooks),
    )
    publishLine(s.hub, s.store, 'p-1')
    expect(asks).toEqual([true])
  })

  it('not for a change to an app there is', () => {
    const s = setUp()
    s.store.setState(s.id, 'planning', { projectId: 'p-1' })
    expect(s.sent().asksLooks).toBe(false)
  })

  it('everybody in mock mode, whoever builds their apps', () => {
    expect(setUp({ builder: 'ours', mode: 'mock' }).sent().asksLooks).toBe(true)
  })
})

describe('what they say', () => {
  it('wins over what we found, is kept as they wrote it, and is in the drawing’s brief, quoted', async () => {
    const s = setUp()
    await s.read()
    expect(s.drawn()).toContain(`## How it looks\n\n> ${FOUND}\n`)
    s.at('naming')
    const answered = await s.looks('  Bright.\n# And loud ')
    expect([answered.statusCode, answered.body]).toEqual([204, ''])
    expect(s.sent().looks).toBe('Bright.\n# And loud')
    expect(s.drawn()).toContain('## How it looks\n\n> Bright.\n> # And loud\n')
  })

  it('an emptied box is nothing, and stays so; the last one sent is right', async () => {
    const s = setUp()
    await s.read()
    s.at('naming')
    await s.looks('Bright.')
    expect((await s.looks(' \n')).statusCode).toBe(204)
    expect(s.sent().looks).toBeNull()
    expect(intakeOf(s.store, s.id).understood).not.toBeNull()
    expect(s.drawn()).toContain('They added nothing here on how it looks.')
  })

  it('is taken while a name is being thought of: it touches nothing of that', async () => {
    const s = setUp()
    s.at('naming')
    const claim = s.hub.claim(s.id)
    expect((await s.looks('Bright.')).statusCode).toBe(204)
    s.hub.unclaim(s.id, claim)
  })

  it('is refused when it is too long, no words, or more than words', async () => {
    const s = setUp()
    s.at('naming')
    expect((await s.looks('x'.repeat(LIMITS.sentence))).statusCode).toBe(204)
    for (const body of [
      { words: 'x'.repeat(LIMITS.sentence + 1) },
      { words: 3 },
      {},
      { words: 'a', more: 1 },
      null,
    ]) {
      const refused = await s.send(body)
      expect([refused.statusCode, refused.json()]).toEqual([
        400,
        { error: { code: 'LOOKS_INVALID' } },
      ])
    }
  })

  it('is refused from somebody we do not ask', async () => {
    const s = setUp({ builder: 'ours' })
    s.at('naming')
    const refused = await s.looks('Bright.')
    expect([refused.statusCode, refused.json()]).toEqual([
      409,
      { error: { code: 'CONVERSATION_STATE' } },
    ])
    expect(intakeOf(s.store, s.id).looks).toBeNull()
  })

  it('only where the app is named, and only from its own person', async () => {
    const s = setUp()
    expect((await s.looks('Bright.')).json()).toEqual({
      error: { code: 'CONVERSATION_STATE' },
    })
    s.at('naming')
    expect((await s.looks('Bright.', AS_BOB)).statusCode).toBe(404)
    s.at('making')
    expect((await s.looks('Bright.')).statusCode).toBe(409)
    expect(s.sent().looks).toBeNull()
  })
})
