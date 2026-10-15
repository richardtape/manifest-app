import { describe, expect, it } from 'vitest'
import type { TheirAgent } from '../api/progress.js'
import type { HistoryEntry } from '../store/keeping.js'
import { theirWorkOf } from './their-work.js'

/**
 * F7 TASK 1 (design §5a, §5b; D7.2–D7.4): WHAT AN AGENT OF THEIRS DID, read from our history. Every
 * event since store version 8 keeps who acted (`EventFrame.actor`), and when a person's agent did,
 * which token; ours are told from theirs by the ids our server keeps (F6b D5).
 */
const PROJECT = '22222222-2222-4222-8222-222222222222'
const T = '0f000000-0000-4000-8000-0000000000a1'
const U = '0f000000-0000-4000-8000-0000000000b1'
const OURS = '0f000000-0000-4000-8000-0000000000c1'
const NOW = new Date('2026-10-14T12:00:00.000Z')

const agent = (id = T, name = 'Claude Code', maker = 'Sam Helper') => ({
  name: maker,
  asAdministrator: false,
  reason: null,
  token: { id, name },
})
const SAMS = agent()
const PERSON = { name: 'Alex Owner', asAdministrator: false, reason: null, token: null }
/** An entry kept with no actor: before store version 8, or one of ours (`keeping.*`). */
const ABSENT = Symbol('absent')

let n = 0
/** One history entry, a minute after the one before. */
function entry(
  type: string,
  detail: unknown,
  actor: unknown = SAMS,
  at = new Date(Date.parse('2026-10-14T10:00:00.000Z') + ++n * 60_000).toISOString(),
): HistoryEntry {
  return {
    id: `e-${n}-${type}`,
    projectId: PROJECT,
    at,
    type,
    detail,
    ...(actor === ABSENT ? {} : { actor }),
  }
}

const work = (history: HistoryEntry[], ours: string[] = [], now = NOW) =>
  theirWorkOf(history, new Set(ours), now)
const actsOf = (history: HistoryEntry[], ours: string[] = []) => {
  const agents = work(history, ours)
  return agents.length === 0 ? [] : agents[0]!.acts
}

describe('theirWorkOf: ours left out (D7.2, Review Focus 2)', () => {
  it('a token we keep, a person, and an event with no actor at all are no act of theirs', () => {
    expect(
      work(
        [
          entry('repository.committed', { commitSha: 'c1' }, agent(OURS)),
          entry('repository.committed', { commitSha: 'c2' }, PERSON),
          entry('repository.committed', { commitSha: 'c3' }, null),
          entry('repository.committed', { commitSha: 'c4', tokenId: T }, ABSENT),
          entry('keeping.gap', {}, ABSENT),
        ],
        [OURS],
      ),
    ).toEqual([])
  })

  it('a token we keep stays ours by its detail too (D7.4)', () => {
    expect(
      work(
        [entry('repository.committed', { commitSha: 'c1', tokenId: OURS }, PERSON)],
        [OURS],
      ),
    ).toEqual([])
  })
})

