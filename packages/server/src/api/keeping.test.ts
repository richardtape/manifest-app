import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { OURS_FOR_EVERYBODY } from '../builders/choice.js'
import { buildServer } from '../app.js'
import type { Rounds } from '../build/rounds.js'
import type { Config } from '../config.js'
import type { Handed, Keeper } from '../keeping/keeper.js'
import type { Outage } from '../keeping/outage.js'
import { PlatformRefusal } from '../platform/refusal.js'
import { NO_DETAIL } from './round-state.js'
import { openStore, type Store } from '../store/db.js'
import type { RunDetail } from '../store/runs.js'
import type { KeptApp, KeptMember } from '../store/keeping.js'
import { ALICE, AS_ALICE, AS_BOB, AS_CAROL, BOB, fakeControlPlane } from './testing.js'

/**
 * F6 TASK 3: THE WATCH TOKEN HANDED OVER (design §1). The page mints a *Keeping watch* token in
 * the person's session (no step-up) and hands it here; our server asks the keeper to keep it.
 * Guarded as every change is (`Origin`, the person), and an app's keeping is its members' alone:
 * anyone else is `404`, as the platform answers a stranger (Review Focus 5).
 */
const ORIGIN = 'https://app.manifest.internal'
const PROJECT = '22222222-2222-4222-8222-222222222222'
const TOKEN_ID = 'a0000000-0000-4000-8000-000000000001'
const UNTIL = '2027-10-01T18:00:00.000Z'

let platform: Awaited<ReturnType<typeof fakeControlPlane>>
beforeAll(async () => {
  platform = await fakeControlPlane()
})
afterAll(() => platform.close())

const cleanups: (() => Promise<unknown> | void)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

/** A keeper that records what it was handed and forgot, and answers as told. */
function fakeKeeper(did: string[]) {
  const hands: { projectId: string; handed: Handed; personId: string }[] = []
  let answer: () => Promise<'kept' | 'current' | 'stranger'> = async () => 'kept'
  let watching = false
  let mintedBy: string | null = null
  /** Whether the keeper kept the one leaving (the review's I1). */
  let lefts = true
  /** Task 6's watch, as each app's outage reads. */
  const outages = new Map<string, Outage>()
  const keeper: Keeper = {
    start: () => undefined,
    stop: () => undefined,
    forget: (projectId) => void did.push(`forget ${projectId}`),
    deleting: (projectId) => void did.push(`deleting ${projectId}`),
    workEnded: () => undefined,
    onRemoved: () => undefined,
    readMembers: () => Promise.resolve(),
    left: (projectId, personId) => {
      did.push(`left ${projectId} ${personId}`)
      return lefts
    },
    outage: (projectId) =>
      outages.get(projectId) ?? { state: 'answering', recovered: null },
    async hand(projectId, handed, personId) {
      hands.push({ projectId, handed, personId })
      return answer()
    },
    status: () =>
      watching
        ? { watching: true, until: UNTIL, tokenId: TOKEN_ID, mintedBy }
        : { watching: false, until: null, tokenId: null, mintedBy: null },
  }
  return {
    keeper,
    hands,
    outages,
    answers: (next: () => Promise<'kept' | 'current' | 'stranger'>) =>
      void (answer = next),
    watches: (by: string) => {
      watching = true
      mintedBy = by
    },
    keptNobody: () => void (lefts = false),
  }
}

/** Rounds that only record a Stop (Decision 11: a round working on a forgotten app stops first). */
function stoppingRounds(did: string[]): Rounds {
  return {
    start: () => undefined,
    carryOn: () => undefined,
    setAside: () => undefined,
    withoutToken: () => undefined,
    message: () => undefined,
    answer: () => 'unknown',
    stop: (conversation) => void did.push(`stop ${conversation.id}`),
    interruptedOnBoot: () => undefined,
  }
}

function setUp() {
  const store: Store = openStore(':memory:')
  const did: string[] = []
  const k = fakeKeeper(did)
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
  const app = buildServer(config, () => undefined, {
    store,
    keeper: k.keeper,
    rounds: () => stoppingRounds(did),
  })
  cleanups.push(
    () => app.close(),
    () => store.close(),
  )
  const keepMembers = (...userIds: string[]) =>
    store.putMembers(
      PROJECT,
      userIds.map((userId) => ({
        userId,
        role: 'owner' as const,
        displayName: 'Someone',
        email: 'someone@example.test',
      })),
    )
  const get = (cookie?: string, projectId = PROJECT) =>
    app.inject({
      method: 'GET',
      url: `/api/apps/${projectId}/keeping`,
      headers: cookie === undefined ? {} : { cookie },
    })
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    app.inject({
      method: 'POST',
      url: `/api/apps/${PROJECT}/keeping`,
      headers: {
        cookie: AS_ALICE,
        origin: ORIGIN,
        'content-type': 'application/json',
        ...headers,
      },
      payload: typeof body === 'string' ? body : JSON.stringify(body),
    })
  /** Any request of ours, as the page sends it: the person's cookie, and our Origin for a change. */
  const ask = (
    method: 'GET' | 'DELETE' | 'POST',
    url: string,
    cookie: string | null = AS_ALICE,
    headers: Record<string, string> = {},
  ) =>
    app.inject({
      method,
      url,
      headers: {
        ...(cookie === null ? {} : { cookie }),
        ...(method === 'GET' ? {} : { origin: ORIGIN }),
        ...headers,
      },
    })
  return { store, did, ...k, keepMembers, get, post, ask }
}

/** A secret names its own row (`mft_<id without dashes>_<secret>`): this one names TOKEN_ID (m122). */
const GOOD = {
  token: 'mft_a0000000000040008000000000000001_r_a_watch_token',
  tokenId: TOKEN_ID,
  expiresAt: UNTIL,
}
/** Another token's id, as `listTokens` shows any member: never ours by a member's word (m122). */
const ANOTHERS = 'b0000000-0000-4000-8000-000000000002'

