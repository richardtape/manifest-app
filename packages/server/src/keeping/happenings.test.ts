import { describe, expect, it } from 'vitest'
import type { Happening } from '../api/progress.js'
import type { HistoryEntry, KeptMember } from '../store/keeping.js'
import {
  asksFor,
  changeAskedOf,
  changeWaitsOf,
  exitIncidentIn,
  exitedOf,
  fromOf,
  gapsOf,
  happeningOf,
  linesOf,
  questionsOf,
  replacingOf,
  shortSinceOf,
  stoppedOf,
} from './happenings.js'

/**
 * F6 TASK 4: WHAT HAPPENED, AS A PERSON READS IT. `history` keeps each event as the platform sent
 * it (Decision 1); `happeningOf` reads one into a typed happening, and `linesOf` chooses the lines
 * (Decision 2). Every `machineDetail` here is as sitting 1 measured it on 7100 (M2), or, where
 * nothing made one, as the platform's own examples write it (`observability/examples.ts`).
 */
const P = '11111111-1111-4111-8111-111111111111'
const ALICE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BOB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const STRANGER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const R1 = 'r1000000-0000-4000-8000-000000000001'
const R2 = 'r2000000-0000-4000-8000-000000000002'
const I_DRY = 'i0000000-0000-4000-8000-0000000000d1'
const I1 = 'i1000000-0000-4000-8000-000000000001'
const I2 = 'i2000000-0000-4000-8000-000000000002'
const I3 = 'i3000000-0000-4000-8000-000000000003'
const INC = 'n1000000-0000-4000-8000-000000000001'

let counter = 0
const entry = (
  type: string,
  detail: unknown,
  at = '2026-10-01T17:00:00.000Z',
): HistoryEntry => ({
  id: `e${++counter}`,
  projectId: P,
  at,
  type,
  detail,
})

const healthy = (environment: string, instanceId: string, releaseId: string) => ({
  state: 'healthy',
  releaseId,
  instanceId,
  environment,
  environmentId: 'env-1',
})

const MEMBERS: KeptMember[] = [
  { userId: ALICE, role: 'owner', displayName: 'Alice Owner', email: 'alice@ubc.ca' },
  { userId: BOB, role: 'collaborator', displayName: 'Bob Helper', email: 'bob@ubc.ca' },
]

describe('happeningOf: an entry, as the platform sent it, read into what happened', () => {
  const cases: [string, unknown, Happening | null][] = [
    [
      'project.launched',
      { releaseId: R1, instanceId: I1, imageDigest: 'sha256:0123456789ab' },
      { kind: 'went-live', instanceId: I1 },
    ],
    [
      'instance.healthy',
      healthy('production', I1, R1),
      { kind: 'reached-students', instanceId: I1, releaseId: R1 },
    ],
    ['instance.healthy', healthy('staging', I1, R1), null],
    ['instance.healthy', healthy('sandbox', I1, R1), null],
    [
      'incident.opened',
      { incidentId: INC, instanceId: I1, releaseId: R1, environment: 'production' },
      { kind: 'change-failed', incidentId: INC, releaseId: R1 },
    ],
    [
      'incident.opened',
      { incidentId: INC, instanceId: I1, releaseId: R1, environment: 'staging' },
      null,
    ],
    [
      'release.approved',
      { decision: 'approved', releaseId: R1, imageDigest: 'sha256:0123456789ab' },
      { kind: 'signed-off', releaseId: R1 },
    ],
    [
      'release.approval_rejected',
      { decision: 'rejected', releaseId: R1, imageDigest: 'sha256:0123456789ab' },
      { kind: 'turned-down', releaseId: R1 },
    ],
    [
      'rehearsal.completed',
      { passed: true, releaseId: R1, rehearsalId: 'h1', attributeCount: 2 },
      { kind: 'dry-run', passed: true },
    ],
    [
      'rehearsal.completed',
      { passed: false, releaseId: R1, rehearsalId: 'h1', attributeCount: 2 },
      { kind: 'dry-run', passed: false },
    ],
    // M280: a test with everyone at once that was judged; one that could not finish is no line (none approved).
    [
      'load_rehearsal.completed',
      {
        loadRehearsalId: 'l1',
        releaseId: R1,
        state: 'passed',
        p95Ms: 12.4,
        answeredRatio: 1,
        reason: '100% of requests answered, p95 0.01 s',
      },
      { kind: 'load-rehearsal', passed: true },
    ],
    [
      'load_rehearsal.completed',
      {
        loadRehearsalId: 'l1',
        releaseId: R1,
        state: 'failed',
        p95Ms: 12.4,
        answeredRatio: 1,
        reason: '100% of requests answered, p95 0.01 s',
      },
      { kind: 'load-rehearsal', passed: false },
    ],
    [
      'load_rehearsal.completed',
      {
        loadRehearsalId: 'l1',
        releaseId: R1,
        state: 'teardown_failed',
        p95Ms: 12.4,
        answeredRatio: 1,
        reason: '100% of requests answered, p95 0.01 s',
      },
      null,
    ],
    [
      'load_rehearsal.completed',
      {
        loadRehearsalId: 'l1',
        releaseId: R1,
        state: 'abandoned',
        p95Ms: 12.4,
        answeredRatio: 1,
        reason: '100% of requests answered, p95 0.01 s',
      },
      null,
    ],
    // F5b sitting 3's Step 0 (S0), FE-46 as it landed (contract 1.8.0, manifest 1d4c8da): the
    // owner's send goes to the Manifest team (`….sent`); the team submits it to UBC (`….submitted`),
    // or hands it back (`….returned`). The details are the platform's own examples.
    [
      'iam_registration.sent',
      { environment: 'staging', sentFrom: 'draft' },
      { kind: 'sent', to: 'identity' },
    ],
    ['privacy_assessment.sent', { gapCount: 7 }, { kind: 'sent', to: 'privacy' }],
    [
      'iam_registration.submitted',
      {
        environment: 'staging',
        sentAt: '2026-09-29',
        externalTicketRef: 'IAM-1',
        changeRequest: false,
      },
      { kind: 'submitted', to: 'identity' },
    ],
    [
      'privacy_assessment.submitted',
      { sentAt: '2026-09-22', externalTicketRef: 'PIA-2026-0088' },
      { kind: 'submitted', to: 'privacy' },
    ],
    [
      'iam_registration.returned',
      { environment: 'production', to: 'change_requested' },
      { kind: 'returned', to: 'identity', environment: 'production' },
    ],
    // m171: which registration came back, the trying-out address's or the students'.
    [
      'iam_registration.returned',
      { environment: 'staging', to: 'draft' },
      { kind: 'returned', to: 'identity', environment: 'staging' },
    ],
    ['privacy_assessment.returned', { to: 'draft' }, { kind: 'returned', to: 'privacy' }],
    // FE-47: a change to a live registration handed back returns it to `active`, unchanged.
    [
      'iam_registration.returned',
      { environment: 'production', to: 'active' },
      { kind: 'returned', to: 'identity', change: true, environment: 'production' },
    ],
    [
      'iam_registration.recorded',
      {
        state: 'active',
        entityId: 'https://manifest.internal/sp/f6-watch/production',
        environment: 'production',
        attributeCount: 2,
        externalTicketRef: 'IAM-1',
      },
      { kind: 'answered', by: 'identity', state: 'active', environment: 'production' },
    ],
    // FE-59 (contract 1.9.0, the review of W4's Issue 5): a change an administrator filed with UBC from
    // the live registration is the Manifest team sending it on, never UBC asking.
    [
      'iam_registration.recorded',
      {
        state: 'change_requested',
        environment: 'production',
        externalTicketRef: 'IAM-2',
        changeRequestedFrom: 'active',
      },
      { kind: 'submitted', to: 'identity' },
    ],
    [
      'iam_registration.recorded',
      { state: 'change_requested', environment: 'production', externalTicketRef: null },
      {
        kind: 'answered',
        by: 'identity',
        state: 'change_requested',
        environment: 'production',
      },
    ],
    [
      'privacy_assessment.recorded',
      { state: 'approved', externalTicketRef: 'PIA-1' },
      { kind: 'answered', by: 'privacy', state: 'approved' },
    ],
    // An administrator recording that it was SENT to UBC is not UBC answering: no long wait is over.
    // Since FE-46 that record is the Manifest team's own (the platform's Decision 4 keeps it).
    [
      'iam_registration.recorded',
      { state: 'submitted', environment: 'staging', externalTicketRef: 'IAM-1' },
      { kind: 'submitted', to: 'identity' },
    ],
    [
      'privacy_assessment.recorded',
      { state: 'submitted', externalTicketRef: 'PIA-1' },
      { kind: 'submitted', to: 'privacy' },
    ],
    // The member is `memberId`; `userId` is who acted (the platform's examples).
    [
      'member.added',
      {
        memberId: BOB,
        role: 'collaborator',
        previousRole: null,
        via: 'session',
        userId: ALICE,
        tokenId: null,
      },
      {
        kind: 'member-added',
        userId: BOB,
        role: 'collaborator',
        previousRole: null,
        by: ALICE,
      },
    ],
    [
      'member.added',
      {
        memberId: BOB,
        role: 'owner',
        previousRole: 'collaborator',
        via: 'session',
        userId: ALICE,
      },
      {
        kind: 'member-added',
        userId: BOB,
        role: 'owner',
        previousRole: 'collaborator',
        by: ALICE,
      },
    ],
    [
      'member.removed',
      {
        memberId: BOB,
        tokensRevoked: 1,
        sessionsEnded: 1,
        via: 'session',
        userId: ALICE,
        tokenId: null,
      },
      { kind: 'member-removed', userId: BOB, by: ALICE },
    ],
    [
      'project.archived',
      { via: 'session', userId: ALICE, tokenId: null },
      { kind: 'switched-off', by: ALICE },
    ],
    [
      'project.restored',
      { via: 'session', userId: BOB, tokenId: null },
      { kind: 'switched-on', by: BOB },
    ],
    [
      'project.renamed',
      {
        from: 'f6-watch',
        to: 'Reading responses',
        via: 'session',
        userId: ALICE,
        tokenId: null,
      },
      { kind: 'renamed', from: 'f6-watch', to: 'Reading responses', by: ALICE },
    ],
    // Who acted is read where it is; an action with none (an administrator's, say) is nobody's.
    ['project.archived', {}, { kind: 'switched-off', by: null }],
    [
      'keeping.unreachable',
      { from: '2026-10-01T17:03:00.000Z' },
      { kind: 'unreachable', from: '2026-10-01T17:03:00.000Z' },
    ],
    [
      'keeping.answering',
      { from: '2026-10-01T17:03:00.000Z', to: '2026-10-01T17:07:00.000Z' },
      {
        kind: 'answering-again',
        from: '2026-10-01T17:03:00.000Z',
        to: '2026-10-01T17:07:00.000Z',
      },
    ],
    // A2's (i) (Rich, 2026-10-13 ~18:14: yes): a model the app's own AI uses, withdrawn at the
    // platform's start, as the platform's example writes it: narrowed, or revoked when none is left.
    [
      'ai.models_withdrawn',
      {
        instanceId: I1,
        environment: 'production',
        withdrawn: ['ubc-gpt-mini'],
        models: ['default-chat-onprem'],
        revoked: false,
      },
      { kind: 'models-withdrawn', environment: 'production', revoked: false },
    ],
    [
      'ai.models_withdrawn',
      {
        instanceId: I1,
        environment: 'staging',
        withdrawn: ['default-chat'],
        models: [],
        revoked: true,
      },
      { kind: 'models-withdrawn', environment: 'staging', revoked: true },
    ],
    [
      'ai.models_withdrawn',
      {
        instanceId: I1,
        environment: 'sandbox',
        withdrawn: ['x'],
        models: [],
        revoked: true,
      },
      { kind: 'models-withdrawn', environment: 'sandbox', revoked: true },
    ],
    // Never a line: machinery, drafts, sign-on, our own bookkeeping, and what a newer contract adds.
    [
      'iam_registration.drafted',
      { environment: 'staging', entityId: 'x', fromCommit: 'abc', attributeCount: 2 },
      null,
    ],
    ['privacy_assessment.drafted', {}, null],
    ['sso.registered', { environment: 'production' }, null],
    ['build.succeeded', { buildId: 'b1' }, null],
    ['build.started', { buildId: 'b1' }, null],
    ['token.minted', { tokenId: 't1' }, null],
    ['instance.retired', { instanceId: I1 }, null],
    [
      'keeping.gap',
      { from: '2026-10-01T10:00:00.000Z', to: '2026-10-02T10:00:00.000Z' },
      null,
    ],
    ['keeping.stopped', {}, null],
    ['approval.requested', { releaseId: R1 }, null],
    ['project.deleted', { via: 'session', userId: ALICE, tokenId: null }, null],
    // A detail missing what the happening needs is no happening, never a crash.
    ['project.launched', {}, null],
    ['instance.healthy', null, null],
    ['instance.healthy', { environment: 'production', instanceId: I1 }, null],
    ['incident.opened', { environment: 'production', releaseId: R1 }, null],
    ['release.approved', 'not an object', null],
    ['rehearsal.completed', { passed: 'yes' }, null],
    ['load_rehearsal.completed', { loadRehearsalId: 'l1' }, null],
    ['load_rehearsal.completed', { state: 'running' }, null],
    ['iam_registration.recorded', { environment: 'production' }, null],
    ['member.added', { memberId: BOB, role: 'administrator', userId: ALICE }, null],
    ['member.added', { role: 'owner', previousRole: null, userId: ALICE }, null],
    ['member.removed', { userId: ALICE }, null],
    ['project.renamed', { from: 'a' }, null],
    ['keeping.unreachable', {}, null],
    ['keeping.answering', { from: '2026-10-01T17:03:00.000Z' }, null],
    ['ai.models_withdrawn', { environment: 'production', withdrawn: ['x'] }, null],
    ['ai.models_withdrawn', { environment: 'elsewhere', revoked: false }, null],
    ['ai.key_rotated', { environment: 'production', models: ['default-chat'] }, null],
  ]

  it.each(cases)('%s %j', (type, detail, want) => {
    expect(happeningOf(entry(type, detail))).toEqual(want)
  })

  it('member.added with no previousRole field reads it as a first addition', () => {
    expect(
      happeningOf(entry('member.added', { memberId: BOB, role: 'owner', userId: ALICE })),
    ).toEqual({
      kind: 'member-added',
      userId: BOB,
      role: 'owner',
      previousRole: null,
      by: ALICE,
    })
  })
})

