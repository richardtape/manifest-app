import type { Happening, Line, Need } from '@manifest-app/server/progress'
import { describe, expect, it } from 'vitest'
import { words } from '../../words.js'
import { machineryIn } from '../machinery.js'
import {
  clockWords,
  dayWords,
  howLongWords,
  lineWords,
  linesByDay,
  needWords,
  needsStillTrue,
  type PageNeed,
} from './lines.js'

/**
 * F6 TASK 9: A HAPPENING IN WORDS (Decision 1: words are made at reading, here), and what needs
 * the person, in words with its button. Pure. Times in the person's own time zone (F5's dates).
 */
const TZ = 'America/Vancouver'
const AT = '2026-10-01T17:03:00.000Z' // 10:03am in Vancouver
const line = (
  happening: Happening,
  who: string | null = null,
  whom: string | null = null,
  administrator: Line['administrator'] = null,
): Line => ({
  id: 'e1',
  at: AT,
  happening,
  who,
  whom,
  administrator,
})
const l = words.keeping.lines

describe('clockWords, dayWords and howLongWords', () => {
  it('a time is "10:03am", a day "1 October", in the zone given', () => {
    expect(clockWords(AT, TZ)).toBe('10:03am')
    expect(dayWords(AT, TZ)).toBe('1 October')
    expect(dayWords('2026-10-02T06:30:00.000Z', TZ)).toBe('1 October')
  })

  it.each([
    ['2026-10-01T17:03:00.000Z', '2026-10-01T17:07:00.000Z', '4 minutes'],
    ['2026-10-01T17:03:00.000Z', '2026-10-01T17:03:20.000Z', '1 minute'],
    ['2026-10-01T17:03:00.000Z', '2026-10-01T18:03:00.000Z', '1 hour'],
    ['2026-10-01T17:03:00.000Z', '2026-10-01T19:05:00.000Z', '2 hours and 2 minutes'],
  ])('from %s to %s is %s', (from, to, said) => {
    expect(howLongWords(from, to)).toBe(said)
  })
})

