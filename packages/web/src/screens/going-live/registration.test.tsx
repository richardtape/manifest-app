// @vitest-environment jsdom
import { ManifestApiError, type Schemas } from '@manifest/contract'
import { fixtures } from '@manifest/mock'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Ours } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { words } from '../../words.js'
import { machineryIn } from '../machinery.js'
import { mintRequest } from '../making/token.js'
import { RegistrationCard } from './registration.js'
import type { Stale } from './stale.js'
import { stepsOf, type Step } from './steps.js'

/**
 * F5b TASK 7: THE REGISTRATIONS' CARDS (the design's §2, steps 2 and 3). *[Start]* drafts it in the
 * person's session; the card says what it asks UBC for, in our words, never the entity, the
 * addresses, the certificate or the metadata; an attribute nothing reads needs them, with *[Take it
 * out]*; a stale draft is drafted again, never sent; *[Send it to the Manifest team]* sends the draft
 * they read. Every refusal by its code. Recording fakes throughout (ORIENTATION §7).
 */
const r = words.goingLive.registration
const a = words.goingLive.assessment
const st = words.goingLive.stale
const TZ = 'America/Vancouver'
const NOW = new Date('2026-10-05T19:00:00.000Z')
const SLUG = 'reading-responses'
const PROJECT: Schemas['Project'] = {
  ...fixtures.PROJECT,
  name: 'Reading responses',
  slug: SLUG,
  launchedAt: null,
}
type IAM = Schemas['IamRegistration']
const GENERATED = '2026-10-03T16:30:00.000Z'
const APPROVED: Schemas['PrivacyAssessment'] = {
  ...fixtures.PRIVACY_ASSESSMENT,
  state: 'approved',
  approvedAt: '2026-10-01T19:00:00.000Z',
}
const drafted = (
  environment: 'staging' | 'production',
  generatedAt = GENERATED,
  pkg = fixtures.registrationPackage(environment, 'assessed', generatedAt),
): IAM => ({
  ...(environment === 'staging'
    ? fixtures.STAGING_REGISTRATION
    : fixtures.IAM_REGISTRATION),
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
  package: pkg,
})
const READINESS: Schemas['LaunchReadiness'] = {
  ...fixtures.LAUNCH_READINESS,
  items: fixtures.LAUNCH_READINESS.items.map((i) =>
    i.id === 'iam-registration'
      ? { ...i, state: 'unmet' as const, since: null }
      : i.id === 'privacy-assessment'
        ? { ...i, state: 'met' as const }
        : i,
  ),
}
/** Trying-out's step (2) or the students' (3), as `stepsOf` makes it from these records. */
const stepFor = (environment: 'staging' | 'production', record: IAM | null): Step =>
  stepsOf({
    records: {
      ...fixtures.LAUNCH_RECORDS,
      privacyAssessment: APPROVED,
      stagingRegistration:
        environment === 'staging' ? record : fixtures.STAGING_REGISTRATION,
      iamRegistration: environment === 'production' ? record : null,
    },
    readiness: READINESS,
    now: NOW,
    timeZone: TZ,
  })[environment === 'staging' ? 1 : 2]
const TOKEN_ID = 'a0000000-0000-4000-8000-00000000000e'
const SECRET = 'mft_a00000000000400080000000000000e_secret'

const refused = (status: number, code: string) =>
  new ManifestApiError(status, { error: { code, message: 'x' } } as never, 'test')

function fakes(
  options: {
    draft?: () => Promise<IAM>
    send?: () => Promise<IAM>
    under?: () => Promise<{ id: string } | null>
  } = {},
) {
  const calls: [string, ...unknown[]][] = []
  const platform = {
    draftIamRegistration: (...args: unknown[]) => {
      calls.push(['draftIamRegistration', ...args])
      return options.draft?.() ?? Promise.resolve(drafted(args[1] as 'staging'))
    },
    sendIamRegistration: (...args: unknown[]) => {
      calls.push(['sendIamRegistration', ...args])
      return options.send?.() ?? Promise.resolve({ ...drafted('staging'), state: 'sent' })
    },
    mintToken: (...args: unknown[]) => {
      calls.push(['mintToken', ...args])
      return Promise.resolve({
        secret: SECRET,
        token: { ...fixtures.TOKEN, id: TOKEN_ID },
      })
    },
  } as unknown as Platform
  const ours = {
    changeForAttribute: (...args: unknown[]) => {
      calls.push(['changeForAttribute', ...args])
      return options.under?.() ?? Promise.resolve(null)
    },
    startChange: (...args: unknown[]) => {
      calls.push(['startChange', ...args])
      return Promise.resolve({ id: 'conv-take-out' })
    },
  } as unknown as Ours
  const called = (name: string) =>
    calls.filter((c) => c[0] === name).map((c) => c.slice(1))
  return { platform, ours, called }
}

