import { describe, expect, it } from 'vitest'
import { machineryIn } from '../../../web/src/screens/machinery.js'
import type { Conversation, Happening } from '../api/progress.js'
import type { EmailKind, KeptApp, KeptMember, Outgoing } from '../store/keeping.js'
import { asksOf } from './happenings.js'
import {
  emailsFor,
  questionEmails,
  stoppedEmail,
  waitingEmail,
  type StoppedWhy,
} from './emails.js'

/**
 * F6 TASK 5: THE EMAILS (D3), pure. Who is emailed what for one happening, and the words: plain
 * text, the app's name first, one link, the last line, Vancouver's time, and no machinery (C3:
 * the page's own list, imported, so one list has two readers).
 */
const P = '11111111-1111-4111-8111-111111111111'
const ALICE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BOB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const CAROL = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const DAN = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const STRANGER = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const ORIGIN = 'http://127.0.0.1:7105'
const R1 = 'r1000000-0000-4000-8000-000000000001'
const I1 = 'i1000000-0000-4000-8000-000000000001'
const INC = 'n1000000-0000-4000-8000-000000000001'

const APP: KeptApp = {
  projectId: P,
  name: 'Reading responses',
  slug: 'reading-responses',
  state: 'active',
  launchedAt: '2026-09-18T16:00:00.000Z',
  studentsUrl: 'https://reading-responses.manifest.internal',
}
const MEMBERS: KeptMember[] = [
  { userId: ALICE, role: 'owner', displayName: 'Alice Owner', email: 'alice@ubc.ca' },
  { userId: BOB, role: 'collaborator', displayName: 'Bob Helper', email: 'bob@ubc.ca' },
  { userId: CAROL, role: 'owner', displayName: 'Carol Owner', email: 'carol@ubc.ca' },
  { userId: DAN, role: 'owner', displayName: 'Dan Owner', email: 'dan@ubc.ca' },
]
const OWNERS = ['alice@ubc.ca', 'carol@ubc.ca', 'dan@ubc.ca']
const FROM = '2026-10-01T17:03:00.000Z'
const TO = '2026-10-01T17:07:00.000Z'

const context = (patch: Partial<Parameters<typeof emailsFor>[1]> = {}) => ({
  app: APP,
  members: MEMBERS,
  origin: ORIGIN,
  at: FROM,
  id: 'e0000001',
  administrator: null,
  ...patch,
})

const sentTo = (outgoing: Outgoing[]) => outgoing.map((one) => one.key.recipient)