describe('GET /api/apps/:projectId/keeping', () => {
  it('without a person is 401', async () => {
    const t = setUp()
    expect((await t.get()).statusCode).toBe(401)
  })

  it('an app we keep nothing for: not watching, so the page mints', async () => {
    const t = setUp()
    const response = await t.get(AS_ALICE)
    expect([response.statusCode, response.json()]).toEqual([
      200,
      { watching: false, until: null, tokenId: null, mine: false },
    ])
  })

  it('a member: whether we watch, until when, and whether they minted it', async () => {
    const t = setUp()
    t.keepMembers(ALICE.id, BOB.id)
    t.watches(ALICE.id)
    expect((await t.get(AS_ALICE)).json()).toEqual({
      watching: true,
      until: UNTIL,
      tokenId: TOKEN_ID,
      mine: true,
    })
    expect((await t.get(AS_BOB)).json()).toMatchObject({ watching: true, mine: false })
  })

  it('someone whose app it is not (its kept members exclude them) is 404 (Review Focus 5)', async () => {
    const t = setUp()
    t.keepMembers(BOB.id)
    t.watches(BOB.id)
    const response = await t.get(AS_ALICE)
    expect([response.statusCode, response.json()]).toEqual([
      404,
      { error: { code: 'NOT_FOUND' } },
    ])
  })

  it('not watching, its kept members gone stale (the watch closed 4401 with the members changed since): not watching, so their page mints (the whole-branch review’s I2)', async () => {
    const t = setUp()
    t.keepMembers(BOB.id)
    const response = await t.get(AS_ALICE)
    expect([response.statusCode, response.json()]).toEqual([
      200,
      { watching: false, until: null, tokenId: null, mine: false },
    ])
  })

  it('an id that is not one is 404', async () => {
    const t = setUp()
    expect((await t.get(AS_ALICE, 'not-a-project')).statusCode).toBe(404)
  })
})

describe('POST /api/apps/:projectId/keeping: the token handed over', () => {
  it('kept: 201, watching until when; the keeper was handed it, by this person', async () => {
    const t = setUp()
    t.answers(async () => {
      t.watches(ALICE.id)
      return 'kept'
    })
    const response = await t.post(GOOD)
    expect([response.statusCode, response.json()]).toEqual([
      201,
      { watching: true, until: UNTIL },
    ])
    expect(t.hands).toEqual([{ projectId: PROJECT, handed: GOOD, personId: ALICE.id }])
  })

  it('the app already has a good one (Decision 5): 200, current, so the page revokes its own', async () => {
    const t = setUp()
    t.keepMembers(ALICE.id)
    t.watches(BOB.id)
    t.answers(async () => 'current')
    const response = await t.post(GOOD)
    expect([response.statusCode, response.json()]).toEqual([
      200,
      { kept: 'current', until: UNTIL },
    ])
  })

  it("m122: the app already watched, a member's own token beside another token's id is 400, and the keeper is never handed it (nothing noted ours)", async () => {
    const t = setUp()
    t.keepMembers(ALICE.id)
    t.watches(BOB.id)
    t.answers(async () => 'current')
    const response = await t.post({ ...GOOD, tokenId: ANOTHERS })
    expect([response.statusCode, response.json()]).toEqual([
      400,
      { error: { code: 'KEEPING_INVALID' } },
    ])
    expect(t.hands).toEqual([])
  })

  it("m122: the mock's secret names its id with dashes: the same id, handed over", async () => {
    const t = setUp()
    t.answers(async () => {
      t.watches(ALICE.id)
      return 'kept'
    })
    const mocks = { ...GOOD, token: `mft_${TOKEN_ID}_ZmFrZS1zZWNyZXQ` }
    const response = await t.post(mocks)
    expect(response.statusCode).toBe(201)
    expect(t.hands).toEqual([{ projectId: PROJECT, handed: mocks, personId: ALICE.id }])
  })

  it('from a student app is 403 ORIGIN_REFUSED, and the keeper is never handed it', async () => {
    const t = setUp()
    const response = await t.post(GOOD, {
      origin: 'https://reading-responses.manifest.internal',
    })
    expect([response.statusCode, response.json()]).toEqual([
      403,
      { error: { code: 'ORIGIN_REFUSED' } },
    ])
    expect(t.hands).toEqual([])
  })

  it('someone whose app it is not, while we watch it, is 404, and the keeper is never handed it', async () => {
    const t = setUp()
    t.keepMembers(BOB.id)
    t.watches(BOB.id)
    const response = await t.post(GOOD)
    expect(response.statusCode).toBe(404)
    expect(t.hands).toEqual([])
  })

  it('not watching, its kept members gone stale: the token decides, read by the keeper (the whole-branch review’s I2)', async () => {
    const t = setUp()
    t.keepMembers(BOB.id)
    t.answers(async () => {
      t.watches(ALICE.id)
      return 'kept'
    })
    const kept = await t.post(GOOD)
    expect([kept.statusCode, kept.json()]).toEqual([
      201,
      { watching: true, until: UNTIL },
    ])
    expect(t.hands).toEqual([{ projectId: PROJECT, handed: GOOD, personId: ALICE.id }])
  })

  it('the keeper finds them a stranger by the token’s own members: 404, as a stranger is', async () => {
    const t = setUp()
    t.answers(async () => 'stranger')
    const response = await t.post(GOOD)
    expect([response.statusCode, response.json()]).toEqual([
      404,
      { error: { code: 'NOT_FOUND' } },
    ])
  })

  it.each([
    ['another key', { ...GOOD, extra: 1 }],
    ['a key missing', { token: GOOD.token, tokenId: GOOD.tokenId }],
    ['a token over 512 characters', { ...GOOD, token: GOOD.token.padEnd(513, 'x') }],
    ['a token with a space', { ...GOOD, token: `${GOOD.token} x` }],
    ['an empty token', { ...GOOD, token: '' }],
    ['a token id that is not one', { ...GOOD, tokenId: 'token-1' }],
    ['m122: a token id its secret does not name', { ...GOOD, tokenId: ANOTHERS }],
    ['m122: a secret that names no id', { ...GOOD, token: 'mft_test_r_a_watch_token' }],
    ['an expiry that is not a time', { ...GOOD, expiresAt: 'next year' }],
    ['an array', [GOOD]],
    ['no JSON', '{not json'],
  ])(
    '%s is 400 KEEPING_INVALID, and the keeper is never handed it',
    async (_name, body) => {
      const t = setUp()
      const response = await t.post(body)
      expect([response.statusCode, response.json()]).toEqual([
        400,
        { error: { code: 'KEEPING_INVALID' } },
      ])
      expect(t.hands).toEqual([])
    },
  )

  it.each([
    ['refused 404', new PlatformRefusal('NOT_FOUND', 404)],
    ['refused 401', new PlatformRefusal('UNAUTHENTICATED', 401)],
    ['refused 403', new PlatformRefusal('FORBIDDEN', 403)],
    ['for another project', new PlatformRefusal('TOKEN_NOT_FOR_PROJECT', null)],
  ])(
    'a token the keeper cannot keep (%s) is 400 TOKEN_NOT_FOR_PROJECT',
    async (_name, refusal) => {
      const t = setUp()
      t.answers(() => Promise.reject(refusal))
      const response = await t.post(GOOD)
      expect([response.statusCode, response.json()]).toEqual([
        400,
        { error: { code: 'TOKEN_NOT_FOR_PROJECT' } },
      ])
    },
  )

  it('the platform unreachable is 502 PLATFORM_UNAVAILABLE', async () => {
    const t = setUp()
    t.answers(() => Promise.reject(new PlatformRefusal('PLATFORM_UNAVAILABLE', null)))
    const response = await t.post(GOOD)
    expect([response.statusCode, response.json()]).toEqual([
      502,
      { error: { code: 'PLATFORM_UNAVAILABLE' } },
    ])
  })

  it("m124: the platform's own failure is 502 PLATFORM_UNAVAILABLE, carrying its request id", async () => {
    const t = setUp()
    const id = '1f758a00-2575-409b-bf48-dfbc4218b118'
    t.answers(() => Promise.reject(new PlatformRefusal('INTERNAL', 500, id)))
    const response = await t.post(GOOD)
    expect([response.statusCode, response.json()]).toEqual([
      502,
      { error: { code: 'PLATFORM_UNAVAILABLE', platformRequestId: id } },
    ])
  })

  it('the token never reaches the store, nor any answer', async () => {
    const t = setUp()
    t.answers(async () => {
      t.watches(ALICE.id)
      return 'kept'
    })
    const response = await t.post(GOOD)
    expect(response.body).not.toContain('mft_')
    expect(t.store.watches()).toEqual([])
  })
})

