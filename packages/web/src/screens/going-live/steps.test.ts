import type { Schemas } from '@manifest/contract'
import { fixtures } from '@manifest/mock'
import { describe, expect, it } from 'vitest'
import { machineryIn } from '../machinery.js'
import {
  asksNothingNew,
  bandOf,
  dayWords,
  needsThem,
  phraseOf,
  stepOf,
  stepsOf,
  vancouverDays,
  type Step,
  type StepsInput,
} from './steps.js'

/**
 * THE THREE STEPS, IN UBC'S ORDER (F5b Task 2; the design's §1; D2): the privacy assessment, then the
 * trying-out address's registration, then the students' address's. Each step's state is read from
 * its own record (and, for the assessment and the students' address, its checklist item); the
 * current step is the first not done, and only it is a card. **Every step is the person's to start
 * and send** (F5b Task 7: F5's admission gone for good, Decision 3). Waits are counted in Vancouver
 * days (Decision 2).
 */
const V = 'America/Vancouver'
const TORONTO = 'America/Toronto'
/** Noon on 5 October in Vancouver. */
const NOW = new Date('2026-10-05T19:00:00.000Z')

type Records = Schemas['LaunchRecords']
type Item = Schemas['LaunchReadinessItem']
const IAM = (
  over: Partial<Schemas['IamRegistration']> = {},
): Schemas['IamRegistration'] => ({
  ...fixtures.IAM_REGISTRATION,
  ...over,
})
const STAGING = (
  over: Partial<Schemas['IamRegistration']> = {},
): Schemas['IamRegistration'] => ({ ...fixtures.STAGING_REGISTRATION, ...over })
const PIA = (
  over: Partial<Schemas['PrivacyAssessment']> = {},
): Schemas['PrivacyAssessment'] => ({ ...fixtures.PRIVACY_ASSESSMENT, ...over })
const DRAFTED_AT = '2026-10-03T16:30:00.000Z'
const draftedPia = () =>
  PIA({
    state: 'draft',
    reviewer: null,
    approvedAt: null,
    externalTicketRef: null,
    // FE-46 (1.8.0): never sent to the Manifest team either (the fixture's is sent, then submitted).
    sentAt: null,
    sentBy: null,
    gapAnswers: null,
    submittedAt: null,
    submittedBy: null,
    draft: fixtures.assessmentDraft(DRAFTED_AT),
  })
const draftedIam = (
  environment: 'staging' | 'production',
  stage: 'drafted' | 'assessed',
) =>
  (environment === 'staging' ? STAGING : IAM)({
    registeredAttributes: [],
    registeredAt: null,
    certFingerprint: null,
    certExpiresAt: null,
    state: 'draft',
    externalTicketRef: null,
    sentFrom: null,
    sentAt: null,
    sentBy: null,
    submittedAt: null,
    submittedBy: null,
    package: fixtures.registrationPackage(environment, stage, DRAFTED_AT),
  })
const item = (id: Item['id'], over: Partial<Item> = {}): Item => ({
  ...fixtures.LAUNCH_READINESS.items.find((i) => i.id === id)!,
  ...over,
})
const readiness = (...items: Item[]): Schemas['LaunchReadiness'] => ({
  ...fixtures.LAUNCH_READINESS,
  items: fixtures.LAUNCH_READINESS.items.map(
    (i) => items.find((own) => own.id === i.id) ?? i,
  ),
})
const records = (over: Partial<Records> = {}): Records => ({
  ...fixtures.LAUNCH_RECORDS,
  ...over,
})
const input = (over: Partial<StepsInput> = {}): StepsInput => ({
  records: records(),
  readiness: readiness(),
  now: NOW,
  timeZone: V,
  ...over,
})
/** The step alone, as `stepsOf` computes it before it knows which one is current. */
const one = (id: Step['id'], over: Partial<StepsInput> = {}) => {
  const i = input(over)
  return stepOf(id, {
    records: i.records,
    items: i.readiness.items,
    now: i.now,
    timeZone: i.timeZone,
  })
}
const UNMET_PIA = item('privacy-assessment', { state: 'unmet', since: null })
const MET_PIA = item('privacy-assessment', {
  state: 'met',
  since: '2026-09-21T19:00:00.000Z',
})
const UNMET_IAM = item('iam-registration', { state: 'unmet', since: null })
/** An app that signs nobody in: the platform's NOT_CWL_ITEM (`launch/readiness.ts`). */
const NOT_CWL = item('iam-registration', {
  owner: 'UBC IAM',
  state: 'met',
  why: 'This app does not sign people in with CWL, so it needs no IAM registration.',
  since: null,
})
describe('stepOf: what each record says', () => {
  it('with UBC: waiting, owned by whoever answers, since the day it was sent, counted in Vancouver days', () => {
    expect(one('assessment')).toMatchObject({
      kind: 'submitted',
      state: 'waiting',
      owner: 'UBC’s Privacy Office',
      chip: 'With UBC’s Privacy Office',
      label: 'since 18 September',
      meta: 'waiting 17 days',
      days: 17,
      action: null,
    })
    const submittedAt = '2026-10-01T19:00:00.000Z'
    expect(
      one('production', {
        records: records({
          iamRegistration: IAM({ state: 'submitted', registeredAt: null, submittedAt }),
        }),
        readiness: readiness(UNMET_IAM),
      }),
    ).toMatchObject({
      kind: 'submitted',
      state: 'waiting',
      owner: 'UBC’s identity team',
      chip: 'With UBC’s identity team',
      label: 'since 1 October',
      meta: 'waiting 4 days',
    })
  })

  it('with UBC and no day sent: the checklist’s own `since`, else undated, never “NaN days”', () => {
    const undated = PIA({ submittedAt: null })
    expect(
      one('assessment', {
        records: records({ privacyAssessment: undated }),
        readiness: readiness(
          item('privacy-assessment', { since: '2026-10-02T19:00:00.000Z' }),
        ),
      }),
    ).toMatchObject({ label: 'since 2 October', meta: 'waiting 3 days' })
    expect(
      one('staging', {
        records: records({
          stagingRegistration: STAGING({ state: 'submitted', submittedAt: 'not a day' }),
        }),
      }),
    ).toMatchObject({ state: 'waiting', label: '', meta: '', days: null })
  })

  it('a change on file with UBC (from active): F5’s words, with UBC’s identity team, in Vancouver days since it was filed', () =>
    expect(
      one('production', {
        records: records({
          iamRegistration: IAM({
            state: 'change_requested',
            changeRequestedFrom: 'active',
            submittedAt: '2026-10-02T17:00:00.000Z',
            updatedAt: '2026-10-02T17:00:00.000Z',
          }),
        }),
        readiness: readiness(UNMET_IAM),
      }),
    ).toMatchObject({
      kind: 'change',
      state: 'waiting',
      owner: 'UBC’s identity team',
      chip: 'With UBC’s identity team',
      label: 'A change, recorded 2 October',
      meta: 'waiting 3 days',
    }))

  it('a change on file is counted from the day it was filed (`submittedAt`), never reset by a later edit of the record (the review’s I2)', () => {
    // Filed on 20 September; an administrator added its ticket number on 5 October.
    const change = (submittedAt: string | null) =>
      one('production', {
        records: records({
          iamRegistration: IAM({
            state: 'change_requested',
            changeRequestedFrom: 'active',
            submittedAt,
            updatedAt: '2026-10-05T16:00:00.000Z',
          }),
        }),
        readiness: readiness(
          item('iam-registration', { state: 'unmet', since: '2026-09-21T19:00:00.000Z' }),
        ),
      })
    expect(change('2026-09-20T19:00:00.000Z')).toMatchObject({
      label: 'A change, recorded 20 September',
      meta: 'waiting 15 days',
    })
    // No day sent on the record: the checklist's `since`, then the record's last change.
    expect(change(null)).toMatchObject({
      label: 'A change, recorded 21 September',
      meta: 'waiting 14 days',
    })
  })

  it('done, and the checklist agrees: steady, dated by its answer', () => {
    expect(
      one('assessment', {
        records: records({
          privacyAssessment: PIA({
            state: 'approved',
            approvedAt: '2026-10-03T19:00:00.000Z',
          }),
        }),
        readiness: readiness(MET_PIA),
      }),
    ).toMatchObject({
      kind: 'done',
      state: 'steady',
      chip: 'Done',
      label: 'Approved 3 October',
      meta: '',
      action: null,
    })
    // 2026-09-09T00:00Z is the evening of 8 September in Vancouver.
    expect(one('staging')).toMatchObject({
      kind: 'done',
      state: 'steady',
      label: 'Registered 8 September',
    })
    expect(one('production')).toMatchObject({
      kind: 'done',
      label: 'Registered 14 September',
    })
    expect(
      one('staging', {
        records: records({ stagingRegistration: STAGING({ registeredAt: null }) }),
      }),
    ).toMatchObject({ kind: 'done', label: 'Registered' })
  })

  it('(Task 9, I1 (a)) registered, and no longer covering what goes live: needs you, never done, its [Start] drafting the change', () => {
    expect(one('production', { readiness: readiness(UNMET_IAM) })).toMatchObject({
      kind: 'needs-change',
      state: 'attention',
      owner: 'you',
      chip: 'Needs you',
      label: 'Registered 14 September',
      meta: 'The version on your trying-out address needs it changed.',
      note: 'Start the change, check it, then send it to the Manifest team.',
      days: null,
      action: 'start',
    })
  })

  it('(D9.5) the assessment approved and unmet: as before, with the Manifest team (unreachable: MINORS m186)', () =>
    // The platform's `piaItem` answers an approved assessment `met`, so the assessment is never
    // done on its record and unmet on the checklist; nothing of it is the person's to draft again.
    expect(
      one('assessment', {
        records: records({
          privacyAssessment: PIA({
            state: 'approved',
            approvedAt: '2026-10-03T19:00:00.000Z',
          }),
        }),
        readiness: readiness(UNMET_PIA),
      }),
    ).toMatchObject({
      kind: 'done-unmet',
      state: 'waiting',
      owner: 'the Manifest team',
      chip: 'With the Manifest team',
      label: 'Approved 3 October',
      // The sentence it shares with I1 (a) (the review's M6).
      meta: 'The version on your trying-out address needs it changed.',
    }))

  it('a state from a newer contract: we can’t tell, and when it was recorded', () =>
    expect(
      one('staging', {
        records: records({
          stagingRegistration: STAGING({
            state: 'withdrawn' as Schemas['IamRegistration']['state'],
            updatedAt: '2026-10-01T19:00:00.000Z',
          }),
        }),
      }),
    ).toMatchObject({
      kind: 'unknown',
      state: 'notyet',
      chip: 'We can’t tell right now',
      label: 'recorded 1 October',
    }))
})

