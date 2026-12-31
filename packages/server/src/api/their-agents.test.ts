import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { OURS_FOR_EVERYBODY } from '../builders/choice.js'
import { buildServer } from '../app.js'
import type { Config } from '../config.js'
import { openStore } from '../store/db.js'
import type { HistoryEntry } from '../store/keeping.js'
import { dumpAll, scratchDir } from '../store/testing.js'
import type { TheirAgent } from './progress.js'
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
 * F7 TASK 1 (design §7): THEIR AGENTS' WORK, for the app's kept members alone (F6b's sharing rule,
 * Review Focus 3): each token in the app's history that is not one our server keeps (D7.2, Review
 * Focus 2), its acts typed, never an event's own words, a commit's id or a secret's name.
 */
const ORIGIN = 'https://app.manifest.internal'
const PROJECT = '22222222-2222-4222-8222-222222222222'
const THEIRS = '0f000000-0000-4000-8000-0000000000d1'
const LET_IN = '0f000000-0000-4000-8000-0000000000d2'
const CONVERSATION_ID = '0f000000-0000-4000-8000-0000000000e1'
const EXPIRED_ID = '0f000000-0000-4000-8000-0000000000e2'
const PRIVACY_ID = '0f000000-0000-4000-8000-0000000000e3'
const WATCH_ID = '0f000000-0000-4000-8000-0000000000e4'
const LAPSED_ID = '0f000000-0000-4000-8000-0000000000e5'
const SECRETS = {
  commitSha: 'c0ffee00c0ffee00c0ffee00c0ffee00c0ffee00',
  message: 'bump express in package.json',
  humanMessage: 'Sam’s agent set OPENAI_API_KEY on staging',
  secretName: 'OPENAI_API_KEY',
}

let platform: Awaited<ReturnType<typeof fakeControlPlane>>
beforeAll(async () => {
  platform = await fakeControlPlane()
})
afterAll(() => platform.close())

const cleanups: (() => Promise<unknown> | void)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

