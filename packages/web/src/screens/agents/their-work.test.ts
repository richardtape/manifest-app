import type { Schemas } from '@manifest/contract'
import type { AgentAct, TheirAgent } from '@manifest-app/server/progress'
import { describe, expect, it } from 'vitest'
import { machineryIn } from '../machinery.js'
import {
  actWords,
  agentTitle,
  dayHeading,
  doneTitle,
  releasesOf,
  rowTitle,
  whoseAgent,
} from './their-work.js'

/**
 * F7 TASK 2 (design §5b–§5d): THEIR AGENT'S WORK, IN OUR WORDS, pure. Each act exactly as the design
 * says it; whose agent it is by `Token.mintedBy` against the reader (m129's words); a version by its
 * release's day where it was read; never an event's own words.
 */
const TZ = 'America/Vancouver'
const APP = 'Reading responses'
const ME = '11111111-1111-4111-8111-111111111111'
const SAM = 'c0000000-0000-4000-8000-000000000001'
const T = '20000000-0000-4000-8000-000000000001'
const R1 = '60000000-0000-4000-8000-000000000001'
const R2 = '60000000-0000-4000-8000-000000000002'
const AT = '2026-10-03T21:14:00.000Z'
/** r1, made at 2:10pm in Vancouver, 3 October. */
const VERSIONS = new Map<string, string | null>([[R1, '2026-10-03T21:10:00.000Z']])

const token = (id: string, over: Partial<Schemas['Token']> = {}): Schemas['Token'] => ({
  id,
  projectId: '22222222-2222-4222-8222-222222222222',
  name: 'Claude Code',
  mintedBy: ME,
  capabilities: ['project:read'],
  rateLimit: 600,
  expiresAt: '2026-11-01T19:00:00Z',
  expired: false,
  revokedAt: null,
  lastUsedAt: null,
  createdAt: '2026-10-01T00:00:00Z',
  ...over,
})
const said = (act: AgentAct) => actWords(act, APP, VERSIONS, TZ)