describe('linesOf: Decision 2, the lines chosen when read', () => {
  const at = (minute: number) =>
    `2026-10-01T17:${String(minute).padStart(2, '0')}:00.000Z`
  const LAUNCHED_AT = at(10)

  /**
   * A first launch as sitting 1 measured it (M0, M2): the dry run's production instance healthy,
   * then retired; the launch's own instance healthy; then `project.launched` with that instance.
   */
  const launch = (): HistoryEntry[] => [
    entry(
      'rehearsal.completed',
      { passed: true, releaseId: R1, rehearsalId: 'h1' },
      at(1),
    ),
    entry('instance.healthy', healthy('production', I_DRY, R1), at(2)),
    entry('instance.retired', { instanceId: I_DRY }, at(3)),
    entry('release.approved', { decision: 'approved', releaseId: R1 }, at(5)),
    entry('instance.healthy', healthy('production', I1, R1), at(9)),
    entry('project.launched', { releaseId: R1, instanceId: I1 }, LAUNCHED_AT),
  ]

  const kinds = (lines: { happening: Happening }[]) =>
    lines.map((line) => line.happening.kind)

  it("the dry run's production instance before the launch is no line; the launch is one line, went live", () => {
    expect(kinds(linesOf(launch(), MEMBERS, LAUNCHED_AT))).toEqual([
      'went-live',
      'signed-off',
      'dry-run',
    ])
  })

  it("the launch's own healthy is not also a new version, whichever event is held first", () => {
    const entries = [
      entry('project.launched', { releaseId: R1, instanceId: I1 }, at(10)),
      entry('instance.healthy', healthy('production', I1, R1), at(10)),
    ]
    expect(kinds(linesOf(entries, MEMBERS, LAUNCHED_AT))).toEqual(['went-live'])
  })

  it('a later production healthy with a new release is a new version reaching the students', () => {
    const lines = linesOf(
      [...launch(), entry('instance.healthy', healthy('production', I2, R2), at(30))],
      MEMBERS,
      LAUNCHED_AT,
    )
    expect(lines[0]).toEqual({
      id: expect.any(String),
      at: at(30),
      happening: { kind: 'reached-students', instanceId: I2, releaseId: R2 },
      who: null,
      whom: null,
      administrator: null,
    })
  })

  it('a production healthy with the same release as the one before it is a restart: no line', () => {
    const entries = [
      ...launch(),
      entry('instance.healthy', healthy('production', I2, R1), at(30)),
      entry('instance.healthy', healthy('production', I3, R2), at(40)),
      entry('instance.healthy', healthy('production', I2, R2), at(50)),
    ]
    expect(kinds(linesOf(entries, MEMBERS, LAUNCHED_AT))).toEqual([
      'reached-students',
      'went-live',
      'signed-off',
      'dry-run',
    ])
    expect(linesOf(entries, MEMBERS, LAUNCHED_AT)[0]?.at).toBe(at(40))
  })

  it("staging's healthy is never a line", () => {
    const entries = [
      ...launch(),
      entry('instance.healthy', healthy('staging', I2, R2), at(30)),
    ]
    expect(kinds(linesOf(entries, MEMBERS, LAUNCHED_AT))).toEqual([
      'went-live',
      'signed-off',
      'dry-run',
    ])
  })

  it('a second dry run, of a changed version, before the launch is still no new version', () => {
    const entries = [
      entry('instance.healthy', healthy('production', I_DRY, R1), at(2)),
      entry('instance.healthy', healthy('production', I2, R2), at(20)),
    ]
    expect(linesOf(entries, MEMBERS, null)).toEqual([])
  })

  it("the launch held and its own healthy fallen outside the replay: the launch's release is the one before", () => {
    const entries = [
      entry('project.launched', { releaseId: R1, instanceId: I1 }, at(10)),
      entry('instance.healthy', healthy('production', I2, R2), at(30)),
    ]
    expect(kinds(linesOf(entries, MEMBERS, LAUNCHED_AT))).toEqual([
      'reached-students',
      'went-live',
    ])
  })

  it('an app that never launched has no new versions and no failed changes on the live address', () => {
    const entries = [
      entry('instance.healthy', healthy('production', I_DRY, R1), at(2)),
      // A deploy's failure, in the platform's order: after a launch it would be a change (W4's review, Issue 9).
      entry(
        'instance.failed',
        { ...healthy('production', I2, R1), state: 'failed' },
        at(3),
      ),
      entry(
        'incident.opened',
        { incidentId: INC, instanceId: I2, releaseId: R1, environment: 'production' },
        at(4),
      ),
      entry('rehearsal.completed', { passed: false, releaseId: R1 }, at(5)),
    ]
    expect(kinds(linesOf(entries, MEMBERS, null))).toEqual(['dry-run'])
  })

  it('after the launch, a change that failed on the live address is a line', () => {
    const entries = [
      ...launch(),
      // The platform's order for a deploy that failed (release.ts): its members' instance.failed, then
      // the Incident on the one that failed its check (contract 1.9.0 tells an exit's by it).
      entry(
        'instance.failed',
        { ...healthy('production', I3, R2), state: 'failed' },
        at(29),
      ),
      entry(
        'incident.opened',
        { incidentId: INC, instanceId: I3, releaseId: R2, environment: 'production' },
        at(30),
      ),
    ]
    expect(linesOf(entries, MEMBERS, LAUNCHED_AT)[0]?.happening).toEqual({
      kind: 'change-failed',
      incidentId: INC,
      releaseId: R2,
    })
  })

  it("A2's (i): a model withdrawn is a line wherever it was; on the live address, only once it went live", () => {
    const withdrawn = (environment: string, minute: number) =>
      entry(
        'ai.models_withdrawn',
        { instanceId: I1, environment, withdrawn: ['x'], models: [], revoked: true },
        at(minute),
      )
    const before = [withdrawn('production', 4), withdrawn('staging', 5)]
    expect(linesOf(before, MEMBERS, null).map((line) => line.happening)).toEqual([
      { kind: 'models-withdrawn', environment: 'staging', revoked: true },
    ])
    const after = [...launch(), withdrawn('production', 30)]
    expect(linesOf(after, MEMBERS, LAUNCHED_AT)[0]?.happening).toEqual({
      kind: 'models-withdrawn',
      environment: 'production',
      revoked: true,
    })
  })

  /**
   * The replay is the newest 50 (FE-7): a watch begun long after the launch holds no
   * `project.launched`, and the kept app's `launchedAt` says it went live before what we hold.
   * Its first production healthy, with no release held before it, may be a restart: no line.
   */
  it('a watch begun after the launch: the kept launchedAt anchors it, and a release before is needed', () => {
    const entries = [
      entry('instance.healthy', healthy('production', I2, R1), at(30)),
      entry('instance.healthy', healthy('production', I3, R2), at(40)),
    ]
    expect(kinds(linesOf(entries, MEMBERS, LAUNCHED_AT))).toEqual(['reached-students'])
    expect(linesOf(entries, MEMBERS, LAUNCHED_AT)[0]?.at).toBe(at(40))
  })

  it('who acted, and to whom, by the kept members; an id we do not keep is nobody named', () => {
    const entries = [
      entry(
        'member.added',
        { memberId: BOB, role: 'collaborator', previousRole: null, userId: ALICE },
        at(1),
      ),
      entry('project.archived', { via: 'session', userId: STRANGER }, at(2)),
      entry('member.removed', { memberId: STRANGER, userId: BOB }, at(3)),
      entry('release.approved', { decision: 'approved', releaseId: R1 }, at(4)),
    ]
    const lines = linesOf(entries, MEMBERS, null)
    expect(lines.map(({ who, whom }) => ({ who, whom }))).toEqual([
      { who: null, whom: null },
      { who: 'Bob Helper', whom: null },
      { who: null, whom: null },
      { who: 'Alice Owner', whom: 'Bob Helper' },
    ])
  })

  it('newest first, each line its own entry id and time', () => {
    const entries = [
      entry('project.renamed', { from: 'a', to: 'b', userId: ALICE }, at(1)),
      entry('keeping.unreachable', { from: at(20) }, at(20)),
      entry('keeping.answering', { from: at(20), to: at(25) }, at(25)),
    ]
    const lines = linesOf(entries, MEMBERS, null)
    expect(lines.map((line) => [line.id, line.at])).toEqual([
      [entries[2]!.id, at(25)],
      [entries[1]!.id, at(20)],
      [entries[0]!.id, at(1)],
    ])
  })
})