describe('lineWords: every happening (the table in Words proposed for Rich)', () => {
  it.each<[string, Happening, string]>([
    ['went live', { kind: 'went-live', instanceId: 'i' }, l.wentLive],
    [
      'a new version',
      { kind: 'reached-students', instanceId: 'i', releaseId: 'r' },
      l.reachedStudents,
    ],
    [
      'a change failed',
      { kind: 'change-failed', incidentId: 'n', releaseId: 'r' },
      l.changeFailed,
    ],
    ['signed off', { kind: 'signed-off', releaseId: 'r' }, l.signedOff],
    ['turned down', { kind: 'turned-down', releaseId: 'r' }, l.turnedDown],
    ['a dry run passed', { kind: 'dry-run', passed: true }, l.dryRunPassed],
    ['a dry run failed', { kind: 'dry-run', passed: false }, l.dryRunFailed],
    // M280: Rich's words of 2026-10-16 (manifest c3c25955), apostrophes curly.
    [
      'a test with everyone at once kept up',
      { kind: 'load-rehearsal', passed: true },
      'The test with everyone at once kept up',
    ],
    [
      'a test with everyone at once didn’t keep up',
      { kind: 'load-rehearsal', passed: false },
      'The test with everyone at once didn’t keep up',
    ],
    // F5b sitting 3's Step 0 (FE-46): the owner's send is to the Manifest team, whose submission
    // sends it on to UBC, or who hand it back. Rich's words (the plan's (S0), "All three defaults",
    // 2026-10-01 ~22:35 PDT), but the hand-back's, ours.
    [
      'sent to the team (identity)',
      { kind: 'sent', to: 'identity' },
      'The request was sent to the Manifest team',
    ],
    [
      'sent to the team (privacy)',
      { kind: 'sent', to: 'privacy' },
      'The privacy assessment was sent to the Manifest team',
    ],
    [
      'sent on to identity',
      { kind: 'submitted', to: 'identity' },
      "The Manifest team sent it on to UBC's identity team",
    ],
    [
      'sent on to privacy',
      { kind: 'submitted', to: 'privacy' },
      "The Manifest team sent it on to UBC's Privacy Office",
    ],
    [
      'handed back (identity)',
      { kind: 'returned', to: 'identity' },
      'The Manifest team handed the request back',
    ],
    [
      'handed back (privacy)',
      { kind: 'returned', to: 'privacy' },
      'The Manifest team handed the privacy assessment back',
    ],
    [
      'registered',
      { kind: 'answered', by: 'identity', state: 'active' },
      l.identityRegistered,
    ],
    [
      'a change asked',
      { kind: 'answered', by: 'identity', state: 'change_requested' },
      l.identityChange,
    ],
    [
      'identity answered',
      { kind: 'answered', by: 'identity', state: 'rejected' },
      l.identityAnswered,
    ],
    [
      'privacy approved',
      { kind: 'answered', by: 'privacy', state: 'approved' },
      l.privacyApproved,
    ],
    [
      'privacy answered',
      { kind: 'answered', by: 'privacy', state: 'rejected' },
      l.privacyAnswered,
    ],
    ['switched off', { kind: 'switched-off', by: null }, l.switchedOff],
    ['switched on', { kind: 'switched-on', by: null }, l.switchedOn],
    [
      'renamed',
      { kind: 'renamed', from: 'Old name', to: 'New', by: null },
      'Renamed from Old name',
    ],
    ['unreachable', { kind: 'unreachable', from: AT }, l.unreachable],
    [
      'answering again',
      { kind: 'answering-again', from: AT, to: '2026-10-01T17:07:00.000Z' },
      'Answering again. It was down for 4 minutes.',
    ],
    // W7 (Rich, manifest 8e04181), ours, for Rich: replacing stopped while the rest still serve.
    [
      'running one copy short',
      { kind: 'one-short', from: AT },
      'One of its copies kept stopping, so we stopped starting it again. Your students could still reach it.',
    ],
    // A2's (i), ours, for Rich: where, as the page says each address; never the models' names.
    [
      'a model withdrawn for the students',
      { kind: 'models-withdrawn', environment: 'production', revoked: false },
      'A model it uses for your students is no longer allowed with the information it holds',
    ],
    [
      'every model withdrawn on trying-out',
      { kind: 'models-withdrawn', environment: 'staging', revoked: true },
      'Its AI stopped working on your trying-out address: the models it uses are no longer allowed with the information it holds',
    ],
    [
      'a model withdrawn on the draft',
      { kind: 'models-withdrawn', environment: 'sandbox', revoked: false },
      'A model it uses on your draft address is no longer allowed with the information it holds',
    ],
  ])('%s', (_name, happening, said) => {
    expect(lineWords(line(happening), TZ)).toBe(said)
  })

  it('a member’s line names its member by whom, and who did it when we know', () => {
    const added = {
      kind: 'member-added',
      userId: 'u',
      role: 'collaborator',
      previousRole: null,
      by: 'a',
    } as const
    expect(lineWords(line(added, null, 'Dan New'))).toBe('Dan New was added')
    expect(lineWords(line(added, 'Alice', 'Dan New'))).toBe('Alice added Dan New')
    const promoted = { ...added, role: 'owner', previousRole: 'collaborator' } as const
    expect(lineWords(line(promoted, null, 'Dan New'))).toBe('Dan New is now an owner')
    expect(
      lineWords(
        line(
          { ...promoted, role: 'collaborator', previousRole: 'owner' },
          'Alice',
          'Dan',
        ),
      ),
    ).toBe('Alice made Dan a helper')
    const removed = { kind: 'member-removed', userId: 'u', by: 'a' } as const
    // (S3) a member removed is no longer kept: "Someone".
    expect(lineWords(line(removed))).toBe('Someone was taken off it')
    expect(lineWords(line(removed, 'Alice', 'Bob'))).toBe('Alice took Bob off it')
  })

  it('switching and renaming say who, when we know', () => {
    expect(lineWords(line({ kind: 'switched-off', by: 'a' }, 'Alice'))).toBe(
      'Alice switched it off',
    )
    expect(lineWords(line({ kind: 'switched-on', by: 'a' }, 'Alice'))).toBe(
      'Alice switched it back on',
    )
    expect(
      lineWords(line({ kind: 'renamed', from: 'Old', to: 'New', by: 'a' }, 'Alice')),
    ).toBe('Alice renamed it from Old')
  })

  it('a platform administrator who is not a member (the adoption note’s question 10): named as the platform names them, and their reason in their own words', () => {
    const op = { name: 'Operator One', reason: 'Rotating a key that leaked' }
    const said = (what: string) =>
      `Operator One, a Manifest administrator, ${what}, and said: ‘Rotating a key that leaked’`
    expect(lineWords(line({ kind: 'switched-off', by: 'o' }, null, null, op))).toBe(
      said('switched it off'),
    )
    expect(lineWords(line({ kind: 'switched-on', by: 'o' }, null, null, op))).toBe(
      said('switched it back on'),
    )
    expect(
      lineWords(
        line({ kind: 'renamed', from: 'Old', to: 'New', by: 'o' }, null, null, op),
      ),
    ).toBe(said('renamed it from Old'))
    const added = {
      kind: 'member-added',
      userId: 'u',
      role: 'collaborator',
      previousRole: null,
      by: 'o',
    } as const
    expect(lineWords(line(added, null, 'Dan New', op))).toBe(said('added Dan New'))
    expect(
      lineWords(
        line({ ...added, role: 'owner', previousRole: 'collaborator' }, null, 'Dan', op),
      ),
    ).toBe(said('made Dan an owner'))
    expect(
      lineWords(line({ kind: 'member-removed', userId: 'u', by: 'o' }, null, null, op)),
    ).toBe(said('took Someone off it'))
    expect(lineWords(line({ kind: 'worked-on' }, null, null, op))).toBe(
      said('worked on it'),
    )
  })

  it('a line from a server older than the question 10, with no administrator field, says what it said (the review)', () => {
    const old = { ...line({ kind: 'switched-off', by: 'a' }, 'Alice') } as Partial<Line>
    delete old.administrator
    expect(lineWords(old as Line)).toBe('Alice switched it off')
  })

  it('the administrator is said, not the member, when both are known (a helper acting beyond their role, the platform’s Task 15)', () => {
    expect(
      lineWords(
        line({ kind: 'switched-off', by: 'd' }, 'Dana Helper', null, {
          name: 'Dana Helper',
          reason: 'Asked by the owner',
        }),
      ),
    ).toBe(
      'Dana Helper, a Manifest administrator, switched it off, and said: ‘Asked by the owner’',
    )
  })

  it('no machinery in any of them (C3)', () => {
    const all: Happening[] = [
      { kind: 'went-live', instanceId: 'i' },
      { kind: 'reached-students', instanceId: 'i', releaseId: 'r' },
      { kind: 'change-failed', incidentId: 'n', releaseId: 'r' },
      { kind: 'unreachable', from: AT },
      { kind: 'answering-again', from: AT, to: AT },
      { kind: 'answered', by: 'identity', state: 'active' },
      { kind: 'models-withdrawn', environment: 'production', revoked: true },
      { kind: 'models-withdrawn', environment: 'staging', revoked: false },
      { kind: 'models-withdrawn', environment: 'sandbox', revoked: true },
    ]
    expect(machineryIn(all.map((h) => lineWords(line(h))).join(' '))).toEqual([])
    const op = { name: 'Operator One', reason: 'Asked by the owner' }
    expect(machineryIn(lineWords(line({ kind: 'worked-on' }, null, null, op)))).toEqual(
      [],
    )
  })
})