describe('theirWorkOf: each act (design §5b, D7.4)', () => {
  it('repository.committed → changed', () => {
    const committed = entry('repository.committed', { commitSha: 'c1', tokenId: T })
    expect(actsOf([committed])).toEqual([{ kind: 'changed', at: committed.at }])
  })

  it('build.started with no end → building, and the agent is building', () => {
    const started = entry('build.started', { buildId: 'b1', commitSha: 'c1' })
    const [them] = work([started])
    expect(them!.acts).toEqual([{ kind: 'building', at: started.at, buildId: 'b1' }])
    expect(them!.building).toBe(true)
  })

  it('then build.succeeded → one built, at its end, and building no longer', () => {
    const started = entry('build.started', { buildId: 'b1', commitSha: 'c1' })
    const ended = entry('build.succeeded', { buildId: 'b1' })
    const [them] = work([started, ended])
    expect(them!.acts).toEqual([{ kind: 'built', at: ended.at, buildId: 'b1' }])
    expect(them!.building).toBe(false)
  })

  it('an end kept with no actor still ends a build of theirs we saw start; with no start, it is nobody’s', () => {
    const started = entry('build.started', { buildId: 'b4' })
    const ended = entry('build.failed', { buildId: 'b4' }, ABSENT)
    const [them] = work([
      started,
      ended,
      entry('build.succeeded', { buildId: 'b5' }, ABSENT),
    ])
    expect(them!.acts).toEqual([{ kind: 'build-failed', at: ended.at, buildId: 'b4' }])
    expect(them!.building).toBe(false)
  })

  it('build.failed → build-failed; an end of a build we never saw start is still theirs', () => {
    const failed = entry('build.failed', { buildId: 'b2' })
    expect(actsOf([failed])).toEqual([
      { kind: 'build-failed', at: failed.at, buildId: 'b2' },
    ])
  })

  it('the end of a build ours started is never theirs, whoever the end names', () => {
    expect(
      work(
        [
          entry('build.started', { buildId: 'b3' }, agent(OURS)),
          entry('build.succeeded', { buildId: 'b3' }, null),
        ],
        [OURS],
      ),
    ).toEqual([])
  })

  it('app_secret.set / .cleared → secret-set / secret-cleared, by place', () => {
    const set = entry('app_secret.set', {
      environmentKind: 'staging',
      name: 'API',
      tokenId: T,
    })
    const cleared = entry('app_secret.cleared', {
      environmentKind: 'production',
      name: 'API',
    })
    expect(actsOf([set, cleared])).toEqual([
      { kind: 'secret-cleared', at: cleared.at, place: 'students' },
      { kind: 'secret-set', at: set.at, place: 'trying-out' },
    ])
  })

  it('repository.secret_refused → secret-refused; agent_session.started → ai-started', () => {
    const refused = entry('repository.secret_refused', { findings: [] })
    const session = entry('agent_session.started', { sessionId: 's1', tokenId: T })
    expect(actsOf([refused, session])).toEqual([
      { kind: 'ai-started', at: session.at },
      { kind: 'secret-refused', at: refused.at },
    ])
  })

  it('an act whose actor is a person but whose detail names the token is the token’s (D7.4)', () => {
    const committed = entry(
      'repository.committed',
      { commitSha: 'c1', tokenId: T },
      PERSON,
    )
    const [them] = work([committed])
    expect(them!.tokenId).toBe(T)
    expect(them!.acts).toEqual([{ kind: 'changed', at: committed.at }])
  })
})