describe('stepOf: the students’ address while UBC’s registration is in force (Task 9: I1 (a), F16(b))', () => {
  // The fixture: `active`, sent 10 September, filed the same day, registered 15 September (UTC: the
  // evening of 14 September in Vancouver), its package the one sent, drawn the morning of the 10th.
  /** A change drawn from the live registration: the newest valid manifest's, one attribute more. */
  const change = (generatedAt: string) => {
    const pkg = fixtures.registrationPackage('production', 'sent', generatedAt)
    return {
      ...pkg,
      attributes: [
        ...pkg.attributes,
        { ...pkg.attributes[0]!, name: 'eduPersonAffiliation', unused: false },
      ],
    }
  }
  const MET_IAM = item('iam-registration')
  const unmetSince = (since: string | null) =>
    item('iam-registration', { state: 'unmet', since })

  it('a change drawn and not sent, while it no longer covers what goes live: theirs to check and send', () => {
    const drawn = IAM({
      package: change('2026-10-04T16:00:00.000Z'),
      updatedAt: '2026-10-04T16:00:00.000Z',
    })
    expect(
      one('production', {
        records: records({ iamRegistration: drawn }),
        readiness: readiness(UNMET_IAM),
      }),
    ).toMatchObject({
      kind: 'drafted',
      state: 'attention',
      owner: 'you',
      chip: 'Ready for you',
      label: 'Ready for you to check and send.',
      action: 'check-and-send',
    })
    // Recorded by an administrator, never sent through us: drawn after UBC registered it is enough.
    expect(
      one('production', {
        records: records({
          iamRegistration: { ...drawn, sentAt: null, sentBy: null, submittedAt: null },
        }),
        readiness: readiness(UNMET_IAM),
      }),
    ).toMatchObject({ kind: 'drafted', action: 'check-and-send' })
  })

  it('a change the Manifest team handed back (live again, sent since UBC registered it): theirs to check and send again', () =>
    expect(
      one('production', {
        records: records({
          iamRegistration: IAM({
            sentAt: '2026-10-02T17:15:00.000Z',
            package: change('2026-10-02T16:45:00.000Z'),
            updatedAt: '2026-10-03T18:00:00.000Z',
          }),
        }),
        readiness: readiness(UNMET_IAM),
      }),
    ).toMatchObject({
      kind: 'handed-back',
      state: 'attention',
      label: 'The Manifest team handed it back.',
      note: 'They’ll be in touch about why.',
      action: 'check-and-send',
    }))

  it('(F16(b)) covering what goes live, a change in flight: done, its line saying where the change is', () => {
    const inFlight = (over: Partial<Schemas['IamRegistration']>) =>
      one('production', {
        records: records({
          iamRegistration: IAM({
            requestedAttributes: [
              'eduPersonAffiliation',
              'givenName',
              'mail',
              'sn',
              'ubcEduCwlPuid',
            ],
            package: change('2026-10-02T16:45:00.000Z'),
            ...over,
          }),
        }),
        readiness: readiness(MET_IAM),
      })
    const done = {
      kind: 'done',
      state: 'steady',
      chip: 'Done',
      label: 'Registered 14 September',
      note: null,
      days: null,
      action: null,
    }
    expect(
      inFlight({ state: 'sent', sentFrom: 'active', sentAt: '2026-10-02T17:15:00.000Z' }),
    ).toMatchObject({ ...done, meta: 'A change is with the Manifest team.' })
    expect(
      inFlight({
        state: 'change_requested',
        changeRequestedFrom: 'active',
        submittedAt: '2026-10-03T19:00:00.000Z',
      }),
    ).toMatchObject({ ...done, meta: 'A change is with UBC’s identity team.' })
    expect(
      inFlight({
        state: 'change_requested',
        changeRequestedFrom: 'submitted',
        submittedAt: '2026-10-03T19:00:00.000Z',
      }),
    ).toMatchObject({ ...done, meta: 'UBC’s identity team asked about a change.' })
    // A change re-answered and filed by the team (`recordIamSubmission`): with UBC.
    expect(
      inFlight({ state: 'submitted', submittedAt: '2026-10-03T19:00:00.000Z' }),
    ).toMatchObject({ ...done, meta: 'A change is with UBC’s identity team.' })
    // A change drawn and never sent, while it covers: nothing on Going live waits on it.
    expect(
      inFlight({ requestedAttributes: null, updatedAt: '2026-10-04T16:00:00.000Z' }),
    ).toMatchObject({ ...done, meta: '' })
    // The review's M1: a state from a newer contract says nothing of a change it cannot read.
    expect(
      inFlight({ state: 'withdrawn' as Schemas['IamRegistration']['state'] }),
    ).toMatchObject({ ...done, meta: '' })
  })

  it('(the review’s M2) a verdict that is neither met nor unmet holds nothing back: done, as before F16(b)', () =>
    expect(
      one('production', {
        readiness: readiness(item('iam-registration', { state: 'not_built' })),
      }),
    ).toMatchObject({ kind: 'done', state: 'steady', action: null }))

  it('(the review’s I1) a change drawn that asks UBC for nothing new: still needs them, but nothing to send or start; its way out is trying-out', () => {
    const live = fixtures.IAM_REGISTRATION
    const pkg = fixtures.registrationPackage(
      'production',
      'sent',
      '2026-10-04T16:00:00.000Z',
    )
    const same = {
      ...pkg,
      acsUrl: live.acsUrl,
      sloUrl: live.sloUrl,
      attributes: [...live.registeredAttributes]
        .reverse()
        .map((name) => ({ ...pkg.attributes[0]!, name })),
    }
    expect(
      one('production', {
        records: records({
          iamRegistration: IAM({ package: same, updatedAt: '2026-10-04T16:00:00.000Z' }),
        }),
        readiness: readiness(UNMET_IAM),
      }),
    ).toMatchObject({
      kind: 'needs-change',
      state: 'attention',
      chip: 'Needs you',
      label: 'Registered 14 September',
      meta: 'The version on your trying-out address needs it changed.',
      note: null,
      action: null,
    })
  })

  it('asksNothingNew: the platform’s LAUNCH_CHANGE_EMPTY rule — the same attributes, at the same ACS and SLO', () => {
    const live = fixtures.IAM_REGISTRATION
    const pkg = fixtures.registrationPackage('production', 'sent', DRAFTED_AT)
    const asking = (names: string[], over: Partial<typeof pkg> = {}) => ({
      ...pkg,
      acsUrl: live.acsUrl,
      sloUrl: live.sloUrl,
      attributes: names.map((name) => ({ ...pkg.attributes[0]!, name })),
      ...over,
    })
    const registered = live.registeredAttributes
    expect(asksNothingNew(asking([...registered].reverse()), live)).toBe(true)
    expect(asksNothingNew(asking([...registered, registered[0]!]), live)).toBe(true)
    expect(asksNothingNew(asking([...registered, 'eduPersonAffiliation']), live)).toBe(
      false,
    )
    // One fewer is a change too: UBC is asked to stop releasing it.
    expect(asksNothingNew(asking(registered.slice(1)), live)).toBe(false)
    expect(
      asksNothingNew(asking([...registered], { acsUrl: `${live.acsUrl}/moved` }), live),
    ).toBe(false)
    expect(
      asksNothingNew(asking([...registered], { sloUrl: `${live.sloUrl}/moved` }), live),
    ).toBe(false)
  })

  it('not covering what goes live, a change in flight: whoever has it, as before', () => {
    expect(
      one('production', {
        records: records({
          iamRegistration: IAM({
            state: 'sent',
            sentFrom: 'active',
            sentAt: '2026-10-02T17:15:00.000Z',
            package: change('2026-10-02T16:45:00.000Z'),
          }),
        }),
        readiness: readiness(unmetSince('2026-10-02T17:15:00.000Z')),
      }),
    ).toMatchObject({
      kind: 'sent',
      state: 'waiting',
      owner: 'the Manifest team',
      chip: 'With the Manifest team',
      label: 'sent 2 October',
      meta: 'waiting 3 days',
      note: 'They send it on to UBC’s identity team.',
    })
    expect(
      one('production', {
        records: records({
          iamRegistration: IAM({
            state: 'change_requested',
            changeRequestedFrom: 'submitted',
            submittedAt: '2026-10-03T19:00:00.000Z',
          }),
        }),
        readiness: readiness(UNMET_IAM),
      }),
    ).toMatchObject({ kind: 'asked', state: 'attention', action: 'start' })
  })

  it('not in force (run out): as before, whatever the checklist says', () => {
    for (const verdict of [UNMET_IAM, MET_IAM])
      expect(
        one('production', {
          records: records({
            iamRegistration: IAM({ state: 'expired', registeredAt: null }),
          }),
          readiness: readiness(verdict),
        }),
      ).toMatchObject({ kind: 'expired', state: 'attention', action: 'start' })
  })

  it('I1 (a) is the current step, and the band and the Overview’s need say it needs them', () => {
    const steps = stepsOf(
      input({
        records: records({
          privacyAssessment: PIA({
            state: 'approved',
            approvedAt: '2026-09-21T19:00:00.000Z',
          }),
        }),
        readiness: readiness(MET_PIA, UNMET_IAM),
      }),
    )
    expect(steps.map((s) => s.current)).toEqual([false, false, true])
    expect(steps[2]).toMatchObject({ kind: 'needs-change', action: 'start' })
    expect(bandOf(steps, false)).toEqual({ button: 'going-live', state: 'attention' })
    expect(needsThem(steps)).toBe(true)
    expect(phraseOf(steps[2])).toBe('waiting for you')
    // The review's M3: not yet theirs (the assessment still with UBC), never "with the Manifest
    // team", who do not have it.
    const later = stepsOf(input({ readiness: readiness(UNMET_IAM) }))
    expect(later[2]).toMatchObject({
      kind: 'needs-change',
      state: 'notyet',
      current: false,
    })
    expect(phraseOf(later[2])).toBe('not started yet')
  })

  it('(F16(b)) the mock’s change-before-launch: every step done, none current, no band', () => {
    // `MANIFEST_MOCK_RECORDS=change-before-launch` (manifest 0c7a2a3): the assessment approved,
    // both registered, production's change with the Manifest team, the item met.
    const steps = stepsOf(
      input({
        records: records({
          privacyAssessment: PIA({
            state: 'approved',
            approvedAt: '2026-09-21T19:00:00.000Z',
          }),
          iamRegistration: IAM({
            state: 'sent',
            sentFrom: 'active',
            sentAt: '2026-10-04T17:15:00.000Z',
            requestedAttributes: [
              'eduPersonAffiliation',
              'givenName',
              'mail',
              'sn',
              'ubcEduCwlPuid',
            ],
            package: change('2026-10-04T16:45:00.000Z'),
          }),
        }),
        readiness: readiness(
          MET_PIA,
          item('iam-registration', {
            why: `${MET_IAM.why} A change is with the Manifest team since October 4, 2026 (asking for eduPersonAffiliation, givenName, mail, sn, ubcEduCwlPuid); until UBC registers it, releases are checked against what it registered.`,
          }),
        ),
      }),
    )
    expect(steps.map((s) => [s.current, s.state])).toEqual([
      [false, 'steady'],
      [false, 'steady'],
      [false, 'steady'],
    ])
    expect(bandOf(steps, false)).toBeNull()
    expect(needsThem(steps)).toBe(false)
  })

  it('the new words name no machinery', () => {
    const said = [
      one('production', { readiness: readiness(UNMET_IAM) }),
      ...(['sent', 'change_requested'] as const).map((state) =>
        one('production', {
          records: records({
            iamRegistration: IAM({
              state,
              sentFrom: state === 'sent' ? 'active' : null,
              changeRequestedFrom: state === 'sent' ? null : 'active',
            }),
          }),
          readiness: readiness(MET_IAM),
        }),
      ),
    ].flatMap((s) => [s.label, s.meta, s.note ?? ''])
    expect(machineryIn(said.join(' '))).toEqual([])
  })
})