describe("contract 1.9.0: an exit's Incident is never a change that didn't go live (FE-4's overlap, A1)", () => {
  const at = (minute: number) =>
    new Date(Date.UTC(2026, 9, 1, 16, 0) + minute * 60_000).toISOString()
  const LAUNCHED = at(10)
  const live = (): HistoryEntry[] => [
    entry('instance.healthy', healthy('production', I1, R1), at(9)),
    entry('project.launched', { releaseId: R1, instanceId: I1 }, LAUNCHED),
  ]
  const I4 = 'i4000000-0000-4000-8000-000000000004'
  const PERSON = {
    name: 'Alice Owner',
    asAdministrator: false,
    reason: null,
    token: null,
  }
  const failed = (
    instanceId: string,
    releaseId: string,
    minute: number,
    actor: unknown = PERSON,
  ) => ({
    ...entry(
      'instance.failed',
      { ...healthy('production', instanceId, releaseId), state: 'failed' },
      at(minute),
    ),
    actor,
  })
  const opened = (
    instanceId: string,
    releaseId: string,
    minute: number,
    actor: unknown = PERSON,
  ) => ({
    ...entry(
      'incident.opened',
      {
        incidentId: `n-${instanceId}-${minute}`,
        instanceId,
        releaseId,
        environment: 'production',
      },
      at(minute),
    ),
    actor,
  })
  const exited = (
    instanceId: string,
    minute: number,
    replacement: 'scheduled' | 'stopped' = 'scheduled',
    nextInSeconds: number | null = 0,
  ) =>
    entry(
      'instance.exited',
      {
        instanceId,
        releaseId: R1,
        environmentId: 'env-1',
        environment: 'production',
        reason: 'exited',
        exitCode: 137,
        attempt: 1,
        replacement,
        nextInSeconds: replacement === 'stopped' ? null : nextInSeconds,
      },
      at(minute),
    )
  const changes = (entries: HistoryEntry[]) =>
    linesOf(entries, MEMBERS, LAUNCHED).filter(
      (line) => line.happening.kind === 'change-failed',
    )

  it("a deploy that failed (its instance heard failed first) is a change that didn't go live", () =>
    expect(changes([...live(), failed(I3, R2, 20), opened(I3, R2, 21)])).toHaveLength(1))

  it('a member that stopped while it served: its Incident (no instance.failed), then instance.exited, is no line at all', () => {
    const lines = linesOf(
      [...live(), opened(I1, R1, 20, null), exited(I1, 20)],
      MEMBERS,
      LAUNCHED,
    )
    expect(lines.map((line) => line.happening.kind)).toEqual(['went-live'])
  })

  it('replacing stopped, said on the member that exited (exit_stopped): no line', () =>
    expect(
      changes([
        ...live(),
        opened(I1, R1, 20, null),
        exited(I1, 20),
        opened(I1, R1, 31, null),
      ]),
    ).toEqual([]))

  it('an exit with replacing already stopped: no line', () =>
    expect(
      changes([...live(), opened(I1, R1, 20, null), exited(I1, 20, 'stopped')]),
    ).toEqual([]))

  it('a replacement that failed, while the platform replaces (it names nobody): no line', () =>
    expect(
      changes([
        ...live(),
        opened(I1, R1, 20, null),
        exited(I1, 20),
        failed(I4, R1, 21, null),
        opened(I4, R1, 21, null),
      ]),
    ).toEqual([]))

  it("a person's deploy that failed while the platform replaces is still a change that didn't go live", () =>
    expect(
      changes([
        ...live(),
        opened(I1, R1, 20, null),
        exited(I1, 20),
        failed(I4, R2, 21),
        opened(I4, R2, 21),
      ]),
    ).toHaveLength(1))

  it('once the replacement serves, a person’s deploy that failed is a change', () =>
    expect(
      changes([
        ...live(),
        opened(I1, R1, 20, null),
        exited(I1, 20),
        entry('instance.healthy', healthy('production', I2, R1), at(21)),
        failed(I4, R2, 22),
        opened(I4, R2, 22),
      ]),
    ).toHaveLength(1))

  it('a deploy that names nobody is never a change, outside any window too (the platform’s replacement of a member stopped long ago: after a person’s deploy, or a restart; the review’s Issue 3)', () =>
    expect(
      changes([
        ...live(),
        opened(I1, R1, 20, null),
        exited(I1, 20, 'stopped'),
        failed(I4, R1, 50, null),
        opened(I4, R1, 50, null),
      ]),
    ).toEqual([]))
})