describe('theirWorkOf: a deploy is one act per version, place and run (D7.3, Review Focus 4)', () => {
  const healthy = (releaseId: string, environment: string, actor: unknown = SAMS) =>
    entry('instance.healthy', { instanceId: `i-${n + 1}`, releaseId, environment }, actor)
  const failed = (releaseId: string, environment: string, actor: unknown = SAMS) =>
    entry('instance.failed', { instanceId: `i-${n + 1}`, releaseId, environment }, actor)

  it('three instances of one release on one place → one deployed, at the first', () => {
    const first = healthy('r1', 'staging')
    expect(actsOf([first, healthy('r1', 'staging'), healthy('r1', 'staging')])).toEqual([
      { kind: 'deployed', at: first.at, releaseId: 'r1', place: 'trying-out' },
    ])
  })

  it('a failed instance then a healthy one of the same release and place → put on, never “never answered”, when it answered (m205)', () => {
    const first = failed('r1', 'sandbox')
    const answered = healthy('r1', 'sandbox')
    expect(actsOf([first, answered])).toEqual([
      { kind: 'deployed', at: answered.at, releaseId: 'r1', place: 'draft' },
    ])
  })

  it('m205: a run put on hours after it first failed is placed by when it answered, not by its failure', () => {
    const first = failed('r1', 'staging')
    const changed = entry('repository.committed', { commitSha: 'c1' })
    const answered = healthy('r1', 'staging')
    const [them] = work([first, changed, answered])
    expect(them!.lastAt).toBe(answered.at)
    expect(them!.acts.map((one) => one.kind)).toEqual(['deployed', 'changed'])
  })

  it('m205: a second instance answering in a run already put on moves nothing', () => {
    const first = healthy('r1', 'staging')
    const [them] = work([first, failed('r1', 'staging'), healthy('r1', 'staging')])
    expect(them!.acts).toEqual([
      { kind: 'deployed', at: first.at, releaseId: 'r1', place: 'trying-out' },
    ])
  })

  it('m206: a gap in our watch ends every run, so their earlier version put back after it is an act', () => {
    const one = healthy('r1', 'staging')
    const gap = entry('keeping.gap', {}, ABSENT)
    const back = healthy('r1', 'staging')
    expect(actsOf([one, gap, back])).toEqual([
      { kind: 'deployed', at: back.at, releaseId: 'r1', place: 'trying-out' },
      { kind: 'deployed', at: one.at, releaseId: 'r1', place: 'trying-out' },
    ])
  })

  it('failed instances alone → one deploy-failed', () => {
    const first = failed('r1', 'sandbox')
    expect(actsOf([first, failed('r1', 'sandbox')])).toEqual([
      { kind: 'deploy-failed', at: first.at, releaseId: 'r1', place: 'draft' },
    ])
  })

  it('production is the students’ place', () => {
    const first = healthy('r1', 'production')
    expect(actsOf([first])).toEqual([
      { kind: 'deployed', at: first.at, releaseId: 'r1', place: 'students' },
    ])
  })

  it('instance.exited, and a place we do not know, are no act', () => {
    expect(
      work([
        entry('instance.exited', {
          instanceId: 'i-1',
          releaseId: 'r1',
          environment: 'production',
        }),
        healthy('r1', 'preview'),
      ]),
    ).toEqual([])
  })

  it('a rollback (BF-M2): r1, then a person’s r2, then r1 again → two acts of theirs', () => {
    const one = healthy('r1', 'staging')
    const two = healthy('r2', 'staging', PERSON)
    const three = healthy('r1', 'staging')
    expect(actsOf([one, two, three])).toEqual([
      { kind: 'deployed', at: three.at, releaseId: 'r1', place: 'trying-out' },
      { kind: 'deployed', at: one.at, releaseId: 'r1', place: 'trying-out' },
    ])
  })

  it('the review’s I2 (a): their failed version put on by someone else stays their failure', () => {
    const tried = failed('r2', 'production')
    expect(actsOf([tried, healthy('r2', 'production', PERSON)])).toEqual([
      { kind: 'deploy-failed', at: tried.at, releaseId: 'r2', place: 'students' },
    ])
  })

  it('the review’s I2 (b): a version that failed for ours or a person, put on by their agent, is their act', () => {
    for (const before of [agent(OURS), PERSON]) {
      const put = healthy('r5', 'sandbox')
      expect(actsOf([failed('r5', 'sandbox', before), put], [OURS])).toEqual([
        { kind: 'deployed', at: put.at, releaseId: 'r5', place: 'draft' },
      ])
    }
  })

  it('a replacement that names nobody (A1) is no act, and its release is still the place’s', () => {
    const one = healthy('r1', 'production')
    expect(actsOf([one, healthy('r1', 'production', null)])).toEqual([
      { kind: 'deployed', at: one.at, releaseId: 'r1', place: 'students' },
    ])
  })
})

