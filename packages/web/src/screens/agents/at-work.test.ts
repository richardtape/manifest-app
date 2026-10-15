import type { Schemas } from '@manifest/contract'
import type { AgentAct, TheirAgent } from '@manifest-app/server/progress'
import { describe, expect, it } from 'vitest'
import { AT_WORK_MS, atWorkOf, buildsAsked, type Builds } from './at-work.js'

/**
 * F7 TASK 3 (design §5e, D7.5, BF-M1): AN AGENT OF THEIRS AT WORK, pure: its key used in the last
 * five minutes (`Token.lastUsedAt`, read in the person's session), or a build it started that
 * `getBuild` answers `running` at this read. History's *"no end"* alone is never enough: a gap in our
 * watch would keep it working for ever.
 */
const NOW = new Date('2026-10-03T21:30:00.000Z')
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString()
const T1 = '20000000-0000-4000-8000-000000000001'
const T2 = '20000000-0000-4000-8000-000000000002'

const token = (id: string, over: Partial<Schemas['Token']> = {}): Schemas['Token'] => ({
  id,
  projectId: '22222222-2222-4222-8222-222222222222',
  name: 'Claude Code',
  mintedBy: 'c0000000-0000-4000-8000-000000000001',
  capabilities: ['project:read'],
  rateLimit: 600,
  expiresAt: '2026-11-01T19:00:00Z',
  expired: false,
  revokedAt: null,
  lastUsedAt: null,
  createdAt: '2026-10-01T00:00:00Z',
  ...over,
})
const agent = (tokenId: string, acts: AgentAct[] = []): TheirAgent => ({
  tokenId,
  name: 'Claude Code',
  maker: 'Sam Helper',
  lastAt: acts[0]?.at ?? ago(3_600_000),
  building: acts.some((act) => act.kind === 'building'),
  asking: false,
  acts,
})
const building = (buildId: string): AgentAct => ({
  kind: 'building',
  at: ago(3_600_000),
  buildId,
})
const none: Builds = new Map()
const ids = (agents: TheirAgent[]) => agents.map((one) => one.tokenId)

describe('atWorkOf (D7.5)', () => {
  it('its key used within five minutes is at work; just past it, not', () => {
    expect(AT_WORK_MS).toBe(5 * 60_000)
    expect(
      ids(
        atWorkOf(
          [agent(T1)],
          [token(T1, { lastUsedAt: ago(4 * 60_000 + 59_000) })],
          none,
          NOW,
        ),
      ),
    ).toEqual([T1])
    expect(
      ids(
        atWorkOf(
          [agent(T1)],
          [token(T1, { lastUsedAt: ago(5 * 60_000 + 1_000) })],
          none,
          NOW,
        ),
      ),
    ).toEqual([])
  })

  it('never used, and building nothing: not at work', () => {
    expect(atWorkOf([agent(T1)], [token(T1)], none, NOW)).toEqual([])
  })

  it('a build of its that getBuild answers running is at work, its key quiet for an hour', () => {
    expect(
      ids(
        atWorkOf(
          [agent(T1, [building('b1')])],
          [token(T1, { lastUsedAt: ago(3_600_000) })],
          new Map([['b1', 'running']]),
          NOW,
        ),
      ),
    ).toEqual([T1])
  })

  it('BF-M1: a build with no end in history that getBuild answers ended, or whose read failed, is not', () => {
    for (const status of ['succeeded', 'failed'] as const)
      expect(
        atWorkOf(
          [agent(T1, [building('b1')])],
          [token(T1, { lastUsedAt: ago(3_600_000) })],
          new Map([['b1', status]]),
          NOW,
        ),
      ).toEqual([])
    // Its read failed: absent from `builds`. Never working on a guess.
    expect(atWorkOf([agent(T1, [building('b1')])], [token(T1)], none, NOW)).toEqual([])
  })

  it('a revoked or expired agent used a minute ago is not at work', () => {
    const used = { lastUsedAt: ago(60_000) }
    expect(
      atWorkOf([agent(T1)], [token(T1, { ...used, revokedAt: ago(30_000) })], none, NOW),
    ).toEqual([])
    expect(
      atWorkOf([agent(T1)], [token(T1, { ...used, expired: true })], none, NOW),
    ).toEqual([])
    expect(
      atWorkOf([agent(T1)], [token(T1, { ...used, expiresAt: ago(10_000) })], none, NOW),
    ).toEqual([])
  })

  it('one the list does not have is at work only by a running build of its', () => {
    expect(atWorkOf([agent(T1)], [], none, NOW)).toEqual([])
    expect(
      ids(atWorkOf([agent(T1, [building('b1')])], [], new Map([['b1', 'running']]), NOW)),
    ).toEqual([T1])
  })

  it('newest use first', () => {
    expect(
      ids(
        atWorkOf(
          [agent(T1), agent(T2)],
          [
            token(T1, { lastUsedAt: ago(4 * 60_000) }),
            token(T2, { lastUsedAt: ago(60_000) }),
          ],
          none,
          NOW,
        ),
      ),
    ).toEqual([T2, T1])
  })
})

describe('buildsAsked', () => {
  it('each building act’s build, once; an ended build is not asked', () => {
    expect(
      buildsAsked([
        agent(T1, [building('b1'), { kind: 'built', at: ago(1), buildId: 'b0' }]),
        agent(T2, [building('b2'), building('b1')]),
      ]),
    ).toEqual(['b1', 'b2'])
  })
})