describe('emailsFor: who is emailed what (D3; Decisions 13 and 15)', () => {
  const cases: [Happening, EmailKind | null, string[], string][] = [
    [
      { kind: 'change-failed', incidentId: INC, releaseId: R1 },
      'trouble',
      OWNERS,
      `${P}:e0000001`,
    ],
    [{ kind: 'unreachable', from: FROM }, 'trouble', OWNERS, `${P}:outage:${FROM}`],
    [
      { kind: 'answering-again', from: FROM, to: TO },
      'trouble',
      OWNERS,
      `${P}:answering:${FROM}`,
    ],
    // W7 (Rich, manifest 8e04181): replacing stopped while the rest still serve — the owners, once
    // per stop; a helper reads the line alone.
    [{ kind: 'one-short', from: FROM }, 'trouble', OWNERS, `${P}:one-short:${FROM}`],
    [{ kind: 'signed-off', releaseId: R1 }, 'over', OWNERS, `${P}:e0000001`],
    [{ kind: 'turned-down', releaseId: R1 }, 'over', OWNERS, `${P}:e0000001`],
    [{ kind: 'dry-run', passed: true }, 'over', OWNERS, `${P}:e0000001`],
    [{ kind: 'dry-run', passed: false }, 'over', OWNERS, `${P}:e0000001`],
    [
      { kind: 'answered', by: 'identity', state: 'active' },
      'over',
      OWNERS,
      `${P}:e0000001`,
    ],
    [
      { kind: 'answered', by: 'privacy', state: 'approved' },
      'over',
      OWNERS,
      `${P}:e0000001`,
    ],
    // Nobody is emailed about what they did themselves, nor about themselves.
    [
      {
        kind: 'member-added',
        userId: BOB,
        role: 'collaborator',
        previousRole: null,
        by: ALICE,
      },
      'people',
      ['carol@ubc.ca', 'dan@ubc.ca'],
      `${P}:e0000001`,
    ],
    [
      {
        kind: 'member-added',
        userId: CAROL,
        role: 'owner',
        previousRole: 'collaborator',
        by: ALICE,
      },
      'people',
      ['dan@ubc.ca'],
      `${P}:e0000001`,
    ],
    [
      { kind: 'member-removed', userId: BOB, by: CAROL },
      'people',
      ['alice@ubc.ca', 'dan@ubc.ca'],
      `${P}:e0000001`,
    ],
    [
      { kind: 'member-removed', userId: STRANGER, by: null },
      'people',
      OWNERS,
      `${P}:e0000001`,
    ],
    [{ kind: 'went-live', instanceId: I1 }, null, [], ''],
    // M280: a test with everyone at once is a line alone: an email would be new words, none approved.
    [{ kind: 'load-rehearsal', passed: true }, null, [], ''],
    [{ kind: 'load-rehearsal', passed: false }, null, [], ''],
    [{ kind: 'reached-students', instanceId: I1, releaseId: R1 }, null, [], ''],
    [{ kind: 'sent', to: 'identity' }, null, [], ''],
    [{ kind: 'sent', to: 'privacy' }, null, [], ''],
    // F5b sitting 3's Step 0: the Manifest team's submission emails no owner (F6's emails do not move).
    [{ kind: 'submitted', to: 'identity' }, null, [], ''],
    [{ kind: 'submitted', to: 'privacy' }, null, [], ''],
    // Rich, 2026-10-08 16:09 (8b7db3f, A5's question (b)): the team's hand-back emails every owner.
    [{ kind: 'returned', to: 'identity' }, 'over', OWNERS, `${P}:e0000001`],
    [{ kind: 'returned', to: 'privacy' }, 'over', OWNERS, `${P}:e0000001`],
    [{ kind: 'returned', to: 'identity', change: true }, 'over', OWNERS, `${P}:e0000001`],
    // A2's (i) (Rich, 2026-10-13 ~18:14): the live address's AI lost a model, to every owner; the
    // draft's or trying-out's is a line of what happened, never an email.
    [
      { kind: 'models-withdrawn', environment: 'production', revoked: false },
      'trouble',
      OWNERS,
      `${P}:models-withdrawn:2026-10-01T17`,
    ],
    [
      { kind: 'models-withdrawn', environment: 'production', revoked: true },
      'trouble',
      OWNERS,
      `${P}:models-withdrawn:2026-10-01T17`,
    ],
    [{ kind: 'models-withdrawn', environment: 'staging', revoked: true }, null, [], ''],
    [{ kind: 'models-withdrawn', environment: 'sandbox', revoked: false }, null, [], ''],
    [{ kind: 'switched-off', by: ALICE }, null, [], ''],
    [{ kind: 'switched-on', by: ALICE }, null, [], ''],
    [{ kind: 'renamed', from: 'a', to: 'b', by: ALICE }, null, [], ''],
  ]

  it.each(cases)('%j → %s', (happening, kind, recipients, key) => {
    const outgoing = emailsFor(happening, context())
    expect(sentTo(outgoing)).toEqual(recipients)
    for (const one of outgoing) {
      expect(one.key.kind).toBe(kind)
      expect(one.key.happening).toBe(key)
    }
  })

  it('a change that did not go live, before the first launch, emails nobody (Decision 15)', () => {
    const happening: Happening = { kind: 'change-failed', incidentId: INC, releaseId: R1 }
    expect(emailsFor(happening, context({ app: { ...APP, launchedAt: null } }))).toEqual(
      [],
    )
  })

  it("the tenth round's review, Minor 3: one platform start's withdrawals on the live address (one event per instance) are one email per owner, keyed by the hour", () => {
    const keys = ['e1', 'e2', 'e3'].map(
      (id, i) =>
        emailsFor(
          { kind: 'models-withdrawn', environment: 'production', revoked: i === 2 },
          context({ id, at: `2026-10-01T17:0${i}:00.000Z` }),
        )[0]!.key.happening,
    )
    expect(new Set(keys)).toEqual(new Set([`${P}:models-withdrawn:2026-10-01T17`]))
    expect(
      emailsFor(
        { kind: 'models-withdrawn', environment: 'production', revoked: false },
        context({ at: '2026-10-01T18:00:00.000Z' }),
      )[0]!.key.happening,
    ).toBe(`${P}:models-withdrawn:2026-10-01T18`)
  })

  it("the tenth round's review, Minor 4: what happened on the live address before it went live (a replay heard after) emails nobody, however late it is heard", () => {
    const before = context({ at: '2026-09-18T15:59:00.000Z' })
    expect(
      emailsFor(
        { kind: 'models-withdrawn', environment: 'production', revoked: true },
        before,
      ),
    ).toEqual([])
    expect(
      emailsFor({ kind: 'change-failed', incidentId: INC, releaseId: R1 }, before),
    ).toEqual([])
  })

  it("A2's (i): the live address's AI losing a model before the first launch emails nobody", () => {
    const happening: Happening = {
      kind: 'models-withdrawn',
      environment: 'production',
      revoked: true,
    }
    expect(emailsFor(happening, context({ app: { ...APP, launchedAt: null } }))).toEqual(
      [],
    )
  })

  it('an owner with no address is skipped, and the rest are still emailed', () => {
    const members = MEMBERS.map((member) =>
      member.userId === CAROL ? { ...member, email: '' } : member,
    )
    expect(
      sentTo(emailsFor({ kind: 'signed-off', releaseId: R1 }, context({ members }))),
    ).toEqual(['alice@ubc.ca', 'dan@ubc.ca'])
  })
})

const conversation: Conversation = {
  id: 'c0000000-0000-4000-8000-000000000001',
  personId: ALICE,
  projectId: P,
  title: 'Add a word count',
  state: 'built',
  description: 'Add a word count to each response.',
  createdAt: '2026-09-29T16:00:00.000Z',
  updatedAt: '2026-09-30T16:00:00.000Z',
}
const waiting = (why: Parameters<typeof waitingEmail>[0]) =>
  waitingEmail(why, {
    app: APP,
    conversation,
    to: 'alice@ubc.ca',
    origin: ORIGIN,
    key: `${P}:k`,
  })