// F6 TASK 7: WHAT THE PAGE READS (Decisions 7 and 11; design §2, §4, §5). Every route is the
// person's: an app's needs, lines and history answer its kept members alone (Review Focus 5).
const OTHER = '33333333-3333-4333-8333-333333333333'
const HOUR = 3_600_000
const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
const LAUNCHED = ago(30 * 24 * HOUR)
const appOf = (projectId = PROJECT, patch: Partial<KeptApp> = {}): KeptApp => ({
  projectId,
  name: projectId === PROJECT ? 'Reading responses' : 'Class check-ins',
  slug: projectId === PROJECT ? 'reading-responses' : 'class-check-ins',
  state: 'active',
  launchedAt: LAUNCHED,
  studentsUrl: 'https://reading-responses.manifest.internal',
  ...patch,
})
const refOf = (projectId = PROJECT) => {
  const { name, slug } = appOf(projectId)
  return { projectId, name, slug }
}
const memberOf = (
  person: { id: string; displayName: string; email: string },
  role: KeptMember['role'] = 'owner',
): KeptMember => ({
  userId: person.id,
  role,
  displayName: person.displayName,
  email: person.email,
})

type T = ReturnType<typeof setUp>
/** An app the keeper keeps, and who is on it. */
function keep(
  t: T,
  projectId: string,
  members: KeptMember[],
  patch: Partial<KeptApp> = {},
) {
  t.store.putApp(appOf(projectId, patch))
  t.store.putMembers(projectId, members)
}
let n = 0
function happened(
  t: T,
  projectId: string,
  type: string,
  detail: unknown,
  at: string,
  actor?: unknown,
) {
  const id = `h${String(++n).padStart(4, '0')}`
  t.store.addHistory({
    id,
    projectId,
    at,
    type,
    detail,
    ...(actor === undefined ? {} : { actor }),
  })
  return id
}
const signedOff = (t: T, projectId: string, at: string) =>
  happened(t, projectId, 'release.approved', { releaseId: 'r-1' }, at)
/** A conversation is someone's: they are remembered first (persons is its key's table). */
function changeBy(t: T, personId: string, projectId: string, title: string) {
  t.store.rememberPerson(personId === ALICE.id ? ALICE : BOB)
  return t.store.createChange(personId, projectId, title, 'words')
}
/** Their conversation on the app, waiting on them (its chip `attention`). */
function waitingOnThem(t: T, personId: string, projectId: string, title = 'Word count') {
  const change = changeBy(t, personId, projectId, title)
  return t.store.setState(change.id, 'plan-ready')
}
/** Their previous visit ended this long ago (Decision 7): when. */
function lastHere(t: T, person: typeof ALICE, msAgo: number) {
  const at = ago(msAgo)
  t.store.rememberPerson(person)
  t.store.visit(person.id, at)
  return at
}