describe("contract 1.9.0: replacingOf — the platform is replacing a live member that stopped (FE-4's overlap)", () => {
  const at = (minute: number) => Date.UTC(2026, 9, 1, 16, 0) + minute * 60_000
  const iso = (minute: number) => new Date(at(minute)).toISOString()
  const exited = (
    minute: number,
    replacement = 'scheduled',
    nextInSeconds: number | null = 0,
    instanceId = I1,
  ) =>
    entry(
      'instance.exited',
      {
        instanceId,
        releaseId: R1,
        environmentId: 'env-1',
        environment: 'production',
        reason: 'gone',
        exitCode: null,
        attempt: 1,
        replacement,
        nextInSeconds,
      },
      iso(minute),
    )

  it('nothing exited: not replacing', () => expect(replacingOf([], at(0))).toBe(false))

  it('an exit scheduled: replacing, from the exit until ten minutes past when its replacement starts', () => {
    const entries = [exited(0, 'scheduled', 240)]
    expect(replacingOf(entries, at(1))).toBe(true)
    expect(replacingOf(entries, at(14))).toBe(true)
    expect(replacingOf(entries, at(15))).toBe(false)
  })

  it('the replacement serving (a production instance.healthy) ends it', () =>
    expect(
      replacingOf(
        [exited(0), entry('instance.healthy', healthy('production', I2, R1), iso(1))],
        at(2),
      ),
    ).toBe(false))

  it('a staging or draft healthy does not', () =>
    expect(
      replacingOf(
        [exited(0), entry('instance.healthy', healthy('staging', I2, R1), iso(1))],
        at(2),
      ),
    ).toBe(true))

  it('an exit whose replacing stopped is not replacing', () =>
    expect(replacingOf([exited(0, 'stopped', null)], at(1))).toBe(false))

  it('the stop said later, on the member that exited (exit_stopped): not replacing', () =>
    expect(
      replacingOf(
        [
          exited(0),
          entry(
            'incident.opened',
            {
              incidentId: 'n-2',
              instanceId: I1,
              releaseId: R1,
              environment: 'production',
            },
            iso(6),
          ),
        ],
        at(7),
      ),
    ).toBe(false))

  it("a replacement that failed keeps it replacing, ten minutes from the platform's last word", () => {
    const entries = [
      exited(0),
      {
        ...entry(
          'instance.failed',
          { ...healthy('production', I2, R1), state: 'failed' },
          iso(8),
        ),
        actor: null,
      },
    ]
    expect(replacingOf(entries, at(17))).toBe(true)
    expect(replacingOf(entries, at(19))).toBe(false)
  })

  it('a replacement started with no exit heard (a member stopped long ago, after a person’s deploy or a restart): its nobody-named start is replacing (the review’s Issue 3)', () => {
    const starting = (actor: unknown) => ({
      ...entry(
        'instance.provisioning',
        {
          instanceId: I2,
          releaseId: R1,
          environment: 'production',
          environmentId: 'env-1',
          state: 'provisioning',
        },
        iso(0),
      ),
      actor,
    })
    expect(replacingOf([starting(null)], at(1))).toBe(true)
    expect(
      replacingOf(
        [
          starting({
            name: 'Alice Owner',
            asAdministrator: false,
            reason: null,
            token: null,
          }),
        ],
        at(1),
      ),
    ).toBe(false)
  })

  it('switched off: not replacing', () =>
    expect(replacingOf([exited(0), entry('project.archived', {}, iso(1))], at(2))).toBe(
      false,
    ))
})

describe('contract 1.9.0: stoppedOf — the platform has stopped replacing a live member, and the Incident that says so (manifest 3a94028)', () => {
  const iso = (minute: number) => new Date(Date.UTC(2026, 9, 1, 16, minute)).toISOString()
  const opened = (incidentId: string, instanceId: string, minute: number) =>
    entry(
      'incident.opened',
      { incidentId, instanceId, releaseId: R1, environment: 'production' },
      iso(minute),
    )
  const exited = (instanceId: string, minute: number, replacement: string) =>
    entry(
      'instance.exited',
      {
        instanceId,
        releaseId: R1,
        environmentId: 'env-1',
        environment: 'production',
        reason: 'exited',
        exitCode: 1,
        attempt: replacement === 'stopped' ? 4 : 1,
        replacement,
        nextInSeconds: replacement === 'stopped' ? null : 0,
      },
      iso(minute),
    )

  it('nothing stopped: none', () => {
    expect(stoppedOf([])).toBeNull()
    expect(stoppedOf([opened('n-1', I1, 0), exited(I1, 0, 'scheduled')])).toBeNull()
  })

  it('an exit with replacing stopped: its own Incident, opened just before it', () =>
    expect(stoppedOf([opened('n-1', I1, 0), exited(I1, 0, 'stopped')])).toBe('n-1'))

  it('the stop said later, on the member that exited (exit_stopped): that Incident', () =>
    expect(
      stoppedOf([opened('n-1', I1, 0), exited(I1, 0, 'scheduled'), opened('n-2', I1, 6)]),
    ).toBe('n-2'))

  it('something healthy on production since, or a switch-off, ends it', () => {
    const stopped = [opened('n-1', I1, 0), exited(I1, 0, 'stopped')]
    expect(
      stoppedOf([
        ...stopped,
        entry('instance.healthy', healthy('production', I2, R1), iso(9)),
      ]),
    ).toBeNull()
    expect(stoppedOf([...stopped, entry('project.archived', {}, iso(9))])).toBeNull()
  })

  it('replacing again (a later exit scheduled) ends it', () =>
    expect(
      stoppedOf([
        opened('n-1', I1, 0),
        exited(I1, 0, 'stopped'),
        opened('n-3', I2, 30),
        exited(I2, 30, 'scheduled'),
      ]),
    ).toBeNull())
})

describe('W7 (Rich, manifest 8e04181): shortSinceOf — the stop a set runs short since, by its first Incident', () => {
  const iso = (minute: number) => new Date(Date.UTC(2026, 9, 1, 16, minute)).toISOString()
  const opened = (incidentId: string, instanceId: string, minute: number) =>
    entry(
      'incident.opened',
      { incidentId, instanceId, releaseId: R1, environment: 'production' },
      iso(minute),
    )
  const exited = (instanceId: string, minute: number, replacement: string) =>
    entry(
      'instance.exited',
      {
        instanceId,
        releaseId: R1,
        environmentId: 'env-1',
        environment: 'production',
        reason: 'exited',
        exitCode: 1,
        attempt: replacement === 'stopped' ? 4 : 1,
        replacement,
        nextInSeconds: replacement === 'stopped' ? null : 0,
      },
      iso(minute),
    )

  it('nothing stopped: none', () => {
    expect(shortSinceOf([])).toBeNull()
    expect(shortSinceOf([opened('n-1', I1, 0), exited(I1, 0, 'scheduled')])).toBeNull()
  })

  it('an exit with replacing stopped: its own Incident, and the exit’s time', () =>
    expect(shortSinceOf([opened('n-1', I1, 0), exited(I1, 0, 'stopped')])).toEqual({
      incidentId: 'n-1',
      at: iso(0),
    }))

  it('the stop said later, on the member that exited: that Incident, dated by the member’s exit (the review’s Minor 1: short since then)', () =>
    expect(
      shortSinceOf([
        opened('n-1', I1, 0),
        exited(I1, 0, 'scheduled'),
        opened('n-2', I1, 6),
      ]),
    ).toEqual({ incidentId: 'n-2', at: iso(0) }))

  it('a second member stopping inside the stop is the same stop: still its first Incident', () => {
    const entries = [
      opened('n-1', I1, 0),
      exited(I1, 0, 'stopped'),
      opened('n-2', I2, 20),
      exited(I2, 20, 'stopped'),
    ]
    // The band's agent reads the newest; the stop is still the first.
    expect(stoppedOf(entries)).toBe('n-2')
    expect(shortSinceOf(entries)).toEqual({ incidentId: 'n-1', at: iso(0) })
  })

  it('something healthy on production, replacing again, or a switch-off ends it; the next stop is a new one', () => {
    const stopped = [opened('n-1', I1, 0), exited(I1, 0, 'stopped')]
    for (const end of [
      entry('instance.healthy', healthy('production', I2, R1), iso(9)),
      entry('project.archived', {}, iso(9)),
    ])
      expect(shortSinceOf([...stopped, end])).toBeNull()
    expect(
      shortSinceOf([
        ...stopped,
        entry('instance.healthy', healthy('production', I2, R1), iso(9)),
        opened('n-3', I2, 30),
        exited(I2, 30, 'stopped'),
      ]),
    ).toEqual({ incidentId: 'n-3', at: iso(30) })
    expect(
      shortSinceOf([...stopped, opened('n-3', I2, 30), exited(I2, 30, 'scheduled')]),
    ).toBeNull()
  })

  it('a replacement naming nobody starting ends it (the review): the platform is replacing again', () => {
    const stopped = [opened('n-1', I1, 0), exited(I1, 0, 'stopped')]
    const starting = (actor: unknown) => ({
      ...entry(
        'instance.provisioning',
        { instanceId: I2, releaseId: R1, environment: 'production' },
        iso(9),
      ),
      actor,
    })
    expect(shortSinceOf([...stopped, starting(null)])).toBeNull()
    // A person's deploy starting is not yet a set again: its healthy ends it.
    expect(shortSinceOf([...stopped, starting({ userId: ALICE })])).toEqual({
      incidentId: 'n-1',
      at: iso(0),
    })
  })
})