describe('linesByDay: the history grouped by day, newest first, in the person’s zone', () => {
  it('lines on the same Vancouver day share it; the order is kept', () => {
    const at = (iso: string, id: string): Line => ({
      ...line({ kind: 'went-live', instanceId: 'i' }),
      at: iso,
      id,
    })
    const grouped = linesByDay(
      [
        at('2026-10-02T18:00:00.000Z', 'c'),
        at('2026-10-02T06:00:00.000Z', 'b'),
        at('2026-10-01T18:00:00.000Z', 'a'),
      ],
      TZ,
    )
    expect(grouped.map((g) => [g.day, g.lines.map((x) => x.id)])).toEqual([
      ['2 October', ['c']],
      ['1 October', ['b', 'a']],
    ])
  })
})

describe('needWords: each need, its sentence and its button', () => {
  const app = { projectId: 'p', name: 'Reading responses', slug: 'reading-responses' }
  const b = words.keeping.band
  it('a question: Open it, to the conversation', () => {
    const need: Need = {
      kind: 'question',
      app,
      conversationId: 'c 1',
      title: 'Word count',
      since: AT,
    }
    expect(needWords(need, TZ)).toEqual({
      says: b.question('Reading responses'),
      button: { label: b.open, href: '/apps/reading-responses/conversations/c%201' },
    })
  })

  it('down, to an owner: Start it again', () => {
    const need: Need = {
      kind: 'down',
      app,
      from: AT,
      owner: true,
      replacing: false,
      stopped: null,
    }
    expect(needWords(need, TZ)).toEqual({
      says: `${b.down('Reading responses', '10:03am')} ${b.downOwner}`,
      button: { label: b.startAgain, href: '/apps/reading-responses' },
    })
  })

  it("contract 1.9.0: down while the platform starts it again (FE-4's overlap): we say so, and nobody is offered the press", () => {
    for (const owner of [true, false]) {
      const need: Need = {
        kind: 'down',
        app,
        from: AT,
        owner,
        replacing: true,
        stopped: null,
      }
      expect(needWords(need, TZ)).toEqual({
        says: `${b.down('Reading responses', '10:03am')} We're starting it again.`,
        button: null,
      })
    }
  })

  it('contract 1.9.0: down after the platform stopped replacing it (manifest 3a94028): the stop, never "usually fixes it"; the owner to their agent, then Start it again', () => {
    const stopped = { incidentId: 'n-stop' }
    expect(
      needWords(
        { kind: 'down', app, from: AT, owner: true, replacing: false, stopped },
        TZ,
      ),
    ).toEqual({
      says: "Reading responses: your students can't reach it, since 10:03am. It kept stopping, so we stopped starting it again. Give it to your agent, then start it again once it’s changed.",
      button: { label: 'Give this to your agent', href: '/apps/reading-responses' },
    })
    expect(
      needWords(
        { kind: 'down', app, from: AT, owner: false, replacing: false, stopped },
        TZ,
      ),
    ).toEqual({
      says: "Reading responses: your students can't reach it, since 10:03am. It kept stopping, so we stopped starting it again. An owner can start it again.",
      button: null,
    })
  })

  it('down, to a helper (Review Focus 5): no button, and who can', () => {
    const need: Need = {
      kind: 'down',
      app,
      from: AT,
      owner: false,
      replacing: false,
      stopped: null,
    }
    expect(needWords(need, TZ)).toEqual({
      says: `${b.down('Reading responses', '10:03am')} ${b.downHelper}`,
      button: null,
    })
  })

  it('answering again: What happened?, with how long', () => {
    const need: Need = {
      kind: 'answering-again',
      app,
      from: AT,
      to: '2026-10-01T17:07:00.000Z',
    }
    expect(needWords(need, TZ)).toEqual({
      says: 'Reading responses: answering again since 10:07am. It was down for 4 minutes.',
      button: { label: b.whatHappened, href: '/apps/reading-responses' },
    })
  })

  it('a change that didn’t go live: Give this to your agent', () => {
    const need: Need = {
      kind: 'change-failed',
      app,
      incidentId: 'n',
      at: AT,
      owner: false,
    }
    expect(needWords(need, TZ)).toEqual({
      says: b.changeFailed('Reading responses'),
      button: { label: b.giveIt, href: '/apps/reading-responses/preview?tab=students' },
    })
  })

  it('the page’s own: something on its way to the students needs them, Going live', () => {
    expect(needWords({ kind: 'going-live', app }, TZ)).toEqual({
      says: b.goingLive('Reading responses'),
      button: { label: b.goingLiveButton, href: '/apps/reading-responses/going-live' },
    })
  })

  const asks = (owner: boolean): Extract<Need, { kind: 'agent-asks' }> => ({
    kind: 'agent-asks',
    app,
    pendingActionId: 'q',
    tokenId: 't',
    action: 'members:manage',
    at: AT,
    expiresAt: '2026-10-02T17:03:00.000Z',
    owner,
    whose: 'yours',
  })

  it('their agent’s question (F6b Task 12), to an owner: Agents, where it is answered', () => {
    const need = asks(true)
    expect(needWords(need, TZ)).toEqual({
      says: 'Reading responses: your agent is asking something.',
      button: { label: 'Agents', href: '/apps/reading-responses/agents' },
    })
    // m132 (Rich's words for m129): another's by name; one whose maker we cannot name, an agent.
    expect(needWords({ ...need, whose: { name: 'Sam Helper' } }, TZ).says).toBe(
      "Reading responses: Sam Helper's agent is asking something.",
    )
    expect(needWords({ ...need, whose: { name: null } }, TZ).says).toBe(
      'Reading responses: an agent is asking something.',
    )
    expect(machineryIn(needWords(need, TZ).says)).toEqual([])
  })

  it.each(['yours', { name: 'Sam Helper' }, { name: null }] as const)(
    'their agent’s question, to a helper: an owner answers it, and no button (m109, Rich’s words): %o',
    (whose) => {
      const said = needWords({ ...asks(false), whose }, TZ)
      expect(said).toEqual({
        says: "Reading responses: an agent is waiting for an owner's answer.",
        button: null,
      })
      expect(machineryIn(said.says)).toEqual([])
    },
  )
})