describe('GET /api/needs (design §2: the band)', () => {
  it('without a person is 401', async () => {
    const t = setUp()
    expect((await t.ask('GET', '/api/needs', null)).statusCode).toBe(401)
  })

  it('nothing needs them: no needs', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE)])
    const response = await t.ask('GET', '/api/needs')
    expect([response.statusCode, response.json()]).toEqual([200, { needs: [] }])
  })

  it('each app’s history is read once for the band, never once for each kind of need (minors m182)', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE)])
    const reads = vi.spyOn(t.store, 'historyOf')
    expect((await t.ask('GET', '/api/needs')).statusCode).toBe(200)
    expect(reads.mock.calls.filter(([projectId]) => projectId === PROJECT)).toHaveLength(
      1,
    )
  })

  it('a conversation of theirs on an app waiting on them is a question, with its app', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE)])
    const waiting = waitingOnThem(t, ALICE.id, PROJECT)
    // Working on, or waiting its turn: not theirs to answer.
    changeBy(t, ALICE.id, PROJECT, 'In the line')
    expect((await t.ask('GET', '/api/needs')).json()).toEqual({
      needs: [
        {
          kind: 'question',
          app: refOf(),
          conversationId: waiting.id,
          title: 'Word count',
          since: waiting.updatedAt,
        },
      ],
    })
  })

  it('m190: a round stopped on a refusal that is Manifest’s or an administrator’s is no question of theirs', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE)])
    const change = changeBy(t, ALICE.id, PROJECT, 'Add surnames')
    const stuck = t.store.setState(change.id, 'building')
    const stopped = (needs: NonNullable<RunDetail['needs']>) =>
      t.store.saveRun({
        id: `run-${stuck.id}-1`,
        conversationId: stuck.id,
        round: 1,
        step: 'build',
        moves: 0,
        tries: {},
        status: 'needs-you',
        sessionIds: [],
        model: null,
        last: null,
        sameRefusal: null,
        builder: 'ours',
        place: null,
        detail: { ...NO_DETAIL, needs },
      })
    const asked = async () =>
      ((await t.ask('GET', '/api/needs')).json() as { needs: { kind: string }[] }).needs
    for (const needs of [
      { kind: 'refused', code: 'BUILD_MODEL_NONE' },
      { kind: 'refused', code: 'MODEL_GATEWAY_REFUSED' },
      { kind: 'unreachable', what: 'model' },
      { kind: 'line', place: 2 },
      { kind: 'rooms' },
    ] as const) {
      stopped(needs)
      expect(await asked()).toEqual([])
    }
    stopped({ kind: 'moves' })
    expect(await asked()).toEqual([
      expect.objectContaining({ kind: 'question', conversationId: stuck.id }),
    ])
  })

  it('F6b Task 14 (D14.3): a round stopped for a new detail is no question while its change is with the Manifest team or UBC', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE)])
    const change = changeBy(t, ALICE.id, PROJECT, 'Add surnames')
    const stuck = t.store.setState(change.id, 'building')
    t.store.saveRun({
      id: `run-${stuck.id}-1`,
      conversationId: stuck.id,
      round: 1,
      step: 'build',
      moves: 0,
      tries: {},
      status: 'needs-you',
      sessionIds: [],
      model: null,
      last: null,
      sameRefusal: null,
      builder: 'ours',
      place: null,
      detail: { ...NO_DETAIL, needs: { kind: 'detail', details: ['sn'] } },
    })
    const asked = async () =>
      ((await t.ask('GET', '/api/needs')).json() as { needs: { kind: string }[] }).needs
    expect(await asked()).toEqual([
      expect.objectContaining({ kind: 'question', conversationId: stuck.id }),
    ])
    happened(
      t,
      PROJECT,
      'iam_registration.sent',
      { environment: 'production', sentFrom: 'active' },
      ago(HOUR),
    )
    expect(await asked()).toEqual([])
    happened(
      t,
      PROJECT,
      'iam_registration.returned',
      { environment: 'production', to: 'active' },
      ago(HOUR / 2),
    )
    expect(await asked()).toEqual([
      expect.objectContaining({ kind: 'question', conversationId: stuck.id }),
    ])
  })

  it('the live address down: with whether they may start it again (an owner)', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE), memberOf(BOB, 'collaborator')])
    const from = ago(5 * 60_000)
    t.outages.set(PROJECT, {
      state: 'down',
      from,
      answers: 0,
      answered: null,
      again: false,
    })
    expect((await t.ask('GET', '/api/needs')).json()).toEqual({
      needs: [
        {
          kind: 'down',
          app: refOf(),
          from,
          owner: true,
          replacing: false,
          stopped: null,
        },
      ],
    })
    expect((await t.ask('GET', '/api/needs', AS_BOB)).json()).toEqual({
      needs: [
        {
          kind: 'down',
          app: refOf(),
          from,
          owner: false,
          replacing: false,
          stopped: null,
        },
      ],
    })
  })

  it("contract 1.9.0: down while the platform replaces a live member that stopped: replacing, so nobody is offered Start it again (FE-4's overlap)", async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE), memberOf(BOB, 'collaborator')])
    const from = ago(2 * 60_000)
    happened(
      t,
      PROJECT,
      'instance.exited',
      {
        instanceId: 'i-1',
        releaseId: 'r-1',
        environmentId: 'env-p',
        environment: 'production',
        reason: 'exited',
        exitCode: 1,
        attempt: 2,
        replacement: 'scheduled',
        nextInSeconds: 60,
      },
      ago(3 * 60_000),
    )
    t.outages.set(PROJECT, {
      state: 'down',
      from,
      answers: 0,
      answered: null,
      again: false,
    })
    expect((await t.ask('GET', '/api/needs')).json()).toEqual({
      needs: [
        { kind: 'down', app: refOf(), from, owner: true, replacing: true, stopped: null },
      ],
    })
    // Once the replacement serves, it is theirs again.
    happened(
      t,
      PROJECT,
      'instance.healthy',
      {
        instanceId: 'i-2',
        releaseId: 'r-1',
        environment: 'production',
        state: 'healthy',
      },
      ago(60_000),
    )
    expect((await t.ask('GET', '/api/needs')).json()).toEqual({
      needs: [
        {
          kind: 'down',
          app: refOf(),
          from,
          owner: true,
          replacing: false,
          stopped: null,
        },
      ],
    })
  })

  it('contract 1.9.0: down after the platform stopped replacing it: the Incident that says so, for its agent (manifest 3a94028)', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE)])
    const from = ago(2 * 60_000)
    const production = { instanceId: 'i-1', releaseId: 'r-1', environment: 'production' }
    happened(
      t,
      PROJECT,
      'incident.opened',
      { ...production, incidentId: 'n-stop' },
      ago(3 * 60_000),
    )
    happened(
      t,
      PROJECT,
      'instance.exited',
      {
        ...production,
        environmentId: 'env-p',
        reason: 'exited',
        exitCode: 1,
        attempt: 4,
        replacement: 'stopped',
        nextInSeconds: null,
      },
      ago(3 * 60_000),
    )
    t.outages.set(PROJECT, {
      state: 'down',
      from,
      answers: 0,
      answered: null,
      again: false,
    })
    expect((await t.ask('GET', '/api/needs')).json()).toEqual({
      needs: [
        {
          kind: 'down',
          app: refOf(),
          from,
          owner: true,
          replacing: false,
          stopped: { incidentId: 'n-stop' },
        },
      ],
    })
  })

  it('W7 (Rich, manifest 8e04181): replacing stopped while the rest still serve — no band need; the line in Since you were last here, for a helper too', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE), memberOf(BOB, 'collaborator')])
    lastHere(t, BOB, HOUR)
    const from = ago(3 * 60_000)
    const production = { instanceId: 'i-1', releaseId: 'r-1', environment: 'production' }
    happened(t, PROJECT, 'incident.opened', { ...production, incidentId: 'n-stop' }, from)
    happened(
      t,
      PROJECT,
      'instance.exited',
      {
        ...production,
        environmentId: 'env-p',
        reason: 'exited',
        exitCode: 1,
        attempt: 4,
        replacement: 'stopped',
        nextInSeconds: null,
      },
      from,
    )
    const id = happened(t, PROJECT, 'keeping.short', { from }, ago(2 * 60_000))
    t.outages.set(PROJECT, { state: 'answering', recovered: null })
    expect((await t.ask('GET', '/api/needs')).json()).toEqual({ needs: [] })
    expect((await t.ask('GET', '/api/needs', AS_BOB)).json()).toEqual({ needs: [] })
    const { lines } = (await t.ask('GET', '/api/since', AS_BOB)).json() as {
      lines: { id: string; happening: unknown }[]
    }
    expect(lines.map(({ id, happening }) => ({ id, happening }))).toEqual([
      { id, happening: { kind: 'one-short', from } },
    ])
  })

  it('answering again: for a day after the recovery, then not', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE)])
    const from = ago(3 * HOUR)
    const to = ago(2 * HOUR)
    t.outages.set(PROJECT, { state: 'answering', recovered: { from, to } })
    expect((await t.ask('GET', '/api/needs')).json()).toEqual({
      needs: [{ kind: 'answering-again', app: refOf(), from, to }],
    })
    t.outages.set(PROJECT, {
      state: 'answering',
      recovered: { from: ago(26 * HOUR), to: ago(25 * HOUR) },
    })
    expect((await t.ask('GET', '/api/needs')).json()).toEqual({ needs: [] })
  })

  describe('a change that didn’t go live', () => {
    const INCIDENT = 'n1000000-0000-4000-8000-000000000001'
    // The platform's order for a deploy that failed (release.ts): its instance.failed, then the
    // Incident on it (contract 1.9.0 tells an exit's Incident, which has none, by it).
    const opened = (t: T, at: string, incidentId = INCIDENT) => {
      happened(
        t,
        PROJECT,
        'instance.failed',
        {
          environment: 'production',
          instanceId: 'i-2',
          releaseId: 'r-2',
          state: 'failed',
        },
        at,
      )
      return happened(
        t,
        PROJECT,
        'incident.opened',
        { environment: 'production', incidentId, instanceId: 'i-2', releaseId: 'r-2' },
        at,
      )
    }

    it('a production incident with no fix under way, since the last version that reached the students', async () => {
      const t = setUp()
      keep(t, PROJECT, [memberOf(ALICE), memberOf(BOB, 'collaborator')])
      const at = ago(HOUR)
      opened(t, at)
      expect((await t.ask('GET', '/api/needs')).json()).toEqual({
        needs: [
          { kind: 'change-failed', app: refOf(), incidentId: INCIDENT, at, owner: true },
        ],
      })
      expect((await t.ask('GET', '/api/needs', AS_BOB)).json()).toEqual({
        needs: [
          { kind: 'change-failed', app: refOf(), incidentId: INCIDENT, at, owner: false },
        ],
      })
    })

    it('anyone’s fix under way for it: not a need', async () => {
      const t = setUp()
      keep(t, PROJECT, [memberOf(ALICE), memberOf(BOB)])
      opened(t, ago(HOUR))
      const fix = changeBy(t, BOB.id, PROJECT, 'Fix')
      t.store.addMessage(fix.id, 'we', {
        kind: 'asked',
        change: 1,
        words: 'Fix',
        fix: { incidentId: INCIDENT, environment: 'production' },
      })
      expect((await t.ask('GET', '/api/needs')).json()).toEqual({ needs: [] })
    })

    it('a newer version reached the students since: not a need', async () => {
      const t = setUp()
      keep(t, PROJECT, [memberOf(ALICE)])
      const healthy = (instanceId: string, releaseId: string, at: string) =>
        happened(
          t,
          PROJECT,
          'instance.healthy',
          { environment: 'production', instanceId, releaseId, state: 'healthy' },
          at,
        )
      healthy('i-1', 'r-1', ago(3 * HOUR))
      opened(t, ago(2 * HOUR))
      healthy('i-3', 'r-3', ago(HOUR))
      expect((await t.ask('GET', '/api/needs')).json()).toEqual({ needs: [] })
    })

    it('before the app went live: not a need (F5’s Going live shows a first launch)', async () => {
      const t = setUp()
      keep(t, PROJECT, [memberOf(ALICE)], { launchedAt: null })
      opened(t, ago(HOUR))
      expect((await t.ask('GET', '/api/needs')).json()).toEqual({ needs: [] })
    })
  })

  it('a switched-off app: no down, no change (nothing is live); its questions still', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE)], { state: 'archived' })
    t.outages.set(PROJECT, {
      state: 'down',
      from: ago(HOUR),
      answers: 0,
      answered: null,
      again: false,
    })
    // A deploy's failure, in the platform's order: a change, were the app switched on (W4's review, Issue 9).
    happened(
      t,
      PROJECT,
      'instance.failed',
      { environment: 'production', instanceId: 'i-2', releaseId: 'r-2', state: 'failed' },
      ago(HOUR),
    )
    happened(
      t,
      PROJECT,
      'incident.opened',
      {
        environment: 'production',
        incidentId: 'n-1',
        instanceId: 'i-2',
        releaseId: 'r-2',
      },
      ago(HOUR),
    )
    const waiting = waitingOnThem(t, ALICE.id, PROJECT)
    expect((await t.ask('GET', '/api/needs')).json()).toEqual({
      needs: [expect.objectContaining({ kind: 'question', conversationId: waiting.id })],
    })
  })

  describe('their agent’s question (F6b Task 12, Decision 14)', () => {
    const Q = 'q1000000-0000-4000-8000-000000000001'
    const TOKEN = 't1000000-0000-4000-8000-000000000001'
    const asked = (t: T, at = ago(HOUR), id = Q) =>
      happened(
        t,
        PROJECT,
        'pending_action.created',
        { pendingActionId: id, tokenId: TOKEN, action: 'members:manage' },
        at,
      )

    it('a need for every member, with whether they may answer it (an owner); waiting a day from when it was heard', async () => {
      const t = setUp()
      keep(t, PROJECT, [memberOf(ALICE), memberOf(BOB, 'collaborator')])
      const at = ago(HOUR)
      asked(t, at)
      const need = {
        kind: 'agent-asks',
        app: refOf(),
        pendingActionId: Q,
        tokenId: TOKEN,
        action: 'members:manage',
        at,
        expiresAt: new Date(Date.parse(at) + 24 * HOUR).toISOString(),
        // Not one our page let in: whose it is, we cannot say (m132).
        whose: { name: null },
      }
      expect((await t.ask('GET', '/api/needs')).json()).toEqual({
        needs: [{ ...need, owner: true }],
      })
      expect((await t.ask('GET', '/api/needs', AS_BOB)).json()).toEqual({
        needs: [{ ...need, owner: false }],
      })
    })

    it.each(['pending_action.confirmed', 'pending_action.rejected'])(
      'answered (%s): gone',
      async (type) => {
        const t = setUp()
        keep(t, PROJECT, [memberOf(ALICE)])
        asked(t)
        happened(
          t,
          PROJECT,
          type,
          {
            pendingActionId: Q,
            tokenId: TOKEN,
            action: 'members:manage',
            resolvedBy: ALICE.id,
          },
          ago(HOUR / 2),
        )
        expect((await t.ask('GET', '/api/needs')).json()).toEqual({ needs: [] })
      },
    )

    it.each(['token_revoked', 'member_removed', 'project_archived'])(
      'ended by a person’s act on its token (pending_action.expired, %s; FE-52): gone',
      async (cause) => {
        const t = setUp()
        keep(t, PROJECT, [memberOf(ALICE), memberOf(BOB, 'collaborator')])
        asked(t)
        expect((await t.ask('GET', '/api/needs')).json().needs).toHaveLength(1)
        happened(
          t,
          PROJECT,
          'pending_action.expired',
          {
            pendingActionId: Q,
            tokenId: TOKEN,
            action: 'members:manage',
            cause,
            by: ALICE.id,
          },
          ago(HOUR / 2),
        )
        expect((await t.ask('GET', '/api/needs')).json()).toEqual({ needs: [] })
        expect((await t.ask('GET', '/api/needs', AS_BOB)).json()).toEqual({ needs: [] })
      },
    )

    /** As 1.8.0 sends it (FE-53): its own end, and who made the agent that asked. */
    const said = (t: T, expiresAt: string, mintedBy: string, at = ago(HOUR)) =>
      happened(
        t,
        PROJECT,
        'pending_action.created',
        {
          pendingActionId: Q,
          tokenId: TOKEN,
          action: 'members:manage',
          object: null,
          expiresAt,
          tokenExpiresAt: expiresAt,
          tokenMintedBy: mintedBy,
        },
        at,
      )

    it('FE-53 (m130): an agent made anywhere waits until the event says, sooner than the day', async () => {
      const t = setUp()
      keep(t, PROJECT, [memberOf(ALICE)])
      const ends = new Date(Date.now() + 2 * HOUR).toISOString()
      said(t, ends, ALICE.id)
      expect((await t.ask('GET', '/api/needs')).json()).toEqual({
        needs: [expect.objectContaining({ kind: 'agent-asks', expiresAt: ends })],
      })
    })

    it('m131: an expiry our page was handed never shortens it; the platform’s end, or the day for an older event', async () => {
      const t = setUp()
      keep(t, PROJECT, [memberOf(ALICE)])
      t.store.rememberPerson(ALICE)
      t.store.keepMinted({
        tokenId: TOKEN,
        projectId: PROJECT,
        personId: ALICE.id,
        purpose: 'agent',
        conversationId: null,
        name: 'Claude Code',
        // A member's word, sooner than either.
        expiresAt: new Date(Date.now() + HOUR / 2).toISOString(),
        mintedAt: ago(HOUR),
      })
      const at = ago(HOUR)
      asked(t, at)
      expect((await t.ask('GET', '/api/needs')).json()).toEqual({
        needs: [
          expect.objectContaining({
            expiresAt: new Date(Date.parse(at) + 24 * HOUR).toISOString(),
          }),
        ],
      })
    })

    it('FE-53 (widened): an agent made outside our page says whose by the event’s tokenMintedBy (m129’s words): Bob’s to Alice, his to him', async () => {
      const t = setUp()
      keep(t, PROJECT, [memberOf(ALICE), memberOf(BOB, 'collaborator')])
      said(t, new Date(Date.now() + 2 * HOUR).toISOString(), BOB.id)
      const whose = async (cookie?: string) =>
        (
          (await t.ask('GET', '/api/needs', cookie)).json() as {
            needs: { whose: unknown }[]
          }
        ).needs[0]?.whose
      expect(await whose()).toEqual({ name: 'Bob Instructor' })
      expect(await whose(AS_BOB)).toBe('yours')
    })

    it('the need is what it was: the event’s maker is not a field of it', async () => {
      const t = setUp()
      keep(t, PROJECT, [memberOf(ALICE)])
      said(t, new Date(Date.now() + 2 * HOUR).toISOString(), ALICE.id)
      const [need] = (await t.ask('GET', '/api/needs')).json().needs as object[]
      expect(Object.keys(need!).sort()).toEqual(
        [
          'action',
          'app',
          'at',
          'expiresAt',
          'kind',
          'owner',
          'pendingActionId',
          'tokenId',
          'whose',
        ].sort(),
      )
    })

    it('whose agent, to the reader (m132, Rich’s words for m129): one Bob let in on our page is his to him, and Bob’s to Alice', async () => {
      const t = setUp()
      keep(t, PROJECT, [memberOf(ALICE), memberOf(BOB, 'collaborator')])
      t.store.rememberPerson(BOB)
      t.store.keepMinted({
        tokenId: TOKEN,
        projectId: PROJECT,
        personId: BOB.id,
        purpose: 'agent',
        conversationId: null,
        name: 'Claude Code',
        expiresAt: null,
        mintedAt: ago(HOUR),
      })
      asked(t)
      const whose = async (cookie?: string) =>
        (
          (await t.ask('GET', '/api/needs', cookie)).json() as {
            needs: { whose: unknown }[]
          }
        ).needs[0]?.whose
      expect(await whose()).toEqual({ name: 'Bob Instructor' })
      expect(await whose(AS_BOB)).toBe('yours')
    })

    it('a day old, with nothing heard since: gone, without an event (Review Focus 5)', async () => {
      const t = setUp()
      keep(t, PROJECT, [memberOf(ALICE)])
      asked(t, ago(24 * HOUR + 60_000))
      expect((await t.ask('GET', '/api/needs')).json()).toEqual({ needs: [] })
    })

    it('a switched-off app: gone (a switch-off revokes every token; nothing could be said yes to)', async () => {
      const t = setUp()
      keep(t, PROJECT, [memberOf(ALICE)], { state: 'archived' })
      asked(t)
      expect((await t.ask('GET', '/api/needs')).json()).toEqual({ needs: [] })
    })

    it('another person’s app’s question is not theirs (Review Focus 5)', async () => {
      const t = setUp()
      keep(t, PROJECT, [memberOf(ALICE)])
      asked(t)
      expect((await t.ask('GET', '/api/needs', AS_BOB)).json()).toEqual({ needs: [] })
    })
  })

  it('another person’s app is not in it (Review Focus 5); ?projectId= keeps to one app, and a stranger’s is 404', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE)])
    keep(t, OTHER, [memberOf(BOB)])
    waitingOnThem(t, ALICE.id, PROJECT, 'Mine')
    waitingOnThem(t, BOB.id, OTHER, 'Bob’s')
    t.outages.set(OTHER, {
      state: 'down',
      from: ago(HOUR),
      answers: 0,
      answered: null,
      again: false,
    })
    const mine = (await t.ask('GET', '/api/needs')).json() as {
      needs: { title?: string }[]
    }
    expect(mine.needs.map((need) => need.title)).toEqual(['Mine'])
    expect(
      (await t.ask('GET', `/api/needs?projectId=${PROJECT}`)).json().needs,
    ).toHaveLength(1)
    const stranger = await t.ask('GET', `/api/needs?projectId=${OTHER}`)
    expect([stranger.statusCode, stranger.json()]).toEqual([
      404,
      { error: { code: 'NOT_FOUND' } },
    ])
    expect((await t.ask('GET', '/api/needs?projectId=nope')).statusCode).toBe(404)
  })

  it('records the visit (Decision 7), remembering the person first (S2)', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE)])
    expect(t.store.personEmail(ALICE.id)).toBeUndefined()
    const before = Date.now()
    await t.ask('GET', '/api/needs')
    expect(t.store.personEmail(ALICE.id)).toBe(ALICE.email)
    // Two hours on, the visit that call began has ended: it is when they were last here.
    const { lastHere: was } = t.store.visit(ALICE.id, ago(-2 * HOUR))
    expect(Date.parse(was!)).toBeGreaterThanOrEqual(before)
  })
})