describe('contract 1.10.0 (FE-62): what an Incident and a deploy are about, read from their events — the order only for an event heard before it', () => {
  const at = (minute: number, second = 0) =>
    new Date(Date.UTC(2026, 9, 1, 16, minute, second)).toISOString()
  const LAUNCHED = at(0)
  const live = (): HistoryEntry[] => [
    entry('instance.healthy', healthy('production', I1, R1), '2026-10-01T15:59:00.000Z'),
    entry('project.launched', { releaseId: R1, instanceId: I1 }, LAUNCHED),
  ]
  const I4 = 'i4000000-0000-4000-8000-000000000004'
  const PERSON = {
    name: 'Alice Owner',
    asAdministrator: false,
    reason: null,
    token: null,
  }
  /** An `incident.opened` as 1.10.0 sends it: its `cause`, and the instance it replaced, if any. */
  const opened = (
    incidentId: string,
    instanceId: string,
    when: string,
    cause: 'deploy' | 'exit' | 'exit_stopped',
    replacing: string | null = null,
    actor: unknown = null,
  ) => ({
    ...entry(
      'incident.opened',
      {
        incidentId,
        instanceId,
        releaseId: R1,
        environment: 'production',
        cause,
        replacing,
      },
      when,
    ),
    actor,
  })
  /** A production deploy's event as 1.10.0 sends it, saying whether it replaces a member. */
  const deploying = (
    type: 'instance.provisioning' | 'instance.starting' | 'instance.failed',
    instanceId: string,
    when: string,
    replacing: string | null,
    actor: unknown = null,
  ) => ({
    ...entry(
      type,
      {
        instanceId,
        releaseId: R1,
        environment: 'production',
        environmentId: 'env-1',
        state: type.slice('instance.'.length),
        replacing,
      },
      when,
    ),
    actor,
  })
  const exited = (
    instanceId: string,
    when: string,
    replacement: 'scheduled' | 'stopped',
  ) =>
    entry(
      'instance.exited',
      {
        instanceId,
        releaseId: R1,
        environmentId: 'env-1',
        environment: 'production',
        reason: 'exited',
        exitCode: 137,
        attempt: 1,
        replacement,
        nextInSeconds: replacement === 'stopped' ? null : 0,
      },
      when,
    )
  const changes = (entries: HistoryEntry[]) =>
    linesOf(entries, MEMBERS, LAUNCHED).filter(
      (line) => line.happening.kind === 'change-failed',
    )

  describe("a change that didn't go live is an Incident that says `cause: deploy` and `replacing: null`", () => {
    it('whoever its event names: a person’s deploy the platform finished after its own restart names nobody, and is still their change (FE-62’s mend)', () =>
      expect(changes([...live(), opened('n-1', I4, at(20), 'deploy')])).toHaveLength(1))

    it('a replacement that never became healthy (`cause: deploy`, `replacing` set) is no change, even naming someone and heard failing first', () =>
      expect(
        changes([
          ...live(),
          deploying('instance.failed', I4, at(20), I1, PERSON),
          opened('n-1', I4, at(20), 'deploy', I1, PERSON),
        ]),
      ).toEqual([]))

    it('an exit’s Incident (`exit`, `exit_stopped`) is no change, even on an instance heard failing in a named deploy', () => {
      for (const cause of ['exit', 'exit_stopped'] as const)
        expect(
          changes([
            ...live(),
            deploying('instance.failed', I4, at(20), null, PERSON),
            opened('n-1', I4, at(21), cause, null, PERSON),
          ]),
        ).toEqual([])
    })

    it('one with no `cause` (heard before 1.10.0) reads by the order, as before: a named deploy’s instance heard failing first', () => {
      const old = (actor: unknown) => ({
        ...entry(
          'incident.opened',
          { incidentId: 'n-1', instanceId: I4, releaseId: R2, environment: 'production' },
          at(21),
        ),
        actor,
      })
      const failing = {
        ...entry(
          'instance.failed',
          { ...healthy('production', I4, R2), state: 'failed' },
          at(20),
        ),
        actor: PERSON,
      }
      expect(changes([...live(), failing, old(PERSON)])).toHaveLength(1)
      expect(changes([...live(), old(PERSON)])).toEqual([])
      expect(changes([...live(), failing, old(null)])).toEqual([])
    })
  })

  describe('replacing, as the deploy’s events say it', () => {
    const now = (minute: number) => Date.parse(at(minute))

    it('a production deploy starting that says it replaces a member is the platform replacing, whoever it names', () => {
      for (const type of ['instance.provisioning', 'instance.starting'] as const)
        expect(replacingOf([deploying(type, I2, at(0), I1, PERSON)], now(1))).toBe(true)
    })

    it('one that says `replacing: null` is a person’s deploy, though it names nobody (after the platform’s restart): not replacing', () => {
      for (const type of ['instance.provisioning', 'instance.starting'] as const)
        expect(replacingOf([deploying(type, I2, at(0), null)], now(1))).toBe(false)
    })

    it('a replacement that failed holds it from its moment, with no exit or start heard; a person’s failure naming nobody does not extend it', () => {
      expect(replacingOf([deploying('instance.failed', I2, at(0), I1)], now(9))).toBe(
        true,
      )
      const scheduled = [exited(I1, at(0), 'scheduled')]
      expect(
        replacingOf(
          [...scheduled, deploying('instance.failed', I4, at(8), null)],
          now(17),
        ),
      ).toBe(false)
      expect(
        replacingOf([...scheduled, deploying('instance.failed', I4, at(8), I1)], now(17)),
      ).toBe(true)
    })

    it('a stop said by its Incident (`exit_stopped`) ends it, its member never heard exiting (the review’s M5)', () =>
      expect(
        replacingOf(
          [
            deploying('instance.provisioning', I2, at(0), I1),
            opened('n-2', I1, at(6), 'exit_stopped'),
          ],
          now(7),
        ),
      ).toBe(false))

    it('an exit’s Incident (`exit`) is the platform replacing, its `instance.exited` missed (the review’s M2)', () =>
      expect(replacingOf([opened('n-1', I1, at(0), 'exit')], now(4))).toBe(true))
  })

  describe('the stop is `exit_stopped`, as its Incident says', () => {
    it('said with its exit unheard (a gap): that Incident, dated by itself', () => {
      const entries = [opened('n-2', I1, at(6), 'exit_stopped')]
      expect(stoppedOf(entries)).toBe('n-2')
      expect(shortSinceOf(entries)).toEqual({ incidentId: 'n-2', at: at(6) })
    })

    it('after failed replacements, its member’s exit heard only as its own Incident (`exit`): dated by that exit', () => {
      const entries = [
        opened('n-1', I1, at(0), 'exit'),
        deploying('instance.failed', I2, at(1), I1),
        opened('n-x', I2, at(1), 'deploy', I1),
        opened('n-2', I1, at(6), 'exit_stopped'),
      ]
      expect(stoppedOf(entries)).toBe('n-2')
      expect(shortSinceOf(entries)).toEqual({ incidentId: 'n-2', at: at(0) })
    })

    it('stopped at the exit (`exit_stopped`, then `instance.exited` `stopped`): dated by the exit itself (W7’s Decision 11)', () => {
      const entries = [
        opened('n-1', I1, at(0, 0), 'exit_stopped'),
        exited(I1, at(0, 2), 'stopped'),
      ]
      expect(stoppedOf(entries)).toBe('n-1')
      expect(shortSinceOf(entries)).toEqual({ incidentId: 'n-1', at: at(0, 2) })
    })

    it('an Incident whose cause is `exit` or `deploy` never says a stop, though on a member heard exiting', () => {
      for (const cause of ['exit', 'deploy'] as const) {
        const entries = [
          opened('n-1', I1, at(0), 'exit'),
          exited(I1, at(0), 'scheduled'),
          opened('n-2', I1, at(6), cause),
        ]
        expect(stoppedOf(entries)).toBeNull()
        expect(shortSinceOf(entries)).toBeNull()
      }
    })
  })

  describe('an exit, as its Incident says it', () => {
    const outage = { from: at(10), to: at(20) }

    it('m198: an exit’s Incident in the outage’s window is its record, its `instance.exited` unheard', () => {
      for (const cause of ['exit', 'exit_stopped'] as const)
        expect(exitIncidentIn([opened('n-1', I1, at(9), cause)], outage)).toBe('n-1')
    })

    it('m198: a deploy’s Incident is no exit’s; one outside the window is not this outage’s', () => {
      expect(exitIncidentIn([opened('n-1', I1, at(12), 'deploy')], outage)).toBeNull()
      expect(exitIncidentIn([opened('n-1', I1, at(5), 'exit')], outage)).toBeNull()
      expect(exitIncidentIn([opened('n-1', I1, at(21), 'exit')], outage)).toBeNull()
    })

    it('m198: before 1.10.0, an exit heard in the window paired with its member’s Incident, as before', () => {
      const old = entry(
        'incident.opened',
        { incidentId: 'n-1', instanceId: I1, releaseId: R1, environment: 'production' },
        at(9),
      )
      expect(exitIncidentIn([old, exited(I1, at(9), 'scheduled')], outage)).toBe('n-1')
      expect(exitIncidentIn([old], outage)).toBeNull()
    })

    it('m202: an exit’s Incident’s member is a member heard stopping, its `instance.exited` unheard', () => {
      expect(exitedOf([opened('n-1', I1, at(0), 'exit')]).has(I1)).toBe(true)
      expect(exitedOf([opened('n-1', I4, at(0), 'deploy')]).has(I4)).toBe(false)
    })
  })
})