describe('stepOf: what is theirs to start, or check and send', () => {
  const empty = records({
    privacyAssessment: null,
    stagingRegistration: null,
    iamRegistration: null,
  })

  it('nothing on file: needs you, owned by you, [Start]', () =>
    expect(
      one('assessment', {
        records: empty,
        readiness: readiness(UNMET_PIA),
      }),
    ).toMatchObject({
      kind: 'nothing',
      state: 'attention',
      owner: 'you',
      label: 'Nothing started.',
      action: 'start',
    }))

  it('drafted, not sent: needs you, check it and send it', () =>
    expect(
      one('assessment', {
        records: records({ privacyAssessment: draftedPia() }),
        readiness: readiness(UNMET_PIA),
      }),
    ).toMatchObject({
      kind: 'drafted',
      state: 'attention',
      owner: 'you',
      label: 'Ready for you to check and send.',
      action: 'check-and-send',
    }))

  it('UBC’s questions, sent back, and run out: needs you, a new draft', () => {
    const asked = one('staging', {
      records: records({
        stagingRegistration: STAGING({
          state: 'change_requested',
          changeRequestedFrom: 'submitted',
        }),
      }),
    })
    expect(asked).toMatchObject({
      state: 'attention',
      owner: 'you',
      action: 'start',
      label: 'UBC’s identity team asked about it.',
      note: 'The Manifest team will be in touch with what they asked.',
    })
    expect(
      one('assessment', {
        records: records({
          privacyAssessment: PIA({ state: 'draft', approvedAt: null }),
        }),
        readiness: readiness(UNMET_PIA),
      }),
    ).toMatchObject({
      state: 'attention',
      action: 'start',
      label: 'The Privacy Office sent it back.',
      note: 'The Manifest team will be in touch about why.',
    })
    expect(
      one('production', {
        records: records({ iamRegistration: IAM({ state: 'expired' }) }),
        readiness: readiness(UNMET_IAM),
      }),
    ).toMatchObject({
      state: 'attention',
      action: 'start',
      label: 'Its registration has run out.',
      note: 'Check it again and send it.',
    })
  })

  it('(FE-46) with the Manifest team: sent on its day, waiting since, and who it goes to next', () => {
    // FE-46 as it landed (contract 1.8.0): our proposal's names, `state: 'sent'` and `sentAt`.
    const sent = PIA({
      state: 'sent',
      sentAt: '2026-10-03T19:00:00.000Z',
      submittedAt: null,
      submittedBy: null,
    })
    expect(
      one('assessment', {
        records: records({ privacyAssessment: sent }),
        readiness: readiness(UNMET_PIA),
      }),
    ).toMatchObject({
      kind: 'sent',
      state: 'waiting',
      owner: 'the Manifest team',
      chip: 'With the Manifest team',
      label: 'sent 3 October',
      meta: 'waiting 2 days',
      note: 'They send it on to UBC’s Privacy Office.',
      action: null,
    })
  })

  /**
   * F5b sitting 3 (S3): FE-46 (i), the Manifest team may hand a send back unsubmitted (`….returned`):
   * the assessment is `draft` again with its draft and its `sentAt` kept, and `submittedAt` as it was
   * (null, or an earlier submission's). Told from the Privacy Office's sending back (S1: M1, `draft`
   * with `submittedAt` kept) by the days: sent back by the Office when it went to UBC on or after the
   * Vancouver day of the last send to the team; handed back by the team when the last send to the
   * team came after any submission. The draft is still there, so it is theirs to check and send.
   */
  describe('(S3) handed back by the Manifest team (FE-46 (i))', () => {
    const handedBack = (submittedAt: string | null) =>
      PIA({
        state: 'draft',
        approvedAt: null,
        externalTicketRef: null,
        // Sent after it was drafted: what the team hands back is the draft that was sent.
        sentAt: '2026-10-03T18:00:00.000Z',
        submittedAt,
        submittedBy: null,
        draft: fixtures.assessmentDraft(DRAFTED_AT),
      })
    it.each([
      ['never submitted', null],
      ['after an earlier submission came back', '2026-09-18T19:00:00.000Z'],
    ])('%s: needs you, check it and send it again, and why', (_, submittedAt) =>
      expect(
        one('assessment', {
          records: records({ privacyAssessment: handedBack(submittedAt) }),
          readiness: readiness(UNMET_PIA),
        }),
      ).toMatchObject({
        kind: 'handed-back',
        state: 'attention',
        owner: 'you',
        chip: 'Ready for you',
        label: 'The Manifest team handed it back.',
        note: 'They’ll be in touch about why.',
        action: 'check-and-send',
      }),
    )
    it('sent to UBC the same Vancouver day as the last send, then back: the Privacy Office’s', () =>
      expect(
        one('assessment', {
          records: records({
            privacyAssessment: PIA({
              state: 'draft',
              approvedAt: null,
              sentAt: '2026-10-02T16:00:00.000Z',
              submittedAt: '2026-10-02T19:00:00.000Z',
            }),
          }),
          readiness: readiness(UNMET_PIA),
        }),
      ).toMatchObject({ kind: 'sent-back', label: 'The Privacy Office sent it back.' }))
    // MINORS m156: why by day, not by time. An administrator's day is stamped at noon, so a send
    // at 3 pm that day is still the Office's; and a day is Vancouver's, not UTC's.
    it.each([
      [
        'sent at 3 pm in Vancouver, the Office’s day stamped at noon',
        '2026-10-02T22:00:00.000Z',
      ],
      [
        'sent at 8 pm in Vancouver, already the next day in UTC',
        '2026-10-03T03:00:00.000Z',
      ],
    ])('%s: the Privacy Office’s, by the Vancouver day', (_, sentAt) =>
      expect(
        one('assessment', {
          records: records({
            privacyAssessment: PIA({
              state: 'draft',
              approvedAt: null,
              sentAt,
              submittedAt: '2026-10-02T19:00:00.000Z',
            }),
          }),
          readiness: readiness(UNMET_PIA),
        }),
      ).toMatchObject({ kind: 'sent-back', label: 'The Privacy Office sent it back.' }),
    )
    it('sent back by the Office, or handed back, then drafted again (the draft newer than the last send): a fresh draft, check it and send it', () => {
      for (const submittedAt of [null, '2026-10-02T19:00:00.000Z'])
        expect(
          one('assessment', {
            records: records({
              privacyAssessment: PIA({
                state: 'draft',
                approvedAt: null,
                externalTicketRef: null,
                sentAt: '2026-10-02T17:00:00.000Z',
                submittedAt,
                draft: fixtures.assessmentDraft('2026-10-04T16:00:00.000Z'),
              }),
            }),
            readiness: readiness(UNMET_PIA),
          }),
          String(submittedAt),
        ).toMatchObject({
          kind: 'drafted',
          state: 'attention',
          label: 'Ready for you to check and send.',
          action: 'check-and-send',
        })
    })
    it('recorded straight to the Privacy Office (no send to the team: no sentAt), sent back, then drafted again: a fresh draft (the review’s I4)', () =>
      expect(
        one('assessment', {
          records: records({
            privacyAssessment: PIA({
              state: 'draft',
              approvedAt: null,
              externalTicketRef: null,
              sentAt: null,
              sentBy: null,
              gapAnswers: null,
              submittedAt: '2026-10-02T19:00:00.000Z',
              draft: fixtures.assessmentDraft('2026-10-04T16:00:00.000Z'),
            }),
          }),
          readiness: readiness(UNMET_PIA),
        }),
      ).toMatchObject({ kind: 'drafted', action: 'check-and-send' }))
    it('in another page’s sentence: waiting for you', () =>
      expect(
        phraseOf({
          ...one('assessment', {
            records: records({ privacyAssessment: handedBack(null) }),
            readiness: readiness(UNMET_PIA),
          }),
        }),
      ).toBe('waiting for you'))
  })

  it('with UBC and done: nothing to press', () => {
    expect(one('assessment')).toMatchObject({
      kind: 'submitted',
      state: 'waiting',
      action: null,
    })
    expect(one('staging')).toMatchObject({
      kind: 'done',
      state: 'steady',
    })
  })
})