/** One of every email, with the page it must link to. */
const every: [string, Outgoing, string][] = [
  ...(
    [
      [{ kind: 'change-failed', incidentId: INC, releaseId: R1 }, ''],
      [{ kind: 'unreachable', from: FROM }, ''],
      [{ kind: 'answering-again', from: FROM, to: TO }, ''],
      [{ kind: 'one-short', from: FROM }, ''],
      [{ kind: 'models-withdrawn', environment: 'production', revoked: false }, ''],
      [{ kind: 'models-withdrawn', environment: 'production', revoked: true }, ''],
      [{ kind: 'signed-off', releaseId: R1 }, '/going-live'],
      [{ kind: 'turned-down', releaseId: R1 }, '/going-live'],
      [{ kind: 'dry-run', passed: true }, '/going-live'],
      [{ kind: 'dry-run', passed: false }, '/going-live'],
      [{ kind: 'answered', by: 'identity', state: 'active' }, '/going-live'],
      [{ kind: 'answered', by: 'identity', state: 'change_requested' }, '/going-live'],
      [{ kind: 'answered', by: 'identity', state: 'expired' }, '/going-live'],
      [{ kind: 'answered', by: 'privacy', state: 'approved' }, '/going-live'],
      [{ kind: 'answered', by: 'privacy', state: 'draft' }, '/going-live'],
      [{ kind: 'returned', to: 'identity' }, '/going-live'],
      [{ kind: 'returned', to: 'privacy' }, '/going-live'],
      // The review's M8: a change handed back leaves the live registration as it was: the Overview.
      [{ kind: 'returned', to: 'identity', change: true }, ''],
      [
        {
          kind: 'member-added',
          userId: BOB,
          role: 'collaborator',
          previousRole: null,
          by: CAROL,
        },
        '',
      ],
      [
        {
          kind: 'member-added',
          userId: BOB,
          role: 'owner',
          previousRole: 'collaborator',
          by: null,
        },
        '',
      ],
      [{ kind: 'member-removed', userId: BOB, by: CAROL }, ''],
    ] as [Happening, string][]
  ).map(([happening, page]): [string, Outgoing, string] => [
    happening.kind,
    emailsFor(happening, context())[0]!,
    `${ORIGIN}/apps/reading-responses${page}`,
  ]),
  ...(['finished', 'needs-you', 'a-day'] as const).map(
    (why): [string, Outgoing, string] => [
      why,
      waiting(why),
      `${ORIGIN}/apps/reading-responses/conversations/${conversation.id}`,
    ],
  ),
]