describe('W7 (Rich, manifest 8e04181): running one copy short, as our watch decided it', () => {
  const FROM = '2026-10-01T16:00:00.000Z'
  const short = (detail: unknown, incidentId = 'n-1') =>
    ({
      id: `keeping.short:${P}:${incidentId}`,
      projectId: P,
      at: FROM,
      type: 'keeping.short',
      detail,
    }) satisfies HistoryEntry

  it('told: one-short, from the stop', () =>
    expect(happeningOf(short({ from: FROM }))).toEqual({ kind: 'one-short', from: FROM }))

  it('decided down (W4’s outage path told it), or a detail we cannot read: no happening', () => {
    expect(happeningOf(short({ from: FROM, untold: true }))).toBeNull()
    expect(happeningOf(short({}))).toBeNull()
  })

  it('a line of what happened for every member, told or not by email', () =>
    expect(
      linesOf(
        [
          entry(
            'project.launched',
            { instanceId: I1, releaseId: R1 },
            '2026-09-30T17:00:00.000Z',
          ),
          short({ from: FROM }),
          short({ from: FROM, untold: true }, 'n-2'),
        ],
        MEMBERS,
        null,
      ).map(({ happening }) => happening),
    ).toEqual([
      { kind: 'one-short', from: FROM },
      { kind: 'went-live', instanceId: I1 },
    ]))
})

describe('linesOf: a platform administrator who is not a member (the adoption note’s question 10, EventFrame.actor)', () => {
  const at = (hour: number, minute: number) =>
    `2026-10-01T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00.000Z`
  const OPERATOR = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
  const asAdministrator = (reason: string, name = 'Operator One') => ({
    name,
    asAdministrator: true,
    reason,
    token: null,
  })
  const LEAK = 'Rotating a key that leaked'
  const by = (
    type: string,
    detail: unknown,
    when: string,
    actor: unknown = asAdministrator(LEAK),
  ): HistoryEntry => ({ ...entry(type, detail, when), actor })
  const administrator = (reason = LEAK, name = 'Operator One') => ({ name, reason })

  it('a line that says who acted (switched off, someone taken off) names the administrator as the platform does, and their reason; who stays the kept members’', () => {
    const entries = [
      by('project.archived', { via: 'session', userId: OPERATOR }, at(17, 1)),
      by('member.removed', { memberId: BOB, userId: OPERATOR }, at(17, 2), {
        ...asAdministrator('Bob asked to leave'),
      }),
    ]
    expect(linesOf(entries, MEMBERS, null)).toEqual([
      {
        id: entries[1]!.id,
        at: at(17, 2),
        happening: { kind: 'member-removed', userId: BOB, by: OPERATOR },
        who: null,
        whom: 'Bob Helper',
        administrator: administrator('Bob asked to leave'),
      },
      {
        id: entries[0]!.id,
        at: at(17, 1),
        happening: { kind: 'switched-off', by: OPERATOR },
        who: null,
        whom: null,
        administrator: administrator(),
      },
    ])
  })

  it('an act no line says (a secret set, an agent let in): one line of its own, the administrator worked on it, and why', () => {
    const set = by(
      'app_secret.set',
      { name: 'API_KEY', environment: 'production' },
      at(17, 1),
    )
    expect(linesOf([set], MEMBERS, null)).toEqual([
      {
        id: `${set.id}:administrator`,
        at: at(17, 1),
        happening: { kind: 'worked-on' },
        who: null,
        whom: null,
        administrator: administrator(),
      },
    ])
  })

  it('one act’s later events (the same administrator and reason, within the hour of the last) are that one line; another reason, another administrator, or an hour on, is another', () => {
    const entries = [
      by('instance.provisioning', { environment: 'staging' }, at(17, 1)),
      by('instance.starting', { environment: 'staging' }, at(17, 3)),
      by('instance.healthy', healthy('staging', I1, R1), at(17, 50)),
      by('build.started', {}, at(18, 45)),
      by('app_secret.set', { name: 'API_KEY' }, at(18, 46), asAdministrator('A new key')),
      by(
        'app_secret.set',
        { name: 'API_KEY' },
        at(18, 47),
        asAdministrator(LEAK, 'Operator Two'),
      ),
      by('build.succeeded', {}, at(19, 46)),
    ]
    const lines = linesOf(entries, MEMBERS, null)
    expect(
      lines.map((line) => [line.at, line.happening.kind, line.administrator]),
    ).toEqual([
      [at(19, 46), 'worked-on', administrator()],
      [at(18, 47), 'worked-on', administrator(LEAK, 'Operator Two')],
      [at(18, 46), 'worked-on', administrator('A new key')],
      [at(17, 1), 'worked-on', administrator()],
    ])
  })

  it('a line that says who acted begins its act: what follows from it, the same administrator and reason, is that line', () => {
    const entries = [
      by('project.archived', { via: 'session', userId: OPERATOR }, at(17, 1)),
      by('instance.retiring', { instanceId: I1 }, at(17, 2)),
      by('instance.retired', { instanceId: I1 }, at(17, 4)),
    ]
    expect(linesOf(entries, MEMBERS, null).map((line) => line.happening.kind)).toEqual([
      'switched-off',
    ])
  })

  it('a line said whoever acted (a new version reached the students) stays as it is; the administrator’s act is its own line, said first', () => {
    const entries = [
      entry('project.launched', { releaseId: R1, instanceId: I1 }, at(17, 0)),
      by('instance.healthy', healthy('production', I2, R2), at(17, 30)),
    ]
    const lines = linesOf(entries, MEMBERS, at(17, 0))
    expect(
      lines.map((line) => [line.id, line.happening.kind, line.administrator]),
    ).toEqual([
      [entries[1]!.id, 'reached-students', null],
      [`${entries[1]!.id}:administrator`, 'worked-on', administrator()],
      [entries[0]!.id, 'went-live', null],
    ])
  })

  it('an administrator acting as a member, a person’s agent, or nobody: no administrator, and no line of their own', () => {
    const member = {
      name: 'Alice Owner',
      asAdministrator: false,
      reason: null,
      token: null,
    }
    const agent = {
      name: 'Operator One',
      asAdministrator: false,
      reason: null,
      token: { id: 't-1', name: 'Fixer' },
    }
    const entries = [
      by('project.archived', { via: 'session', userId: ALICE }, at(17, 1), member),
      by('app_secret.set', { name: 'API_KEY' }, at(17, 2), agent),
      by('app_secret.set', { name: 'API_KEY' }, at(17, 3), null),
    ]
    expect(linesOf(entries, MEMBERS, null)).toEqual([
      {
        id: entries[0]!.id,
        at: at(17, 1),
        happening: { kind: 'switched-off', by: ALICE },
        who: 'Alice Owner',
        whom: null,
        administrator: null,
      },
    ])
  })

  it('an actor sent wrongly (no reason, no name, not true, not an object) is no administrator, never a crash', () => {
    const entries = [
      by('app_secret.set', {}, at(17, 1), { ...asAdministrator(LEAK), reason: null }),
      by('app_secret.set', {}, at(17, 2), { ...asAdministrator(LEAK), reason: '' }),
      by('app_secret.set', {}, at(17, 3), { ...asAdministrator(LEAK), name: '' }),
      by('app_secret.set', {}, at(17, 4), {
        ...asAdministrator(LEAK),
        asAdministrator: 'yes',
      }),
      by('app_secret.set', {}, at(17, 5), 'Operator One'),
      by('app_secret.set', {}, at(17, 6), [asAdministrator(LEAK)]),
    ]
    expect(linesOf(entries, MEMBERS, null)).toEqual([])
  })

  it('an event kept before version 8, with no actor, says what it said', () => {
    const archived = entry(
      'project.archived',
      { via: 'session', userId: OPERATOR },
      at(17, 1),
    )
    expect(linesOf([archived], MEMBERS, null)).toEqual([
      {
        id: archived.id,
        at: at(17, 1),
        happening: { kind: 'switched-off', by: OPERATOR },
        who: null,
        whom: null,
        administrator: null,
      },
    ])
  })
})