describe('not needed: an app that signs nobody in (S1 M2 read from the platform’s NOT_CWL_ITEM)', () => {
  it('both registrations steady, not needed, and the assessment still stands', () => {
    const steps = stepsOf(
      input({
        records: records({ stagingRegistration: null, iamRegistration: null }),
        readiness: readiness(NOT_CWL),
      }),
    )
    for (const s of [steps[1], steps[2]])
      expect(s).toMatchObject({
        kind: 'not-needed',
        state: 'steady',
        chip: 'Not needed',
        label: 'Not needed: it doesn’t sign anyone in.',
        current: false,
        next: null,
      })
    expect(steps[0]).toMatchObject({ kind: 'submitted', current: true })
  })

  it('an app that signed people in, drafted both, then stopped keeps its drafts: both still not needed (m134, measured on 7100)', () => {
    const steps = stepsOf(
      input({
        records: records({
          stagingRegistration: draftedIam('staging', 'assessed'),
          iamRegistration: draftedIam('production', 'assessed'),
        }),
        readiness: readiness(NOT_CWL),
      }),
    )
    for (const s of [steps[1], steps[2]])
      expect(s).toMatchObject({
        kind: 'not-needed',
        state: 'steady',
        label: 'Not needed: it doesn’t sign anyone in.',
        current: false,
      })
    expect(steps[0]).toMatchObject({ kind: 'submitted', current: true })
  })

  it('a registration in force is never read as signing nobody in, whatever its state (a launched app’s change with UBC: the item is met)', () => {
    // The platform's `liveRegistrationItem`: after a launch, a change on file keeps `registeredAt`,
    // and the item stays met while it covers the release.
    const registered = IAM({
      state: 'change_requested',
      changeRequestedFrom: 'active',
    })
    expect(registered.registeredAt).not.toBeNull()
    const s = one('staging', {
      records: records({ stagingRegistration: null, iamRegistration: registered }),
      readiness: readiness(item('iam-registration')),
    })
    expect(s.kind).not.toBe('not-needed')
  })

  it('every step done or not needed: none current', () => {
    const steps = stepsOf(
      input({
        records: records({
          privacyAssessment: PIA({
            state: 'approved',
            approvedAt: '2026-10-03T19:00:00.000Z',
          }),
          stagingRegistration: null,
          iamRegistration: null,
        }),
        readiness: readiness(MET_PIA, NOT_CWL),
      }),
    )
    expect(steps.map((s) => s.current)).toEqual([false, false, false])
  })
})