describe('the words: plain text in our words (C3)', () => {
  it.each(every)(
    '%s: the app first, one link to its page, no machinery, and why you got it',
    (_, one, link) => {
      expect(one.subject.startsWith('Reading responses')).toBe(true)
      expect(one.text.match(/https?:\/\//g)).toHaveLength(1)
      expect(one.text).toContain(link)
      expect(one.text.split('\n').at(-1)).toMatch(/^You're getting this because you /)
      expect(machineryIn(`${one.subject}\n${one.text.replace(link, '')}`)).toEqual([])
      for (const id of [INC, R1, I1, P, ALICE, BOB, CAROL])
        expect(one.text).not.toContain(id)
    },
  )

  it('an owner reads why they got it; the person whose work it is reads theirs', () => {
    expect(emailsFor({ kind: 'signed-off', releaseId: R1 }, context())[0]!.text).toMatch(
      /You're getting this because you own Reading responses on Manifest\.$/,
    )
    expect(waiting('finished').text).toMatch(
      /You're getting this because you asked us to work on Reading responses\.$/,
    )
  })

  it('times are Vancouver’s; an outage says how long it was down', () => {
    expect(emailsFor({ kind: 'unreachable', from: FROM }, context())[0]!.text).toContain(
      'since 10:03am',
    )
    const again = emailsFor(
      { kind: 'answering-again', from: FROM, to: TO },
      context(),
    )[0]!
    expect(again.text).toContain('since 10:07am')
    expect(again.text).toContain('It was down for 4 minutes.')
    const long = emailsFor(
      { kind: 'answering-again', from: FROM, to: '2026-10-01T18:04:00.000Z' },
      context(),
    )[0]!
    expect(long.text).toContain('It was down for 1 hour and 1 minute.')
  })

  it('m171, ours, for Rich: a registration handed back says which, the trying-out address’s or the students’', () => {
    const back = (environment: 'staging' | 'production') =>
      emailsFor({ kind: 'returned', to: 'identity', environment }, context())[0]!.text
    expect(back('staging')).toContain(
      "The Manifest team handed back the request to register your trying-out address for Reading responses with UBC's identity team, unsent. They'll be in touch about why. Check it, then send it again, on Going live:",
    )
    expect(back('production')).toContain(
      "The Manifest team handed back the request to register your students' address for Reading responses with UBC's identity team, unsent. They'll be in touch about why. Check it, then send it again, on Going live:",
    )
    // An event kept from before, naming neither: as before.
    expect(emailsFor({ kind: 'returned', to: 'identity' }, context())[0]!.text).toContain(
      "The Manifest team handed the request to register Reading responses with UBC's identity team back, unsent.",
    )
  })

  it('m174, ours, for Rich: UBC’s answer to a change, after the launch, says the change and links the Overview', () => {
    const answered = (
      state: string,
      patch: Partial<Parameters<typeof emailsFor>[1]> = {},
      environment: 'staging' | 'production' = 'production',
    ) =>
      emailsFor(
        { kind: 'answered', by: 'identity', state, environment },
        context({ change: true, ...patch }),
      )[0]!
    const overview = `${ORIGIN}/apps/reading-responses\n`
    const active = answered('active')
    expect(active.subject).toBe("Reading responses: UBC's identity team answered")
    expect(active.text).toContain(
      "UBC's identity team answered the request to change what Reading responses asks about the people who sign in. What happened is on its page:",
    )
    expect(active.text).toContain(overview)
    expect(answered('change_requested').text).toContain(
      "UBC's identity team asked about the request to change what Reading responses asks about the people who sign in. What happened is on its page:",
    )
    expect(
      machineryIn(active.text.replace(`${ORIGIN}/apps/reading-responses`, '')),
    ).toEqual([])
    // No change asked, before the launch, or staging's: F6's words and Going live, as before.
    for (const one of [
      answered('active', { change: false }),
      answered('active', { app: { ...APP, launchedAt: null } }),
      answered('active', {}, 'staging'),
    ]) {
      expect(one.text).toContain(
        "UBC's identity team registered Reading responses. Going live has the rest:",
      )
      expect(one.text).toContain(`${ORIGIN}/apps/reading-responses/going-live`)
    }
  })

  it("A2's (i), ours, for Rich: a model the live app uses withdrawn, narrowed or revoked, since when, and what they can do", () => {
    const narrowed = emailsFor(
      { kind: 'models-withdrawn', environment: 'production', revoked: false },
      context(),
    )[0]!
    expect(narrowed.subject).toBe(
      'Reading responses: a model it uses is no longer allowed',
    )
    expect(narrowed.text).toContain(
      "Since 10:03am on 1 October, a model Reading responses uses for your students is no longer allowed with the information it holds. Anything in it that uses that model is refused; the rest still works. You can ask us to change it to a model that's allowed, from its page:",
    )
    const revoked = emailsFor(
      { kind: 'models-withdrawn', environment: 'production', revoked: true },
      context(),
    )[0]!
    expect(revoked.subject).toBe(
      'Reading responses: its AI stopped working for your students',
    )
    expect(revoked.text).toContain(
      'Since 10:03am on 1 October, the models Reading responses uses for your students are no longer allowed with the information it holds, so its AI has stopped working. The rest of it still works. You can ask us to change it to models that are allowed, from its page:',
    )
  })

  it('the subjects, as Rich was shown them', () => {
    const subject = (happening: Happening) => emailsFor(happening, context())[0]!.subject
    expect(subject({ kind: 'change-failed', incidentId: INC, releaseId: R1 })).toBe(
      "Reading responses: a change didn't go live",
    )
    expect(subject({ kind: 'unreachable', from: FROM })).toBe(
      "Reading responses: your students can't reach it",
    )
    expect(subject({ kind: 'answering-again', from: FROM, to: TO })).toBe(
      'Reading responses is answering again',
    )
    expect(subject({ kind: 'signed-off', releaseId: R1 })).toBe(
      'Reading responses: signed off',
    )
    expect(subject({ kind: 'turned-down', releaseId: R1 })).toBe(
      'Reading responses: not signed off',
    )
    expect(subject({ kind: 'dry-run', passed: true })).toBe(
      'Reading responses: the dry run worked',
    )
    expect(subject({ kind: 'dry-run', passed: false })).toBe(
      "Reading responses: the dry run didn't sign anyone in",
    )
    expect(subject({ kind: 'answered', by: 'identity', state: 'active' })).toBe(
      "Reading responses: UBC's identity team answered",
    )
    expect(subject({ kind: 'answered', by: 'privacy', state: 'approved' })).toBe(
      "Reading responses: UBC's Privacy Office answered",
    )
    // Ours, for Rich (his "your … came back from the Manifest team", 2026-10-08 16:09).
    expect(subject({ kind: 'returned', to: 'privacy' })).toBe(
      'Reading responses: your privacy assessment came back from the Manifest team',
    )
    expect(subject({ kind: 'returned', to: 'identity' })).toBe(
      "Reading responses: your request to UBC's identity team came back from the Manifest team",
    )
    expect(subject({ kind: 'returned', to: 'identity', change: true })).toBe(
      "Reading responses: your request to UBC's identity team came back from the Manifest team",
    )
    expect(waiting('finished').subject).toBe("Reading responses: we've finished")
    expect(waiting('needs-you').subject).toBe('Reading responses: we need you')
    expect(waiting('a-day').subject).toBe('Reading responses: still waiting for you')
  })

  it('people are named by the kept members; one we do not keep is someone', () => {
    const added = emailsFor(
      {
        kind: 'member-added',
        userId: BOB,
        role: 'collaborator',
        previousRole: null,
        by: CAROL,
      },
      context(),
    )[0]!
    expect(added.subject).toBe('Reading responses: Bob Helper was added')
    expect(added.text).toContain('Carol Owner added Bob Helper')
    const promoted = emailsFor(
      {
        kind: 'member-added',
        userId: BOB,
        role: 'owner',
        previousRole: 'collaborator',
        by: STRANGER,
      },
      context(),
    )[0]!
    expect(promoted.subject).toBe('Reading responses: Bob Helper is now an owner')
    expect(promoted.text).toContain('Someone made Bob Helper an owner')
    const removed = emailsFor(
      { kind: 'member-removed', userId: STRANGER, by: null },
      context(),
    )[0]!
    expect(removed.subject).toBe('Reading responses: someone was taken off it')
  })

  it('a platform administrator who is not a member (the adoption note’s question 10, Rich 2026-10-03: the emails too): named where a member would be, and their reason', () => {
    const OPERATOR = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
    const administrator = { name: 'Operator One', reason: 'Bob asked to leave' }
    const body = (happening: Happening) =>
      emailsFor(happening, context({ administrator }))[0]!.text.split('\n')[0]
    expect(body({ kind: 'member-removed', userId: BOB, by: OPERATOR })).toBe(
      "Operator One, a Manifest administrator, took Bob Helper off Reading responses, and said: ‘Bob asked to leave’. Who's on it is on its page:",
    )
    expect(body({ kind: 'member-removed', userId: STRANGER, by: OPERATOR })).toBe(
      "Operator One, a Manifest administrator, took someone off Reading responses, and said: ‘Bob asked to leave’. Who's on it is on its page:",
    )
    expect(
      body({
        kind: 'member-added',
        userId: BOB,
        role: 'collaborator',
        previousRole: null,
        by: OPERATOR,
      }),
    ).toBe(
      "Operator One, a Manifest administrator, added Bob Helper to Reading responses, as a helper, and said: ‘Bob asked to leave’. Who's on it is on its page:",
    )
    expect(
      body({
        kind: 'member-added',
        userId: BOB,
        role: 'owner',
        previousRole: 'collaborator',
        by: OPERATOR,
      }),
    ).toBe(
      "Operator One, a Manifest administrator, made Bob Helper an owner of Reading responses, and said: ‘Bob asked to leave’. They were a helper. Who's on it is on its page:",
    )
    // Every owner is told: the administrator is none of them.
    expect(
      sentTo(
        emailsFor(
          { kind: 'member-removed', userId: BOB, by: OPERATOR },
          context({ administrator }),
        ),
      ),
    ).toEqual(OWNERS)
  })

  // Rich's word, 2026-10-02: the bodies as written, with three tidy-ups (A, B and C).
  it('A and B: never "<app>\'s", and every time carries its day, Vancouver’s', () => {
    const body = (happening: Happening) =>
      emailsFor(happening, context())[0]!.text.split('\n')[0]
    expect(body({ kind: 'answered', by: 'identity', state: 'change_requested' })).toBe(
      "UBC's identity team asked for a change to the request for Reading responses. Going live has the rest:",
    )
    expect(body({ kind: 'answered', by: 'privacy', state: 'approved' })).toBe(
      "UBC's Privacy Office approved the privacy assessment for Reading responses. Going live has the rest:",
    )
    expect(body({ kind: 'answered', by: 'privacy', state: 'draft' })).toBe(
      "UBC's Privacy Office answered about the privacy assessment for Reading responses. Going live has the rest:",
    )
    // Ours, for Rich: the hand-back, unsent; the team's reason travels outside the record.
    expect(body({ kind: 'returned', to: 'privacy' })).toBe(
      "The Manifest team handed the privacy assessment for Reading responses back, unsent. They'll be in touch about why. Check it, then send it again, on Going live:",
    )
    expect(body({ kind: 'returned', to: 'identity' })).toBe(
      "The Manifest team handed the request to register Reading responses with UBC's identity team back, unsent. They'll be in touch about why. Check it, then send it again, on Going live:",
    )
    // The review's M8: never "send it again on Going live" for a change; what UBC registered stands.
    expect(body({ kind: 'returned', to: 'identity', change: true })).toBe(
      "The Manifest team handed back the request for UBC's identity team, unsent: what UBC registered for Reading responses still stands. They'll be in touch about why:",
    )
    const change = emailsFor(
      { kind: 'returned', to: 'identity', change: true },
      context(),
    )[0]!
    expect(change.text).toContain(`${ORIGIN}/apps/reading-responses`)
    expect(change.text).not.toContain('/going-live')
    for (const [, one] of every) expect(one.text).not.toContain("Reading responses's")
    expect(body({ kind: 'change-failed', incidentId: INC, releaseId: R1 })).toBe(
      "A change to Reading responses didn't go live, at 10:03am on 1 October. Nobody has lost anything: your students still have the version from before. You can give it to your agent from its page:",
    )
    expect(body({ kind: 'unreachable', from: FROM })).toBe(
      "Your students can't reach Reading responses, since 10:03am on 1 October. We can see that, not why. Starting it again usually fixes it, and you can do that from its page:",
    )
    // Contract 1.9.0 (manifest 3a94028): the platform stopped replacing it, so never "usually fixes it".
    expect(body({ kind: 'unreachable', from: FROM, stopped: true })).toBe(
      "Your students can't reach Reading responses, since 10:03am on 1 October. It kept stopping, so we stopped starting it again: something in it needs changing first. From its page you can give what happened to your agent, then start it again once it's changed:",
    )
    expect(body({ kind: 'answering-again', from: FROM, to: TO })).toBe(
      'Reading responses is answering again, since 10:07am on 1 October. It was down for 4 minutes. What happened is on its page:',
    )
    // W7 (Rich, manifest 8e04181), ours, for Rich: copies, never machinery; no press offered (no band need).
    expect(body({ kind: 'one-short', from: FROM })).toBe(
      'Your students can still reach Reading responses, but since 10:03am on 1 October it has been running one copy short: one of its copies kept stopping, so we stopped starting it again. It gets every copy back the next time a version reaches your students. What happened is on its page:',
    )
    expect(emailsFor({ kind: 'one-short', from: FROM }, context())[0]!.subject).toBe(
      'Reading responses: running one copy short',
    )
    // The day is Vancouver's, as the clock is: 02:00Z on 2 October is 7:00pm on 1 October there.
    expect(body({ kind: 'unreachable', from: '2026-10-02T02:00:00.000Z' })).toContain(
      'since 7:00pm on 1 October.',
    )
  })

  it('C: when we can name neither person, the body says what happened, never "someone … someone"', () => {
    const body = (happening: Happening) =>
      emailsFor(happening, context())[0]!.text.split('\n')[0]
    expect(
      body({
        kind: 'member-added',
        userId: STRANGER,
        role: 'collaborator',
        previousRole: null,
        by: null,
      }),
    ).toBe(
      "Someone was added to Reading responses, as a helper. Who's on it is on its page:",
    )
    expect(
      body({
        kind: 'member-added',
        userId: STRANGER,
        role: 'owner',
        previousRole: 'collaborator',
        by: null,
      }),
    ).toBe(
      "Someone is now an owner of Reading responses. They were a helper. Who's on it is on its page:",
    )
    expect(body({ kind: 'member-removed', userId: STRANGER, by: null })).toBe(
      "Someone was taken off Reading responses. Who's on it is on its page:",
    )
    // One of them named: as before.
    expect(body({ kind: 'member-removed', userId: BOB, by: null })).toBe(
      "Someone took Bob Helper off Reading responses. Who's on it is on its page:",
    )
    expect(body({ kind: 'member-removed', userId: STRANGER, by: CAROL })).toBe(
      "Carol Owner took someone off Reading responses. Who's on it is on its page:",
    )
  })

  it('waitingEmail is the person’s, keyed as asked', () => {
    expect(waiting('needs-you').key).toEqual({
      kind: 'waiting',
      happening: `${P}:k`,
      recipient: 'alice@ubc.ca',
    })
  })
})

describe('stoppedEmail: why their work stopped, plainly, never "we need you" (m69, m76: Rich’s words, 2026-10-03)', () => {
  const LAST = "You're getting this because you asked us to work on Reading responses."
  const LINK = `${ORIGIN}/apps/reading-responses/conversations/${conversation.id}`
  const stopped = (why: StoppedWhy, first: boolean) =>
    stoppedEmail(why, {
      app: APP,
      conversation,
      first,
      to: 'alice@ubc.ca',
      origin: ORIGIN,
      key: `${P}:k`,
    })

  it.each([
    [
      'switched-off',
      false,
      'Reading responses: your change stopped',
      `Your change to Reading responses stopped because the app was switched off. You can read where we got to in the conversation:\n\n${LINK}\n\n${LAST}`,
    ],
    [
      'deleted',
      false,
      'Reading responses: your change stopped',
      `Your change to Reading responses stopped because the app was deleted.\n\n${LAST}`,
    ],
    [
      'taken-off',
      false,
      'Reading responses: your change stopped',
      `Your change to Reading responses stopped because you were taken off the app. Its owners can add you again.\n\n${LAST}`,
    ],
    [
      'switched-off',
      true,
      'Reading responses: building it stopped',
      `Building Reading responses stopped because the app was switched off. You can read where we got to in the conversation:\n\n${LINK}\n\n${LAST}`,
    ],
    [
      'deleted',
      true,
      'Reading responses: building it stopped',
      `Building Reading responses stopped because the app was deleted.\n\n${LAST}`,
    ],
    [
      'taken-off',
      true,
      'Reading responses: building it stopped',
      `Building Reading responses stopped because you were taken off the app. Its owners can add you again.\n\n${LAST}`,
    ],
  ] as const)(
    '%s (a first build: %s): its subject and words',
    (why, first, subject, text) => {
      const one = stopped(why, first)
      expect(one.subject).toBe(subject)
      expect(one.text).toBe(text)
      expect(machineryIn(`${one.subject}\n${one.text.replace(LINK, '')}`)).toEqual([])
      for (const id of [P, ALICE]) expect(one.text).not.toContain(id)
    },
  )

  it('only a switched-off app’s conversation is linked: a deleted app has no pages, and someone taken off reads none', () => {
    expect(stopped('switched-off', false).text.match(/https?:\/\//g)).toHaveLength(1)
    expect(stopped('deleted', false).text).not.toMatch(/https?:\/\//)
    expect(stopped('taken-off', false).text).not.toMatch(/https?:\/\//)
  })

  it('is the person’s, keyed as asked', () => {
    expect(stopped('taken-off', true).key).toEqual({
      kind: 'waiting',
      happening: `${P}:k`,
      recipient: 'alice@ubc.ca',
    })
  })
})

describe('questionEmails: their agent’s question, to the owners (F6b Task 12, Decision 14)', () => {
  const Q = 'q1000000-0000-4000-8000-000000000001'
  const T = 't1000000-0000-4000-8000-000000000001'
  /** Heard at 10:12am on 3 October in Vancouver: it stops waiting at the same time the next day. */
  const question = (action = 'members:manage') => ({
    pendingActionId: Q,
    tokenId: T,
    action,
    at: '2026-10-03T17:12:00.000Z',
    expiresAt: '2026-10-04T17:12:00.000Z',
  })
  const asked = (
    action?: string,
    tokenName: string | null = 'Claude Code',
    maker: string | null = tokenName === null ? null : ALICE,
  ) =>
    questionEmails(question(action), {
      app: APP,
      members: MEMBERS,
      origin: ORIGIN,
      tokenName,
      maker,
    })

  it('once to each owner, keyed by the question, as work waiting; never to a helper', () => {
    const sent = asked()
    expect(sentTo(sent)).toEqual(OWNERS)
    expect(sent.map((one) => one.key.kind)).toEqual(['waiting', 'waiting', 'waiting'])
    expect(new Set(sent.map((one) => one.key.happening))).toEqual(
      new Set([`${P}:agent-asks:${Q}`]),
    )
  })

  it('an owner with no address is skipped', () => {
    const members = MEMBERS.map((m) => (m.userId === CAROL ? { ...m, email: '' } : m))
    expect(
      sentTo(
        questionEmails(question(), {
          app: APP,
          members,
          origin: ORIGIN,
          tokenName: null,
          maker: null,
        }),
      ),
    ).toEqual(['alice@ubc.ca', 'dan@ubc.ca'])
  })

  it('its subject, its body naming the agent and the action, when it stops waiting (Vancouver’s), and a link to Agents', () => {
    const [one] = asked()
    expect(one!.subject).toBe('Reading responses: your agent is asking something')
    expect(one!.text).toBe(
      [
        "Your agent 'Claude Code' asked to change who's on Reading responses. It stops waiting at 10:12am on 4 October. Answer it on its page:",
        `${ORIGIN}/apps/reading-responses/agents`,
        "You're getting this because you own Reading responses on Manifest.",
      ].join('\n\n'),
    )
  })

  it('whose agent, to each owner (m129, Rich’s words of 2026-10-03): their own is theirs, another’s by the kept members’ name, one we cannot name an agent', () => {
    const first = (one: Outgoing) => one.text.split('\n')[0]!
    const to = (sent: Outgoing[], email: string) =>
      sent.find((one) => one.key.recipient === email)!
    const byAlice = asked('members:manage', 'Claude Code', ALICE)
    expect(to(byAlice, 'alice@ubc.ca').subject).toBe(
      'Reading responses: your agent is asking something',
    )
    expect(first(to(byAlice, 'alice@ubc.ca'))).toMatch(
      /^Your agent 'Claude Code' asked to /,
    )
    expect(to(byAlice, 'carol@ubc.ca').subject).toBe(
      "Reading responses: Alice Owner's agent is asking something",
    )
    expect(first(to(byAlice, 'carol@ubc.ca'))).toBe(
      "Alice Owner's agent 'Claude Code' asked to change who's on Reading responses. It stops waiting at 10:12am on 4 October. Answer it on its page:",
    )
    // One question, one key: each owner's own words under it.
    expect(new Set(byAlice.map((one) => one.key.happening)).size).toBe(1)
    // A helper's agent: Bob's, to every owner.
    expect(asked('members:manage', 'Claude Code', BOB).map(first)).toEqual(
      OWNERS.map(
        () =>
          "Bob Helper's agent 'Claude Code' asked to change who's on Reading responses. It stops waiting at 10:12am on 4 October. Answer it on its page:",
      ),
    )
    const elsewhere = asked('members:manage', 'Claude Code', STRANGER)
    expect(elsewhere[0]!.subject).toBe('Reading responses: an agent is asking something')
    expect(first(elsewhere[0]!)).toMatch(/^An agent 'Claude Code' asked to /)
  })

  it('an agent we did not make, its maker unsaid, is "An agent"', () => {
    expect(asked('members:manage', null)[0]!.text.split('\n')[0]).toBe(
      "An agent asked to change who's on Reading responses. It stops waiting at 10:12am on 4 October. Answer it on its page:",
    )
  })

  it('an agent we did not make, its maker named by the event (FE-53): whose, without a name (m129’s words, ours without the name)', () => {
    const first = (one: Outgoing) => one.text.split('\n')[0]!
    const sent = asked('members:manage', null, ALICE)
    const to = (email: string) => sent.find((one) => one.key.recipient === email)!
    expect(to('alice@ubc.ca').subject).toBe(
      'Reading responses: your agent is asking something',
    )
    expect(first(to('alice@ubc.ca'))).toBe(
      "Your agent asked to change who's on Reading responses. It stops waiting at 10:12am on 4 October. Answer it on its page:",
    )
    expect(first(to('carol@ubc.ca'))).toBe(
      "Alice Owner's agent asked to change who's on Reading responses. It stops waiting at 10:12am on 4 October. Answer it on its page:",
    )
    // A maker the members do not name: an agent.
    expect(first(asked('members:manage', null, STRANGER)[0]!)).toMatch(
      /^An agent asked to /,
    )
  })

  describe('m145, ours, for Rich: what it would act on, as the card says it (FE-5 (a)), when the event names it', () => {
    const named = (object: unknown, action = 'members:manage') =>
      questionEmails(
        { ...question(action), object: asksOf(object) },
        {
          app: APP,
          members: MEMBERS,
          origin: ORIGIN,
          tokenName: 'Claude Code',
          maker: ALICE,
        },
      )[0]!.text.split('\n')[0]
    const person = (namedBy: string, value: string, member: unknown = null) => ({
      namedBy,
      value,
      member,
    })
    const STOPS = 'It stops waiting at 10:12am on 4 October. Answer it on its page:'

    it.each([
      [
        'a member, by their name, made a helper',
        {
          kind: 'member',
          person: person('cwlLogin', 'colleague', {
            userId: BOB,
            displayName: 'Test Colleague',
          }),
          role: 'collaborator',
        },
        "Your agent 'Claude Code' asked to make Test Colleague a helper on Reading responses.",
      ],
      [
        'a member made an owner',
        {
          kind: 'member',
          person: person('userId', BOB, { userId: BOB, displayName: 'Bob Helper' }),
          role: 'owner',
        },
        "Your agent 'Claude Code' asked to make Bob Helper an owner of Reading responses.",
      ],
      [
        'someone new, by CWL login',
        { kind: 'member', person: person('cwlLogin', 'jdoe'), role: 'collaborator' },
        "Your agent 'Claude Code' asked to add someone with the CWL login jdoe to Reading responses as a helper.",
      ],
      [
        'someone new, by email',
        { kind: 'member', person: person('email', 'j.doe@ubc.ca'), role: 'owner' },
        "Your agent 'Claude Code' asked to add someone with the email j.doe@ubc.ca to Reading responses as an owner.",
      ],
      [
        'someone named only by a PUID: never the PUID, and we say we can’t tell',
        { kind: 'member', person: person('puid', 'ABCD1234EFGH'), role: 'collaborator' },
        "Your agent 'Claude Code' asked to add someone to Reading responses as a helper. We can't tell who that is.",
      ],
      [
        'a member taken off',
        {
          kind: 'member-removal',
          person: person('userId', BOB, { userId: BOB, displayName: 'Bob Helper' }),
        },
        "Your agent 'Claude Code' asked to take Bob Helper off Reading responses.",
      ],
    ])('%s', (_, object, said) => {
      expect(named(object)).toBe(`${said} ${STOPS}`)
    })

    const deploy = (kind: string, commitSha: string | null = 'a'.repeat(40)) => ({
      kind: 'deploy',
      release: { id: R1, commitSha },
      environment: { id: 'env-1', kind },
    })
    it.each([
      ['production', null, 'let your students have a version of Reading responses.'],
      ['staging', null, 'put a version of Reading responses on your trying-out address.'],
      ['sandbox', null, 'put a version of Reading responses on your draft address.'],
      [
        'production',
        'elsewhere',
        "let your students have a version. It isn't a version of Reading responses.",
      ],
    ])('a version to %s (%s)', (kind, elsewhere, said) => {
      expect(
        named(
          deploy(kind, elsewhere === null ? 'a'.repeat(40) : null),
          'release:promote',
        ),
      ).toBe(`Your agent 'Claude Code' asked to ${said} ${STOPS}`)
    })

    it('an object we cannot read, or none, says the action alone (as before 1.8.0)', () => {
      for (const object of [null, { kind: 'quota', amount: 5 }, { kind: 'member' }, 'x'])
        expect(named(object)).toBe(
          `Your agent 'Claude Code' asked to change who's on Reading responses. ${STOPS}`,
        )
    })

    it('no machinery, no id, no PUID', () => {
      const text = questionEmails(
        {
          ...question('release:promote'),
          object: asksOf(deploy('staging')),
        },
        { app: APP, members: MEMBERS, origin: ORIGIN, tokenName: null, maker: null },
      )[0]!.text
      const link = `${ORIGIN}/apps/reading-responses/agents`
      expect(machineryIn(text.replace(link, ''))).toEqual([])
      for (const id of [R1, 'env-1', P]) expect(text).not.toContain(id)
    })
  })

  it.each([
    ['members:manage', "change who's on Reading responses"],
    ['release:promote', 'let your students have a new version of Reading responses'],
    ['secret:read', 'read one of the secrets Reading responses keeps'],
    ['quota:set', 'change how much Reading responses may use'],
    ['payments:spend', 'do something on Reading responses that an owner must allow'],
  ])('%s, in words, with no machinery and never its name', (action, said) => {
    const [one] = asked(action)
    expect(one!.text).toContain(`asked to ${said}.`)
    const link = `${ORIGIN}/apps/reading-responses/agents`
    expect(machineryIn(`${one!.subject}\n${one!.text.replace(link, '')}`)).toEqual([])
    expect(one!.text).not.toContain(action)
    expect(one!.text).not.toContain("Reading responses's")
    for (const id of [Q, T, P]) expect(one!.text).not.toContain(id)
  })
})