describe('contract 1.9.0: FE-59 and FE-60 land (m178, m177)', () => {
  const DAY1 = '2026-10-08T17:15:00.000Z'
  const DAY2 = '2026-10-09T19:00:00.000Z'
  const recorded = (from: string | undefined, at = DAY2) =>
    entry(
      'iam_registration.recorded',
      {
        state: 'change_requested',
        environment: 'production',
        entityId: 'sp',
        externalTicketRef: 'IAM-1',
        attributeCount: 5,
        ...(from === undefined ? {} : { changeRequestedFrom: from }),
      },
      at,
    )
  const sent = (requested: string[] | null | undefined, at = DAY1) =>
    entry(
      'iam_registration.sent',
      {
        environment: 'production',
        sentFrom: 'active',
        ...(requested === undefined ? {} : { requestedAttributes: requested }),
      },
      at,
    )
  const filed = (requested: string[] | null, at = DAY2) =>
    entry(
      'iam_registration.submitted',
      {
        environment: 'production',
        sentAt: '2026-10-09',
        externalTicketRef: 'IAM-1',
        changeRequest: true,
        requestedAttributes: requested,
      },
      at,
    )

  it("m178: a change an administrator filed with UBC (recorded change_requested from active) is UBC's to answer", () =>
    expect(changeWaitsOf([recorded('active')])).toEqual({ on: 'ubc', since: DAY2 }))

  it("m178: since the filing, though UBC's receipt is recorded after it (the review's Issue 10)", () =>
    expect(
      changeWaitsOf([
        recorded('active', DAY1),
        entry(
          'iam_registration.recorded',
          {
            state: 'submitted',
            environment: 'production',
            entityId: 'sp',
            externalTicketRef: 'IAM-1',
            attributeCount: 5,
          },
          DAY2,
        ),
      ]),
    ).toEqual({ on: 'ubc', since: DAY1 }))

  it("m178: UBC's questions (from submitted), and a record from before 1.9.0, are the person's, as before", () => {
    expect(changeWaitsOf([recorded('submitted')])).toBeNull()
    expect(changeWaitsOf([recorded(undefined)])).toBeNull()
  })

  it('m178: the change an administrator filed is a change asked of the live registration', () => {
    expect(changeAskedOf([recorded('active')])).toBe(true)
    expect(changeAskedOf([recorded('submitted')])).toBe(false)
  })

  it('m177: what a change asks for, as sent and as filed, comes with its wait', () => {
    expect(changeWaitsOf([sent(['sn'])])).toEqual({
      on: 'team',
      since: DAY1,
      requested: ['sn'],
    })
    expect(changeWaitsOf([sent(['sn', 'mail']), filed(['sn', 'mail'])])).toEqual({
      on: 'ubc',
      since: DAY2,
      requested: ['sn', 'mail'],
    })
  })

  it("m177: a change that names nothing (before 1.9.0, or null) is every detail's, as before", () => {
    expect(changeWaitsOf([sent(undefined)])).toEqual({ on: 'team', since: DAY1 })
    expect(changeWaitsOf([sent(null)])).toEqual({ on: 'team', since: DAY1 })
  })

  it("m177: asksFor — a change asks for a round's details only when it names them all; one that names nothing, for all", () => {
    const named = changeWaitsOf([sent(['sn', 'mail'])])!
    expect(asksFor(named, ['sn'])).toBe(true)
    expect(asksFor(named, ['sn', 'mail'])).toBe(true)
    expect(asksFor(named, ['eduPersonAffiliation'])).toBe(false)
    expect(asksFor(named, ['sn', 'eduPersonAffiliation'])).toBe(false)
    expect(asksFor(changeWaitsOf([sent(undefined)])!, ['eduPersonAffiliation'])).toBe(
      true,
    )
  })
})

describe('gapsOf and fromOf: what the history page says of itself', () => {
  it('gapsOf gives each gap the keeper recorded, as its detail says, oldest first', () => {
    const entries = [
      entry(
        'project.launched',
        { releaseId: R1, instanceId: I1 },
        '2026-09-18T16:00:00.000Z',
      ),
      entry(
        'keeping.gap',
        { from: '2026-10-02T09:00:00.000Z', to: '2026-10-05T12:00:00.000Z' },
        '2026-10-02T09:00:00.000Z',
      ),
      entry('keeping.gap', { from: 'not both' }, '2026-10-06T09:00:00.000Z'),
      entry(
        'keeping.gap',
        { from: '2026-10-07T09:00:00.000Z', to: '2026-10-08T09:00:00.000Z' },
        '2026-10-07T09:00:00.000Z',
      ),
    ]
    expect(gapsOf(entries)).toEqual([
      { from: '2026-10-02T09:00:00.000Z', to: '2026-10-05T12:00:00.000Z' },
      { from: '2026-10-07T09:00:00.000Z', to: '2026-10-08T09:00:00.000Z' },
    ])
  })

  it('fromOf is the first platform event held, never one of ours', () => {
    const entries = [
      entry('keeping.stopped', {}, '2026-09-17T09:00:00.000Z'),
      entry('build.succeeded', { buildId: 'b1' }, '2026-09-18T16:00:00.000Z'),
      entry(
        'project.launched',
        { releaseId: R1, instanceId: I1 },
        '2026-09-19T16:00:00.000Z',
      ),
    ]
    expect(fromOf(entries)).toBe('2026-09-18T16:00:00.000Z')
    expect(fromOf([entry('keeping.gap', { from: 'a', to: 'b' })])).toBeNull()
    expect(fromOf([])).toBeNull()
  })
})