describe('stepsOf: one sequence, one current step (D2; Review Focus 3)', () => {
  it('numbers them in UBC’s order: the assessment, trying-out’s, the students’', () =>
    expect(stepsOf(input()).map((s) => [s.n, s.id])).toEqual([
      [1, 'assessment'],
      [2, 'staging'],
      [3, 'production'],
    ]))

  it('staging registered while the assessment is with UBC: the assessment is current, staging’s line says registered', () => {
    const [a, s, p] = stepsOf(input())
    expect(a).toMatchObject({ current: true, kind: 'submitted' })
    expect(s).toMatchObject({
      current: false,
      kind: 'done',
      label: 'Registered 8 September',
      next: null,
    })
    expect(p).toMatchObject({ current: false, kind: 'done', next: null })
  })

  it('production registered while staging is with UBC: staging is current, never two cards', () => {
    const steps = stepsOf(
      input({
        records: records({
          privacyAssessment: PIA({
            state: 'approved',
            approvedAt: '2026-10-01T19:00:00.000Z',
          }),
          stagingRegistration: STAGING({
            state: 'submitted',
            registeredAt: null,
            submittedAt: '2026-10-02T19:00:00.000Z',
          }),
        }),
        readiness: readiness(MET_PIA),
      }),
    )
    expect(steps.map((s) => s.current)).toEqual([false, true, false])
    expect(steps[2]).toMatchObject({ kind: 'done', state: 'steady' })
  })

  it('a step to come says what it waits for; one with nothing on file says only that', () => {
    const steps = stepsOf(
      input({
        records: records({
          privacyAssessment: null,
          stagingRegistration: null,
          iamRegistration: null,
        }),
        readiness: readiness(UNMET_PIA, UNMET_IAM),
      }),
    )
    expect(steps[0]).toMatchObject({
      current: true,
      next: null,
      label: 'Nothing started.',
      action: 'start',
    })
    expect(steps[1]).toMatchObject({
      current: false,
      state: 'notyet',
      next: 'Next, once the Privacy Office has approved the assessment.',
      label: '',
      meta: '',
    })
    expect(steps[2]).toMatchObject({
      current: false,
      next: 'Next, once your trying-out address is registered.',
      label: '',
      meta: '',
    })
  })

  it('a step to come with something on file keeps its own state in its line', () => {
    const steps = stepsOf(
      input({
        records: records({
          iamRegistration: IAM({
            state: 'submitted',
            registeredAt: null,
            submittedAt: '2026-10-01T19:00:00.000Z',
          }),
          stagingRegistration: STAGING({
            state: 'submitted',
            registeredAt: null,
            submittedAt: '2026-09-30T19:00:00.000Z',
          }),
        }),
        readiness: readiness(UNMET_IAM),
      }),
    )
    // On file beyond a draft: it says its own state, and nothing it waits for (the review's I1).
    expect(steps[2]).toMatchObject({
      current: false,
      state: 'waiting',
      next: null,
      label: 'since 1 October',
      meta: 'waiting 4 days',
    })
  })

  it('a later step waits for the nearest step before it not done, never one already done (the review’s I1)', () => {
    // The assessment with UBC, trying-out's registered, the students' address nothing on file.
    const steps = stepsOf(
      input({
        records: records({ iamRegistration: null }),
        readiness: readiness(UNMET_IAM),
      }),
    )
    expect(steps[1]).toMatchObject({ kind: 'done', label: 'Registered 8 September' })
    expect(steps[2]).toMatchObject({
      current: false,
      next: 'Next, once the Privacy Office has approved the assessment.',
    })
    expect(steps[2].next).not.toMatch(/trying-out address is registered/)
  })

  it('the assessment sent back while trying-out’s is with UBC: trying-out’s line says its own state, not that it waits (the review’s I1)', () => {
    const steps = stepsOf(
      input({
        records: records({
          privacyAssessment: PIA({ state: 'draft', approvedAt: null }),
          stagingRegistration: STAGING({
            state: 'submitted',
            registeredAt: null,
            submittedAt: '2026-10-01T19:00:00.000Z',
          }),
        }),
        readiness: readiness(UNMET_PIA),
      }),
    )
    expect(steps[0]).toMatchObject({ current: true, kind: 'sent-back' })
    expect(steps[1]).toMatchObject({
      current: false,
      next: null,
      chip: 'With UBC’s identity team',
      label: 'since 1 October',
      meta: 'waiting 4 days',
    })
  })

  it('every step done: none current, three steady lines', () => {
    const steps = stepsOf(
      input({
        records: records({
          privacyAssessment: PIA({
            state: 'approved',
            approvedAt: '2026-09-21T19:00:00.000Z',
          }),
        }),
        readiness: readiness(MET_PIA),
      }),
    )
    expect(steps.map((s) => [s.current, s.state])).toEqual([
      [false, 'steady'],
      [false, 'steady'],
      [false, 'steady'],
    ])
  })

  it('only the current step offers an action: a later step that would need them is not yet', () => {
    const steps = stepsOf(
      input({
        records: records({
          privacyAssessment: null,
          stagingRegistration: draftedIam('staging', 'drafted'),
          iamRegistration: null,
        }),
        readiness: readiness(UNMET_PIA, UNMET_IAM),
      }),
    )
    expect(steps[0]).toMatchObject({ current: true, state: 'attention', action: 'start' })
    expect(steps[1]).toMatchObject({ current: false, state: 'notyet', action: null })
  })
})