const reports: Record<string, unknown>[] = []
beforeEach(() => {
  reports.length = 0
  window.history.replaceState(null, '', `/apps/${SLUG}/going-live`)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/problems')
        reports.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
      return new Response(null, { status: 204 })
    }),
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function show(
  environment: 'staging' | 'production',
  record: IAM | null,
  f = fakes(),
  stale: Stale = null,
) {
  const expire = vi.fn()
  const onChanged = vi.fn()
  const view = render(
    <RegistrationCard
      step={stepFor(environment, record)}
      environment={environment}
      platform={f.platform}
      ours={f.ours}
      project={PROJECT}
      stale={stale}
      expire={expire}
      onChanged={onChanged}
    />,
  )
  return { ...view, ...f, expire, onChanged }
}
/** The page read again: a new reading (new objects), as `GoingLive` hands one down. */
function again(
  s: ReturnType<typeof show>,
  environment: 'staging' | 'production',
  record: IAM | null,
  stale: Stale = null,
) {
  s.rerender(
    <RegistrationCard
      step={stepFor(environment, record)}
      environment={environment}
      platform={s.platform}
      ours={s.ours}
      project={PROJECT}
      stale={stale}
      expire={s.expire}
      onChanged={s.onChanged}
    />,
  )
}
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
const press = async (name: string | RegExp) => {
  const button = screen.getByRole('button', { name })
  await act(async () => button.click())
  await settle()
}
/** What the page says, its closed disclosures excluded (the platform's facts may live there). */
const said = (container: HTMLElement) => {
  const copy = container.cloneNode(true) as HTMLElement
  for (const closed of copy.querySelectorAll('details:not([open])')) closed.remove()
  return copy.textContent ?? ''
}