describe('theirWorkOf: a question, and its answer (D7.4)', () => {
  const OBJECT = {
    kind: 'deploy',
    environment: { id: '0f000000-0000-4000-8000-0000000000e1', kind: 'production' },
    release: { id: 'r1', commitSha: null },
  }
  const created = (expiresAt?: string) =>
    entry('pending_action.created', {
      pendingActionId: 'p1',
      tokenId: T,
      action: 'release:promote',
      object: OBJECT,
      ...(expiresAt === undefined ? {} : { expiresAt }),
      humanMessage: 'Promote it, please.',
    })
  const EXPIRES = '2026-10-15T10:00:00.000Z'

  it('asked, unanswered: waiting while now is before its end, and not after', () => {
    const asked = created(EXPIRES)
    const [them] = work([asked])
    expect(them!.acts).toEqual([
      {
        kind: 'asked',
        at: asked.at,
        pendingActionId: 'p1',
        action: 'release:promote',
        object: OBJECT,
        expiresAt: EXPIRES,
        answer: null,
      },
    ])
    expect(them!.asking).toBe(true)
    expect(work([asked], [], new Date('2026-10-15T10:00:01.000Z'))[0]!.asking).toBe(false)
  })

  it.each([
    ['pending_action.confirmed', 'yes'],
    ['pending_action.rejected', 'no'],
    ['pending_action.expired', 'stopped'],
  ] as const)('%s completes it: %s, by who answered; no act of its own', (type, said) => {
    const asked = created(EXPIRES)
    const answered = entry(type, { pendingActionId: 'p1', tokenId: T }, PERSON)
    const [them] = work([asked, answered])
    expect(them!.acts).toHaveLength(1)
    expect(them!.acts[0]).toMatchObject({
      kind: 'asked',
      answer: { said, by: 'Alex Owner', at: answered.at },
    })
    expect(them!.asking).toBe(false)
    expect(them!.lastAt).toBe(asked.at)
  })

  it('an answer that names nobody says no one', () => {
    const asked = created(EXPIRES)
    const answered = entry('pending_action.expired', { pendingActionId: 'p1' }, null)
    expect(work([asked, answered])[0]!.acts[0]).toMatchObject({
      answer: { said: 'stopped', by: null, at: answered.at },
    })
  })

  it('a question from before FE-53 (no end said) waits a day from when it was heard, as the band’s, and its act says so (m209)', () => {
    const asked = created()
    const [them] = work([asked], [], new Date(Date.parse(asked.at) + 86_399_000))
    expect(them!.acts[0]).toMatchObject({
      kind: 'asked',
      expiresAt: new Date(Date.parse(asked.at) + 86_400_000).toISOString(),
    })
    expect(them!.asking).toBe(true)
    expect(
      work([asked], [], new Date(Date.parse(asked.at) + 86_400_000))[0]!.asking,
    ).toBe(false)
  })

  it('m208: a person named by PUID or user id is passed on without it; a login or an email as the request gave it', () => {
    const person = (namedBy: string, value: string, member: unknown = null) =>
      entry('pending_action.created', {
        pendingActionId: `p-${namedBy}-${n + 1}`,
        tokenId: T,
        action: 'members:manage',
        object: { kind: 'member', person: { namedBy, value, member }, role: 'owner' },
      })
    const objects = work([
      person('puid', '12345678901'),
      person('userId', '0f000000-0000-4000-8000-0000000000d1', {
        userId: '0f000000-0000-4000-8000-0000000000d1',
        displayName: 'Bob Helper',
      }),
      person('cwlLogin', 'jdoe'),
      person('email', 'jdoe@example.com'),
    ])[0]!.acts.map((one) => (one.kind === 'asked' ? one.object : undefined))
    expect(objects.reverse()).toEqual([
      {
        kind: 'member',
        person: { namedBy: 'puid', value: '', member: null },
        role: 'owner',
      },
      {
        kind: 'member',
        person: {
          namedBy: 'userId',
          value: '',
          member: {
            userId: '0f000000-0000-4000-8000-0000000000d1',
            displayName: 'Bob Helper',
          },
        },
        role: 'owner',
      },
      {
        kind: 'member',
        person: { namedBy: 'cwlLogin', value: 'jdoe', member: null },
        role: 'owner',
      },
      {
        kind: 'member',
        person: { namedBy: 'email', value: 'jdoe@example.com', member: null },
        role: 'owner',
      },
    ])
  })

  it('m208: a field the contract does not give the object, or a kind we do not know, is never passed on', () => {
    const asked = (id: string, object: unknown) =>
      entry('pending_action.created', {
        pendingActionId: id,
        tokenId: T,
        action: 'release:promote',
        object,
      })
    const acts = work([
      asked('p5', {
        ...OBJECT,
        note: 'from the request',
        release: { ...OBJECT.release, extra: 1 },
      }),
      asked('p6', {
        kind: 'member-removal',
        person: { namedBy: 'cwlLogin', value: 'jdoe', member: null, puid: '123' },
      }),
      asked('p7', { kind: 'quota', amount: 5 }),
    ])[0]!.acts
    expect(acts.map((one) => (one.kind === 'asked' ? one.object : undefined))).toEqual([
      null,
      {
        kind: 'member-removal',
        person: { namedBy: 'cwlLogin', value: 'jdoe', member: null },
      },
      OBJECT,
    ])
  })

  it('an object that is no object is null', () => {
    const asked = entry('pending_action.created', {
      pendingActionId: 'p2',
      tokenId: T,
      action: 'members:manage',
      object: 'someone',
    })
    expect(work([asked])[0]!.acts[0]).toMatchObject({ object: null })
  })

  it('an answer to a question of ours is nothing', () => {
    expect(
      work(
        [
          entry(
            'pending_action.created',
            {
              pendingActionId: 'p3',
              tokenId: OURS,
              action: 'release:promote',
            },
            agent(OURS),
          ),
          entry('pending_action.confirmed', { pendingActionId: 'p3' }, PERSON),
        ],
        [OURS],
      ),
    ).toEqual([])
  })
})