/**
 * THE MOCK'S FIVE STAGES (S0; the platform's sitting 10, `MANIFEST_MOCK_RECORDS`), their records
 * copied from the mock's `launch.ts` (`launchRecords`, `iamItem`, `piaItem`): each a row of the table.
 */
const STAGES: [string, StepsInput, (steps: [Step, Step, Step]) => void][] = [
  [
    'none: step 1 current, nothing on file',
    input({
      records: records({
        privacyAssessment: null,
        stagingRegistration: null,
        iamRegistration: null,
      }),
      readiness: readiness(UNMET_PIA, UNMET_IAM),
    }),
    (s) => {
      expect(s.map((x) => x.current)).toEqual([true, false, false])
      expect(s[0]).toMatchObject({ kind: 'nothing', state: 'attention', action: 'start' })
    },
  ],
  [
    'drafted: step 1 current, drafted',
    input({
      records: records({
        privacyAssessment: draftedPia(),
        stagingRegistration: draftedIam('staging', 'drafted'),
        iamRegistration: draftedIam('production', 'drafted'),
      }),
      readiness: readiness(UNMET_PIA, UNMET_IAM),
    }),
    (s) => {
      expect(s.map((x) => x.current)).toEqual([true, false, false])
      expect(s[0]).toMatchObject({
        kind: 'drafted',
        state: 'attention',
        action: 'check-and-send',
      })
    },
  ],
  [
    'assessed: step 2 current',
    input({
      records: records({
        privacyAssessment: PIA({
          state: 'approved',
          approvedAt: '2026-09-30T19:00:00.000Z',
        }),
        stagingRegistration: draftedIam('staging', 'assessed'),
        iamRegistration: draftedIam('production', 'assessed'),
      }),
      readiness: readiness(
        item('privacy-assessment', { state: 'met', since: '2026-09-30T19:00:00.000Z' }),
        UNMET_IAM,
      ),
    }),
    (s) => {
      expect(s.map((x) => x.current)).toEqual([false, true, false])
      expect(s[0]).toMatchObject({ kind: 'done', label: 'Approved 30 September' })
      expect(s[1]).toMatchObject({
        kind: 'drafted',
        state: 'attention',
        action: 'check-and-send',
      })
    },
  ],
  [
    'approved: none current',
    input({
      records: records({
        privacyAssessment: PIA({
          state: 'approved',
          approvedAt: '2026-09-21T19:00:00.000Z',
        }),
      }),
      readiness: readiness(MET_PIA),
    }),
    (s) => expect(s.map((x) => x.current)).toEqual([false, false, false]),
  ],
  [
    'sent (the default): step 1 current, with the Privacy Office, while steps 2 and 3 say registered',
    input(),
    (s) => {
      expect(s.map((x) => x.current)).toEqual([true, false, false])
      expect(s[0]).toMatchObject({ kind: 'submitted', chip: 'With UBC’s Privacy Office' })
      expect(s[1].label).toMatch(/^Registered /)
      expect(s[2].label).toMatch(/^Registered /)
    },
  ],
]

describe('the mock’s five stages, each a row (S0)', () => {
  it.each(STAGES)('%s', (_, given, check) => check(stepsOf(given)))
})