describe('[Start]: a registration drafted in the person’s session', () => {
  it.each(['staging', 'production'] as const)(
    '%s: drafts that registration once, says so while it works, then draws it and reads the page again',
    async (environment) => {
      let answer!: (record: IAM) => void
      const s = show(
        environment,
        null,
        fakes({ draft: () => new Promise<IAM>((resolve) => (answer = resolve)) }),
      )
      await press(a.start)
      expect(screen.getByText(a.drafting)).toBeTruthy()
      expect(s.called('draftIamRegistration')).toEqual([
        [PROJECT.id, environment, expect.any(String)],
      ])
      await act(async () => answer(drafted(environment)))
      await settle()
      expect(s.onChanged).toHaveBeenCalledTimes(1)
      expect(screen.getByText(r.whatItAsks)).toBeTruthy()
      expect(screen.getByRole('button', { name: a.send })).toBeTruthy()
    },
  )

  it('an app that signs nobody in (409 LAUNCH_NOT_CWL, S1: M2): the page reads again, and nothing is said here', async () => {
    const s = show(
      'staging',
      null,
      fakes({ draft: () => Promise.reject(refused(409, 'LAUNCH_NOT_CWL')) }),
    )
    await press(a.start)
    expect(s.onChanged).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(reports).toEqual([])
  })

  it('an app whose newest version signs nobody in (409 LAUNCH_NOT_CWL) while the steps cannot say so: why is said while the reading stands as it was (the review’s I1)', async () => {
    const s = show(
      'staging',
      null,
      fakes({ draft: () => Promise.reject(refused(409, 'LAUNCH_NOT_CWL')) }),
    )
    await press(a.start)
    again(s, 'staging', null)
    expect(screen.getByText(r.refused.notCwl)).toBeTruthy()
    expect(reports).toEqual([])
  })

  it('sent from elsewhere meanwhile (409 LAUNCH_RECORD_SUBMITTED): the page reads again', async () => {
    const s = show(
      'staging',
      null,
      fakes({ draft: () => Promise.reject(refused(409, 'LAUNCH_RECORD_SUBMITTED')) }),
    )
    await press(a.start)
    expect(s.onChanged).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a draft that fails (AI_BACKEND_UNAVAILABLE): our words, a reference, reported once, [Start] again', async () => {
    show(
      'staging',
      null,
      fakes({ draft: () => Promise.reject(refused(503, 'AI_BACKEND_UNAVAILABLE')) }),
    )
    await press(a.start)
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain(a.couldntStart)
    expect(reports).toHaveLength(1)
    expect(reports[0]).toMatchObject({ operation: 'draftIamRegistration' })
    expect(screen.getByRole('button', { name: a.start })).toBeTruthy()
  })

  it('the students’ address with nothing on trying-out: says so, and no [Start]', () => {
    show('production', null, fakes(), 'nothing-on-trying-out')
    expect(screen.getByText(st.nothingOnTryingOut)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('what it asks UBC for, in our words (Decision 14)', () => {
  it('one line per attribute in our words; an unknown name by its purpose', () => {
    const pkg = fixtures.registrationPackage('staging', 'assessed', GENERATED)
    const strange = {
      ...pkg.attributes[0]!,
      name: 'ubcEduSomethingNew',
      purpose: 'Something new UBC releases, for a reason.',
      unused: false,
    }
    show(
      'staging',
      drafted('staging', GENERATED, { ...pkg, attributes: [...pkg.attributes, strange] }),
    )
    const list = screen.getByRole('list', { name: r.whatItAsks })
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      r.attributes.ubcEduCwlPuid,
      r.attributes.mail,
      r.attributes.givenName,
      strange.purpose,
    ])
  })

  it('never the entity, an address, the certificate, its fingerprint or the metadata', () => {
    const record = drafted('production')
    const { container } = show('production', record)
    const text = container.textContent ?? ''
    const pkg = record.package!
    for (const value of [
      pkg.entityId,
      pkg.acsUrl,
      pkg.sloUrl,
      pkg.certificate.fingerprint,
      pkg.certificate.pem,
      pkg.metadataXml,
    ])
      expect(text).not.toContain(value)
    expect(text).not.toContain('urn:oid')
    expect(machineryIn(said(container))).toEqual([])
  })

  it('an attribute nothing reads: needs them, why, and [Take it out]', () => {
    show('staging', drafted('staging'))
    // givenName is the mock's unread one.
    expect(screen.getByText(r.unused(r.attributes.givenName))).toBeTruthy()
    expect(screen.getByRole('button', { name: r.takeOut })).toBeTruthy()
  })

  it('m168: when Manifest read only part of the app, nothing found is said as nothing found, never as fact; [Take it out] still offered', () => {
    show(
      'staging',
      drafted('staging', GENERATED, {
        ...fixtures.registrationPackage('staging', 'assessed', GENERATED),
        usedAtTruncated: true,
      }),
    )
    expect(screen.getByText(r.unusedPartly(r.attributes.givenName))).toBeTruthy()
    expect(screen.queryByText(r.unused(r.attributes.givenName))).toBeNull()
    expect(
      screen.getByRole('button', { name: r.takeOut }).getAttribute('aria-describedby'),
    ).toBeTruthy()
  })

  it('every attribute read: no [Take it out]', () => {
    show(
      'staging',
      drafted('staging', GENERATED, {
        ...fixtures.registrationPackage('staging', 'assessed', GENERATED),
        attributes: fixtures
          .registrationPackage('staging', 'assessed', GENERATED)
          .attributes.map((x) => ({ ...x, unused: false })),
      }),
    )
    expect(screen.queryByRole('button', { name: r.takeOut })).toBeNull()
  })

  // THE WHOLE-BRANCH REVIEW'S M4 (accessibility, a legal requirement: ORIENTATION §3): two attributes
  // nothing reads give two buttons of one name; each is described by its own sentence, so a screen
  // reader's list of buttons says which is which.
  it('two attributes nothing reads: each [Take it out] described by its own sentence', () => {
    const pkg = fixtures.registrationPackage('staging', 'assessed', GENERATED)
    show(
      'staging',
      drafted('staging', GENERATED, {
        ...pkg,
        attributes: pkg.attributes.map((x) =>
          x.name === 'givenName' || x.name === 'mail' ? { ...x, unused: true } : x,
        ),
      }),
    )
    const buttons = screen.getAllByRole('button', { name: r.takeOut })
    expect(buttons).toHaveLength(2)
    expect(
      screen.getByRole('button', {
        name: r.takeOut,
        description: r.unused(r.attributes.givenName),
      }),
    ).toBeTruthy()
    expect(
      screen.getByRole('button', {
        name: r.takeOut,
        description: r.unused(r.attributes.mail),
      }),
    ).toBeTruthy()
  })
})

describe('[Take it out] (Decision 13)', () => {
  const SAID = r.takeOutWords(r.attributes.givenName)

  it('mints a change token in their session and starts a change of our words and the attribute, then opens it', async () => {
    const s = show('staging', drafted('staging'))
    await press(r.takeOut)
    expect(s.called('changeForAttribute')).toEqual([[PROJECT.id, 'givenName']])
    expect(s.called('mintToken')).toEqual([
      [PROJECT.id, mintRequest(SAID, 'changing'), expect.any(String)],
    ])
    expect(s.called('startChange')).toEqual([
      [
        PROJECT.id,
        {
          words: SAID,
          token: SECRET,
          tokenId: TOKEN_ID,
          attribute: { name: 'givenName' },
        },
      ],
    ])
    expect(window.location.pathname).toBe(`/apps/${SLUG}/conversations/conv-take-out`)
  })

  it('pressed again: opens the change under way, never a second', async () => {
    const s = show(
      'staging',
      drafted('staging'),
      fakes({ under: () => Promise.resolve({ id: 'conv-earlier' }) }),
    )
    await press(r.takeOut)
    expect(s.called('mintToken')).toEqual([])
    expect(s.called('startChange')).toEqual([])
    expect(window.location.pathname).toBe(`/apps/${SLUG}/conversations/conv-earlier`)
  })

  it('an attribute we have no words for is taken out in words of ours, never its name', async () => {
    const pkg = fixtures.registrationPackage('staging', 'assessed', GENERATED)
    const s = show(
      'staging',
      drafted('staging', GENERATED, {
        ...pkg,
        attributes: [
          { ...pkg.attributes[0]!, unused: false },
          { ...pkg.attributes[2]!, name: 'ubcEduSomethingNew', unused: true },
        ],
      }),
    )
    expect(screen.getByText(r.unused(r.something))).toBeTruthy()
    await press(r.takeOut)
    expect(s.called('startChange')[0]![1]).toMatchObject({
      words: r.takeOutWords(r.something),
      attribute: { name: 'ubcEduSomethingNew' },
    })
  })

  it('refused: our words, a reference, reported once, nothing opened', async () => {
    const s = fakes()
    ;(s.ours as unknown as { startChange: () => Promise<never> }).startChange = () =>
      Promise.reject(refused(503, 'PLATFORM_UNAVAILABLE'))
    show('staging', drafted('staging'), s)
    await press(r.takeOut)
    expect(screen.getByRole('alert').textContent).toContain(r.couldntTakeOut)
    expect(reports).toHaveLength(1)
    expect(window.location.pathname).toBe(`/apps/${SLUG}/going-live`)
  })
})

describe('[Send it to the Manifest team] (FE-46)', () => {
  it('sends the draft they read, a fresh Idempotency-Key per press, then the page reads again', async () => {
    const s = show('production', drafted('production'))
    await press(a.send)
    await press(a.send)
    expect(s.called('sendIamRegistration')).toEqual([
      [PROJECT.id, 'production', { draftGeneratedAt: GENERATED }, expect.any(String)],
      [PROJECT.id, 'production', { draftGeneratedAt: GENERATED }, expect.any(String)],
    ])
    const keys = s.called('sendIamRegistration').map((c) => c[3])
    expect(keys[0]).not.toBe(keys[1])
    expect(s.onChanged).toHaveBeenCalledTimes(2)
  })

  it('says so while it sends', async () => {
    show(
      'staging',
      drafted('staging'),
      fakes({ send: () => new Promise<never>(() => undefined) }),
    )
    await press(a.send)
    expect(screen.getByText(a.sending)).toBeTruthy()
  })

  it('drafted again a moment ago (409 LAUNCH_DRAFT_CHANGED): says so, and the page reads again', async () => {
    const s = show(
      'staging',
      drafted('staging'),
      fakes({ send: () => Promise.reject(refused(409, 'LAUNCH_DRAFT_CHANGED')) }),
    )
    await press(a.send)
    expect(screen.getByText(a.draftedAgain)).toBeTruthy()
    expect(s.onChanged).toHaveBeenCalledTimes(1)
    expect(reports).toEqual([])
  })

  /**
   * THE REVIEW'S I1: a refusal the page answers by reading again must still say why when the
   * reading stands as it was (an assessment approved with no number recorded; a version that signs
   * nobody in while trying-out holds an older one), or the press does nothing, silently, for ever.
   * Said while the step stands as it was; gone once the reading moves.
   */
  it.each([
    ['LAUNCH_RECORD_SUBMITTED', r.refused.moved],
    ['LAUNCH_TRANSITION_INVALID', r.refused.moved],
    ['LAUNCH_DRAFT_REQUIRED', r.refused.moved],
    ['LAUNCH_PIA_NOT_APPROVED', r.refused.piaNumber],
    ['LAUNCH_STAGING_NOT_REGISTERED', r.refused.tryingOutFirst],
    ['LAUNCH_CHANGE_EMPTY', r.refused.asksNothingNew],
  ])(
    '409 %s: the page reads again; while its reading stands as it was, why is said; once it moves, not',
    async (code, why) => {
      const record = drafted('staging')
      const s = show(
        'staging',
        record,
        fakes({ send: () => Promise.reject(refused(409, code)) }),
      )
      await press(a.send)
      expect(s.onChanged).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('alert')).toBeNull()
      expect(reports).toEqual([])
      // The page read again, and nothing moved: a new reading of the same record.
      again(s, 'staging', { ...record })
      expect(screen.getByText(why)).toBeTruthy()
      // The reading moved (drafted again elsewhere: the card still drawn): its own words, not ours.
      const later = '2026-10-05T18:00:00.000Z'
      again(s, 'staging', {
        ...record,
        updatedAt: later,
        package: { ...record.package!, generatedAt: later },
      })
      expect(screen.getByRole('button', { name: a.send })).toBeTruthy()
      expect(screen.queryByText(why)).toBeNull()
    },
  )

  it('drafted before the assessment was approved (409 LAUNCH_DRAFT_STALE): says so, [Draft it again], no send', async () => {
    const s = show(
      'staging',
      drafted('staging'),
      fakes({ send: () => Promise.reject(refused(409, 'LAUNCH_DRAFT_STALE')) }),
    )
    await press(a.send)
    expect(screen.getByText(st.beforeApproval)).toBeTruthy()
    expect(screen.queryByRole('button', { name: a.send })).toBeNull()
    expect(screen.getByRole('button', { name: st.draftAgain })).toBeTruthy()
    expect(s.onChanged).toHaveBeenCalledTimes(1)
    expect(reports).toEqual([])
  })

  it('anything else: our words, a reference, reported once as sendIamRegistration; [Send] again', async () => {
    show(
      'staging',
      drafted('staging'),
      fakes({ send: () => Promise.reject(refused(500, 'INTERNAL')) }),
    )
    await press(a.send)
    expect(screen.getByRole('alert').textContent).toContain(r.couldntSend)
    expect(reports).toHaveLength(1)
    expect(reports[0]).toMatchObject({ operation: 'sendIamRegistration' })
    expect(screen.getByRole('button', { name: a.send })).toBeTruthy()
  })

  it('a switched-off app (409 PROJECT_ARCHIVED): said as F6 says it, nothing reported', async () => {
    show(
      'staging',
      drafted('staging'),
      fakes({ send: () => Promise.reject(refused(409, 'PROJECT_ARCHIVED')) }),
    )
    await press(a.send)
    expect(screen.getByRole('alert').textContent).toContain(
      words.refused.archived(PROJECT.name!),
    )
    expect(reports).toEqual([])
  })
})

describe('a stale draft, told by structure (Decision 12, Review Focus 2)', () => {
  it.each([
    ['changed', st.changed],
    ['before-approval', st.beforeApproval],
  ] as const)(
    '%s: says so, [Draft it again] drafts it again, and nothing is sent',
    async (stale, words) => {
      const s = show('staging', drafted('staging'), fakes(), stale)
      expect(screen.getByText(words)).toBeTruthy()
      expect(screen.queryByRole('button', { name: a.send })).toBeNull()
      await press(st.draftAgain)
      expect(s.called('draftIamRegistration')).toEqual([
        [PROJECT.id, 'staging', expect.any(String)],
      ])
      expect(s.called('sendIamRegistration')).toEqual([])
      expect(s.onChanged).toHaveBeenCalledTimes(1)
    },
  )

  it('changed (the review’s M3): the old draft’s unused attribute is not offered to take out; drafted before approval, the version is the same, so it is', () => {
    show('staging', drafted('staging'), fakes(), 'changed')
    expect(screen.queryByText(r.unused(r.attributes.givenName))).toBeNull()
    expect(screen.queryByRole('button', { name: r.takeOut })).toBeNull()
    cleanup()
    show('staging', drafted('staging'), fakes(), 'before-approval')
    expect(screen.getByText(r.unused(r.attributes.givenName))).toBeTruthy()
    expect(screen.getByRole('button', { name: r.takeOut })).toBeTruthy()
  })

  it('a draft just made by [Draft it again] is drawn fresh, its send offered, until the page reads again', async () => {
    const s = show(
      'staging',
      drafted('staging'),
      fakes({
        draft: () => Promise.resolve(drafted('staging', '2026-10-05T18:00:00.000Z')),
      }),
      'changed',
    )
    await press(st.draftAgain)
    expect(screen.queryByText(st.changed)).toBeNull()
    await press(a.send)
    expect(s.called('sendIamRegistration')).toEqual([
      [
        PROJECT.id,
        'staging',
        { draftGeneratedAt: '2026-10-05T18:00:00.000Z' },
        expect.any(String),
      ],
    ])
  })
})

describe('sent: its wait, and what they sent', () => {
  it('with the Manifest team: no fields, no send; What you sent, closed, says what it asks in our words', () => {
    const record: IAM = {
      ...drafted('staging'),
      state: 'sent',
      sentFrom: 'draft',
      sentAt: '2026-10-04T17:00:00.000Z',
      sentBy: { id: fixtures.USER_ID, displayName: 'Instructor One' },
    }
    const { container } = show('staging', record)
    expect(screen.queryByRole('button')).toBeNull()
    const details = container.querySelector('details')!
    expect(details.open).toBe(false)
    expect(details.querySelector('summary')!.textContent).toBe(r.whatYouSent)
    expect(details.textContent).toContain(r.attributes.mail)
    expect(details.textContent).not.toContain(record.package!.acsUrl)
  })
})

/**
 * THE WHOLE-BRANCH REVIEW'S I2 (F5b sitting 5): a tab left open while the record went on. UBC's
 * questions after it went to them: theirs to start again (Task 2: a new draft), never the package
 * this card drew before, offered for sending with no stale check.
 */
describe('a draft this card made, once the record has moved on (the whole-branch review’s I2)', () => {
  const SENT: IAM = {
    ...drafted('staging'),
    state: 'sent',
    sentAt: '2026-10-04T17:00:00.000Z',
    sentBy: { id: 'u-1', displayName: 'Instructor One' },
    updatedAt: '2026-10-04T17:00:00.000Z',
  }
  const ASKED: IAM = {
    ...SENT,
    state: 'change_requested',
    changeRequestedFrom: 'submitted',
    submittedAt: '2026-10-05T16:00:00.000Z',
    submittedBy: { id: 'u-9', displayName: 'Operator One' },
    updatedAt: '2026-10-05T18:00:00.000Z',
  }

  it('[Start], [Send], then UBC’s questions while the tab stayed open: [Start] again, never the old package’s send', async () => {
    const s = show('staging', null)
    await press(a.start)
    expect(screen.getByRole('button', { name: a.send })).toBeTruthy()
    await press(a.send)
    again(s, 'staging', SENT)
    await settle()
    expect(stepFor('staging', ASKED).kind).toBe('asked')
    again(s, 'staging', ASKED)
    await settle()
    expect(screen.queryByRole('button', { name: a.send })).toBeNull()
    expect(screen.getByRole('button', { name: a.start })).toBeTruthy()
  })

  it('the same when the page never read it sent: [Start], never the old package', async () => {
    const s = show('staging', null)
    await press(a.start)
    again(s, 'staging', { ...drafted('staging'), updatedAt: GENERATED })
    await settle()
    await press(a.send)
    expect(s.called('sendIamRegistration')).toHaveLength(1)
    again(s, 'staging', ASKED)
    await settle()
    expect(screen.queryByRole('button', { name: a.send })).toBeNull()
    expect(screen.getByRole('button', { name: a.start })).toBeTruthy()
  })
})

/**
 * MINORS m151: EVERY PRESS GIVES WAY TO A WORKING CHIP, so the focus falls to the page. A press
 * that fails gives it back to its own button, only if it was lost (m4's rule); a draft it drew
 * takes it to its own first sentence, read on from there.
 */
describe('the focus after a press (minors m151)', () => {
  const pressFocused = async (button: HTMLElement) => {
    button.focus()
    await act(async () => button.click())
    await settle()
  }
  const TWO_UNUSED = () => {
    const pkg = fixtures.registrationPackage('staging', 'assessed', GENERATED)
    return drafted('staging', GENERATED, {
      ...pkg,
      attributes: pkg.attributes.map((x) =>
        x.name === 'givenName' || x.name === 'mail' ? { ...x, unused: true } : x,
      ),
    })
  }

  it('[Start] that fails: back on [Start], the alert still saying why', async () => {
    show(
      'staging',
      null,
      fakes({ draft: () => Promise.reject(refused(503, 'AI_BACKEND_UNAVAILABLE')) }),
    )
    await pressFocused(screen.getByRole('button', { name: a.start }))
    expect(screen.getByRole('alert').textContent).toContain(a.couldntStart)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: a.start }))
  })

  it('[Start] that draws a draft: on what it asks UBC for, never the page', async () => {
    show('staging', null)
    await pressFocused(screen.getByRole('button', { name: a.start }))
    expect(document.activeElement).toBe(screen.getByText(r.whatItAsks))
  })

  it('[Draft it again] that fails: back on it; that draws a draft: on what it asks', async () => {
    let fail = true
    show(
      'staging',
      drafted('staging'),
      fakes({
        draft: () =>
          fail
            ? Promise.reject(refused(503, 'AI_BACKEND_UNAVAILABLE'))
            : Promise.resolve(drafted('staging', '2026-10-05T18:00:00.000Z')),
      }),
      'changed',
    )
    await pressFocused(screen.getByRole('button', { name: st.draftAgain }))
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: st.draftAgain }),
    )
    fail = false
    await pressFocused(screen.getByRole('button', { name: st.draftAgain }))
    expect(document.activeElement).toBe(screen.getByText(r.whatItAsks))
  })

  it('[Send it to the Manifest team] that fails: back on it', async () => {
    show(
      'staging',
      drafted('staging'),
      fakes({ send: () => Promise.reject(refused(500, 'INTERNAL')) }),
    )
    await pressFocused(screen.getByRole('button', { name: a.send }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: a.send }))
  })

  it('[Take it out] that fails: back on the one pressed', async () => {
    const f = fakes()
    ;(f.ours as unknown as { startChange: () => Promise<never> }).startChange = () =>
      Promise.reject(refused(503, 'PLATFORM_UNAVAILABLE'))
    show('staging', TWO_UNUSED(), f)
    const mail = () =>
      screen.getByRole('button', {
        name: r.takeOut,
        description: r.unused(r.attributes.mail),
      })
    await pressFocused(mail())
    expect(document.activeElement).toBe(mail())
  })

  it('someone who went on elsewhere while it worked keeps their place', async () => {
    let fail!: () => void
    show(
      'staging',
      TWO_UNUSED(),
      fakes({
        send: () =>
          new Promise<IAM>(
            (_, reject) => (fail = () => reject(refused(500, 'INTERNAL'))),
          ),
      }),
    )
    await pressFocused(screen.getByRole('button', { name: a.send }))
    const elsewhere = screen.getAllByRole('button', { name: r.takeOut })[0]!
    elsewhere.focus()
    await act(async () => fail())
    await settle()
    expect(document.activeElement).toBe(elsewhere)
  })
})