describe('actWords: one act in our words (design §5b)', () => {
  it.each<[AgentAct, string]>([
    [{ kind: 'changed', at: AT }, 'Changed its code.'],
    [{ kind: 'building', at: AT, buildId: 'b1' }, 'Building it now.'],
    [{ kind: 'built', at: AT, buildId: 'b1' }, 'Built it.'],
    [
      { kind: 'build-failed', at: AT, buildId: 'b1' },
      "Tried to build it. It didn't build.",
    ],
    [
      { kind: 'deployed', at: AT, releaseId: R1, place: 'trying-out' },
      'Put the version from 3 October, 2:10pm on your trying-out address.',
    ],
    [
      { kind: 'deployed', at: AT, releaseId: R1, place: 'draft' },
      'Put the version from 3 October, 2:10pm on your draft address.',
    ],
    [
      { kind: 'deployed', at: AT, releaseId: R1, place: 'students' },
      'Let your students have the version from 3 October, 2:10pm.',
    ],
    [
      { kind: 'deploy-failed', at: AT, releaseId: R1, place: 'draft' },
      'Tried to put the version from 3 October, 2:10pm on your draft address. It never answered.',
    ],
    [
      { kind: 'deploy-failed', at: AT, releaseId: R1, place: 'trying-out' },
      'Tried to put the version from 3 October, 2:10pm on your trying-out address. It never answered.',
    ],
    [
      { kind: 'deploy-failed', at: AT, releaseId: R1, place: 'students' },
      'Tried to let your students have the version from 3 October, 2:10pm. It never answered.',
    ],
    [
      { kind: 'secret-set', at: AT, place: 'trying-out' },
      'Set one of its secrets for your trying-out address.',
    ],
    [
      { kind: 'secret-cleared', at: AT, place: 'trying-out' },
      'Took one of its secrets away from your trying-out address.',
    ],
    [
      { kind: 'secret-set', at: AT, place: 'draft' },
      'Set one of its secrets for your draft address.',
    ],
    [
      { kind: 'secret-cleared', at: AT, place: 'students' },
      "Took one of its secrets away from your students' address.",
    ],
    [
      { kind: 'secret-refused', at: AT },
      "Tried to put a key in the app's code. Manifest stopped it, and nothing was saved.",
    ],
    [{ kind: 'ai-started', at: AT }, 'Started using AI on your allowance.'],
  ])('%j', (act, expected) => {
    expect(said(act)).toBe(expected)
    expect(machineryIn(said(act))).toEqual([])
  })

  it('a release not read, or read with no day, is "a version"', () => {
    expect(said({ kind: 'deployed', at: AT, releaseId: R2, place: 'trying-out' })).toBe(
      'Put a version on your trying-out address.',
    )
    expect(
      actWords(
        { kind: 'deploy-failed', at: AT, releaseId: R1, place: 'draft' },
        APP,
        new Map([[R1, null]]),
        TZ,
      ),
    ).toBe('Tried to put a version on your draft address. It never answered.')
  })

  const asked = (
    over: Partial<Extract<AgentAct, { kind: 'asked' }>> = {},
  ): Extract<AgentAct, { kind: 'asked' }> => ({
    kind: 'asked',
    at: AT,
    pendingActionId: 'p1',
    action: 'release:promote',
    object: {
      kind: 'deploy',
      release: { id: R1, commitSha: 'a'.repeat(40) },
      environment: { id: '70000000-0000-4000-8000-000000000001', kind: 'production' },
    },
    expiresAt: '2026-10-04T21:14:00.000Z',
    answer: null,
    ...over,
  })

  it('a question: what it asked to do, as the card reads its object (FE-5 (a)), then who answered', () => {
    expect(said(asked())).toBe(
      'Asked to let your students have the version from 3 October, 2:10pm.',
    )
    expect(said(asked({ answer: { said: 'yes', by: 'Alex Owner', at: AT } }))).toBe(
      'Asked to let your students have the version from 3 October, 2:10pm. Alex Owner said yes.',
    )
    expect(said(asked({ answer: { said: 'no', by: 'Alex Owner', at: AT } }))).toBe(
      'Asked to let your students have the version from 3 October, 2:10pm. Alex Owner said no.',
    )
    expect(said(asked({ answer: { said: 'stopped', by: null, at: AT } }))).toBe(
      'Asked to let your students have the version from 3 October, 2:10pm. It stopped waiting.',
    )
    // An answer whose maker the event did not name.
    expect(said(asked({ answer: { said: 'yes', by: null, at: AT } }))).toBe(
      'Asked to let your students have the version from 3 October, 2:10pm. Someone said yes.',
    )
  })

  it('a question about who is on the app: a member by name; anyone else as the request named them; never a PUID', () => {
    const member = (person: Record<string, unknown>, role = 'collaborator') =>
      said(
        asked({
          action: 'members:manage',
          object: { kind: 'member', person, role },
        }),
      )
    expect(
      member(
        {
          namedBy: 'userId',
          value: SAM,
          member: { userId: SAM, displayName: 'Sam Helper' },
        },
        'owner',
      ),
    ).toBe('Asked to make Sam Helper an owner of Reading responses.')
    expect(member({ namedBy: 'cwlLogin', value: 'jdoe', member: null })).toBe(
      'Asked to add someone with the CWL login jdoe to Reading responses as a helper.',
    )
    const puid = member({ namedBy: 'puid', value: 'PUID12345', member: null })
    expect(puid).toBe('Asked to add someone to Reading responses as a helper.')
    expect(puid).not.toContain('PUID12345')
    expect(
      said(
        asked({
          action: 'members:manage',
          object: {
            kind: 'member-removal',
            person: {
              namedBy: 'userId',
              value: SAM,
              member: { userId: SAM, displayName: 'Sam Helper' },
            },
          },
        }),
      ),
    ).toBe('Asked to take Sam Helper off Reading responses.')
  })

  it('a question from before FE-5 (a), or whose object we cannot read, says its action; one we do not know, that it asked', () => {
    expect(said(asked({ action: 'members:manage', object: null }))).toBe(
      "Asked to change who's on Reading responses.",
    )
    expect(said(asked({ object: { kind: 'deploy', release: 'r1' } }))).toBe(
      'Asked to let your students have a new version.',
    )
    expect(said(asked({ object: { kind: 'something-new' } }))).toBe(
      'Asked to let your students have a new version.',
    )
    expect(said(asked({ action: 'constructor', object: null }))).toBe(
      'Asked an owner something.',
    )
  })

  it('a deploy question for a release not of this app, or not read, names no day', () => {
    expect(
      said(
        asked({
          object: {
            kind: 'deploy',
            release: { id: R1, commitSha: null },
            environment: { id: '70000000-0000-4000-8000-000000000001', kind: 'staging' },
          },
        }),
      ),
    ).toBe('Asked to put a version on your trying-out address.')
    expect(actWords(asked(), APP, new Map(), TZ)).toBe(
      'Asked to let your students have a version.',
    )
  })
})