describe('the property: exactly one current step while any is not done', () => {
  const pias = [
    null,
    draftedPia(),
    PIA(),
    PIA({ state: 'draft', approvedAt: null }),
    // FE-46: with the Manifest team, and handed back by them (S3).
    PIA({ state: 'sent', submittedAt: null, submittedBy: null }),
    { ...draftedPia(), sentAt: '2026-10-03T18:00:00.000Z' },
    PIA({ state: 'approved', approvedAt: '2026-10-01T19:00:00.000Z' }),
  ]
  const registrations = (env: 'staging' | 'production') => [
    null,
    draftedIam(env, 'drafted'),
    (env === 'staging' ? STAGING : IAM)({ state: 'submitted', registeredAt: null }),
    (env === 'staging' ? STAGING : IAM)({
      state: 'change_requested',
      changeRequestedFrom: 'submitted',
    }),
    (env === 'staging' ? STAGING : IAM)({
      state: 'change_requested',
      changeRequestedFrom: 'active',
    }),
    (env === 'staging' ? STAGING : IAM)({ state: 'expired' }),
    (env === 'staging' ? STAGING : IAM)(),
  ]
  const piaItems = [UNMET_PIA, MET_PIA]
  const iamItems = [UNMET_IAM, item('iam-registration'), NOT_CWL]

  it('holds over every record × item, and only the first not done is current', () => {
    let seen = 0
    for (const privacyAssessment of pias)
      for (const stagingRegistration of registrations('staging'))
        for (const iamRegistration of registrations('production'))
          for (const p of piaItems)
            for (const i of iamItems) {
              const steps = stepsOf(
                input({
                  records: records({
                    privacyAssessment,
                    stagingRegistration,
                    iamRegistration,
                  }),
                  readiness: readiness(p, i),
                }),
              )
              const notDone = steps.filter((s) => s.state !== 'steady')
              const current = steps.filter((s) => s.current)
              expect(current).toHaveLength(notDone.length > 0 ? 1 : 0)
              if (notDone.length > 0) expect(current[0]).toBe(notDone[0])
              for (const s of steps) {
                // Only the current step is ever needs you, or offers anything.
                if (!s.current) expect(s.action).toBeNull()
                expect(s.state).not.toBe('working')
                const said = [
                  s.chip,
                  s.label,
                  s.meta,
                  s.next ?? '',
                  s.note ?? '',
                  s.owner,
                ]
                for (const text of said) {
                  expect(machineryIn(text)).toEqual([])
                  expect(text).not.toMatch(/week/i)
                  expect(text).not.toMatch(/NaN|undefined|null/)
                }
              }
              seen++
            }
    expect(seen).toBe(pias.length * 7 * 7 * 2 * 3)
  })
})

describe('vancouverDays: calendar days in Vancouver, never hours (Decision 2; Review Focus 4)', () => {
  /** A same-day submission: noon in Vancouver (the platform's `vancouverNoon`). */
  const SENT = '2026-10-05T19:00:00.000Z'

  it.each([
    ['00:30 in Vancouver', '2026-10-05T07:30:00.000Z', 0],
    ['12:30 in Vancouver', '2026-10-05T19:30:00.000Z', 0],
    ['23:30 in Vancouver', '2026-10-06T06:30:00.000Z', 0],
    ['23:30 in Toronto (20:30 in Vancouver)', '2026-10-06T03:30:00.000Z', 0],
    ['00:05 the next day in Vancouver', '2026-10-06T07:05:00.000Z', 1],
  ])('sent at noon, read at %s: %i', (_, at, days) =>
    expect(vancouverDays(SENT, new Date(at))).toBe(days),
  )

  it('a moment before it was sent is 0, never negative', () =>
    expect(vancouverDays(SENT, new Date('2026-10-04T19:00:00.000Z'))).toBe(0))

  it('across 1 November, counts calendar days whatever the zone data says of the clocks', () =>
    // Sent at noon on 31 October; read at 00:30 on 2 November in Vancouver: 36 hours, two days.
    expect(
      vancouverDays('2026-10-31T19:00:00.000Z', new Date('2026-11-02T08:30:00.000Z')),
    ).toBe(2))

  it('a day that cannot be read is null: no meta, never “NaN days”', () =>
    expect(vancouverDays('not a day', NOW)).toBeNull())

  it('waits on the page are Vancouver days, whoever reads them: Toronto at 23:30 sees the same count', () => {
    const late = new Date('2026-10-06T03:30:00.000Z')
    const given = input({
      records: records({ privacyAssessment: PIA({ submittedAt: SENT }) }),
      now: late,
    })
    expect(stepsOf({ ...given, timeZone: TORONTO })[0].meta).toBe('waiting since today')
    expect(stepsOf({ ...given, timeZone: V })[0].meta).toBe('waiting since today')
  })
})

describe('dayWords: moved from clocks.ts, unchanged', () => {
  it('names the day in their own zone', () => {
    expect(dayWords('2026-09-19T06:30:00.000Z', V)).toBe('18 September')
    expect(dayWords('2026-09-19T06:30:00.000Z', TORONTO)).toBe('19 September')
    expect(dayWords('nope', V)).toBeNull()
  })
})

describe('bandOf: the Overview’s band (Task 3)', () => {
  const empty = input({
    records: records({
      privacyAssessment: null,
      stagingRegistration: null,
      iamRegistration: null,
    }),
    readiness: readiness(UNMET_PIA, UNMET_IAM),
  })

  it('launched: no band', () => expect(bandOf(stepsOf(input()), true)).toBeNull())

  it('every step done: no band', () =>
    expect(
      bandOf(
        stepsOf(
          input({
            records: records({
              privacyAssessment: PIA({
                state: 'approved',
                approvedAt: '2026-09-21T19:00:00.000Z',
              }),
            }),
            readiness: readiness(MET_PIA),
          }),
        ),
        false,
      ),
    ).toBeNull())

  it('step 1 with nothing on file: [Start them], needs you', () =>
    expect(bandOf(stepsOf(empty), false)).toEqual({
      button: 'start',
      state: 'attention',
    }))

  it('a step waiting: [Going live], waiting', () =>
    expect(bandOf(stepsOf(input()), false)).toEqual({
      button: 'going-live',
      state: 'waiting',
    }))
})

/**
 * Trying out's line reads trying-out's step as `stepsOf` places it (Task 7): its own when it is the
 * current step (the assessment approved), and *not started yet* while the assessment is not.
 */
describe('phraseOf: a step’s state as part of another page’s sentence (Trying out’s line, Task 3)', () => {
  const APPROVED = PIA({ state: 'approved', approvedAt: '2026-09-21T19:00:00.000Z' })
  const tryingOut = (given: Records) =>
    stepsOf(
      input({
        records: { ...given, privacyAssessment: APPROVED },
        readiness: readiness(MET_PIA),
      }),
    )[1]
  it.each([
    ['nothing on file', records({ stagingRegistration: null }), 'waiting for you'],
    [
      'drafted',
      records({ stagingRegistration: draftedIam('staging', 'assessed') }),
      'waiting for you',
    ],
    [
      'with UBC',
      records({
        stagingRegistration: STAGING({
          state: 'submitted',
          registeredAt: null,
          submittedAt: '2026-10-01T19:00:00.000Z',
        }),
      }),
      'with UBC’s identity team, waiting 4 days',
    ],
    [
      'with UBC, undated',
      records({
        stagingRegistration: STAGING({ state: 'submitted', submittedAt: null }),
      }),
      'with UBC’s identity team',
    ],
    [
      'UBC asked',
      records({
        stagingRegistration: STAGING({
          state: 'change_requested',
          changeRequestedFrom: 'submitted',
        }),
      }),
      'waiting for you',
    ],
    [
      'run out',
      records({ stagingRegistration: STAGING({ state: 'expired' }) }),
      'waiting for you',
    ],
    [
      'a state we do not know',
      records({
        stagingRegistration: STAGING({
          state: 'withdrawn' as Schemas['IamRegistration']['state'],
        }),
      }),
      'we can’t tell where it is right now',
    ],
  ])('%s', (_, given, phrase) => expect(phraseOf(tryingOut(given))).toBe(phrase))

  it('the assessment not yet approved: trying-out’s, with nothing on file or drafted, is not started yet', () => {
    for (const stagingRegistration of [null, draftedIam('staging', 'drafted')])
      expect(
        phraseOf(
          stepsOf(
            input({
              records: records({ stagingRegistration }),
              readiness: readiness(UNMET_PIA),
            }),
          )[1],
        ),
      ).toBe('not started yet')
  })
})

