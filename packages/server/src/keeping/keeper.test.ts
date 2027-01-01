import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NO_DETAIL } from '../api/round-state.js'
import { PlatformRefusal } from '../platform/refusal.js'
import type { ProjectEvent, ProjectStream, Replay } from '../platform/stream.js'
import type { Watching } from '../platform/watching.js'
import { openStore, type Store } from '../store/db.js'
import type { KeptApp, KeptMember } from '../store/keeping.js'
import type { Run } from '../store/runs.js'
import { createKeeper, type Keeper } from './keeper.js'
import { KEY_BYTES, seal, unseal } from './seal.js'
import { clockOf, dayOf } from './words.js'

/**
 * F6 TASK 3: THE KEEPER (D4): one Keeping watch token per app, handed over by a member's page and
 * kept sealed (D2); one event stream per token; every event written once to `history` (Decision
 * 1); a gap said where the replay cannot reach back (FE-7). It only reads.
 *
 * A recording fake stream the test drives by hand (events, a replay's report, a reconnect, a
 * refusal); a fake `Watching`; the real store, in memory.
 */
const P1 = '11111111-1111-4111-8111-111111111111'
const P2 = '22222222-2222-4222-8222-222222222222'
const ALICE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BOB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
/** A platform administrator who is not a member (the adoption note’s question 10). */
const OPERATOR = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
const DAY = 86_400_000
const HOUR = 3_600_000
const ORIGIN = 'http://127.0.0.1:7105'
const NOW = new Date('2026-10-01T18:00:00.000Z')
const inDays = (days: number) => new Date(NOW.getTime() + days * DAY).toISOString()

const TOKEN_A = 'mft_test_k_watch_token_a'
const TOKEN_B = 'mft_test_k_watch_token_b'
const ID_A = 'a0000000-0000-4000-8000-000000000001'
const ID_B = 'b0000000-0000-4000-8000-000000000002'