function setUp({ kept = true }: { kept?: boolean } = {}) {
  const { dir, remove } = scratchDir()
  const file = join(dir, 'app.sqlite')
  const store = openStore(file)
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
  const app = buildServer(config, () => undefined, { store })
  cleanups.push(
    () => app.close(),
    () => store.close(),
    remove,
  )
  for (const person of [ALICE, BOB, DANA]) store.rememberPerson(person)
  if (kept)
    store.putMembers(PROJECT, [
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
  const get = (cookie?: string) =>
    app.inject({
      method: 'GET',
      url: `/api/apps/${PROJECT}/their-agents`,
      headers: cookie === undefined ? {} : { cookie },
    })
  return { store, file, get }
}

let n = 0
/** An event as the keeper keeps it, a minute after the one before, by `tokenId`'s agent. */
function heard(
  store: ReturnType<typeof setUp>['store'],
  type: string,
  detail: unknown,
  tokenId: string,
): HistoryEntry {
  const held: HistoryEntry = {
    id: `e-${++n}`,
    projectId: PROJECT,
    at: new Date(Date.parse('2026-10-14T10:00:00.000Z') + n * 60_000).toISOString(),
    type,
    detail,
    actor: {
      name: 'Bob Instructor',
      asAdministrator: false,
      reason: null,
      token: { id: tokenId, name: `agent ${tokenId.slice(-2)}` },
    },
  }
  store.addHistory(held)
  return held
}

/** Every token we keep as ours on the app, expired or not, and one let in by our page. */
function keepOurs(s: ReturnType<typeof setUp>) {
  const conversation = s.store.createChange(
    ALICE.id,
    PROJECT,
    'Word count',
    'A word count.',
  )
  const row = (tokenId: string, purpose: 'conversation' | 'privacy' | 'agent') => ({
    tokenId,
    projectId: PROJECT,
    personId: ALICE.id,
    purpose,
    conversationId: purpose === 'conversation' ? conversation.id : null,
    name: purpose === 'agent' ? 'Claude Code' : null,
    expiresAt: purpose === 'conversation' ? null : '2026-11-01T00:00:00.000Z',
    mintedAt: '2026-10-01T00:00:00.000Z',
  })
  s.store.keepMinted(row(CONVERSATION_ID, 'conversation'))
  s.store.keepMinted({
    ...row(EXPIRED_ID, 'conversation'),
    expiresAt: '2026-01-01T00:00:00.000Z',
  })
  s.store.keepMinted(row(PRIVACY_ID, 'privacy'))
  s.store.keepMinted(row(LET_IN, 'agent'))
  s.store.putWatch({
    projectId: PROJECT,
    tokenId: WATCH_ID,
    sealed: 'v1.AAAA',
    expiresAt: '2027-01-01T00:00:00.000Z',
    mintedBy: ALICE.id,
    mintedAt: '2026-10-01T00:00:00.000Z',
  })
  s.store.noteWatch(
    PROJECT,
    LAPSED_ID,
    '2026-01-01T00:00:00.000Z',
    '2025-10-01T00:00:00.000Z',
  )
}

const COMMIT = { commitSha: SECRETS.commitSha, message: SECRETS.message }

describe('GET /api/apps/:projectId/their-agents (F7 Task 1)', () => {
  it('to a kept member, owner or helper: each agent of theirs and its acts', async () => {
    const s = setUp()
    const committed = heard(
      s.store,
      'repository.committed',
      { ...COMMIT, tokenId: THEIRS },
      THEIRS,
    )
    for (const cookie of [AS_ALICE, AS_BOB]) {
      const answer = await s.get(cookie)
      expect(answer.statusCode).toBe(200)
      expect(answer.json()).toEqual([
        {
          tokenId: THEIRS,
          name: 'agent d1',
          maker: 'Bob Instructor',
          lastAt: committed.at,
          building: false,
          asking: false,
          acts: [{ kind: 'changed', at: committed.at }],
        },
      ] satisfies TheirAgent[])
    }
  })

  it('nothing heard yet: an empty list', async () => {
    const s = setUp()
    expect((await s.get(AS_ALICE)).json()).toEqual([])
  })

  it('ours left out (Review Focus 2): a conversation’s token, an expired one’s, the privacy answers’, the watch, a lapsed watch; one let in by our page is theirs', async () => {
    const s = setUp()
    keepOurs(s)
    for (const id of [
      CONVERSATION_ID,
      EXPIRED_ID,
      PRIVACY_ID,
      WATCH_ID,
      LAPSED_ID,
      LET_IN,
    ])
      heard(s.store, 'repository.committed', COMMIT, id)
    const answer = (await s.get(AS_ALICE)).json() as TheirAgent[]
    expect(answer.map((one) => one.tokenId)).toEqual([LET_IN])
  })

  it('someone taken off (the review’s I1): what their conversations’ tokens did stays ours; their own agent becomes theirs', async () => {
    const s = setUp()
    const bobs = s.store.createChange(BOB.id, PROJECT, 'Reading list', 'A reading list.')
    s.store.keepMinted({
      tokenId: CONVERSATION_ID,
      projectId: PROJECT,
      personId: BOB.id,
      purpose: 'conversation',
      conversationId: bobs.id,
      name: null,
      expiresAt: null,
      mintedAt: '2026-10-01T00:00:00.000Z',
    })
    s.store.keepMinted({
      tokenId: LET_IN,
      projectId: PROJECT,
      personId: BOB.id,
      purpose: 'agent',
      conversationId: null,
      name: 'Claude Code',
      expiresAt: '2026-11-01T00:00:00.000Z',
      mintedAt: '2026-10-01T00:00:00.000Z',
    })
    heard(s.store, 'repository.committed', COMMIT, CONVERSATION_ID)
    heard(s.store, 'repository.committed', COMMIT, LET_IN)
    s.store.forgetMintedOf(PROJECT, BOB.id)
    const answer = (await s.get(AS_ALICE)).json() as TheirAgent[]
    expect(answer.map((one) => one.tokenId)).toEqual([LET_IN])
  })

  it('never an event’s own words, a commit’s id or message, or a secret’s name (Review Focus 3, C3)', async () => {
    const s = setUp()
    heard(
      s.store,
      'repository.committed',
      { ...COMMIT, humanMessage: SECRETS.humanMessage },
      THEIRS,
    )
    heard(
      s.store,
      'build.started',
      { buildId: 'b1', commitSha: SECRETS.commitSha },
      THEIRS,
    )
    heard(
      s.store,
      'app_secret.set',
      { environmentKind: 'staging', name: SECRETS.secretName, tokenId: THEIRS },
      THEIRS,
    )
    const text = (await s.get(AS_ALICE)).body
    expect((JSON.parse(text) as TheirAgent[])[0]!.acts).toHaveLength(3)
    for (const secret of Object.values(SECRETS)) expect(text).not.toContain(secret)
    expect(text).not.toContain('detail')
  })

  it('reading it keeps nothing new', async () => {
    const s = setUp()
    heard(s.store, 'repository.committed', COMMIT, THEIRS)
    const before = JSON.stringify(dumpAll(s.file))
    await s.get(AS_ALICE)
    expect(JSON.stringify(dumpAll(s.file))).toBe(before)
  })

  it('to a stranger, to someone taken off, and on an app with no kept members: 404 (Review Focus 3)', async () => {
    const s = setUp()
    heard(s.store, 'repository.committed', COMMIT, THEIRS)
    expect((await s.get(AS_DANA)).statusCode).toBe(404)
    s.store.putMembers(PROJECT, [
      {
        userId: ALICE.id,
        role: 'owner',
        displayName: ALICE.displayName,
        email: ALICE.email,
      },
    ])
    const removed = await s.get(AS_BOB)
    expect(removed.statusCode).toBe(404)
    expect(removed.json()).toEqual({ error: { code: 'NOT_FOUND' } })
    const t = setUp({ kept: false })
    heard(t.store, 'repository.committed', COMMIT, THEIRS)
    expect((await t.get(AS_ALICE)).statusCode).toBe(404)
  })

  it('to nobody signed in: 401', async () => {
    const s = setUp()
    expect((await s.get()).statusCode).toBe(401)
  })
})