describe('GET /api/since (design §2: Since you were last here)', () => {
  it('never here before: no lines, though things happened', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE)])
    signedOff(t, PROJECT, ago(HOUR))
    const response = await t.ask('GET', '/api/since')
    expect([response.statusCode, response.json()]).toEqual([
      200,
      { lastHere: null, lines: [] },
    ])
  })

  it('the lines since they were last here, across their apps, newest first, at most five, each naming its app', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE)])
    keep(t, OTHER, [memberOf(ALICE)])
    keep(t, '44444444-4444-4444-8444-444444444444', [memberOf(BOB)])
    const was = lastHere(t, ALICE, 10 * HOUR)
    signedOff(t, PROJECT, ago(11 * HOUR)) // before they left
    const ids = [9, 8, 7, 6, 5, 4].map((h, i) =>
      signedOff(t, i % 2 === 0 ? PROJECT : OTHER, ago(h * HOUR)),
    )
    signedOff(t, '44444444-4444-4444-8444-444444444444', ago(HOUR)) // Bob's
    const body = (await t.ask('GET', '/api/since')).json() as {
      lastHere: string
      lines: { id: string; app: { projectId: string } }[]
    }
    expect(body.lastHere).toBe(was)
    expect(body.lines.map((line) => line.id)).toEqual(ids.slice(1).reverse())
    expect(body.lines[0]).toMatchObject({
      app: refOf(OTHER),
      happening: { kind: 'signed-off', releaseId: 'r-1' },
      who: null,
      whom: null,
      administrator: null,
    })
  })

  it('a second load within the hour answers the same lastHere', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE)])
    lastHere(t, ALICE, 10 * HOUR)
    const first = (await t.ask('GET', '/api/since')).json()
    const second = (await t.ask('GET', '/api/since')).json()
    expect(second.lastHere).toBe(first.lastHere)
  })

  it('?projectId= keeps to one app; a stranger’s is 404', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE)])
    keep(t, OTHER, [memberOf(ALICE)])
    lastHere(t, ALICE, 10 * HOUR)
    const mine = signedOff(t, PROJECT, ago(HOUR))
    signedOff(t, OTHER, ago(HOUR))
    const body = (await t.ask('GET', `/api/since?projectId=${PROJECT}`)).json()
    expect(body.lines.map((line: { id: string }) => line.id)).toEqual([mine])
    expect((await t.ask('GET', `/api/since?projectId=${OTHER}`, AS_BOB)).statusCode).toBe(
      404,
    )
  })
})