const appOf = (projectId: string, patch: Partial<KeptApp> = {}): KeptApp => ({
  projectId,
  name: 'Reading responses',
  slug: 'reading-responses',
  state: 'active',
  launchedAt: null,
  studentsUrl: 'https://reading-responses.manifest.internal',
  ...patch,
})
const member = (userId: string, role: KeptMember['role'] = 'owner'): KeptMember => ({
  userId,
  role,
  displayName: userId === ALICE ? 'Alice Instructor' : 'Bob Helper',
  email: userId === ALICE ? 'alice@example.test' : 'bob@example.test',
})
const event = (
  n: number,
  type = 'build.started',
  detail: unknown = {},
  actor: unknown = null,
): ProjectEvent => ({
  id: `e0000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  type,
  subject: 'project:x',
  detail,
  at: new Date(Date.UTC(2026, 9, 1, 9, 0) + n * 60_000).toISOString(),
  actor,
})

type Handlers = Parameters<ProjectStream['watch']>[2]
interface Opened {
  token: string
  projectId: string
  handlers: Handlers
  closed: boolean
}

function fakeStream() {
  const opened: Opened[] = []
  const stream: ProjectStream = {
    watch(token, projectId, handlers) {
      const one = { token, projectId, handlers, closed: false }
      opened.push(one)
      return { ready: Promise.resolve(), close: () => void (one.closed = true) }
    },
  }
  return {
    stream,
    opened,
    open: () => opened.filter((one) => !one.closed),
    /** Refused, as platformStream refuses: once, and the stream is over. */
    refuse: (one: Opened) => {
      one.closed = true
      one.handlers.refused()
    },
  }
}

function fakeWatching() {
  const calls: string[] = []
  /** What each token reads: the app it answers, or a refusal's status. */
  const reads = new Map<string, KeptApp | number>()
  const members = new Map<string, KeptMember[]>()
  /** Holds every read until released, to race two hands. */
  let gate: Promise<void> | undefined
  /** Members reads answered in an order of the test's own, each when it resolves (m81). */
  const answers: Promise<KeptMember[]>[] = []
  const watching: Watching = {
    async app(token, projectId) {
      calls.push(`app ${token} ${projectId}`)
      if (gate !== undefined) await gate
      const read = reads.get(token)
      if (read === undefined) throw new PlatformRefusal('NOT_FOUND', 404)
      if (typeof read === 'number') throw new PlatformRefusal('REFUSED', read)
      return read
    },
    async members(token, projectId) {
      calls.push(`members ${token} ${projectId}`)
      if (gate !== undefined) await gate
      const answer = answers.shift()
      if (answer !== undefined) return answer
      return members.get(projectId) ?? []
    },
  }
  return {
    watching,
    calls,
    reads,
    members,
    /** The next members read waits for the answer this gives. */
    answerLater() {
      let answer: (members: KeptMember[]) => void = () => undefined
      answers.push(new Promise((resolve) => (answer = resolve)))
      return (members: KeptMember[]) => answer(members)
    },
    hold() {
      let release: () => void = () => undefined
      gate = new Promise((resolve) => (release = resolve))
      return () => {
        gate = undefined
        release()
      }
    },
  }
}

const settle = () => new Promise((resolve) => setImmediate(resolve))

type Probed = { status: number | null; routed: boolean; instance?: string | null }
const UP: Probed = { status: 200, routed: true }
const DOWN: Probed = { status: 502, routed: true }
const OFF: Probed = { status: 410, routed: false }

/** The live-address watch's one look (Task 6): what each address was asked, and what it answers. */
function fakeProbe() {
  const asked: string[] = []
  let answer = UP
  let gate: Promise<void> | undefined
  return {
    probe: async (url: string) => {
      asked.push(url)
      if (gate !== undefined) await gate
      return answer
    },
    asked,
    answer: (next: Probed) => void (answer = next),
    /** The next looks stay out until released: a probe still out while events arrive. */
    hold() {
      let release: () => void = () => undefined
      gate = new Promise((resolve) => (release = resolve))
      return () => {
        gate = undefined
        release()
      }
    },
  }
}

const keepers: Keeper[] = []
const stores: Store[] = []
afterEach(() => {
  for (const keeper of keepers.splice(0)) keeper.stop()
  for (const store of stores.splice(0)) store.close()
})

function setUp(
  options: { store?: Store; key?: Buffer; probing?: boolean; lookEveryMs?: number } = {},
) {
  const store = options.store ?? openStore(':memory:')
  if (options.store === undefined) stores.push(store)
  const key = options.key ?? randomBytes(KEY_BYTES)
  const s = fakeStream()
  const w = fakeWatching()
  const p = fakeProbe()
  w.reads.set(TOKEN_A, appOf(P1))
  w.reads.set(TOKEN_B, appOf(P1))
  w.members.set(P1, [member(ALICE), member(BOB, 'collaborator')])
  let clock = NOW
  const sent: { to: string; subject: string; text: string }[] = []
  /** Conversations a page holds the stream of, and those with work in flight. */
  const pages = new Set<string>()
  const working = new Set<string>()
  const published: { id: string; frame: unknown }[] = []
  const keeper = createKeeper({
    store,
    key,
    stream: s.stream,
    watching: w.watching,
    now: () => clock,
    mailer: { send: async (message) => void sent.push(message) },
    origin: ORIGIN,
    hub: {
      watched: (id, personId) => pages.has(`${id} ${personId}`),
      busy: (id) => working.has(id),
      doing: (id) => working.has(id),
      asksLooks: () => false,
      mockups: () => null,
      publish: (id, frame) => void published.push({ id, frame }),
    },
    wait: async () => undefined,
    probe: p.probe,
    probing: options.probing ?? true,
    ...(options.lookEveryMs === undefined ? {} : { lookEveryMs: options.lookEveryMs }),
  })
  keepers.push(keeper)
  return {
    store,
    key,
    keeper,
    ...s,
    w,
    p,
    sent,
    pages,
    working,
    published,
    later: (ms: number) => (clock = new Date(clock.getTime() + ms)),
    now: () => clock,
  }
}

const handed = (token: string, tokenId: string, days = 365) => ({
  token,
  tokenId,
  expiresAt: inDays(days),
})

describe('hand: the watch token handed over (Decision 5)', () => {
  it('a token that reads another project is refused, and nothing is kept', async () => {
    const t = setUp()
    t.w.reads.set(TOKEN_A, appOf(P2))
    await expect(t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)).rejects.toBeInstanceOf(
      PlatformRefusal,
    )
    expect(t.store.watchOf(P1)).toBeUndefined()
    expect(t.store.app(P1)).toBeUndefined()
    expect(t.store.members(P1)).toEqual([])
    expect(t.opened).toEqual([])
  })

  it.each([401, 403, 404])(
    'a token the platform refuses (%i) is a PlatformRefusal with its status, and nothing is kept',
    async (status) => {
      const t = setUp()
      t.w.reads.set(TOKEN_A, status)
      const refused = await t.keeper
        .hand(P1, handed(TOKEN_A, ID_A), ALICE)
        .catch((error: unknown) => error)
      expect(refused).toBeInstanceOf(PlatformRefusal)
      expect((refused as PlatformRefusal).status).toBe(status)
      expect(t.store.watchOf(P1)).toBeUndefined()
      expect(t.opened).toEqual([])
    },
  )

  it('handed by someone its own members do not include: a stranger, and nothing is kept (the whole-branch review’s I2)', async () => {
    const t = setUp()
    t.w.members.set(P1, [member(BOB)])
    expect(await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)).toBe('stranger')
    expect(t.store.watchOf(P1)).toBeUndefined()
    expect(t.store.app(P1)).toBeUndefined()
    expect(t.store.members(P1)).toEqual([])
    expect(t.opened).toEqual([])
  })

  it('members kept from before, gone stale while we were not watching: the token’s own members are kept (I2)', async () => {
    const t = setUp()
    t.store.putMembers(P1, [member(ALICE)])
    t.w.members.set(P1, [member(BOB)])
    expect(await t.keeper.hand(P1, handed(TOKEN_A, ID_A), BOB)).toBe('kept')
    expect(t.store.members(P1)).toEqual([member(BOB)])
  })

  it('a good one is sealed, its app and members kept, and its stream opened', async () => {
    const t = setUp()
    expect(await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)).toBe('kept')
    const kept = t.store.watchOf(P1)!
    expect(kept).toMatchObject({
      projectId: P1,
      tokenId: ID_A,
      expiresAt: inDays(365),
      mintedBy: ALICE,
      mintedAt: NOW.toISOString(),
    })
    expect(kept.sealed).not.toContain(TOKEN_A)
    expect(unseal(t.key, kept.sealed)).toBe(TOKEN_A)
    expect(t.store.app(P1)).toEqual(appOf(P1))
    expect(t.store.members(P1)).toEqual([member(ALICE), member(BOB, 'collaborator')])
    expect(t.open().map((one) => [one.token, one.projectId])).toEqual([[TOKEN_A, P1]])
    expect(t.keeper.status(P1)).toEqual({
      watching: true,
      until: inDays(365),
      tokenId: ID_A,
      mintedBy: ALICE,
    })
  })

  it('a second hand while the first is good is current: nothing changes, and the second is never tried', async () => {
    const t = setUp()
    await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)
    expect(await t.keeper.hand(P1, handed(TOKEN_B, ID_B), BOB)).toBe('current')
    expect(t.store.watchOf(P1)?.tokenId).toBe(ID_A)
    expect(t.opened).toHaveLength(1)
    expect(t.w.calls.filter((call) => call.includes(TOKEN_B))).toEqual([])
  })

  it('a token kept, or found current after its own token read the project, is noted as ours by its id (the review’s I2); never one we did not check', async () => {
    const t = setUp()
    const release = t.w.hold()
    const both = Promise.all([
      t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE),
      t.keeper.hand(P1, handed(TOKEN_B, ID_B), BOB),
    ])
    await settle()
    release()
    expect((await both).sort()).toEqual(['current', 'kept'])
    expect(
      t.store
        .watchedOn(P1)
        .map((one) => one.tokenId)
        .sort(),
    ).toEqual([ID_A, ID_B].sort())
    // Handed while ours is good, it is never read: an id it names is not taken as ours (m83's kind).
    const UNCHECKED = 'c0000000-0000-4000-8000-0000000000cc'
    expect(await t.keeper.hand(P1, handed('mft_anything', UNCHECKED), ALICE)).toBe(
      'current',
    )
    expect(t.store.watchedOn(P1).map((one) => one.tokenId)).not.toContain(UNCHECKED)
    expect(JSON.stringify(t.store.watchedOn(P1))).not.toContain('mft_')
  })

  it('with 30 days left the first is still good; with 29, a new one replaces it and its stream', async () => {
    const t = setUp()
    await t.keeper.hand(P1, handed(TOKEN_A, ID_A, 30), ALICE)
    expect(await t.keeper.hand(P1, handed(TOKEN_B, ID_B), BOB)).toBe('current')
    t.later(DAY)
    expect(await t.keeper.hand(P1, handed(TOKEN_B, ID_B), BOB)).toBe('kept')
    expect(t.store.watchOf(P1)).toMatchObject({ tokenId: ID_B, mintedBy: BOB })
    expect(t.opened.map((one) => [one.token, one.closed])).toEqual([
      [TOKEN_A, true],
      [TOKEN_B, false],
    ])
  })

  it('after the first was refused, a new one replaces it', async () => {
    const t = setUp()
    await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)
    t.refuse(t.open()[0]!)
    expect(await t.keeper.hand(P1, handed(TOKEN_B, ID_B), BOB)).toBe('kept')
    expect(t.store.watchOf(P1)?.tokenId).toBe(ID_B)
    expect(t.open().map((one) => one.token)).toEqual([TOKEN_B])
  })

  it('two hands at once (Review Focus 2): one is kept, the other is current, and one stream is open', async () => {
    const t = setUp()
    const release = t.w.hold()
    const both = Promise.all([
      t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE),
      t.keeper.hand(P1, handed(TOKEN_B, ID_B), BOB),
    ])
    await settle()
    release()
    expect((await both).sort()).toEqual(['current', 'kept'])
    expect(t.open()).toHaveLength(1)
    expect(t.open()[0]!.token).toBe(unseal(t.key, t.store.watchOf(P1)!.sealed))
  })
})

describe('boot (start)', () => {
  it('every kept token opens its stream', async () => {
    const store = openStore(':memory:')
    stores.push(store)
    const key = randomBytes(KEY_BYTES)
    for (const [projectId, token, tokenId] of [
      [P1, TOKEN_A, ID_A],
      [P2, TOKEN_B, ID_B],
    ] as const)
      store.putWatch({
        projectId,
        tokenId,
        sealed: seal(key, token),
        expiresAt: inDays(300),
        mintedBy: ALICE,
        mintedAt: NOW.toISOString(),
      })
    const t = setUp({ store, key })
    t.keeper.start()
    expect(
      t
        .open()
        .map((one) => [one.projectId, one.token])
        .sort(),
    ).toEqual(
      [
        [P1, TOKEN_A],
        [P2, TOKEN_B],
      ].sort(),
    )
    expect(t.keeper.status(P1).watching).toBe(true)
    // What changed while we were stopped may be outside the replay (FE-7): each app read again.
    await settle()
    expect(t.w.calls.sort()).toEqual(
      [
        `app ${TOKEN_A} ${P1}`,
        `members ${TOKEN_A} ${P1}`,
        `app ${TOKEN_B} ${P2}`,
        `members ${TOKEN_B} ${P2}`,
      ].sort(),
    )
  })

  it('a row another key sealed (Review Focus 4) is dropped, opens nothing, and is not watching', async () => {
    const store = openStore(':memory:')
    stores.push(store)
    store.putWatch({
      projectId: P1,
      tokenId: ID_A,
      sealed: seal(randomBytes(KEY_BYTES), TOKEN_A),
      expiresAt: inDays(300),
      mintedBy: ALICE,
      mintedAt: NOW.toISOString(),
    })
    const t = setUp({ store })
    t.keeper.start()
    expect(t.opened).toEqual([])
    expect(store.watchOf(P1)).toBeUndefined()
    expect(t.keeper.status(P1)).toEqual({
      watching: false,
      until: null,
      tokenId: null,
      mintedBy: null,
    })
  })
})

describe('events: written once, as the platform sent them (Decision 1)', () => {
  async function watched() {
    const t = setUp()
    await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)
    const handlers = t.open()[0]!.handlers
    return { ...t, handlers }
  }

  it('each is one history row, at its own time; the same id again is still one', async () => {
    const t = await watched()
    t.handlers.event(event(1, 'project.launched', { releaseId: 'r-1' }))
    t.handlers.event(event(1, 'project.launched', { releaseId: 'r-1' }))
    expect(t.store.historyOf(P1)).toEqual([
      {
        id: event(1).id,
        projectId: P1,
        at: event(1).at,
        type: 'project.launched',
        detail: { releaseId: 'r-1' },
        actor: null,
      },
    ])
  })

  it('keeps who acted with each, as sent (the adoption note’s question 10): an administrator and their reason', async () => {
    const t = await watched()
    const actor = {
      name: 'Operator One',
      asAdministrator: true,
      reason: 'Rotating a key that leaked',
      token: null,
    }
    t.handlers.event(event(5, 'app_secret.set', { name: 'API_KEY' }, actor))
    expect(t.store.historyOf(P1).map((entry) => entry.actor)).toEqual([actor])
  })

  it.each(['member.added', 'member.removed'])('%s re-reads the members', async (type) => {
    const t = await watched()
    t.w.members.set(P1, [member(ALICE)])
    t.handlers.event(event(2, type, { userId: BOB }))
    await settle()
    expect(t.store.members(P1)).toEqual([member(ALICE)])
  })

  it.each([
    'project.archived',
    'project.restored',
    'project.renamed',
    'project.launched',
  ])('%s re-reads the app', async (type) => {
    const t = await watched()
    const changed = appOf(P1, {
      name: 'Weekly responses',
      state: type === 'project.archived' ? 'archived' : 'active',
      launchedAt: '2026-10-01T17:05:13.000Z',
    })
    t.w.reads.set(TOKEN_A, changed)
    t.handlers.event(event(3, type))
    await settle()
    expect(t.store.app(P1)).toEqual(changed)
  })

  it('two members reads answered out of order (minors m81): the older answer never puts back someone the newer one took off', async () => {
    const t = await watched()
    const first = t.w.answerLater()
    const second = t.w.answerLater()
    t.handlers.event(
      event(10, 'member.added', {
        memberId: BOB,
        role: 'collaborator',
        previousRole: null,
        userId: ALICE,
      }),
    )
    t.handlers.event(event(11, 'member.removed', { memberId: BOB, userId: ALICE }))
    second([member(ALICE)])
    await settle()
    first([member(ALICE), member(BOB, 'collaborator')])
    await settle()
    expect(t.store.members(P1)).toEqual([member(ALICE)])
  })

  it('a members read that lists nobody never knocks out an older one that lists someone (the review of m81; m80)', async () => {
    const t = await watched()
    const first = t.w.answerLater()
    const second = t.w.answerLater()
    t.handlers.reconnected()
    t.handlers.reconnected()
    await settle()
    second([])
    await settle()
    first([member(ALICE)])
    await settle()
    expect(t.store.members(P1)).toEqual([member(ALICE)])
  })

  it('another event re-reads nothing', async () => {
    const t = await watched()
    const before = t.w.calls.length
    t.handlers.event(event(4, 'instance.healthy'))
    await settle()
    expect(t.w.calls).toHaveLength(before)
  })

  it('project.deleted forgets the app: its stream closed, and every row', async () => {
    const t = await watched()
    t.handlers.event(event(1, 'project.launched'))
    t.handlers.event(event(5, 'project.deleted'))
    expect(t.open()).toEqual([])
    expect(t.store.watchOf(P1)).toBeUndefined()
    expect(t.store.app(P1)).toBeUndefined()
    expect(t.store.members(P1)).toEqual([])
    expect(t.store.historyOf(P1)).toEqual([])
  })

  it('a reconnect re-reads the app and its members: the replay can miss what changed them (FE-7)', async () => {
    const t = await watched()
    t.w.reads.set(TOKEN_A, appOf(P1, { name: 'Weekly responses' }))
    t.w.members.set(P1, [member(ALICE)])
    t.handlers.reconnected()
    await settle()
    expect(t.store.app(P1)?.name).toBe('Weekly responses')
    expect(t.store.members(P1)).toEqual([member(ALICE)])
  })
})

describe('refused (FE-33: 4401, a switch-off or a delete included; S1)', () => {
  it('the row is dropped, a keeping.stopped row says when, and it is not watching', async () => {
    const t = setUp()
    await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)
    t.later(60_000)
    t.refuse(t.open()[0]!)
    expect(t.store.watchOf(P1)).toBeUndefined()
    expect(t.store.historyOf(P1)).toEqual([
      {
        id: `keeping.stopped:${ID_A}`,
        projectId: P1,
        at: new Date(NOW.getTime() + 60_000).toISOString(),
        type: 'keeping.stopped',
        detail: {},
      },
    ])
    expect(t.keeper.status(P1).watching).toBe(false)
    // Its app and members stay: the history still answers its members.
    expect(t.store.app(P1)).toBeDefined()
    expect(t.store.members(P1)).toHaveLength(2)
  })

  it('a stream already replaced says nothing that touches the newer token', async () => {
    const t = setUp()
    await t.keeper.hand(P1, handed(TOKEN_A, ID_A, 10), ALICE)
    const old = t.opened[0]!
    await t.keeper.hand(P1, handed(TOKEN_B, ID_B), BOB)
    old.handlers.refused()
    old.handlers.event(event(9, 'project.launched'))
    expect(t.store.watchOf(P1)?.tokenId).toBe(ID_B)
    expect(t.store.historyOf(P1)).toEqual([])
    expect(t.keeper.status(P1).watching).toBe(true)
  })
})

describe('a gap (Decision 1, FE-7: the replay is the newest 50)', () => {
  const report = (handlers: Handlers, replay: Replay) => handlers.replayed?.(replay)
  const ids = (...ns: number[]) => ns.map((n) => event(n).id)

  /** An app whose history already holds events 1 and 2, watched again from a kept token. */
  function booted() {
    const store = openStore(':memory:')
    stores.push(store)
    const key = randomBytes(KEY_BYTES)
    for (const n of [1, 2])
      store.addHistory({
        id: event(n).id,
        projectId: P1,
        at: event(n).at,
        type: 'build.started',
        detail: {},
      })
    store.putWatch({
      projectId: P1,
      tokenId: ID_A,
      sealed: seal(key, TOKEN_A),
      expiresAt: inDays(300),
      mintedBy: ALICE,
      mintedAt: NOW.toISOString(),
    })
    const t = setUp({ store, key })
    t.keeper.start()
    return { ...t, handlers: t.open()[0]!.handlers }
  }
  const gaps = (store: Store) =>
    store.historyOf(P1).filter((entry) => entry.type === 'keeping.gap')

  it('at boot, a replay holding nothing we held: one gap, from the newest we held to the oldest replayed', () => {
    const t = booted()
    t.handlers.event(event(60))
    t.handlers.event(event(61))
    report(t.handlers, { ids: ids(60, 61), overlapped: false })
    expect(gaps(t.store)).toEqual([
      {
        id: `keeping.gap:${event(60).id}`,
        projectId: P1,
        at: event(2).at,
        type: 'keeping.gap',
        detail: { from: event(2).at, to: event(60).at },
      },
    ])
  })

  it('at boot, a replay holding one event we held: no gap', () => {
    const t = booted()
    t.handlers.event(event(2))
    t.handlers.event(event(60))
    report(t.handlers, { ids: ids(2, 60), overlapped: false })
    expect(gaps(t.store)).toEqual([])
  })

  it('on a reconnect, a replay that reached back to what this stream saw: no gap; one that did not: a gap', () => {
    const t = booted()
    t.handlers.event(event(2))
    t.handlers.event(event(3))
    report(t.handlers, { ids: ids(2, 3), overlapped: false })
    // The stream hands over only what it had not: 4, with 3 in the replay too.
    t.handlers.event(event(4))
    report(t.handlers, { ids: ids(3, 4), overlapped: true })
    t.handlers.reconnected()
    expect(gaps(t.store)).toEqual([])
    t.handlers.event(event(70))
    t.handlers.event(event(71))
    report(t.handlers, { ids: ids(70, 71), overlapped: false })
    t.handlers.reconnected()
    expect(gaps(t.store).map((gap) => gap.detail)).toEqual([
      { from: event(4).at, to: event(70).at },
    ])
  })

  it('an app with no history yet records none: it is "From …"', async () => {
    const t = setUp()
    await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)
    const handlers = t.open()[0]!.handlers
    handlers.event(event(1))
    handlers.event(event(2))
    report(handlers, { ids: ids(1, 2), overlapped: false })
    expect(gaps(t.store)).toEqual([])
  })

  it('an empty replay is no gap', () => {
    const t = booted()
    report(t.handlers, { ids: [], overlapped: false })
    expect(gaps(t.store)).toEqual([])
  })

  it('a restore’s replay (Review Focus 4): held events, then project.archived and project.restored, written once, and no gap', async () => {
    const t = setUp()
    await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)
    const first = t.open()[0]!
    for (const n of [1, 2, 3]) first.handlers.event(event(n))
    report(first.handlers, { ids: ids(1, 2, 3), overlapped: false })
    // Switched off: the stream closes 4401 before project.archived reaches it (S1, M4).
    t.refuse(first)
    // Switched back on, and a new token handed: its replay carries both.
    await t.keeper.hand(P1, handed(TOKEN_B, ID_B), ALICE)
    const second = t.open()[0]!.handlers
    for (const n of [1, 2, 3]) second.event(event(n))
    second.event(event(10, 'project.archived'))
    second.event(event(11, 'project.restored'))
    report(second, { ids: ids(1, 2, 3, 10, 11), overlapped: false })
    const history = t.store.historyOf(P1)
    expect(history.filter((entry) => entry.type === 'project.archived')).toHaveLength(1)
    expect(history.filter((entry) => entry.type === 'project.restored')).toHaveLength(1)
    expect(gaps(t.store)).toEqual([])
    expect(history.map((entry) => entry.type)).toEqual([
      'build.started',
      'build.started',
      'build.started',
      'project.archived',
      'project.restored',
      'keeping.stopped',
    ])
  })
})

describe('forget (Decision 11)', () => {
  it('its stream closed, and every row of ours for the app forgotten', async () => {
    const t = setUp()
    await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)
    t.open()[0]!.handlers.event(event(1))
    t.keeper.forget(P1)
    expect(t.open()).toEqual([])
    expect(t.store.watchOf(P1)).toBeUndefined()
    expect(t.store.app(P1)).toBeUndefined()
    expect(t.store.historyOf(P1)).toEqual([])
    expect(t.keeper.status(P1).watching).toBe(false)
  })
})

describe('the emails (Task 5: D3, once each)', () => {
  const CAROL = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  const DAN = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
  const carol: KeptMember = {
    userId: CAROL,
    role: 'owner',
    displayName: 'Carol Owner',
    email: 'carol@example.test',
  }
  const approved = (n: number) =>
    event(n, 'release.approved', { decision: 'approved', releaseId: 'r-1' })

  /** Handed, and its first replay over: what follows is news. */
  async function live(
    members: KeptMember[] = [member(ALICE), member(BOB, 'collaborator')],
  ) {
    const t = setUp()
    t.w.members.set(P1, members)
    await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)
    const handlers = t.open()[0]!.handlers
    handlers.replayed!({ ids: [], overlapped: false })
    return { ...t, handlers }
  }

  it('each new happening is emailed to the owners, through its words', async () => {
    const t = await live()
    t.handlers.event(approved(1))
    await settle()
    expect(t.sent.map(({ to, subject }) => ({ to, subject }))).toEqual([
      { to: 'alice@example.test', subject: 'Reading responses: signed off' },
    ])
    expect(t.sent[0]!.text).toContain(`${ORIGIN}/apps/reading-responses/going-live`)
  })

  it('the Manifest team’s hand-back (….returned) is emailed to the owners, to Going live (Rich, 2026-10-08 16:09)', async () => {
    const t = await live()
    t.handlers.event(event(2, 'privacy_assessment.returned'))
    t.handlers.event(event(3, 'iam_registration.returned', { environment: 'staging' }))
    await settle()
    expect(t.sent.map(({ to, subject }) => ({ to, subject }))).toEqual([
      {
        to: 'alice@example.test',
        subject:
          'Reading responses: your privacy assessment came back from the Manifest team',
      },
      {
        to: 'alice@example.test',
        subject:
          "Reading responses: your request to UBC's identity team came back from the Manifest team",
      },
    ])
    for (const one of t.sent)
      expect(one.text).toContain(`${ORIGIN}/apps/reading-responses/going-live`)
  })

  it('a happening held already (a replay) sends nothing more', async () => {
    const t = await live()
    t.handlers.event(approved(1))
    t.handlers.event(approved(1))
    await settle()
    expect(t.sent).toHaveLength(1)
  })

  it('what is no email (machinery, a line that emails nobody) sends nothing', async () => {
    const t = await live()
    t.handlers.event(event(2, 'build.succeeded'))
    t.handlers.event(event(3, 'iam_registration.submitted', { environment: 'staging' }))
    await settle()
    expect(t.sent).toEqual([])
  })

  it('the first replay of an app we never watched is its past: written, and no email', async () => {
    const t = setUp()
    await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)
    const handlers = t.open()[0]!.handlers
    handlers.event(approved(1))
    handlers.event(event(2, 'rehearsal.completed', { passed: true, releaseId: 'r-1' }))
    handlers.replayed!({ ids: [approved(1).id, event(2).id], overlapped: false })
    await settle()
    expect(t.store.historyOf(P1)).toHaveLength(2)
    expect(t.sent).toEqual([])
    handlers.event(event(3, 'rehearsal.completed', { passed: false, releaseId: 'r-1' }))
    await settle()
    expect(t.sent.map(({ subject }) => subject)).toEqual([
      "Reading responses: the dry run didn't sign anyone in",
    ])
  })

  it('after a restart, what happened while we were stopped is news; what we held is not', async () => {
    const first = await live()
    first.handlers.event(approved(1))
    await settle()
    first.keeper.stop()
    const t = setUp({ store: first.store, key: first.key })
    t.keeper.start()
    const handlers = t.open()[0]!.handlers
    handlers.event(approved(1))
    handlers.event(event(2, 'rehearsal.completed', { passed: true, releaseId: 'r-1' }))
    handlers.replayed!({ ids: [approved(1).id, event(2).id], overlapped: true })
    await settle()
    expect(first.sent).toHaveLength(1)
    expect(t.sent.map(({ subject }) => subject)).toEqual([
      'Reading responses: the dry run worked',
    ])
  })

  it('member.added is emailed once the members are read again, naming the one added', async () => {
    const t = await live([member(ALICE), member(BOB, 'collaborator'), carol])
    const dan: KeptMember = {
      userId: DAN,
      role: 'collaborator',
      displayName: 'Dan New',
      email: 'dan@example.test',
    }
    t.w.members.set(P1, [member(ALICE), member(BOB, 'collaborator'), carol, dan])
    t.handlers.event(
      event(4, 'member.added', {
        memberId: DAN,
        role: 'collaborator',
        previousRole: null,
        userId: ALICE,
      }),
    )
    await settle()
    expect(t.sent.map(({ to, subject }) => ({ to, subject }))).toEqual([
      { to: 'carol@example.test', subject: 'Reading responses: Dan New was added' },
    ])
  })

  it('two people added close together (the review of m81): each email names its person, from the read its own event began', async () => {
    const t = await live([member(ALICE), carol])
    const erin: KeptMember = {
      userId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      role: 'collaborator',
      displayName: 'Erin New',
      email: 'erin@example.test',
    }
    const dan: KeptMember = {
      ...erin,
      userId: DAN,
      displayName: 'Dan New',
      email: 'dan@example.test',
    }
    const first = t.w.answerLater()
    const second = t.w.answerLater()
    const added = (n: number, who: string) =>
      event(n, 'member.added', {
        memberId: who,
        role: 'collaborator',
        previousRole: null,
        userId: ALICE,
      })
    t.handlers.event(added(20, DAN))
    t.handlers.event(added(21, erin.userId))
    first([member(ALICE), carol, dan])
    await settle()
    second([member(ALICE), carol, dan, erin])
    await settle()
    expect(t.sent.map(({ to, subject }) => ({ to, subject }))).toEqual([
      { to: 'carol@example.test', subject: 'Reading responses: Dan New was added' },
      { to: 'carol@example.test', subject: 'Reading responses: Erin New was added' },
    ])
  })

  it('member.removed is emailed with the members as they were, naming the one removed', async () => {
    const t = await live([member(ALICE), member(BOB, 'collaborator'), carol])
    t.w.members.set(P1, [member(ALICE), carol])
    t.handlers.event(event(5, 'member.removed', { memberId: BOB, userId: ALICE }))
    await settle()
    expect(t.sent.map(({ to, subject }) => ({ to, subject }))).toEqual([
      {
        to: 'carol@example.test',
        subject: 'Reading responses: Bob Helper was taken off it',
      },
    ])
    expect(t.store.members(P1)).toEqual([member(ALICE), carol])
  })

  it('member.removed by a platform administrator who is not a member (the adoption note’s question 10, Rich: the emails too): each owner told who, and why', async () => {
    const t = await live([member(ALICE), member(BOB, 'collaborator'), carol])
    t.w.members.set(P1, [member(ALICE), carol])
    const operator = {
      name: 'Operator One',
      asAdministrator: true,
      reason: 'Bob asked to leave',
      token: null,
    }
    t.handlers.event(
      event(5, 'member.removed', { memberId: BOB, userId: OPERATOR }, operator),
    )
    await settle()
    expect(t.sent.map(({ to }) => to)).toEqual([
      'alice@example.test',
      'carol@example.test',
    ])
    expect(t.sent[0]!.text).toContain(
      'Operator One, a Manifest administrator, took Bob Helper off Reading responses, and said: ‘Bob asked to leave’.',
    )
  })

  describe('their agent’s question (F6b Task 12, Decision 14)', () => {
    const Q = 'q1000000-0000-4000-8000-000000000001'
    const T = 't1000000-0000-4000-8000-000000000001'
    const created = (n: number, id = Q) =>
      event(n, 'pending_action.created', {
        pendingActionId: id,
        tokenId: T,
        action: 'members:manage',
      })

    it('pending_action.created: each owner emailed once, its agent named as our page kept it; never a helper', async () => {
      const t = await live([member(ALICE), member(BOB, 'collaborator'), carol])
      t.store.rememberPerson({
        id: ALICE,
        displayName: 'Alice Instructor',
        email: 'alice@example.test',
      })
      t.store.keepMinted({
        tokenId: T,
        projectId: P1,
        personId: ALICE,
        purpose: 'agent',
        conversationId: null,
        name: 'Claude Code',
        expiresAt: inDays(30),
        mintedAt: NOW.toISOString(),
      })
      t.handlers.event(created(6))
      await settle()
      // m129 (Rich's words): Alice let it in on our page, so it is hers to her, and Alice's to Carol.
      expect(t.sent.map(({ to, subject }) => ({ to, subject }))).toEqual([
        {
          to: 'alice@example.test',
          subject: 'Reading responses: your agent is asking something',
        },
        {
          to: 'carol@example.test',
          subject: "Reading responses: Alice Instructor's agent is asking something",
        },
      ])
      expect(t.sent[0]!.text).toContain(
        "Your agent 'Claude Code' asked to change who's on",
      )
      expect(t.sent[1]!.text).toContain(
        "Alice Instructor's agent 'Claude Code' asked to change who's on",
      )
      expect(t.sent[0]!.text).toContain(`${ORIGIN}/apps/reading-responses/agents`)
      // Written to history as every event is (the band reads it there).
      expect(t.store.historyOf(P1).map((entry) => entry.type)).toContain(
        'pending_action.created',
      )
    })

    /** As 1.8.0 sends it (FE-53): its own end, and who made the agent that asked. */
    const said = (n: number, expiresAt: string, mintedBy: string) =>
      event(n, 'pending_action.created', {
        pendingActionId: Q,
        tokenId: T,
        action: 'members:manage',
        object: null,
        expiresAt,
        tokenExpiresAt: expiresAt,
        tokenMintedBy: mintedBy,
      })

    it('FE-53 (m130, m131): the email says when it stops waiting as the event says; an expiry our page was handed never shortens it', async () => {
      const t = await live()
      const ends = '2026-10-01T20:00:00.000Z'
      t.store.rememberPerson({
        id: ALICE,
        displayName: 'Alice Instructor',
        email: 'alice@example.test',
      })
      t.store.keepMinted({
        tokenId: T,
        projectId: P1,
        personId: ALICE,
        purpose: 'agent',
        conversationId: null,
        name: 'Claude Code',
        // A member's word, sooner than the platform's.
        expiresAt: '2026-10-01T19:00:00.000Z',
        mintedAt: NOW.toISOString(),
      })
      t.handlers.event(said(6, ends, ALICE))
      await settle()
      expect(t.sent[0]!.text).toContain(
        `It stops waiting at ${clockOf(ends)} on ${dayOf(ends)}.`,
      )
      expect(t.sent[0]!.text).not.toContain(clockOf('2026-10-01T19:00:00.000Z'))
    })

    it('FE-53 (widened): an agent made outside our page, by its maker as the event says (m129’s words): theirs to them, by name to another owner', async () => {
      const t = await live([member(ALICE), member(BOB, 'collaborator'), carol])
      t.handlers.event(said(6, '2026-10-01T20:00:00.000Z', ALICE))
      await settle()
      expect(t.sent.map(({ to, subject }) => ({ to, subject }))).toEqual([
        {
          to: 'alice@example.test',
          subject: 'Reading responses: your agent is asking something',
        },
        {
          to: 'carol@example.test',
          subject: "Reading responses: Alice Instructor's agent is asking something",
        },
      ])
      expect(t.sent[0]!.text).toMatch(/^Your agent asked to change who's on /)
      expect(t.sent[1]!.text).toMatch(
        /^Alice Instructor's agent asked to change who's on /,
      )
    })

    it('m148: an agent whose event names another maker than our row’s person is never called by our row’s name', async () => {
      const t = await live([member(ALICE), member(BOB, 'collaborator'), carol])
      t.store.rememberPerson({
        id: ALICE,
        displayName: 'Alice Instructor',
        email: 'alice@example.test',
      })
      t.store.keepMinted({
        tokenId: T,
        projectId: P1,
        personId: ALICE,
        purpose: 'agent',
        conversationId: null,
        name: 'Claude Code',
        expiresAt: '2026-11-01T19:00:00.000Z',
        mintedAt: NOW.toISOString(),
      })
      t.handlers.event(said(6, '2026-10-01T20:00:00.000Z', CAROL))
      await settle()
      expect(t.sent.length).toBeGreaterThan(0)
      for (const one of t.sent)
        expect(`${one.subject}\n${one.text}`).not.toContain('Claude Code')
      // Its maker, named by the event, alone.
      expect(t.sent.find((one) => one.to === 'alice@example.test')!.text).toMatch(
        /^Carol [^\n]*'s agent asked to /,
      )
    })

    it('m148: our row’s name still where the event names its person, or no maker at all', async () => {
      for (const maker of [ALICE, undefined]) {
        const t = await live([member(ALICE), member(BOB, 'collaborator'), carol])
        t.store.rememberPerson({
          id: ALICE,
          displayName: 'Alice Instructor',
          email: 'alice@example.test',
        })
        t.store.keepMinted({
          tokenId: T,
          projectId: P1,
          personId: ALICE,
          purpose: 'agent',
          conversationId: null,
          name: 'Claude Code',
          expiresAt: '2026-11-01T19:00:00.000Z',
          mintedAt: NOW.toISOString(),
        })
        const asking = said(6, '2026-10-01T20:00:00.000Z', maker ?? ALICE)
        if (maker === undefined)
          delete (asking.detail as Record<string, unknown>).tokenMintedBy
        t.handlers.event(asking)
        await settle()
        expect(t.sent.some((one) => one.text.includes('Claude Code'))).toBe(true)
      }
    })

    it('m145: what it would act on, as the event names it, is said in the email', async () => {
      const t = await live([member(ALICE), member(BOB, 'collaborator'), carol])
      t.handlers.event(
        event(6, 'pending_action.created', {
          pendingActionId: Q,
          tokenId: T,
          action: 'members:manage',
          object: {
            kind: 'member',
            person: { namedBy: 'cwlLogin', value: 'jdoe', member: null },
            role: 'collaborator',
          },
          expiresAt: '2026-10-01T20:00:00.000Z',
          tokenExpiresAt: '2026-10-01T20:00:00.000Z',
          tokenMintedBy: ALICE,
        }),
      )
      await settle()
      expect(t.sent[0]!.text).toMatch(
        /^Your agent asked to add someone with the CWL login jdoe to Reading responses as a helper\. It stops waiting at /,
      )
    })

    it('an agent our page did not make, its maker unsaid (a replayed older event): "An agent"', async () => {
      const t = await live()
      t.handlers.event(created(6))
      await settle()
      expect(t.sent[0]!.text).toMatch(/^An agent asked to /)
    })

    it('heard again (a replay, a reconnect) sends nothing more; another question is its own email', async () => {
      const t = await live()
      t.handlers.event(created(6))
      t.handlers.event(created(6))
      t.handlers.event(created(7, 'q2000000-0000-4000-8000-000000000002'))
      await settle()
      expect(t.sent).toHaveLength(2)
    })

    it('in the first replay of an app we never watched: its past, written and emailed to nobody', async () => {
      const t = setUp()
      await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)
      const handlers = t.open()[0]!.handlers
      handlers.event(created(6))
      handlers.replayed!({ ids: [created(6).id], overlapped: false })
      await settle()
      expect(t.store.historyOf(P1)).toHaveLength(1)
      expect(t.sent).toEqual([])
    })

    it('a reconnect’s replay holding a question and its answer (minors m108): nobody is emailed a question already answered', async () => {
      const t = await live()
      const confirmed = event(8, 'pending_action.confirmed', {
        pendingActionId: Q,
        tokenId: T,
        action: 'members:manage',
      })
      t.handlers.event(created(6), true)
      t.handlers.event(confirmed, true)
      t.handlers.replayed!({ ids: [created(6).id, confirmed.id], overlapped: false })
      await settle()
      expect(t.sent).toEqual([])
    })

    it('a replay’s question still waiting is emailed once the replay is over, not before (minors m108)', async () => {
      const t = await live([member(ALICE), member(BOB, 'collaborator'), carol])
      t.handlers.event(created(6), true)
      await settle()
      expect(t.sent).toEqual([])
      t.handlers.replayed!({ ids: [created(6).id], overlapped: false })
      await settle()
      expect(t.sent.map(({ to }) => to)).toEqual([
        'alice@example.test',
        'carol@example.test',
      ])
    })

    it('a question a replay carried, its stream replaced before the replay was over (the review of m108): emailed at the new stream’s report', async () => {
      const t = setUp()
      // With 29 days left, the next hand replaces it (the question's own day still running).
      await t.keeper.hand(P1, handed(TOKEN_A, ID_A, 29), ALICE)
      t.open()[0]!.handlers.replayed!({ ids: [], overlapped: false })
      t.open()[0]!.handlers.event(created(6), true)
      expect(await t.keeper.hand(P1, handed(TOKEN_B, ID_B), ALICE)).toBe('kept')
      const handlers = t.open()[0]!.handlers
      handlers.event(created(6), true)
      handlers.replayed!({ ids: [created(6).id], overlapped: false })
      await settle()
      expect(t.sent.map(({ to }) => to)).toEqual(['alice@example.test'])
    })

    it('its answer, and anything else of its kind, emails nobody', async () => {
      const t = await live()
      for (const [n, type] of [
        [8, 'pending_action.confirmed'],
        [9, 'pending_action.rejected'],
      ] as const)
        t.handlers.event(
          event(n, type, { pendingActionId: Q, tokenId: T, action: 'members:manage' }),
        )
      await settle()
      expect(t.sent).toEqual([])
    })
  })

  it('at boot, an email claimed and never finished is sent (Review Focus 1)', async () => {
    const t = setUp()
    t.store.claimEmail({
      key: { kind: 'over', happening: `${P1}:e1`, recipient: 'alice@example.test' },
      subject: 'Reading responses: signed off',
      text: 'words',
    })
    t.keeper.start()
    await settle()
    expect(t.sent).toEqual([
      {
        to: 'alice@example.test',
        subject: 'Reading responses: signed off',
        text: 'words',
      },
    ])
    expect(t.store.emailsUnfinished()).toEqual([])
  })
})

describe("contract 1.9.0: an exit's Incident is never \"a change didn't go live\" (FE-4's overlap, A1)", () => {
  const LAUNCHED = '2026-09-30T17:00:00.000Z'
  const PERSON = {
    name: 'Alice Instructor',
    asAdministrator: false,
    reason: null,
    token: null,
  }
  const CHANGE = "Reading responses: a change didn't go live"

  /** A launched app, handed, its first replay over: what follows is news. */
  async function launched() {
    const t = setUp()
    t.w.reads.set(TOKEN_A, appOf(P1, { launchedAt: LAUNCHED }))
    await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)
    const handlers = t.open()[0]!.handlers
    handlers.replayed!({ ids: [], overlapped: false })
    return { ...t, handlers }
  }
  const production = (instanceId: string, more: Record<string, unknown> = {}) => ({
    instanceId,
    releaseId: 'r-1',
    environment: 'production',
    environmentId: 'env-p',
    ...more,
  })
  const subjects = (t: { sent: { subject: string }[] }) =>
    t.sent.map(({ subject }) => subject)

  it('a deploy that failed (instance.failed, then its Incident on that instance): every owner told once', async () => {
    const t = await launched()
    t.handlers.event(
      event(1, 'instance.failed', production('i-new', { state: 'failed' }), PERSON),
    )
    t.handlers.event(
      event(2, 'incident.opened', production('i-new', { incidentId: 'n-1' }), PERSON),
    )
    await settle()
    expect(subjects(t)).toEqual([CHANGE])
  })

  it('a live member that stopped while it served (its Incident, then instance.exited): nobody told', async () => {
    const t = await launched()
    t.handlers.event(
      event(1, 'incident.opened', production('i-live', { incidentId: 'n-1' })),
    )
    t.handlers.event(
      event(
        2,
        'instance.exited',
        production('i-live', {
          reason: 'exited',
          exitCode: 137,
          attempt: 1,
          replacement: 'scheduled',
          nextInSeconds: 0,
        }),
      ),
    )
    await settle()
    expect(t.sent).toEqual([])
  })

  it("a replacement the platform starts with no exit heard (after a person's deploy, or its restart) that fails: nobody told, though replacing had stopped (the review's Issue 3)", async () => {
    const t = await launched()
    t.handlers.event(
      event(1, 'incident.opened', production('i-live', { incidentId: 'n-1' })),
    )
    t.handlers.event(
      event(
        2,
        'instance.exited',
        production('i-live', { replacement: 'stopped', nextInSeconds: null }),
      ),
    )
    t.handlers.event(
      event(3, 'instance.failed', production('i-silent', { state: 'failed' })),
    )
    t.handlers.event(
      event(4, 'incident.opened', production('i-silent', { incidentId: 'n-2' })),
    )
    await settle()
    expect(t.sent).toEqual([])
  })

  it('a replacement that failed while the platform replaces (it names nobody): nobody told', async () => {
    const t = await launched()
    t.handlers.event(
      event(1, 'incident.opened', production('i-live', { incidentId: 'n-1' })),
    )
    t.handlers.event(
      event(
        2,
        'instance.exited',
        production('i-live', { replacement: 'scheduled', nextInSeconds: 0 }),
      ),
    )
    t.handlers.event(
      event(3, 'instance.failed', production('i-again', { state: 'failed' })),
    )
    t.handlers.event(
      event(4, 'incident.opened', production('i-again', { incidentId: 'n-2' })),
    )
    await settle()
    expect(t.sent).toEqual([])
  })
  it('contract 1.10.0 (FE-62): an Incident that says it is a deploy’s, nobody’s replacement, is a change though it names nobody (a person’s deploy the platform finished after its restart): every owner told once', async () => {
    const t = await launched()
    t.handlers.event(
      event(
        1,
        'incident.opened',
        production('i-new', { incidentId: 'n-1', cause: 'deploy', replacing: null }),
      ),
    )
    await settle()
    expect(subjects(t)).toEqual([CHANGE])
  })

  it('contract 1.10.0 (FE-62): a replacement that failed, its events saying so, is nobody’s change though they name someone; and so is an exit’s Incident', async () => {
    const t = await launched()
    t.handlers.event(
      event(
        1,
        'instance.failed',
        production('i-again', { state: 'failed', replacing: 'i-live' }),
        PERSON,
      ),
    )
    t.handlers.event(
      event(
        2,
        'incident.opened',
        production('i-again', {
          incidentId: 'n-1',
          cause: 'deploy',
          replacing: 'i-live',
        }),
        PERSON,
      ),
    )
    t.handlers.event(
      event(
        3,
        'instance.failed',
        production('i-new', { state: 'failed', replacing: null }),
        PERSON,
      ),
    )
    t.handlers.event(
      event(
        4,
        'incident.opened',
        production('i-new', { incidentId: 'n-2', cause: 'exit', replacing: null }),
        PERSON,
      ),
    )
    await settle()
    expect(t.sent).toEqual([])
  })
})

describe('someone taken off the app: their work here ends, once (F6b Task 4, Decision 5)', () => {
  const carol: KeptMember = {
    userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    role: 'owner',
    displayName: 'Carol Owner',
    email: 'carol@example.test',
  }

  /** Handed, its first replay over, and who the keeper says was taken off. */
  async function live(
    members: KeptMember[] = [member(ALICE), member(BOB, 'collaborator')],
  ) {
    const t = setUp()
    const removed: [string, string][] = []
    t.keeper.onRemoved((projectId, personId) => removed.push([projectId, personId]))
    t.w.members.set(P1, members)
    await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)
    const handlers = t.open()[0]!.handlers
    handlers.replayed!({ ids: [], overlapped: false })
    return { ...t, handlers, removed }
  }

  it('member.removed: their work ended once, the members kept without them, and the other owners told once', async () => {
    const t = await live([member(ALICE), member(BOB, 'collaborator'), carol])
    t.w.members.set(P1, [member(ALICE), carol])
    t.handlers.event(event(5, 'member.removed', { memberId: BOB, userId: ALICE }))
    await settle()
    expect(t.removed).toEqual([[P1, BOB]])
    expect(t.store.members(P1)).toEqual([member(ALICE), carol])
    expect(t.sent.map(({ to, subject }) => ({ to, subject }))).toEqual([
      {
        to: 'carol@example.test',
        subject: 'Reading responses: Bob Helper was taken off it',
      },
    ])
  })

  it('member.removed whose members cannot be read again: the event alone ends their work', async () => {
    const t = await live()
    t.w.watching.members = async () => {
      throw new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
    }
    t.handlers.event(event(5, 'member.removed', { memberId: BOB, userId: ALICE }))
    await settle()
    expect(t.removed).toEqual([[P1, BOB]])
    expect(t.store.members(P1)).toEqual([member(ALICE)])
  })

  it('no event, and the members read again without someone we kept (FE-48: the hand-over after a 4401): their work ended, once', async () => {
    const t = await live()
    // Removing the one whose token we watch with closes our stream before the event (FE-48).
    t.refuse(t.open()[0]!)
    t.w.members.set(P1, [member(ALICE)])
    expect(await t.keeper.hand(P1, handed(TOKEN_B, ID_B), ALICE)).toBe('kept')
    await settle()
    expect(t.removed).toEqual([[P1, BOB]])
    // Read again, and again: they were ended once.
    t.open()[0]!.handlers.reconnected()
    await settle()
    expect(t.removed).toEqual([[P1, BOB]])
  })

  it('a reconnect’s re-read that no longer lists someone: their work ended', async () => {
    const t = await live()
    t.w.members.set(P1, [member(ALICE)])
    t.handlers.reconnected()
    await settle()
    expect(t.removed).toEqual([[P1, BOB]])
  })

  it('left (the whole-branch review’s I1): someone who took themselves off, by their own word: kept no more, their work ended once, nobody emailed', async () => {
    const t = await live([member(ALICE), member(BOB, 'collaborator'), carol])
    expect(t.keeper.left(P1, BOB)).toBe(true)
    await settle()
    expect(t.removed).toEqual([[P1, BOB]])
    expect(t.store.members(P1)).toEqual([member(ALICE), carol])
    expect(t.sent).toEqual([])
    // Twice is once; someone we never kept, or an app we keep nobody for: nothing.
    expect(t.keeper.left(P1, BOB)).toBe(false)
    expect(t.keeper.left(P1, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd')).toBe(false)
    expect(t.keeper.left(P2, ALICE)).toBe(false)
    expect(t.removed).toEqual([[P1, BOB]])
  })

  it('left, by someone still on it: the next members read keeps them again (only their own standing was lowered)', async () => {
    const t = await live()
    expect(t.keeper.left(P1, BOB)).toBe(true)
    t.handlers.reconnected()
    await settle()
    expect(t.store.members(P1)).toEqual([member(ALICE), member(BOB, 'collaborator')])
    expect(t.removed).toEqual([[P1, BOB]])
  })

  it('ending one person’s work throws (minors m79): the others are still ended, that one is no member meanwhile, and is ended at the next read', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const t = await live([member(ALICE), member(BOB, 'collaborator'), carol])
    let failing = true
    t.keeper.onRemoved((projectId, personId) => {
      if (failing && personId === BOB) throw new Error('database is locked')
      t.removed.push([projectId, personId])
    })
    t.w.members.set(P1, [member(ALICE)])
    t.handlers.reconnected()
    await settle()
    expect(t.removed).toEqual([[P1, carol.userId]])
    expect(error).toHaveBeenCalledTimes(1)
    // Taken off is taken off: no standing here while their ending waits (the review of m79).
    expect(t.store.members(P1)).toEqual([member(ALICE)])
    failing = false
    t.handlers.reconnected()
    await settle()
    expect(t.removed).toEqual([
      [P1, carol.userId],
      [P1, BOB],
    ])
    expect(t.store.members(P1)).toEqual([member(ALICE)])
    // Ended once: a read after it ends nobody again.
    t.handlers.reconnected()
    await settle()
    expect(t.removed).toHaveLength(2)
    error.mockRestore()
  })

  it('a re-read that lists nobody (minors m80): ignored, every app has an owner; nobody ended, the members kept', async () => {
    const t = await live()
    t.w.members.set(P1, [])
    t.handlers.reconnected()
    await settle()
    expect(t.removed).toEqual([])
    expect(t.store.members(P1)).toEqual([member(ALICE), member(BOB, 'collaborator')])
  })

  it('a re-read that still lists everyone: nothing ended', async () => {
    const t = await live()
    t.handlers.reconnected()
    t.handlers.event(event(6, 'member.added', { memberId: BOB, role: 'owner' }))
    await settle()
    expect(t.removed).toEqual([])
  })

  it('member.removed in the first replay of an app we never watched is its past: nothing ended by it', async () => {
    const t = setUp()
    const removed: [string, string][] = []
    t.keeper.onRemoved((projectId, personId) => removed.push([projectId, personId]))
    await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)
    t.open()[0]!.handlers.event(
      event(1, 'member.removed', { memberId: BOB, userId: ALICE }),
    )
    await settle()
    // Taken off once, and on it again now (the members still list them).
    expect(removed).toEqual([])
  })
})

describe('readMembers: a stranger\'s change, read with its own token (minors m82, Rich\'s "Re-read on a stranger")', () => {
  const CHANGES = 'mft_test_k_a_changes_token'
  const carol = {
    ...member('cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
    displayName: 'Carol',
  }

  it('while we do not watch the app: read with the token it is given, and kept', async () => {
    const t = setUp()
    t.store.putApp(appOf(P1))
    t.store.putMembers(P1, [member(ALICE)])
    t.w.members.set(P1, [member(ALICE), member(BOB, 'collaborator')])
    await t.keeper.readMembers(P1, CHANGES)
    expect(t.w.calls).toEqual([`members ${CHANGES} ${P1}`])
    expect(t.store.members(P1)).toEqual([member(ALICE), member(BOB, 'collaborator')])
  })

  it('kept as our own read is: someone no longer listed is taken off, once (F6b Decision 5)', async () => {
    const t = setUp()
    const removed: [string, string][] = []
    t.keeper.onRemoved((projectId, personId) => removed.push([projectId, personId]))
    await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)
    t.open()[0]!.handlers.replayed!({ ids: [], overlapped: false })
    t.w.members.set(P1, [member(ALICE), carol])
    await t.keeper.readMembers(P1, CHANGES)
    expect(t.store.members(P1)).toEqual([member(ALICE), carol])
    expect(removed).toEqual([[P1, BOB]])
  })

  it('a watch opened while it read (the review): the watch’s own read stands, never this older one', async () => {
    const t = setUp()
    const answer = t.w.answerLater()
    const reading = t.keeper.readMembers(P1, CHANGES)
    await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)
    await settle()
    expect(t.store.members(P1)).toEqual([member(ALICE), member(BOB, 'collaborator')])
    answer([member(ALICE), member(BOB, 'collaborator'), carol])
    await reading
    expect(t.store.members(P1)).toEqual([member(ALICE), member(BOB, 'collaborator')])
  })

  it('a read that lists nobody is not believed (m80); one that fails rejects; the members stay as they were', async () => {
    const t = setUp()
    t.store.putApp(appOf(P1))
    t.store.putMembers(P1, [member(ALICE)])
    t.w.members.set(P1, [])
    await t.keeper.readMembers(P1, CHANGES)
    expect(t.store.members(P1)).toEqual([member(ALICE)])
    const refused = new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
    t.w.watching.members = async () => {
      throw refused
    }
    await expect(t.keeper.readMembers(P1, CHANGES)).rejects.toBe(refused)
    expect(t.store.members(P1)).toEqual([member(ALICE)])
  })
})

describe('your work is waiting (Decision 14)', () => {
  const runOf = (conversationId: string, status: Run['status']): Run => ({
    id: `run-${conversationId}-1`,
    conversationId,
    round: 1,
    step: 'pages',
    moves: 0,
    tries: {},
    status,
    sessionIds: [],
    model: null,
    last: null,
    sameRefusal: null,
    builder: 'ours',
    place: null,
    detail: null,
  })

  /**
   * Their conversation on the kept app (Alice's unless said), in this state, its run in this
   * status; a first build unless it is a change they asked for.
   */
  async function waiting(
    state: 'built' | 'building',
    status: Run['status'],
    options: {
      kept?: boolean
      person?: string
      change?: boolean
      /** F6b Task 14: what its round stopped for. */
      needs?: NonNullable<Run['detail']>['needs']
    } = {},
  ) {
    const t = setUp()
    for (const id of [ALICE, BOB])
      t.store.rememberPerson({
        id,
        displayName: member(id).displayName,
        email: member(id).email,
      })
    if (options.kept !== false) await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)
    const made = t.store.createConversation(options.person ?? ALICE, 'Add a word count.')
    const conversation = t.store.setState(made.id, state, { projectId: P1 })
    if (options.change === true)
      t.store.addMessage(conversation.id, 'person', {
        kind: 'asked',
        change: 1,
        words: 'Add a word count.',
        fix: null,
      })
    t.store.saveRun({
      ...runOf(conversation.id, status),
      ...(options.needs === undefined
        ? {}
        : { detail: { ...NO_DETAIL, needs: options.needs } }),
    })
    // The first replay over: what is heard after it is news (the app's past otherwise).
    t.open()[0]?.handlers.replayed!({ ids: [], overlapped: false })
    return { ...t, conversation }
  }

  /** m76: a *we need you* waits a minute, so what stopped the work is heard first. */
  const HOLD = 60_000
  const aMinute = async () => {
    await vi.advanceTimersByTimeAsync(HOLD)
    await settle()
  }
  const told = (t: { sent: { to: string; subject: string }[] }) =>
    t.sent.map(({ to, subject }) => ({ to, subject }))

  it('built, with no page holding it: we have finished, to the person, once per run', async () => {
    const t = await waiting('built', 'done')
    t.keeper.workEnded(t.conversation)
    t.keeper.workEnded(t.conversation)
    await settle()
    expect(t.sent.map(({ to, subject }) => ({ to, subject }))).toEqual([
      { to: 'alice@example.test', subject: "Reading responses: we've finished" },
    ])
    expect(t.sent[0]!.text).toContain(
      `${ORIGIN}/apps/reading-responses/conversations/${t.conversation.id}`,
    )
  })

  describe('a we need you, held a minute (m69, m76: Rich, "A different email")', () => {
    // Only the hold's timer is faked: the keeper's own waits and `settle` stay real.
    beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }))
    afterEach(() => void vi.useRealTimers())

    it('waiting on them: we need you, a minute later, once', async () => {
      const t = await waiting('building', 'needs-you')
      t.keeper.workEnded(t.conversation)
      t.keeper.workEnded(t.conversation)
      await settle()
      expect(t.sent).toEqual([])
      await aMinute()
      expect(told(t)).toEqual([
        { to: 'alice@example.test', subject: 'Reading responses: we need you' },
      ])
    })

    it.each([
      [
        false,
        'Reading responses: your change stopped',
        'Your change to Reading responses',
      ],
      [true, 'Reading responses: building it stopped', 'Building Reading responses'],
    ])(
      'switched off while it worked (a first build: %s): it stopped because the app was switched off, never we need you',
      async (first, subject, opening) => {
        const t = await waiting('building', 'needs-you', { change: !first })
        t.keeper.workEnded(t.conversation)
        t.w.reads.set(TOKEN_A, appOf(P1, { state: 'archived' }))
        t.open()[0]!.handlers.event(event(5, 'project.archived'))
        await aMinute()
        expect(told(t)).toEqual([{ to: 'alice@example.test', subject }])
        expect(t.sent[0]!.text).toContain(
          `${opening} stopped because the app was switched off.`,
        )
        expect(t.sent[0]!.text).toContain(
          `${ORIGIN}/apps/reading-responses/conversations/${t.conversation.id}`,
        )
      },
    )

    it('the switch-off heard before the work ended, our token refused a read after it (as the platform does): the same, from the event alone', async () => {
      const t = await waiting('building', 'needs-you', { change: true })
      t.w.reads.set(TOKEN_A, 401)
      t.open()[0]!.handlers.event(event(5, 'project.archived'))
      await settle()
      t.keeper.workEnded(t.conversation)
      await aMinute()
      expect(told(t)).toEqual([
        { to: 'alice@example.test', subject: 'Reading responses: your change stopped' },
      ])
    })

    it('switched off, then on again before the work ended: we need you, as before', async () => {
      const t = await waiting('building', 'needs-you', { change: true })
      t.open()[0]!.handlers.event(event(5, 'project.archived'))
      t.open()[0]!.handlers.event(event(6, 'project.restored'))
      await settle()
      t.keeper.workEnded(t.conversation)
      await aMinute()
      expect(t.sent.map(({ subject }) => subject)).toEqual([
        'Reading responses: we need you',
      ])
    })

    it('switched off once, its switch back on never heard, then read afresh as on: we need you, never a stale switch-off (the review)', async () => {
      const t = await waiting('building', 'needs-you', { change: true })
      t.w.reads.set(TOKEN_A, appOf(P1, { state: 'archived' }))
      t.open()[0]!.handlers.event(event(5, 'project.archived'))
      await settle()
      // Its watch refused at the switch-off; the restore falls outside the next replay (FE-7).
      t.refuse(t.open()[0]!)
      t.later(10 * 60_000)
      t.w.reads.set(TOKEN_B, appOf(P1))
      expect(await t.keeper.hand(P1, handed(TOKEN_B, ID_B), ALICE)).toBe('kept')
      t.keeper.workEnded(t.conversation)
      await aMinute()
      expect(t.sent.map(({ subject }) => subject)).toEqual([
        'Reading responses: we need you',
      ])
    })

    it('deleted after the work ended: it stopped because the app was deleted, with no link', async () => {
      const t = await waiting('building', 'needs-you', { change: true })
      t.keeper.workEnded(t.conversation)
      t.keeper.forget(P1)
      await aMinute()
      expect(told(t)).toEqual([
        { to: 'alice@example.test', subject: 'Reading responses: your change stopped' },
      ])
      expect(t.sent[0]!.text).toContain(
        'Your change to Reading responses stopped because the app was deleted.',
      )
      expect(t.sent[0]!.text).not.toMatch(/https?:\/\//)
    })

    it('deleted while it works: told at once, before its rows are forgotten, and once', async () => {
      const t = await waiting('building', 'working')
      t.working.add(t.conversation.id)
      t.keeper.forget(P1)
      await settle()
      expect(told(t)).toEqual([
        { to: 'alice@example.test', subject: 'Reading responses: building it stopped' },
      ])
      expect(t.sent[0]!.text).toContain(
        'Building Reading responses stopped because the app was deleted.',
      )
      // Its round ends after, on rows already gone: nothing more.
      t.keeper.workEnded(t.conversation)
      await aMinute()
      expect(t.sent).toHaveLength(1)
    })

    it('deleted through our own route, which stops its rounds first: told the same, once (the review)', async () => {
      const t = await waiting('building', 'working', { person: BOB, change: true })
      t.working.add(t.conversation.id)
      t.keeper.deleting(P1)
      // The route's Stop: the run saved stopped at once, its work still in flight.
      t.store.saveRun({ ...runOf(t.conversation.id, 'stopped') })
      t.keeper.forget(P1)
      await aMinute()
      expect(told(t)).toEqual([
        { to: 'bob@example.test', subject: 'Reading responses: your change stopped' },
      ])
    })

    it('held, carried on, then deleted within the minute: one email, never two (the review)', async () => {
      const t = await waiting('building', 'needs-you')
      t.keeper.workEnded(t.conversation)
      t.store.saveRun(runOf(t.conversation.id, 'working'))
      t.working.add(t.conversation.id)
      t.keeper.forget(P1)
      await aMinute()
      expect(told(t)).toEqual([
        { to: 'alice@example.test', subject: 'Reading responses: building it stopped' },
      ])
    })

    it('held, carried on and built, then switched off within the minute: nothing more (the review)', async () => {
      const t = await waiting('building', 'needs-you')
      t.keeper.workEnded(t.conversation)
      t.store.saveRun(runOf(t.conversation.id, 'done'))
      t.w.reads.set(TOKEN_A, appOf(P1, { state: 'archived' }))
      t.open()[0]!.handlers.event(event(5, 'project.archived'))
      await aMinute()
      expect(t.sent).toEqual([])
    })

    it('someone who left by their own word, the platform’s event heard before our own leave: nothing (the review)', async () => {
      const t = await waiting('building', 'stopped', { person: BOB })
      t.store.saveRun({
        ...runOf(t.conversation.id, 'stopped'),
        detail: { ...NO_DETAIL, stopped: { by: BOB, why: 'removed' } },
      })
      t.w.members.set(P1, [member(ALICE)])
      t.open()[0]!.handlers.event(
        event(5, 'member.removed', { memberId: BOB, userId: BOB }),
      )
      await settle()
      expect(t.keeper.left(P1, BOB)).toBe(false)
      t.keeper.workEnded(t.conversation)
      await aMinute()
      // The owners are told someone left (as ever); they are told nothing of their own.
      expect(t.sent.filter(({ to }) => to === 'bob@example.test')).toEqual([])
      expect(told(t)).toEqual([
        {
          to: 'alice@example.test',
          subject: 'Reading responses: Bob Helper was taken off it',
        },
      ])
    })

    it('the platform’s event naming nobody, heard before our own leave: our leave alone says it was theirs (the review)', async () => {
      const t = await waiting('building', 'stopped', { person: BOB })
      t.store.saveRun({
        ...runOf(t.conversation.id, 'stopped'),
        detail: { ...NO_DETAIL, stopped: { by: BOB, why: 'removed' } },
      })
      t.w.members.set(P1, [member(ALICE)])
      t.open()[0]!.handlers.event(event(5, 'member.removed', { memberId: BOB }))
      await settle()
      expect(t.keeper.left(P1, BOB)).toBe(false)
      t.keeper.workEnded(t.conversation)
      await aMinute()
      expect(t.sent.filter(({ to }) => to === 'bob@example.test')).toEqual([])
    })

    it('their own leave never reached us (the page swallows its failure): the event alone says they left (the review)', async () => {
      const t = await waiting('building', 'stopped', { person: BOB })
      t.store.saveRun({
        ...runOf(t.conversation.id, 'stopped'),
        detail: { ...NO_DETAIL, stopped: { by: BOB, why: 'removed' } },
      })
      t.w.members.set(P1, [member(ALICE)])
      t.open()[0]!.handlers.event(
        event(5, 'member.removed', { memberId: BOB, userId: BOB }),
      )
      await settle()
      t.keeper.workEnded(t.conversation)
      await aMinute()
      expect(t.sent.filter(({ to }) => to === 'bob@example.test')).toEqual([])
    })

    it('work that ends after the keeper stopped holds nothing, and no timer outlives it (the review)', async () => {
      const t = await waiting('building', 'needs-you')
      t.keeper.stop()
      t.keeper.workEnded(t.conversation)
      expect(vi.getTimerCount()).toBe(0)
      await aMinute()
      expect(t.sent).toEqual([])
    })

    it('deleted while nothing works on it: nobody told', async () => {
      const t = await waiting('building', 'needs-you')
      t.keeper.forget(P1)
      await aMinute()
      expect(t.sent).toEqual([])
    })

    it('taken off while it worked, the removal heard within the minute: it stopped because they were taken off, with no link', async () => {
      const t = await waiting('building', 'needs-you', { person: BOB, change: true })
      t.keeper.workEnded(t.conversation)
      t.w.members.set(P1, [member(ALICE)])
      t.open()[0]!.handlers.event(
        event(5, 'member.removed', { memberId: BOB, userId: ALICE }),
      )
      await aMinute()
      expect(told(t)).toEqual([
        { to: 'bob@example.test', subject: 'Reading responses: your change stopped' },
      ])
      expect(t.sent[0]!.text).toContain(
        'Your change to Reading responses stopped because you were taken off the app. Its owners can add you again.',
      )
      expect(t.sent[0]!.text).not.toMatch(/https?:\/\//)
    })

    it('taken off, the removal heard first (F6b Decision 5 ended it): the same, replacing F6b Review Focus 1’s nothing', async () => {
      const t = await waiting('building', 'stopped', { person: BOB })
      t.store.saveRun({
        ...runOf(t.conversation.id, 'stopped'),
        detail: { ...NO_DETAIL, stopped: { by: BOB, why: 'removed' } },
      })
      t.w.members.set(P1, [member(ALICE)])
      t.open()[0]!.handlers.event(
        event(5, 'member.removed', { memberId: BOB, userId: ALICE }),
      )
      await settle()
      t.keeper.workEnded(t.conversation)
      await aMinute()
      expect(told(t)).toEqual([
        { to: 'bob@example.test', subject: 'Reading responses: building it stopped' },
      ])
    })

    it('someone who left by their own word: nothing (Decision 13: nobody is told what they did)', async () => {
      const t = await waiting('building', 'stopped', { person: BOB })
      t.store.saveRun({
        ...runOf(t.conversation.id, 'stopped'),
        detail: { ...NO_DETAIL, stopped: { by: BOB, why: 'removed' } },
      })
      expect(t.keeper.left(P1, BOB)).toBe(true)
      t.keeper.workEnded(t.conversation)
      await aMinute()
      expect(t.sent).toEqual([])
    })

    it('our watch stopped in that minute and nothing else heard (FE-48: we cannot tell why): nothing', async () => {
      const t = await waiting('building', 'needs-you')
      t.keeper.workEnded(t.conversation)
      t.refuse(t.open()[0]!)
      await aMinute()
      expect(t.sent).toEqual([])
    })

    it('back on its page within the minute: nothing (they are watching)', async () => {
      const t = await waiting('building', 'needs-you')
      t.keeper.workEnded(t.conversation)
      t.pages.add(`${t.conversation.id} ${ALICE}`)
      await aMinute()
      expect(t.sent).toEqual([])
    })

    it('carried on within the minute: nothing (it no longer needs them)', async () => {
      const t = await waiting('building', 'needs-you')
      t.keeper.workEnded(t.conversation)
      t.store.saveRun(runOf(t.conversation.id, 'working'))
      t.working.add(t.conversation.id)
      await aMinute()
      expect(t.sent).toEqual([])
    })

    it('a colleague’s page holding its stream: its own person is still told, and only they (F6b D3, the review’s I1)', async () => {
      const t = await waiting('building', 'needs-you')
      t.pages.add(`${t.conversation.id} ${BOB}`)
      t.keeper.workEnded(t.conversation)
      await aMinute()
      expect(told(t)).toEqual([
        { to: 'alice@example.test', subject: 'Reading responses: we need you' },
      ])
    })

    it('the keeper stopped within the minute: decided then, never lost (F6 Review Focus 1)', async () => {
      const t = await waiting('building', 'needs-you')
      t.keeper.workEnded(t.conversation)
      t.keeper.stop()
      await settle()
      expect(t.sent.map(({ subject }) => subject)).toEqual([
        'Reading responses: we need you',
      ])
    })
  })

  it('a page holding its stream: nothing (they are watching)', async () => {
    const t = await waiting('built', 'done')
    t.pages.add(`${t.conversation.id} ${ALICE}`)
    t.keeper.workEnded(t.conversation)
    await settle()
    expect(t.sent).toEqual([])
  })

  it('still working, or an app we do not keep: nothing', async () => {
    const working = await waiting('building', 'working')
    working.keeper.workEnded(working.conversation)
    const unkept = await waiting('built', 'done', { kept: false })
    unkept.keeper.workEnded(unkept.conversation)
    await settle()
    expect([...working.sent, ...unkept.sent]).toEqual([])
  })

  /** The scan's timers, and the clock it reads (m67: its first is a minute after a start). */
  const scanTimers = () =>
    vi.useFakeTimers({
      now: NOW,
      toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'],
    })

  it('once an hour: waiting on its person, untouched for a day, is still waiting for you, once', async () => {
    scanTimers()
    try {
      const t = await waiting('building', 'needs-you')
      t.keeper.start()
      for (let hour = 1; hour <= 23; hour++) {
        t.later(HOUR)
        vi.advanceTimersByTime(HOUR)
      }
      await settle()
      expect(t.sent).toEqual([])
      for (let hour = 24; hour <= 27; hour++) {
        t.later(HOUR)
        vi.advanceTimersByTime(HOUR)
      }
      await settle()
      expect(t.sent.map(({ to, subject }) => ({ to, subject }))).toEqual([
        { to: 'alice@example.test', subject: 'Reading responses: still waiting for you' },
      ])
    } finally {
      vi.useRealTimers()
    }
  })

  it('minors m67 (Rich, "A minute after start"): a start scans a minute after, then hourly; a wait already a day old is told then, never an hour later', async () => {
    scanTimers()
    try {
      const t = await waiting('building', 'needs-you')
      // Down for more than a day: the wait is a day old when we start again.
      t.later(25 * HOUR)
      t.keeper.start()
      vi.advanceTimersByTime(59_000)
      await settle()
      expect(t.sent).toEqual([])
      vi.advanceTimersByTime(1_000)
      await settle()
      expect(t.sent.map(({ subject }) => subject)).toEqual([
        'Reading responses: still waiting for you',
      ])
      // Hourly after it, and the wait said once.
      t.later(HOUR)
      vi.advanceTimersByTime(HOUR)
      await settle()
      expect(t.sent).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('minors m67: stopped within that minute, it never scans', async () => {
    scanTimers()
    try {
      const t = await waiting('building', 'needs-you')
      t.later(25 * HOUR)
      t.keeper.start()
      t.keeper.stop()
      vi.advanceTimersByTime(2 * HOUR)
      await settle()
      expect(t.sent).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  describe('F6b Task 14: a round stopped for a new detail, its change asked for (D14.3, D14.5)', () => {
    const DETAIL = { kind: 'detail' as const, details: ['sn'] }
    let h = 0
    /** Production's registration, as the keeper kept its events: before any the stream sends. */
    const kept = (t: { store: Store }, type: string, detail: unknown) =>
      t.store.addHistory({
        id: `k-${++h}`,
        projectId: P1,
        at: '2026-10-01T08:00:00.000Z',
        type,
        detail,
      })
    const withTeam = (t: { store: Store }) =>
      kept(t, 'iam_registration.sent', { environment: 'production', sentFrom: 'active' })
    const withUbc = (t: { store: Store }) =>
      kept(t, 'iam_registration.submitted', {
        environment: 'production',
        changeRequest: true,
      })
    const recorded = (n: number, environment = 'production', state = 'active') =>
      event(n, 'iam_registration.recorded', {
        state,
        environment,
        entityId: 'sp',
        externalTicketRef: 'IAM-1',
        attributeCount: 5,
      })

    describe('the minute’s we need you', () => {
      beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }))
      afterEach(() => void vi.useRealTimers())

      it('with the Manifest team, or with UBC’s identity team: no we need you', async () => {
        for (const asked of [withTeam, withUbc]) {
          const t = await waiting('building', 'needs-you', { needs: DETAIL })
          asked(t)
          t.keeper.workEnded(t.conversation)
          await aMinute()
          expect(t.sent).toEqual([])
        }
      })

      it('m190: a refusal that is Manifest’s or an administrator’s waits on them: no we need you', async () => {
        for (const needs of [
          { kind: 'refused', code: 'BUILD_MODEL_NONE' },
          { kind: 'refused', code: 'SIGN_IN_REFUSED' },
          { kind: 'refused', code: 'MODEL_NOT_AVAILABLE' },
          { kind: 'unreachable', what: 'platform' },
          { kind: 'line', place: 2 },
          { kind: 'rooms' },
        ] as const) {
          const t = await waiting('building', 'needs-you', { needs })
          t.keeper.workEnded(t.conversation)
          await aMinute()
          expect(t.sent).toEqual([])
        }
      })

      it('nothing asked for yet: we need you, as before', async () => {
        const t = await waiting('building', 'needs-you', { needs: DETAIL })
        t.keeper.workEnded(t.conversation)
        await aMinute()
        expect(told(t)).toEqual([
          { to: 'alice@example.test', subject: 'Reading responses: we need you' },
        ])
      })
    })

    it('m191: production’s registration moving tells each waiting conversation on the app its line afresh, its holder’s clause with it', async () => {
      const t = await waiting('building', 'needs-you', { needs: DETAIL })
      const queued = t.store.setState(
        t.store.createConversation(BOB, 'Bigger titles.').id,
        'waiting',
        { projectId: P1 },
      )
      t.published.length = 0
      t.open()[0]!.handlers.event(
        event(7, 'iam_registration.sent', {
          environment: 'production',
          sentFrom: 'active',
        }),
      )
      await settle()
      const frames = t.published.filter((one) => one.id === queued.id)
      expect(frames).toHaveLength(1)
      expect(frames[0]!.frame).toMatchObject({
        kind: 'state',
        line: { holder: { id: t.conversation.id, waitingOn: 'team' } },
      })
      // Nothing else moves a line: another event tells nobody.
      t.published.length = 0
      t.open()[0]!.handlers.event(event(8, 'repository.committed', { commitSha: 'c1' }))
      await settle()
      expect(t.published).toEqual([])
    })

    it('a day with UBC’s identity team is not still waiting for you', async () => {
      scanTimers()
      try {
        const t = await waiting('building', 'needs-you', { needs: DETAIL })
        withUbc(t)
        t.later(25 * HOUR)
        t.keeper.start()
        vi.advanceTimersByTime(2 * HOUR)
        await settle()
        expect(t.sent).toEqual([])
      } finally {
        vi.useRealTimers()
      }
    })

    it('UBC’s answer recorded: its person told once, linked to their work; the other owner as F6 tells them', async () => {
      const t = await waiting('building', 'needs-you', { needs: DETAIL, person: BOB })
      withUbc(t)
      const handlers = t.open()[0]!.handlers
      handlers.event(recorded(7))
      handlers.event(recorded(7))
      await settle()
      expect(told(t)).toEqual([
        {
          to: 'bob@example.test',
          subject: "Reading responses: UBC's identity team answered",
        },
        {
          to: 'alice@example.test',
          subject: "Reading responses: UBC's identity team answered",
        },
      ])
      const bobs = t.sent[0]!.text
      expect(bobs).toContain(
        `UBC's identity team answered about the new detail "${t.conversation.title}" needs for Reading responses. The conversation says whether we can carry on:`,
      )
      expect(bobs).toContain(
        `${ORIGIN}/apps/reading-responses/conversations/${t.conversation.id}`,
      )
      expect(bobs).toContain(
        "You're getting this because you asked us to work on Reading responses.",
      )
      expect(t.sent[1]!.text).toContain(
        "UBC's identity team registered Reading responses.",
      )
    })

    it('an owner whose work waits is told the once, of their work, never F6’s email too', async () => {
      const t = await waiting('building', 'needs-you', { needs: DETAIL })
      withTeam(t)
      t.open()[0]!.handlers.event(recorded(8))
      await settle()
      expect(told(t)).toEqual([
        {
          to: 'alice@example.test',
          subject: "Reading responses: UBC's identity team answered",
        },
      ])
      expect(t.sent[0]!.text).toContain(`/conversations/${t.conversation.id}`)
    })

    it('the review’s I4: UBC’s answer begins a new wait on its person, never “still waiting for you” since the day it stopped', async () => {
      scanTimers()
      try {
        const t = await waiting('building', 'needs-you', { needs: DETAIL })
        withUbc(t)
        t.later(25 * HOUR)
        vi.advanceTimersByTime(25 * HOUR)
        t.keeper.start()
        t.open()[0]!.handlers.event(recorded(12))
        for (let hour = 1; hour <= 3; hour++) {
          t.later(HOUR)
          vi.advanceTimersByTime(HOUR)
        }
        await settle()
        expect(told(t)).toEqual([
          {
            to: 'alice@example.test',
            subject: "Reading responses: UBC's identity team answered",
          },
        ])
      } finally {
        vi.useRealTimers()
      }
    })

    it('the review’s m1: nothing asked of UBC for it (no change waited): F6’s email alone', async () => {
      const t = await waiting('building', 'needs-you', { needs: DETAIL, person: BOB })
      t.open()[0]!.handlers.event(recorded(13))
      await settle()
      expect(t.sent.map(({ to }) => to)).toEqual(['alice@example.test'])
      expect(t.sent[0]!.text).not.toContain('/conversations/')
    })

    it('m174: after the launch, the other owner reads UBC’s answer to the change, linked to the Overview', async () => {
      const t = await waiting('building', 'needs-you', { needs: DETAIL, person: BOB })
      t.store.putApp(appOf(P1, { launchedAt: '2026-09-30T17:00:00.000Z' }))
      withUbc(t)
      t.open()[0]!.handlers.event(recorded(14))
      await settle()
      expect(t.sent.map(({ to }) => to)).toEqual([
        'bob@example.test',
        'alice@example.test',
      ])
      expect(t.sent[1]!.text).toContain(
        "UBC's identity team answered the request to change what Reading responses asks about the people who sign in. What happened is on its page:",
      )
      expect(t.sent[1]!.text).toContain(`${ORIGIN}/apps/reading-responses\n`)
    })

    it('m174: a renewal after the launch (not a change) is F6’s email, as before', async () => {
      const t = await waiting('building', 'needs-you', { needs: { kind: 'moves' } })
      t.store.putApp(appOf(P1, { launchedAt: '2026-09-30T17:00:00.000Z' }))
      kept(t, 'iam_registration.submitted', {
        environment: 'production',
        changeRequest: false,
      })
      t.open()[0]!.handlers.event(recorded(15))
      await settle()
      expect(t.sent[0]!.text).toContain(
        "UBC's identity team registered Reading responses.",
      )
    })

    const handedBack = (n: number) =>
      event(n, 'iam_registration.returned', { environment: 'production', to: 'active' })

    it('m176: a change handed back is told to the person whose work waits on it, linked to their work; the owners as before', async () => {
      const t = await waiting('building', 'needs-you', { needs: DETAIL, person: BOB })
      withTeam(t)
      const handlers = t.open()[0]!.handlers
      handlers.event(handedBack(16))
      handlers.event(handedBack(16))
      await settle()
      expect(told(t)).toEqual([
        {
          to: 'bob@example.test',
          subject:
            "Reading responses: your request to UBC's identity team came back from the Manifest team",
        },
        {
          to: 'alice@example.test',
          subject:
            "Reading responses: your request to UBC's identity team came back from the Manifest team",
        },
      ])
      const bobs = t.sent[0]!.text
      expect(bobs).toContain(
        `The Manifest team handed back the request about the new detail "${t.conversation.title}" needs for Reading responses, unsent. They'll be in touch about why. You can ask again from the conversation:`,
      )
      expect(bobs).toContain(
        `${ORIGIN}/apps/reading-responses/conversations/${t.conversation.id}`,
      )
      expect(bobs).toContain(
        "You're getting this because you asked us to work on Reading responses.",
      )
      expect(t.sent[1]!.text).not.toContain('/conversations/')
    })

    describe('m177 (FE-60, contract 1.9.0): a change for another detail', () => {
      const filedFor = (t: { store: Store }, requested: string[]) =>
        kept(t, 'iam_registration.submitted', {
          environment: 'production',
          changeRequest: true,
          requestedAttributes: requested,
        })
      const sentFor = (t: { store: Store }, requested: string[]) =>
        kept(t, 'iam_registration.sent', {
          environment: 'production',
          sentFrom: 'active',
          requestedAttributes: requested,
        })
      const FREE_SUBJECT = 'Reading responses: you can ask for the new detail now'

      it('UBC answered a change for another detail: its person is told they can ask now, never that UBC answered about theirs', async () => {
        const t = await waiting('building', 'needs-you', { needs: DETAIL, person: BOB })
        filedFor(t, ['eduPersonAffiliation'])
        t.open()[0]!.handlers.event(recorded(30))
        await settle()
        const bobs = t.sent.filter((one) => one.to === 'bob@example.test')
        expect(bobs.map((one) => one.subject)).toEqual([FREE_SUBJECT])
        expect(bobs[0]!.text).toContain(
          `UBC's identity team answered another request for Reading responses, not the one for the new detail "${t.conversation.title}" needs. You can ask for it now, from the conversation:`,
        )
        expect(bobs[0]!.text).toContain(
          `${ORIGIN}/apps/reading-responses/conversations/${t.conversation.id}`,
        )
        expect(bobs[0]!.text).not.toContain('answered about')
      })

      it('UBC answered the change for its own detail: D14.5, as before', async () => {
        const t = await waiting('building', 'needs-you', { needs: DETAIL, person: BOB })
        filedFor(t, ['sn', 'eduPersonAffiliation'])
        t.open()[0]!.handlers.event(recorded(31))
        await settle()
        const bobs = t.sent.filter((one) => one.to === 'bob@example.test')
        expect(bobs.map((one) => one.subject)).toEqual([
          "Reading responses: UBC's identity team answered",
        ])
      })

      it('the Manifest team handed back a change for another detail: its person is told they can ask now, never that theirs came back', async () => {
        const t = await waiting('building', 'needs-you', { needs: DETAIL, person: BOB })
        sentFor(t, ['eduPersonAffiliation'])
        t.open()[0]!.handlers.event(handedBack(32))
        await settle()
        const bobs = t.sent.filter((one) => one.to === 'bob@example.test')
        expect(bobs.map((one) => one.subject)).toEqual([FREE_SUBJECT])
        expect(bobs[0]!.text).toContain(
          `The Manifest team handed back another request for Reading responses, not the one for the new detail "${t.conversation.title}" needs. You can ask for it now, from the conversation:`,
        )
      })
    })

    it('m176: an owner whose work waits is told the once, of their work', async () => {
      const t = await waiting('building', 'needs-you', { needs: DETAIL })
      withTeam(t)
      t.open()[0]!.handlers.event(handedBack(17))
      await settle()
      expect(t.sent.map(({ to }) => to)).toEqual(['alice@example.test'])
      expect(t.sent[0]!.text).toContain(`/conversations/${t.conversation.id}`)
    })

    it('staging’s answer, UBC’s questions, or no work waiting on a detail: F6’s email alone', async () => {
      for (const [one, needs] of [
        [recorded(9, 'staging'), DETAIL],
        [recorded(10, 'production', 'change_requested'), DETAIL],
        [recorded(11), { kind: 'moves' as const }],
      ] as const) {
        const t = await waiting('building', 'needs-you', { needs, person: BOB })
        withUbc(t)
        t.open()[0]!.handlers.event(one)
        await settle()
        expect(t.sent.map(({ to }) => to)).toEqual(['alice@example.test'])
        expect(t.sent[0]!.text).not.toContain('/conversations/')
      }
    })
  })
})