describe('needsStillTrue: a switched-off app’s needs are its questions alone (the whole-branch review’s I1)', () => {
  const off = { projectId: 'off', name: 'Reading responses', slug: 'reading-responses' }
  const on = { projectId: 'on', name: 'Class check-ins', slug: 'class-check-ins' }
  const needs: PageNeed[] = [
    { kind: 'down', app: off, from: AT, owner: true, replacing: false, stopped: null },
    { kind: 'answering-again', app: off, from: AT, to: '2026-10-01T17:07:00.000Z' },
    { kind: 'change-failed', app: off, incidentId: 'n', at: AT, owner: true },
    { kind: 'going-live', app: off },
    { kind: 'question', app: off, conversationId: 'c', title: 'Word count', since: AT },
    { kind: 'down', app: on, from: AT, owner: true, replacing: false, stopped: null },
    // F6b Task 12: a switch-off revokes every token, so nothing could be said yes to.
    {
      kind: 'agent-asks',
      app: off,
      pendingActionId: 'q',
      tokenId: 't',
      action: 'members:manage',
      at: AT,
      expiresAt: '2026-10-02T17:03:00.000Z',
      owner: true,
      whose: 'yours',
    },
  ]

  it('switched off (the platform’s state, which our server cannot see: S1, M4): its questions alone; another app’s, all', () => {
    expect(needsStillTrue(needs, (projectId) => projectId === 'off')).toEqual([
      needs[4],
      needs[5],
    ])
  })

  it('nothing switched off: every need', () => {
    expect(needsStillTrue(needs, () => false)).toEqual(needs)
  })
})