describe('two attributes nothing reads, one taken out (minors m170)', () => {
  it('only the one pressed says it is opening a conversation; the other is still a button', async () => {
    const pkg = fixtures.registrationPackage('staging', 'assessed', GENERATED)
    show(
      'staging',
      drafted('staging', GENERATED, {
        ...pkg,
        attributes: pkg.attributes.map((x) =>
          x.name === 'givenName' || x.name === 'mail' ? { ...x, unused: true } : x,
        ),
      }),
      fakes({ under: () => new Promise<never>(() => undefined) }),
    )
    await act(async () =>
      screen
        .getByRole('button', {
          name: r.takeOut,
          description: r.unused(r.attributes.mail),
        })
        .click(),
    )
    expect(screen.getAllByText(r.takingOut)).toHaveLength(1)
    const other = screen.getByRole('button', {
      name: r.takeOut,
      description: r.unused(r.attributes.givenName),
    }) as HTMLButtonElement
    // The review's Minor 3: never a second change started while the first opens.
    expect(other.disabled).toBe(true)
  })
})

/**
 * F5b TASK 9: A CHANGE TO THE STUDENTS' REGISTRATION IN FORCE (I1 (a), Rich's (a), 2026-10-09). The card's
 * own [Start] drafts the change; drawn, what it asks and [Send it to the Manifest team]. **The review's I1:**
 * the platform draws a change from the newest valid manifest, and refuses one that asks UBC for nothing
 * new (`LAUNCH_CHANGE_EMPTY`); the version on trying-out may still ask more. Then nothing is offered to
 * send or start again: the way out is putting the newest version on trying-out, said with its link.
 */