describe('questionsOf: their agent’s questions still waiting (F6b Task 12, Decision 14)', () => {
  const Q1 = 'q1000000-0000-4000-8000-000000000001'
  const Q2 = 'q2000000-0000-4000-8000-000000000002'
  const T1 = 't1000000-0000-4000-8000-000000000001'
  const AT = '2026-10-03T17:00:00.000Z'
  const asked = (id: string, at = AT, action = 'members:manage') =>
    entry('pending_action.created', { pendingActionId: id, tokenId: T1, action }, at)
  const answered = (type: string, id: string) =>
    entry(type, { pendingActionId: id, tokenId: T1, action: 'members:manage' }, AT)
  const soon = Date.parse('2026-10-03T18:00:00.000Z')

  it('a question asked before 1.8.0 (a replay, as recorded) is waiting for a day: its expiry the moment it was heard plus 24 hours (S1: M4); no maker named', () => {
    expect(questionsOf([asked(Q1)], soon)).toEqual([
      {
        pendingActionId: Q1,
        tokenId: T1,
        action: 'members:manage',
        at: AT,
        expiresAt: '2026-10-04T17:00:00.000Z',
        maker: null,
        object: null,
      },
    ])
  })

  /** As 1.8.0 sends it (FE-53): its own end, its token's end, and who made the agent that asked. */
  const said = (id: string, expiresAt: unknown, more: object = {}) =>
    entry(
      'pending_action.created',
      {
        pendingActionId: id,
        tokenId: T1,
        action: 'members:manage',
        object: null,
        expiresAt,
        tokenExpiresAt: '2026-11-01T00:00:00.000Z',
        tokenMintedBy: BOB,
        ...more,
      },
      AT,
    )

  it('FE-53 (m130): the event says when it stops waiting, the platform’s own end (never later than its token’s), read first', () => {
    const sooner = said(Q1, '2026-10-03T20:00:00.000Z')
    expect(questionsOf([sooner], soon)).toEqual([
      {
        pendingActionId: Q1,
        tokenId: T1,
        action: 'members:manage',
        at: AT,
        expiresAt: '2026-10-03T20:00:00.000Z',
        maker: BOB,
        object: null,
      },
    ])
    expect(questionsOf([sooner], Date.parse('2026-10-03T20:00:00.000Z'))).toEqual([])
    // As the platform says it, even past the day we assumed (its token's end, or a TTL of its own).
    expect(
      questionsOf(
        [said(Q1, '2026-10-05T17:00:00.000Z')],
        Date.parse('2026-10-04T18:00:00.000Z'),
      )[0]?.expiresAt,
    ).toBe('2026-10-05T17:00:00.000Z')
  })

  it.each([undefined, null, '', 'tomorrow', 42])(
    'an end the event does not say, or we cannot read (%s): a day from when it was heard',
    (expiresAt) => {
      expect(questionsOf([said(Q1, expiresAt)], soon)[0]?.expiresAt).toBe(
        '2026-10-04T17:00:00.000Z',
      )
    },
  )

  it('FE-53 (widened): who made the agent that asked, as the event says (tokenMintedBy); none we can read is no one named', () => {
    expect(questionsOf([said(Q1, '2026-10-04T17:00:00.000Z')], soon)[0]?.maker).toBe(BOB)
    expect(
      questionsOf([said(Q1, '2026-10-04T17:00:00.000Z', { tokenMintedBy: 7 })], soon)[0]
        ?.maker,
    ).toBeNull()
  })

  it.each([
    'pending_action.confirmed',
    'pending_action.rejected',
    'pending_action.expired',
  ])('%s for it: no longer waiting; another’s answer changes nothing', (type) => {
    expect(questionsOf([asked(Q1), asked(Q2), answered(type, Q1)], soon)).toEqual([
      expect.objectContaining({ pendingActionId: Q2 }),
    ])
  })

  it('pending_action.expired as the platform sends it (FE-52: cause and by, a person’s act on its token): no longer waiting, whatever the cause', () => {
    for (const cause of ['token_revoked', 'member_removed', 'project_archived'])
      expect(
        questionsOf(
          [
            asked(Q1),
            entry(
              'pending_action.expired',
              {
                pendingActionId: Q1,
                tokenId: T1,
                action: 'members:manage',
                cause,
                by: 'a0000000-0000-4000-8000-000000000001',
              },
              '2026-10-03T17:30:00.000Z',
            ),
          ],
          soon,
        ),
      ).toEqual([])
  })

  it('past its day, with no event: no longer waiting (Review Focus 5)', () => {
    expect(questionsOf([asked(Q1)], Date.parse('2026-10-04T17:00:00.000Z'))).toEqual([])
    expect(questionsOf([asked(Q1)], Date.parse('2026-10-04T16:59:59.000Z'))).toHaveLength(
      1,
    )
  })

  it('m145: what it would act on, as the event names it (FE-5 (a)), read as the card reads it; none we can read is null', () => {
    const asked = (object: unknown) =>
      questionsOf(
        [
          entry('pending_action.created', {
            pendingActionId: 'p1',
            tokenId: 't1',
            action: 'members:manage',
            object,
          }),
        ],
        Date.parse('2026-10-01T18:00:00.000Z'),
      )[0]?.object
    expect(
      asked({
        kind: 'member',
        person: {
          namedBy: 'cwlLogin',
          value: 'colleague',
          member: { userId: BOB, displayName: 'Test Colleague' },
        },
        role: 'collaborator',
      }),
    ).toEqual({
      kind: 'member',
      who: { name: 'Test Colleague' },
      role: 'collaborator',
      member: true,
    })
    expect(
      asked({
        kind: 'member-removal',
        person: { namedBy: 'puid', value: 'ABCD', member: null },
      }),
    ).toEqual({ kind: 'member-removal', who: null })
    expect(
      asked({
        kind: 'deploy',
        release: { id: R1, commitSha: null },
        environment: { id: 'e', kind: 'staging' },
      }),
    ).toEqual({ kind: 'deploy', environment: 'staging', ours: false })
    expect(asked(undefined)).toBeNull()
    expect(asked({ kind: 'member', person: {}, role: 'boss' })).toBeNull()
  })

  it('an action the platform adds later is still a question, by its name', () => {
    expect(questionsOf([asked(Q1, AT, 'payments:spend')], soon)[0]?.action).toBe(
      'payments:spend',
    )
  })

  it('a detail missing an id, or the action, is no question (never a crash)', () => {
    const broken = [
      entry('pending_action.created', { tokenId: T1, action: 'members:manage' }),
      entry('pending_action.created', { pendingActionId: Q1, action: 'members:manage' }),
      entry('pending_action.created', { pendingActionId: Q2, tokenId: T1 }),
      entry('pending_action.created', null),
    ]
    expect(questionsOf(broken, soon)).toEqual([])
  })

  it('is never a line of the history (what happened is the platform’s; a question is a need)', () => {
    expect(happeningOf(asked(Q1))).toBeNull()
  })
})

describe('changeWaitsOf: a change to production’s registration still with someone else (F6b Task 14, D14.3)', () => {
  const DAY1 = '2026-10-08T17:15:00.000Z'
  const DAY2 = '2026-10-09T19:00:00.000Z'
  const DAY3 = '2026-10-12T19:00:00.000Z'
  const sent = (at = DAY1, environment = 'production', sentFrom = 'active') =>
    entry('iam_registration.sent', { environment, sentFrom }, at)
  const filed = (at = DAY2, environment = 'production') =>
    entry(
      'iam_registration.submitted',
      {
        environment,
        sentAt: '2026-10-09',
        externalTicketRef: 'IAM-1',
        changeRequest: true,
      },
      at,
    )
  const recorded = (state: string, at = DAY3, environment = 'production') =>
    entry(
      'iam_registration.recorded',
      {
        state,
        environment,
        entityId: 'sp',
        externalTicketRef: 'IAM-1',
        attributeCount: 5,
      },
      at,
    )
  const returned = (at = DAY2) =>
    entry('iam_registration.returned', { environment: 'production', to: 'active' }, at)
  const drafted = (at: string) =>
    entry('iam_registration.drafted', { environment: 'production' }, at)

  it('nothing sent is nobody else’s', () => {
    expect(changeWaitsOf([])).toBeNull()
    expect(changeWaitsOf([entry('project.launched', { instanceId: I1 })])).toBeNull()
  })

  it('sent: with the Manifest team, since the send', () => {
    expect(changeWaitsOf([sent()])).toEqual({ on: 'team', since: DAY1 })
  })

  it('filed by the team, or recorded submitted: with UBC’s identity team, since then', () => {
    expect(changeWaitsOf([sent(), filed()])).toEqual({ on: 'ubc', since: DAY2 })
    expect(changeWaitsOf([sent(), filed(), recorded('submitted')])).toEqual({
      on: 'ubc',
      since: DAY2,
    })
  })

  it('handed back, or UBC’s answer recorded, is theirs again', () => {
    expect(changeWaitsOf([sent(), returned()])).toBeNull()
    expect(changeWaitsOf([sent(), filed(), recorded('active')])).toBeNull()
    expect(changeWaitsOf([sent(), filed(), recorded('change_requested')])).toBeNull()
  })

  it('a draft changes nothing: it is passed over', () => {
    expect(changeWaitsOf([sent(), drafted(DAY2)])).toEqual({ on: 'team', since: DAY1 })
    expect(changeWaitsOf([sent(), returned(), drafted(DAY3)])).toBeNull()
  })

  it('staging’s are not production’s: they are passed over', () => {
    expect(changeWaitsOf([sent(DAY1, 'staging')])).toBeNull()
    expect(changeWaitsOf([sent(), recorded('active', DAY3, 'staging')])).toEqual({
      on: 'team',
      since: DAY1,
    })
  })

  it('a send again after a hand-back is with the team from the new send', () => {
    expect(changeWaitsOf([sent(), returned(), sent(DAY3)])).toEqual({
      on: 'team',
      since: DAY3,
    })
  })

  it('m174: changeAskedOf — the request out is a change to the live registration (sent from active, filed as a change request), not a first or a renewal', () => {
    const sentFrom = (from: string) =>
      entry('iam_registration.sent', { environment: 'production', sentFrom: from })
    const filed = (changeRequest: boolean) =>
      entry('iam_registration.submitted', { environment: 'production', changeRequest })
    expect(changeAskedOf([sentFrom('active')])).toBe(true)
    expect(changeAskedOf([sentFrom('active'), filed(true)])).toBe(true)
    expect(changeAskedOf([sentFrom('expired'), filed(false)])).toBe(false)
    expect(changeAskedOf([sentFrom('draft')])).toBe(false)
    // The review's Minor 8: sent back from UBC's questions while registered (FE-47's rule:
    // `records.ts` counts it a change while the registration is in force), not before.
    const registered = entry('iam_registration.recorded', {
      state: 'active',
      environment: 'production',
    })
    expect(changeAskedOf([registered, sentFrom('change_requested')])).toBe(true)
    expect(changeAskedOf([sentFrom('change_requested')])).toBe(false)
    expect(
      changeAskedOf([
        registered,
        entry('iam_registration.recorded', {
          state: 'expired',
          environment: 'production',
        }),
        sentFrom('change_requested'),
      ]),
    ).toBe(false)
    expect(changeAskedOf([])).toBe(false)
    // Staging's are not production's.
    expect(
      changeAskedOf([
        sentFrom('active'),
        entry('iam_registration.sent', { environment: 'staging', sentFrom: 'draft' }),
      ]),
    ).toBe(true)
  })

  it('a detail it cannot read is passed over, never a crash', () => {
    expect(
      changeWaitsOf([sent(), entry('iam_registration.recorded', null, DAY3)]),
    ).toEqual({
      on: 'team',
      since: DAY1,
    })
  })
})