describe('theirWorkOf: the agent (design §5a)', () => {
  it('its name and maker from its newest entry; its latest act; acts newest first', () => {
    const first = entry('repository.committed', { commitSha: 'c1' })
    const second = entry(
      'build.started',
      { buildId: 'b1' },
      agent(T, 'Claude Code (laptop)', 'Sam Helper-Jones'),
    )
    expect(work([first, second])).toEqual([
      {
        tokenId: T,
        name: 'Claude Code (laptop)',
        maker: 'Sam Helper-Jones',
        lastAt: second.at,
        building: true,
        asking: false,
        acts: [
          { kind: 'building', at: second.at, buildId: 'b1' },
          { kind: 'changed', at: first.at },
        ],
      } satisfies TheirAgent,
    ])
  })

  it('m207: its maker is never taken from an entry naming someone else', () => {
    const started = entry('build.started', { buildId: 'b9' })
    const ended = entry('build.succeeded', { buildId: 'b9' }, PERSON)
    expect(work([started, ended])[0]!.maker).toBe('Sam Helper')
  })

  it('m210: two agents acting at the same moment, the one later in history first; acts in history’s order', () => {
    const at = '2026-10-14T11:00:00.000Z'
    const sams = entry('repository.committed', {}, SAMS, at)
    const alexs = entry('repository.committed', {}, agent(U, 'Codex', 'Alex Owner'), at)
    expect(work([sams, alexs]).map((one) => one.tokenId)).toEqual([U, T])
    expect(work([alexs, sams]).map((one) => one.tokenId)).toEqual([T, U])
  })

  it('two agents, the one that acted last first', () => {
    const older = entry('repository.committed', {}, agent(U, 'Codex', 'Alex Owner'))
    const newer = entry('repository.committed', {})
    const later = entry('repository.committed', {}, agent(U, 'Codex', 'Alex Owner'))
    expect(work([older, newer]).map((one) => one.tokenId)).toEqual([T, U])
    expect(work([older, newer, later]).map((one) => one.tokenId)).toEqual([U, T])
  })

  it('a type we do not know is skipped, and a detail missing what an act needs is no act, never a throw', () => {
    expect(
      work([
        entry('repository.renamed', { name: 'x' }),
        entry('build.started', {}),
        entry('build.succeeded', null),
        entry('instance.healthy', { releaseId: 'r1' }),
        entry('instance.healthy', 'staging'),
        entry('app_secret.set', { environmentKind: 'elsewhere' }),
        entry('pending_action.created', { pendingActionId: 'p1' }),
        entry('pending_action.confirmed', ['p1']),
        entry('repository.committed', {}, { name: 'Sam', token: { id: 7 } }),
        entry('repository.committed', {}, 'Sam'),
      ]),
    ).toEqual([])
  })
})