describe('needsThem (Decision 15): a step theirs to act on raises the going-live need', () => {
  it('the current step needing them: true; waiting, not yet, or every step done: false', () => {
    const NONE = records({
      privacyAssessment: null,
      stagingRegistration: null,
      iamRegistration: null,
    })
    expect(
      needsThem(
        stepsOf(input({ records: NONE, readiness: readiness(UNMET_PIA, UNMET_IAM) })),
      ),
    ).toBe(true)
    // The mock's default: the assessment with the Privacy Office.
    expect(needsThem(stepsOf(input()))).toBe(false)
    // Every step done.
    expect(
      needsThem(
        stepsOf(
          input({
            records: records({
              privacyAssessment: PIA({
                state: 'approved',
                approvedAt: '2026-09-21T19:00:00.000Z',
              }),
            }),
            readiness: readiness(MET_PIA),
          }),
        ),
      ),
    ).toBe(false)
  })
})

/**
 * F5b TASK 7: F5'S ADMISSION GONE FOR GOOD (Decision 3). The registrations' cards exist, so every
 * step is the person's to start and send, and `sending` is no longer a parameter: what `stepsOf`
 * and `bandOf` are given is the records, the checklist and the clock.
 */
describe('Task 7: every step theirs, no `sending`, no admission', () => {
  const APPROVED = PIA({ state: 'approved', approvedAt: '2026-10-01T19:00:00.000Z' })

  it('the assessment approved, trying-out’s with nothing on file: theirs to start, needs you, no admission', () => {
    const steps = stepsOf(
      input({
        records: records({
          privacyAssessment: APPROVED,
          stagingRegistration: null,
          iamRegistration: null,
        }),
        readiness: readiness(MET_PIA, UNMET_IAM),
      }),
    )
    expect(steps[1]).toMatchObject({
      current: true,
      kind: 'nothing',
      state: 'attention',
      owner: 'you',
      action: 'start',
    })
    for (const step of steps) expect('admission' in step).toBe(false)
  })

  it('a registration drafted: theirs to check and send', () =>
    expect(
      stepsOf(
        input({
          records: records({
            privacyAssessment: APPROVED,
            stagingRegistration: draftedIam('staging', 'assessed'),
            iamRegistration: null,
          }),
          readiness: readiness(MET_PIA, UNMET_IAM),
        }),
      )[1],
    ).toMatchObject({
      current: true,
      kind: 'drafted',
      state: 'attention',
      label: 'Ready for you to check and send.',
      action: 'check-and-send',
    }))

  it('the band: [Start them] while step 1 has nothing on file, read from the steps alone', () => {
    const steps = stepsOf(
      input({
        records: records({
          privacyAssessment: null,
          stagingRegistration: null,
          iamRegistration: null,
        }),
        readiness: readiness(UNMET_PIA, UNMET_IAM),
      }),
    )
    expect(bandOf(steps, false)).toEqual({ button: 'start', state: 'attention' })
    expect(needsThem(steps)).toBe(true)
  })

  /**
   * Drafting again keeps a registration's state (the platform's `draftIamRegistration` replaces only
   * its package): after UBC's questions, or once it has run out, a package drawn since it last went
   * anywhere is a fresh draft, theirs to check and send, never *[Start]* for ever.
   */
  describe('drafted again after UBC’s questions, or once run out', () => {
    const SENT = '2026-09-20T16:00:00.000Z'
    const SUBMITTED = '2026-09-20T19:00:00.000Z'
    const again = (
      state: 'change_requested' | 'expired',
      generatedAt: string,
    ): Schemas['IamRegistration'] =>
      STAGING({
        state,
        changeRequestedFrom: state === 'change_requested' ? 'submitted' : null,
        registeredAt: null,
        sentAt: SENT,
        submittedAt: SUBMITTED,
        package: fixtures.registrationPackage('staging', 'assessed', generatedAt),
      })
    const stagingOf = (registration: Schemas['IamRegistration']) =>
      stepsOf(
        input({
          records: records({
            privacyAssessment: APPROVED,
            stagingRegistration: registration,
            iamRegistration: null,
          }),
          readiness: readiness(MET_PIA, UNMET_IAM),
        }),
      )[1]

    it.each(['change_requested', 'expired'] as const)(
      '%s, its package the one sent: [Start], a new draft',
      (state) =>
        expect(stagingOf(again(state, '2026-09-20T15:00:00.000Z'))).toMatchObject({
          current: true,
          state: 'attention',
          action: 'start',
        }),
    )

    it('UBC’s questions, drafted again since: ready for them to check and send', () =>
      expect(
        stagingOf(again('change_requested', '2026-10-04T16:00:00.000Z')),
      ).toMatchObject({
        current: true,
        kind: 'drafted',
        state: 'attention',
        label: 'Ready for you to check and send.',
        action: 'check-and-send',
      }))

    it('run out, drafted again since: still says it ran out, and is theirs to check and send (minors m166)', () =>
      expect(stagingOf(again('expired', '2026-10-04T16:00:00.000Z'))).toMatchObject({
        current: true,
        kind: 'expired',
        state: 'attention',
        label: 'Its registration has run out.',
        note: 'Check it again and send it.',
        action: 'check-and-send',
      }))

    /**
     * MINORS m166: drafted again, sent to the Manifest team, and handed back by them: the record is
     * back where it was sent from (`change_requested`, or `expired`) with the package they sent, so
     * it says the team handed it back, as the email does. Told by the Vancouver day, as the
     * assessment's is: the team's submission is stamped at noon of its day.
     */
    const handedBack = (
      state: 'change_requested' | 'expired',
      draftedAt: string,
      sentAt: string,
    ) =>
      STAGING({
        state,
        changeRequestedFrom: state === 'change_requested' ? 'submitted' : null,
        registeredAt: null,
        sentAt,
        submittedAt: SUBMITTED,
        package: fixtures.registrationPackage('staging', 'assessed', draftedAt),
      })
    it.each(['change_requested', 'expired'] as const)(
      '%s, sent again and handed back by the Manifest team: their words, theirs to check and send (minors m166)',
      (state) =>
        expect(
          stagingOf(
            handedBack(state, '2026-10-03T16:00:00.000Z', '2026-10-03T18:00:00.000Z'),
          ),
        ).toMatchObject({
          current: true,
          kind: 'handed-back',
          state: 'attention',
          label: 'The Manifest team handed it back.',
          note: 'They’ll be in touch about why.',
          action: 'check-and-send',
        }),
    )
    it('sent at 3 pm the day the team’s submission is stamped at noon: still UBC’s questions (minors m166)', () =>
      expect(
        stagingOf(
          handedBack(
            'change_requested',
            '2026-09-20T21:00:00.000Z',
            '2026-09-20T22:00:00.000Z',
          ),
        ),
      ).toMatchObject({ kind: 'asked', label: 'UBC’s identity team asked about it.' }))
  })
})