describe('GET /api/apps/:projectId/history (design §2: Everything)', () => {
  const url = (projectId = PROJECT) => `/api/apps/${projectId}/history`

  it('a member: from the first event held, each gap, and every line, newest first', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE), memberOf(BOB, 'collaborator')])
    const first = signedOff(t, PROJECT, '2026-09-18T16:00:00.000Z')
    happened(
      t,
      PROJECT,
      'keeping.gap',
      { from: '2026-09-18T16:00:00.000Z', to: '2026-09-21T16:00:00.000Z' },
      '2026-09-18T16:00:00.000Z',
    )
    happened(t, PROJECT, 'build.started', {}, '2026-09-21T16:00:00.000Z')
    const second = signedOff(t, PROJECT, '2026-09-22T16:00:00.000Z')
    const response = await t.ask('GET', url(), AS_BOB)
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      from: '2026-09-18T16:00:00.000Z',
      gaps: [{ from: '2026-09-18T16:00:00.000Z', to: '2026-09-21T16:00:00.000Z' }],
      lines: [
        expect.objectContaining({ id: second }),
        expect.objectContaining({ id: first }),
      ],
    })
  })

  it('m97: someone taken off is still named in what happened, after the members are read without them', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE), memberOf(BOB, 'collaborator')])
    happened(
      t,
      PROJECT,
      'member.removed',
      { memberId: BOB.id, userId: ALICE.id },
      ago(HOUR),
    )
    t.store.putMembers(PROJECT, [memberOf(ALICE)])
    const { lines } = (await t.ask('GET', url())).json() as {
      lines: { happening: { kind: string }; who: string | null; whom: string | null }[]
    }
    expect(lines).toEqual([
      expect.objectContaining({
        happening: expect.objectContaining({ kind: 'member-removed' }),
        whom: BOB.displayName,
      }),
    ])
  })

  it('a platform administrator’s act, as the platform sent it (the adoption note’s question 10): who and why, read again after a restart', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE)])
    const actor = {
      name: 'Operator One',
      asAdministrator: true,
      reason: 'Rotating a key that leaked',
      token: null,
    }
    const when = ago(HOUR)
    const id = happened(t, PROJECT, 'app_secret.set', { name: 'API_KEY' }, when, actor)
    const { lines } = (await t.ask('GET', url())).json()
    expect(lines).toEqual([
      {
        id: `${id}:administrator`,
        at: when,
        happening: { kind: 'worked-on' },
        who: null,
        whom: null,
        administrator: { name: 'Operator One', reason: 'Rotating a key that leaked' },
      },
    ])
  })

  it('the lines read the kept app’s launch (S3): a healthy after it is a new version', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE)])
    const healthy = (instanceId: string, releaseId: string, at: string) =>
      happened(
        t,
        PROJECT,
        'instance.healthy',
        { environment: 'production', instanceId, releaseId, state: 'healthy' },
        at,
      )
    healthy('i-1', 'r-1', ago(3 * HOUR))
    const newer = healthy('i-2', 'r-2', ago(2 * HOUR))
    const { lines } = (await t.ask('GET', url())).json()
    expect(lines.map((line: { id: string }) => line.id)).toEqual([newer])
  })

  it('a switched-off app’s members still read it (kept members, no token)', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE)], { state: 'archived' })
    signedOff(t, PROJECT, ago(HOUR))
    expect((await t.ask('GET', url())).json().lines).toHaveLength(1)
  })

  it.each([
    ['someone not on it', () => [memberOf(BOB)], PROJECT],
    ['an app we keep nobody for', () => [], PROJECT],
    ['an id that is not one', () => [memberOf(ALICE)], 'not-a-project'],
  ])('%s is 404 (Review Focus 5)', async (_name, members, projectId) => {
    const t = setUp()
    keep(t, PROJECT, members())
    signedOff(t, PROJECT, ago(HOUR))
    const response = await t.ask('GET', url(projectId))
    expect([response.statusCode, response.json()]).toEqual([
      404,
      { error: { code: 'NOT_FOUND' } },
    ])
  })

  it('without a person is 401', async () => {
    const t = setUp()
    expect((await t.ask('GET', url(), null)).statusCode).toBe(401)
  })
})