describe('(F5b Task 9) a change to the students’ registration in force', () => {
  const live = fixtures.IAM_REGISTRATION
  const DRAWN_AT = '2026-10-04T16:00:00.000Z'
  const base = fixtures.registrationPackage('production', 'sent', DRAWN_AT)
  /** A package asking UBC for these, at the addresses UBC registered. */
  const asking = (names: readonly string[]) => ({
    ...base,
    acsUrl: live.acsUrl,
    sloUrl: live.sloUrl,
    attributes: names.map((name) => ({ ...base.attributes[0]!, name, unused: false })),
  })
  const more = asking([...live.registeredAttributes, 'eduPersonAffiliation'])
  const same = asking(live.registeredAttributes)
  const drawnWith = (pkg: typeof base, at = DRAWN_AT): IAM => ({
    ...live,
    package: { ...pkg, generatedAt: at },
    updatedAt: at,
  })
  const tryingOut = () =>
    screen.queryByRole('link', { name: words.goingLive.toTryingOut })

  it('needs them: [Start] drafts the change in their session; drawn, what it asks and [Send it to the Manifest team]', async () => {
    const s = show(
      'production',
      live,
      fakes({ draft: () => Promise.resolve(drawnWith(more)) }),
    )
    expect(s.called('draftIamRegistration')).toEqual([])
    await press(a.start)
    expect(s.called('draftIamRegistration')).toEqual([
      [PROJECT.id, 'production', expect.any(String)],
    ])
    expect(screen.getByText(r.whatItAsks)).toBeTruthy()
    expect(screen.getByText(r.attributes.eduPersonAffiliation)).toBeTruthy()
    expect(screen.getByRole('button', { name: a.send })).toBeTruthy()
    expect(tryingOut()).toBeNull()
  })

  it('drawn asking UBC for nothing new: never offered to send; the way out, with Trying out', async () => {
    show('production', live, fakes({ draft: () => Promise.resolve(drawnWith(same)) }))
    await press(a.start)
    expect(screen.getByText(r.nothingNew)).toBeTruthy()
    expect(tryingOut()?.getAttribute('href')).toBe(`/apps/${SLUG}/preview?tab=trying-out`)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('the reading has it (a change on the record asking nothing new): the way out, nothing to press', () => {
    show('production', drawnWith(same))
    expect(screen.getByText(r.nothingNew)).toBeTruthy()
    expect(tryingOut()).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('[Send] refused 409 LAUNCH_CHANGE_EMPTY while the reading stands as it was: why, the way out, and no [Send]', async () => {
    const s = show(
      'production',
      drawnWith(more),
      fakes({ send: () => Promise.reject(refused(409, 'LAUNCH_CHANGE_EMPTY')) }),
    )
    await press(a.send)
    expect(s.onChanged).toHaveBeenCalledTimes(1)
    again(s, 'production', drawnWith(more))
    expect(screen.getByText(r.refused.asksNothingNew)).toBeTruthy()
    expect(screen.getByText(r.nothingNew)).toBeTruthy()
    expect(screen.queryByRole('button', { name: a.send })).toBeNull()
    expect(reports).toEqual([])
  })

  it('[Start] refused 409 LAUNCH_NOT_CWL while the reading stands as it was: why, the way out, and no [Start]', async () => {
    const s = show(
      'production',
      live,
      fakes({ draft: () => Promise.reject(refused(409, 'LAUNCH_NOT_CWL')) }),
    )
    await press(a.start)
    again(s, 'production', live)
    expect(screen.getByText(r.refused.notCwl)).toBeTruthy()
    expect(screen.getByText(r.nothingNew)).toBeTruthy()
    expect(screen.queryByRole('button', { name: a.start })).toBeNull()
    expect(reports).toEqual([])
  })

  it('a first registration (not in force) refused LAUNCH_NOT_CWL: as before, no way out said', async () => {
    const s = show(
      'production',
      null,
      fakes({ draft: () => Promise.reject(refused(409, 'LAUNCH_NOT_CWL')) }),
    )
    await press(a.start)
    again(s, 'production', null)
    expect(screen.getByText(r.refused.notCwl)).toBeTruthy()
    expect(screen.queryByText(r.nothingNew)).toBeNull()
    expect(tryingOut()).toBeNull()
  })

  it('(the re-review) a nothing-new change the newest version has moved past: changed, [Draft it again], never the way out', async () => {
    const s = show(
      'production',
      drawnWith(same),
      fakes({
        draft: () => Promise.resolve(drawnWith(more, '2026-10-05T16:00:00.000Z')),
      }),
      'changed',
    )
    expect(screen.getByText(st.changed)).toBeTruthy()
    expect(screen.queryByText(r.nothingNew)).toBeNull()
    expect(tryingOut()).toBeNull()
    // Drawn again from the newest: it asks something new, so it is theirs to send.
    await press(st.draftAgain)
    expect(s.called('draftIamRegistration')).toEqual([
      [PROJECT.id, 'production', expect.any(String)],
    ])
    expect(screen.getByText(r.attributes.eduPersonAffiliation)).toBeTruthy()
    expect(screen.getByRole('button', { name: a.send })).toBeTruthy()
    expect(screen.queryByText(r.nothingNew)).toBeNull()
  })

  it('(the re-review) a fresh draft theirs to check and send that asks nothing new but is stale: [Draft it again] first', () => {
    // UBC's questions on a change, drafted again since: check and send (D9.3's `ready`).
    show(
      'production',
      {
        ...drawnWith(same),
        state: 'change_requested',
        changeRequestedFrom: 'submitted',
        submittedAt: '2026-10-02T19:00:00.000Z',
      },
      fakes(),
      'changed',
    )
    expect(screen.getByText(st.changed)).toBeTruthy()
    expect(screen.getByRole('button', { name: st.draftAgain })).toBeTruthy()
    expect(screen.queryByText(r.nothingNew)).toBeNull()
  })

  it('its words name no machinery', async () => {
    const { container } = show('production', drawnWith(same))
    expect(machineryIn(said(container))).toEqual([])
  })
})