describe('whose agent it is, and its name (m129)', () => {
  it('by the platform’s mintedBy against the reader; another’s by its maker’s name as the event gave it', () => {
    const agent = { tokenId: T, maker: 'Sam Helper' }
    expect(whoseAgent(agent, [token(T, { mintedBy: ME })], ME)).toBe('yours')
    expect(whoseAgent(agent, [token(T, { mintedBy: SAM })], ME)).toEqual({
      name: 'Sam Helper',
    })
    // Not in the list as read: its maker as the event gave them.
    expect(whoseAgent(agent, [], ME)).toEqual({ name: 'Sam Helper' })
    // No event named its maker: we cannot name them.
    expect(
      whoseAgent({ tokenId: T, maker: '' }, [token(T, { mintedBy: SAM })], ME),
    ).toEqual({
      name: null,
    })
  })

  it('agentTitle, rowTitle and doneTitle in m129’s words', () => {
    expect(agentTitle('yours', 'Claude Code')).toBe("Your agent 'Claude Code'")
    expect(agentTitle({ name: 'Sam Helper' }, 'Claude Code')).toBe(
      "Sam Helper's agent 'Claude Code'",
    )
    expect(agentTitle({ name: null }, 'Claude Code')).toBe("An agent 'Claude Code'")
    expect(agentTitle({ name: 'Sam Helper' }, '')).toBe('An agent')
    expect(rowTitle('yours', 'Claude Code')).toBe("Your agent 'Claude Code'")
    expect(rowTitle({ name: 'Sam Helper' }, 'Claude Code')).toBe(
      "Their agent 'Claude Code'",
    )
    expect(rowTitle({ name: null }, 'Claude Code')).toBe("An agent 'Claude Code'")
    expect(doneTitle('yours', 'Claude Code')).toBe(
      "What your agent 'Claude Code' has done",
    )
    expect(doneTitle({ name: 'Sam Helper' }, 'Claude Code')).toBe(
      "What Sam Helper's agent 'Claude Code' has done",
    )
    expect(doneTitle({ name: null }, 'Claude Code')).toBe(
      "What an agent 'Claude Code' has done",
    )
    expect(doneTitle('yours', '')).toBe('What an agent has done')
  })
})

describe('releasesOf: each version a deploy or a deploy question names, once', () => {
  it('reads each once, a question’s only when the release is this app’s', () => {
    const agent = (acts: AgentAct[]): TheirAgent => ({
      tokenId: T,
      name: 'Claude Code',
      maker: 'Sam Helper',
      lastAt: AT,
      building: false,
      asking: false,
      acts,
    })
    const env = { id: '70000000-0000-4000-8000-000000000001', kind: 'production' }
    expect(
      releasesOf([
        agent([
          { kind: 'deployed', at: AT, releaseId: R1, place: 'draft' },
          { kind: 'deploy-failed', at: AT, releaseId: R1, place: 'trying-out' },
          { kind: 'changed', at: AT },
        ]),
        agent([
          { kind: 'deployed', at: AT, releaseId: R2, place: 'students' },
          {
            kind: 'asked',
            at: AT,
            pendingActionId: 'p1',
            action: 'release:promote',
            object: {
              kind: 'deploy',
              release: { id: 'r3', commitSha: 'b'.repeat(40) },
              environment: env,
            },
            expiresAt: null,
            answer: null,
          },
          {
            kind: 'asked',
            at: AT,
            pendingActionId: 'p2',
            action: 'release:promote',
            object: {
              kind: 'deploy',
              release: { id: 'r4', commitSha: null },
              environment: env,
            },
            expiresAt: null,
            answer: null,
          },
        ]),
      ]),
    ).toEqual([R1, R2, 'r3'])
  })
})

describe('dayHeading: Today, Yesterday, or the day', () => {
  /** 9:00am in Vancouver, Saturday 10 October 2026. */
  const NOW = new Date('2026-10-10T16:00:00Z')
  it('in the person’s own zone', () => {
    expect(dayHeading('2026-10-10T15:00:00Z', NOW, TZ)).toBe('Today')
    // 11:30pm on the 9th in Vancouver, though the 10th in UTC.
    expect(dayHeading('2026-10-10T06:30:00Z', NOW, TZ)).toBe('Yesterday')
    expect(dayHeading('2026-10-08T18:00:00Z', NOW, TZ)).toBe('Thursday 8 October')
    expect(dayHeading('2025-12-31T20:00:00Z', NOW, TZ)).toBe('Wednesday 31 December 2025')
  })
})