describe('DELETE /api/apps/:projectId (Decision 11: a deleted draft forgotten)', () => {
  const url = (projectId = PROJECT) => `/api/apps/${projectId}`

  it('an owner: 204; whoever it stops told first (m69: before the Stop saves their round stopped), each round working on it stopped, then the keeper forgets it', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE), memberOf(BOB)])
    const working = t.store.setState(changeBy(t, BOB.id, PROJECT, 'Bob’s').id, 'building')
    const paused = t.store.setState(changeBy(t, ALICE.id, PROJECT, 'Paused').id, 'paused')
    changeBy(t, ALICE.id, PROJECT, 'In the line')
    const elsewhere = t.store.setState(
      changeBy(t, ALICE.id, OTHER, 'Elsewhere').id,
      'building',
    )
    const response = await t.ask('DELETE', url())
    expect(response.statusCode).toBe(204)
    expect(t.did[0]).toBe(`deleting ${PROJECT}`)
    expect(t.did.slice(-1)).toEqual([`forget ${PROJECT}`])
    expect(t.did.slice(1, -1).sort()).toEqual(
      [`stop ${paused.id}`, `stop ${working.id}`].sort(),
    )
    expect(t.did).not.toContain(`stop ${elsewhere.id}`)
  })

  it('from another Origin is 403 ORIGIN_REFUSED, and nothing is forgotten', async () => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE)])
    const response = await t.ask('DELETE', url(), AS_ALICE, {
      origin: 'https://reading-responses.manifest.internal',
    })
    expect([response.statusCode, response.json()]).toEqual([
      403,
      { error: { code: 'ORIGIN_REFUSED' } },
    ])
    expect(t.did).toEqual([])
  })

  it.each([
    ['a helper', AS_BOB],
    ['a stranger', AS_CAROL],
  ])('%s is 404, and nothing is forgotten (Review Focus 5)', async (_name, cookie) => {
    const t = setUp()
    keep(t, PROJECT, [memberOf(ALICE), memberOf(BOB, 'collaborator')])
    const response = await t.ask('DELETE', url(), cookie)
    expect([response.statusCode, response.json()]).toEqual([
      404,
      { error: { code: 'NOT_FOUND' } },
    ])
    expect(t.did).toEqual([])
  })

  it('an app we keep nobody for, or an id that is not one, is 404', async () => {
    const t = setUp()
    expect((await t.ask('DELETE', url())).statusCode).toBe(404)
    expect((await t.ask('DELETE', url('not-a-project'))).statusCode).toBe(404)
    expect(t.did).toEqual([])
  })
})