describe('the live-address watch (Task 6: Decision 8, design §4)', () => {
  const LAUNCHED = '2026-09-30T17:00:00.000Z'
  const URL_A = 'https://reading-responses.manifest.internal'
  const MINUTE = 60_000

  // Only the minute's timer is faked: the keeper's own waits and `settle` stay real.
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }))
  afterEach(() => void vi.useRealTimers())

  /** A launched, switched-on app, its token kept and its first replay over. */
  async function watchedLive(
    options: Parameters<typeof setUp>[0] = {},
    patch: Partial<KeptApp> = {},
  ) {
    const t = setUp(options)
    t.w.reads.set(TOKEN_A, appOf(P1, { launchedAt: LAUNCHED, ...patch }))
    t.keeper.start()
    await t.keeper.hand(P1, handed(TOKEN_A, ID_A), ALICE)
    t.open()[0]!.handlers.replayed!({ ids: [], overlapped: false })
    return t
  }

  /** n minutes pass, one probe each; what each probe was asked at, oldest first. */
  async function minutes(t: ReturnType<typeof setUp>, n: number) {
    const ats: string[] = []
    for (let i = 0; i < n; i++) {
      t.later(MINUTE)
      ats.push(t.now().toISOString())
      await vi.advanceTimersByTimeAsync(MINUTE)
      await settle()
    }
    return ats
  }

  const ours = (t: ReturnType<typeof setUp>) =>
    t.store
      .historyOf(P1)
      .filter((entry) => entry.type.startsWith('keeping.'))
      .map(({ type, detail }) => ({ type, detail }))
  const subjects = (t: ReturnType<typeof setUp>) => t.sent.map(({ subject }) => subject)
  const CANT_REACH = "Reading responses: your students can't reach it"
  const ANSWERING_AGAIN = 'Reading responses is answering again'

  it('once a minute, one look at a launched, switched-on, kept app’s students’ address', async () => {
    const t = await watchedLive()
    await minutes(t, 3)
    expect(t.p.asked).toEqual([URL_A, URL_A, URL_A])
  })

  it.each<[string, Partial<KeptApp>]>([
    ['never launched', { launchedAt: null }],
    ['switched off', { state: 'archived' }],
    ['with no students’ address', { studentsUrl: null }],
  ])('an app %s is not looked at', async (_name, patch) => {
    const t = await watchedLive({}, patch)
    await minutes(t, 2)
    expect(t.p.asked).toEqual([])
  })

  it('the look is every 60 s by default', async () => {
    const t = await watchedLive()
    await vi.advanceTimersByTimeAsync(MINUTE - 1)
    expect(t.p.asked).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(t.p.asked).toEqual([URL_A])
  })

  it('a look interval its caller gives is honoured (a dependency of the keeper, never a setting)', async () => {
    const t = await watchedLive({ lookEveryMs: 5_000 })
    await vi.advanceTimersByTimeAsync(4_999)
    expect(t.p.asked).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(t.p.asked).toEqual([URL_A])
    await vi.advanceTimersByTimeAsync(10_000)
    expect(t.p.asked).toEqual([URL_A, URL_A, URL_A])
  })

  it('an app we keep with no token (refused) is not looked at', async () => {
    const t = await watchedLive()
    t.refuse(t.open()[0]!)
    await minutes(t, 2)
    expect(t.p.asked).toEqual([])
  })

  it('mock mode (probing false): nothing is looked at (Decision 12)', async () => {
    const t = await watchedLive({ probing: false })
    await minutes(t, 3)
    expect(t.p.asked).toEqual([])
  })

  it('one miss is nothing; the second: a keeping.unreachable row from the first, and every owner told once', async () => {
    const t = await watchedLive()
    t.p.answer(DOWN)
    const [first] = await minutes(t, 1)
    expect(ours(t)).toEqual([])
    expect(t.sent).toEqual([])
    await minutes(t, 3)
    expect(ours(t)).toEqual([{ type: 'keeping.unreachable', detail: { from: first } }])
    expect(t.sent.map(({ to, subject }) => ({ to, subject }))).toEqual([
      { to: 'alice@example.test', subject: CANT_REACH },
    ])
    expect(t.keeper.outage(P1)).toMatchObject({ state: 'down', from: first })
  })

  it('three answers in a row after: a keeping.answering row from the fall to the first answer, and every owner told', async () => {
    const t = await watchedLive()
    t.p.answer(DOWN)
    const [from] = await minutes(t, 2)
    t.p.answer(UP)
    const [to] = await minutes(t, 3)
    expect(ours(t)).toEqual([
      { type: 'keeping.unreachable', detail: { from } },
      { type: 'keeping.answering', detail: { from, to } },
    ])
    expect(subjects(t)).toEqual([CANT_REACH, ANSWERING_AGAIN])
    expect(t.keeper.outage(P1)).toEqual({
      state: 'answering',
      recovered: { from, to },
    })
  })

  it('m68: the watch’s state from the history its caller has just read, never a second read', () => {
    const t = setUp()
    const read = vi.spyOn(t.store, 'historyOf')
    const from = '2026-10-01T08:00:00.000Z'
    expect(
      t.keeper.outage(P1, [
        {
          id: `keeping.unreachable:${P1}:${from}`,
          projectId: P1,
          at: from,
          type: 'keeping.unreachable',
          detail: { from },
        },
      ]),
    ).toMatchObject({ state: 'down', from })
    expect(read).not.toHaveBeenCalled()
    // None handed: read as before.
    expect(t.keeper.outage(P1)).toEqual({ state: 'answering', recovered: null })
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('m203: a fall’s row, and a recovery’s, is dated by the look that wrote it, so Since you were last here never misses one; what each says is unchanged', async () => {
    const t = await watchedLive()
    t.p.answer(DOWN)
    const [from, found] = await minutes(t, 2)
    t.p.answer(UP)
    const [to, , declared] = await minutes(t, 3)
    expect(
      t.store
        .historyOf(P1)
        .filter((entry) => entry.type.startsWith('keeping.'))
        .map(({ type, at, detail }) => ({ type, at, detail })),
    ).toEqual([
      { type: 'keeping.unreachable', at: found, detail: { from } },
      { type: 'keeping.answering', at: declared, detail: { from, to } },
    ])
  })

  it('a restart in the middle of an outage starts down (Review Focus 1): no second email, and its recovery is from the first fall', async () => {
    const first = await watchedLive()
    first.p.answer(DOWN)
    const [from] = await minutes(first, 2)
    expect(subjects(first)).toEqual([CANT_REACH])
    first.keeper.stop()

    const t = setUp({ store: first.store, key: first.key })
    t.w.reads.set(TOKEN_A, appOf(P1, { launchedAt: LAUNCHED }))
    t.later(5 * MINUTE)
    t.keeper.start()
    expect(t.keeper.outage(P1)).toMatchObject({ state: 'down', from })
    t.p.answer(DOWN)
    await minutes(t, 3)
    expect(t.sent).toEqual([])
    t.p.answer(UP)
    const [to] = await minutes(t, 3)
    expect(subjects(t)).toEqual([ANSWERING_AGAIN])
    expect(ours(t).at(-1)).toEqual({ type: 'keeping.answering', detail: { from, to } })
  })

  it('a flapping app, down, up, down, up within 20 minutes, sends two emails in all (Review Focus 3)', async () => {
    const t = await watchedLive()
    for (const [answer, n] of [
      [DOWN, 2],
      [UP, 3],
      [DOWN, 2],
      [UP, 3],
    ] as const) {
      t.p.answer(answer)
      await minutes(t, n)
    }
    expect(subjects(t)).toEqual([CANT_REACH, ANSWERING_AGAIN])
    // The history still says each fall: the second told to nobody.
    expect(
      ours(t).map(({ type, detail }) => [type, (detail as { again?: boolean }).again]),
    ).toEqual([
      ['keeping.unreachable', undefined],
      ['keeping.answering', undefined],
      ['keeping.unreachable', true],
      ['keeping.answering', true],
    ])
  })

  it('switched off (410) is never down: no row, no email', async () => {
    const t = await watchedLive()
    t.p.answer(OFF)
    await minutes(t, 5)
    expect(ours(t)).toEqual([])
    expect(t.sent).toEqual([])
    expect(t.keeper.outage(P1)).toEqual({ state: 'off' })
  })

  describe("contract 1.9.0: while the platform replaces a live member that stopped (FE-4's overlap)", () => {
    /** Heard now, by the keeper's own clock. */
    const now = (t: ReturnType<typeof setUp>, one: ProjectEvent): ProjectEvent => ({
      ...one,
      at: t.now().toISOString(),
    })
    const production = (more: Record<string, unknown>) => ({
      instanceId: 'i-live',
      releaseId: 'r-1',
      environmentId: 'env-p',
      environment: 'production',
      ...more,
    })
    const exited = (t: ReturnType<typeof setUp>) =>
      now(
        t,
        event(
          1,
          'instance.exited',
          production({
            reason: 'exited',
            exitCode: 1,
            attempt: 1,
            replacement: 'scheduled',
            nextInSeconds: 0,
          }),
        ),
      )
    const handlers = (t: ReturnType<typeof setUp>) => t.open()[0]!.handlers

    it('a fall while it replaces is written and told to nobody; told once, with the offer, at the first look that still misses after replacing stops', async () => {
      const t = await watchedLive()
      handlers(t).event(exited(t))
      t.p.answer(DOWN)
      const [from] = await minutes(t, 3)
      expect(ours(t)).toEqual([{ type: 'keeping.unreachable', detail: { from } }])
      expect(t.sent).toEqual([])
      // The stop, said on the member that stopped (exit_stopped): nothing more is started.
      handlers(t).event(
        now(t, event(2, 'incident.opened', production({ incidentId: 'n-2' }))),
      )
      await settle()
      expect(t.sent).toEqual([])
      await minutes(t, 1)
      expect(subjects(t)).toEqual([CANT_REACH])
      // The platform stopped replacing it (manifest 3a94028): the stop, and the agent, never "usually fixes it".
      expect(t.sent[0]!.text).toContain(
        'It kept stopping, so we stopped starting it again: something in it needs changing first.',
      )
      expect(t.sent[0]!.text).not.toContain('Starting it again usually fixes it')
      await minutes(t, 3)
      expect(subjects(t)).toEqual([CANT_REACH])
    })

    it('a fall the replacement brings back is told to nobody, nor its recovery; the history keeps both', async () => {
      const t = await watchedLive()
      handlers(t).event(exited(t))
      t.p.answer(DOWN)
      const [from] = await minutes(t, 2)
      handlers(t).event(
        now(
          t,
          event(
            2,
            'instance.healthy',
            production({ instanceId: 'i-new', state: 'healthy' }),
          ),
        ),
      )
      t.p.answer(UP)
      const [to] = await minutes(t, 3)
      // Told to nobody, so no recovery for the next fall either (the review's Issue 2).
      expect(ours(t)).toEqual([
        { type: 'keeping.unreachable', detail: { from } },
        { type: 'keeping.answering', detail: { from, to, untold: true } },
      ])
      expect(t.sent).toEqual([])
    })

    it("a fall the replacement brought back is no recovery for the next: a later fall, replacing stopped, is told once with the offer (the review's Issue 2)", async () => {
      const t = await watchedLive()
      handlers(t).event(exited(t))
      t.p.answer(DOWN)
      await minutes(t, 2)
      handlers(t).event(
        now(
          t,
          event(
            2,
            'instance.healthy',
            production({ instanceId: 'i-new', state: 'healthy' }),
          ),
        ),
      )
      t.p.answer(UP)
      await minutes(t, 3)
      expect(t.sent).toEqual([])
      await minutes(t, 5)
      // It stops again, and the platform stops replacing it (three this hour): its Incident, then its exit.
      handlers(t).event(
        now(
          t,
          event(
            4,
            'incident.opened',
            production({ instanceId: 'i-new', incidentId: 'n-4' }),
          ),
        ),
      )
      handlers(t).event(
        now(
          t,
          event(
            3,
            'instance.exited',
            production({
              instanceId: 'i-new',
              reason: 'exited',
              exitCode: 1,
              attempt: 4,
              replacement: 'stopped',
              nextInSeconds: null,
            }),
          ),
        ),
      )
      t.p.answer(DOWN)
      await minutes(t, 2)
      expect(subjects(t)).toEqual([CANT_REACH])
      // The platform stopped replacing it (manifest 3a94028): the stop, and the agent, never "usually fixes it".
      expect(t.sent[0]!.text).toContain(
        'It kept stopping, so we stopped starting it again: something in it needs changing first.',
      )
      expect(t.sent[0]!.text).not.toContain('Starting it again usually fixes it')
    })

    it("a look still out when the replacement serves: its miss is held, never told (the review's Issue 6)", async () => {
      const t = await watchedLive()
      handlers(t).event(exited(t))
      t.p.answer(DOWN)
      await minutes(t, 1)
      const release = t.p.hold()
      t.later(MINUTE)
      await vi.advanceTimersByTimeAsync(MINUTE)
      handlers(t).event(
        now(
          t,
          event(
            2,
            'instance.healthy',
            production({ instanceId: 'i-new', state: 'healthy' }),
          ),
        ),
      )
      release()
      await settle()
      expect(ours(t).map(({ type }) => type)).toEqual(['keeping.unreachable'])
      expect(t.sent).toEqual([])
      t.p.answer(UP)
      await minutes(t, 3)
      expect(t.sent).toEqual([])
    })

    it('ten minutes with no word from the platform: told at the first look that still misses after them', async () => {
      const t = await watchedLive()
      handlers(t).event(exited(t))
      t.p.answer(DOWN)
      await minutes(t, 10)
      expect(t.sent).toEqual([])
      await minutes(t, 1)
      expect(subjects(t)).toEqual([CANT_REACH])
      // No stop was said: the offer, as ever.
      expect(t.sent[0]!.text).toContain('Starting it again usually fixes it')
    })

    it('a fall told before the platform heard the exit is not told again, and its recovery is told', async () => {
      const t = await watchedLive()
      t.p.answer(DOWN)
      await minutes(t, 2)
      expect(subjects(t)).toEqual([CANT_REACH])
      handlers(t).event(exited(t))
      await minutes(t, 2)
      t.p.answer(UP)
      await minutes(t, 3)
      expect(subjects(t)).toEqual([CANT_REACH, ANSWERING_AGAIN])
    })
  })

  describe('W7 (Rich, manifest 8e04181): replacing stopped while the rest still serves — the owners told once, one copy short', () => {
    const ONE_SHORT = 'Reading responses: running one copy short'
    /** Heard now, by the keeper's own clock. */
    const now = (t: ReturnType<typeof setUp>, one: ProjectEvent): ProjectEvent => ({
      ...one,
      at: t.now().toISOString(),
    })
    const production = (more: Record<string, unknown>) => ({
      instanceId: 'i-live',
      releaseId: 'r-1',
      environmentId: 'env-p',
      environment: 'production',
      ...more,
    })
    const handlers = (t: ReturnType<typeof setUp>) => t.open()[0]!.handlers
    const exit = (replacement: 'scheduled' | 'stopped', instanceId = 'i-live') =>
      production({
        instanceId,
        reason: 'exited',
        exitCode: 1,
        attempt: replacement === 'stopped' ? 4 : 1,
        replacement,
        nextInSeconds: replacement === 'stopped' ? null : 0,
      })
    /**
     * The platform's order at an exit with replacing stopped: its Incident (`exit_stopped`), then
     * `instance.exited`. Answers when it was heard.
     */
    function stops(
      t: ReturnType<typeof setUp>,
      n: number,
      instanceId = 'i-live',
      incidentId = `n-${n}`,
    ): string {
      const at = t.now().toISOString()
      handlers(t).event(
        now(t, event(n, 'incident.opened', production({ instanceId, incidentId }))),
      )
      handlers(t).event(
        now(t, event(n + 1, 'instance.exited', exit('stopped', instanceId))),
      )
      return at
    }
    /** Our decisions, each dated by the look that made it (the review's Minor 3). */
    const shorts = (t: ReturnType<typeof setUp>) =>
      t.store
        .historyOf(P1)
        .filter(({ type }) => type === 'keeping.short')
        .map(({ at, detail }) => ({ at, detail }))

    it('a class app, its member stopped at its exit, the rest answering: every owner told once at the next look, never a helper, and the history says it', async () => {
      const t = await watchedLive()
      const from = stops(t, 1)
      await settle()
      expect(t.sent).toEqual([])
      const [look] = await minutes(t, 1)
      expect(t.sent.map(({ to, subject }) => ({ to, subject }))).toEqual([
        { to: 'alice@example.test', subject: ONE_SHORT },
      ])
      expect(t.sent[0]!.text).toContain(
        `Your students can still reach Reading responses, but since ${clockOf(from)} on ${dayOf(from)} it has been running one copy short: one of its copies kept stopping, so we stopped starting it again.`,
      )
      expect(t.sent[0]!.text).not.toContain('Start it again')
      expect(shorts(t)).toEqual([{ at: look, detail: { from } }])
      // Not an outage: our watch still answers, so no band need of W4's.
      expect(t.keeper.outage(P1)).toMatchObject({ state: 'answering' })
      await minutes(t, 5)
      expect(subjects(t)).toEqual([ONE_SHORT])
      expect(shorts(t)).toHaveLength(1)
    })

    it('m202: an answer from the member heard stopping is not the rest serving: nothing decided until another member answers', async () => {
      const t = await watchedLive()
      stops(t, 1)
      await settle()
      t.p.answer({ status: 200, routed: true, instance: 'i-live' })
      await minutes(t, 2)
      expect(t.sent).toEqual([])
      expect(shorts(t)).toEqual([])
      t.p.answer({ status: 200, routed: true, instance: 'i-other' })
      const [look] = await minutes(t, 1)
      expect(subjects(t)).toEqual([ONE_SHORT])
      expect(shorts(t)).toEqual([{ at: look, detail: { from: expect.any(String) } }])
    })

    it('the stop said later, on the member that exited, while the rest served: told once, short since its exit (the review’s Minor 1)', async () => {
      const t = await watchedLive()
      const from = t.now().toISOString()
      handlers(t).event(
        now(t, event(1, 'incident.opened', production({ incidentId: 'n-1' }))),
      )
      handlers(t).event(now(t, event(2, 'instance.exited', exit('scheduled'))))
      await minutes(t, 6)
      expect(t.sent).toEqual([])
      handlers(t).event(
        now(t, event(3, 'incident.opened', production({ incidentId: 'n-3' }))),
      )
      const [look] = await minutes(t, 2)
      expect(subjects(t)).toEqual([ONE_SHORT])
      expect(t.sent[0]!.text).toContain(`since ${clockOf(from)} on ${dayOf(from)}`)
      expect(shorts(t)).toEqual([{ at: look, detail: { from } }])
    })

    it('a solo app: the stop leaves nothing answering — W4’s outage email alone, never one copy short, even once it answers again', async () => {
      const t = await watchedLive()
      const from = stops(t, 1)
      t.p.answer(DOWN)
      const [, deciding] = await minutes(t, 3)
      expect(subjects(t)).toEqual([CANT_REACH])
      expect(t.sent[0]!.text).toContain(
        'It kept stopping, so we stopped starting it again',
      )
      expect(shorts(t)).toEqual([{ at: deciding, detail: { from, untold: true } }])
      t.p.answer(UP)
      await minutes(t, 5)
      expect(subjects(t)).toEqual([CANT_REACH, ANSWERING_AGAIN])
      expect(shorts(t)).toHaveLength(1)
    })

    it('down already as the stop came: never one copy short', async () => {
      const t = await watchedLive()
      handlers(t).event(now(t, event(1, 'instance.exited', exit('scheduled'))))
      t.p.answer(DOWN)
      await minutes(t, 3)
      const from = stops(t, 2, 'i-new')
      const [deciding] = await minutes(t, 2)
      expect(subjects(t)).toEqual([CANT_REACH])
      expect(shorts(t)).toEqual([{ at: deciding, detail: { from, untold: true } }])
    })

    it('our watch still marked down but answering again as the stop came (a restart’s, or a recovery under way): its answers settle nothing, and the recovery tells it (the review’s I1)', async () => {
      const t = await watchedLive()
      t.p.answer(DOWN)
      await minutes(t, 2)
      t.p.answer(UP)
      await minutes(t, 1)
      stops(t, 1, 'i-new')
      await minutes(t, 1)
      expect(shorts(t)).toEqual([])
      await minutes(t, 1)
      expect(subjects(t)).toEqual([CANT_REACH, ANSWERING_AGAIN, ONE_SHORT])
      expect(shorts(t)).toHaveLength(1)
    })

    it('switched off (410) at the look: settles nothing', async () => {
      const t = await watchedLive()
      stops(t, 1)
      t.p.answer(OFF)
      await minutes(t, 2)
      expect(shorts(t)).toEqual([])
      expect(t.sent).toEqual([])
    })

    it('ended while the look was out (a person’s deploy healthy): not that stop now, so nothing (the review)', async () => {
      const t = await watchedLive()
      stops(t, 1)
      const release = t.p.hold()
      t.later(MINUTE)
      await vi.advanceTimersByTimeAsync(MINUTE)
      handlers(t).event(
        now(
          t,
          event(
            3,
            'instance.healthy',
            production({ instanceId: 'i-new', state: 'healthy' }),
            { userId: ALICE },
          ),
        ),
      )
      release()
      await settle()
      await minutes(t, 2)
      expect(shorts(t)).toEqual([])
      expect(t.sent).toEqual([])
    })

    it('one miss, then an answer: one miss settles nothing, and the answer tells it', async () => {
      const t = await watchedLive()
      stops(t, 1)
      t.p.answer(DOWN)
      await minutes(t, 1)
      expect(shorts(t)).toEqual([])
      t.p.answer(UP)
      await minutes(t, 1)
      expect(subjects(t)).toEqual([ONE_SHORT])
    })

    it('a look begun before the stop was heard decides nothing; the next one does', async () => {
      const t = await watchedLive()
      const release = t.p.hold()
      t.later(MINUTE)
      await vi.advanceTimersByTimeAsync(MINUTE)
      stops(t, 1)
      release()
      await settle()
      expect(shorts(t)).toEqual([])
      expect(t.sent).toEqual([])
      await minutes(t, 1)
      expect(subjects(t)).toEqual([ONE_SHORT])
    })

    it('a second member stopping inside the same stop tells nothing more', async () => {
      const t = await watchedLive()
      stops(t, 1)
      await minutes(t, 1)
      stops(t, 3, 'i-second')
      await minutes(t, 3)
      expect(subjects(t)).toEqual([ONE_SHORT])
      expect(shorts(t)).toHaveLength(1)
    })

    it('a person’s deploy ends the stop: a later stop is a new one, told once again', async () => {
      const t = await watchedLive()
      stops(t, 1)
      await minutes(t, 1)
      handlers(t).event(
        now(
          t,
          event(
            3,
            'instance.healthy',
            production({ instanceId: 'i-new', state: 'healthy' }),
            { userId: ALICE },
          ),
        ),
      )
      await minutes(t, 30)
      stops(t, 4, 'i-new')
      await minutes(t, 1)
      expect(subjects(t)).toEqual([ONE_SHORT, ONE_SHORT])
      expect(shorts(t)).toHaveLength(2)
    })

    it('a restart: decided from history, never twice — told before it, nothing; heard before it, told after', async () => {
      const told = await watchedLive()
      stops(told, 1)
      await minutes(told, 1)
      expect(subjects(told)).toEqual([ONE_SHORT])
      told.keeper.stop()
      const again = setUp({ store: told.store, key: told.key })
      again.w.reads.set(TOKEN_A, appOf(P1, { launchedAt: LAUNCHED }))
      again.later(5 * MINUTE)
      again.keeper.start()
      await minutes(again, 3)
      expect(again.sent).toEqual([])
      expect(shorts(again)).toHaveLength(1)

      const heard = await watchedLive()
      stops(heard, 1)
      heard.keeper.stop()
      const after = setUp({ store: heard.store, key: heard.key })
      after.w.reads.set(TOKEN_A, appOf(P1, { launchedAt: LAUNCHED }))
      after.later(5 * MINUTE)
      after.keeper.start()
      await minutes(after, 1)
      expect(subjects(after)).toEqual([ONE_SHORT])
    })

    it('mock mode (probing false): nothing is looked at, so nothing is told', async () => {
      const t = await watchedLive({ probing: false })
      stops(t, 1)
      await minutes(t, 3)
      expect(t.sent).toEqual([])
      expect(shorts(t)).toEqual([])
    })
  })

  it('outage: answering for an app never looked at, and read from history in mock mode', async () => {
    const t = await watchedLive({ probing: false })
    expect(t.keeper.outage(P1)).toEqual({ state: 'answering', recovered: null })
    t.store.addHistory({
      id: `keeping.unreachable:${P1}:x`,
      projectId: P1,
      at: '2026-10-01T17:00:00.000Z',
      type: 'keeping.unreachable',
      detail: { from: '2026-10-01T17:00:00.000Z' },
    })
    expect(t.keeper.outage(P1)).toMatchObject({
      state: 'down',
      from: '2026-10-01T17:00:00.000Z',
    })
  })
})