describe('POST /api/apps/:projectId/leave (the whole-branch review’s I1: someone who took themselves off)', () => {
  const leave = (
    t: ReturnType<typeof setUp>,
    cookie: string | null = AS_ALICE,
    projectId = PROJECT,
    headers: Record<string, string> = {},
  ) => t.ask('POST', `/api/apps/${projectId}/leave`, cookie, headers)

  it('204: the keeper told that the person asking left, and no one else', async () => {
    const t = setUp()
    const response = await leave(t)
    expect(response.statusCode).toBe(204)
    expect(t.did).toEqual([`left ${PROJECT} ${ALICE.id}`])
  })

  it('someone the keeper does not keep on it: 404, as a stranger meets every app route', async () => {
    const t = setUp()
    t.keptNobody()
    expect([
      (await leave(t, AS_BOB)).statusCode,
      (await leave(t, AS_BOB)).json(),
    ]).toEqual([404, { error: { code: 'NOT_FOUND' } }])
  })

  it('from another Origin is 403 ORIGIN_REFUSED; signed out 401; an id that is not one 404: nothing told', async () => {
    const t = setUp()
    const evil = await leave(t, AS_ALICE, PROJECT, {
      origin: 'https://reading-responses.manifest.internal',
    })
    expect([evil.statusCode, evil.json()]).toEqual([
      403,
      { error: { code: 'ORIGIN_REFUSED' } },
    ])
    expect((await leave(t, null)).statusCode).toBe(401)
    expect((await leave(t, AS_ALICE, 'not-a-project')).statusCode).toBe(404)
    expect(t.did).toEqual([])
  })
})
