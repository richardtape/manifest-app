// @vitest-environment jsdom
import { ManifestApiError, type Schemas } from '@manifest/contract'
import { fixtures } from '@manifest/mock'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../app.js'
import type { Platform } from '../../platform/api.js'
import { words } from '../../words.js'
import { machineryIn } from '../machinery.js'

/**
 * GOING LIVE, MOMENTS 10 AND 11 (F5 Task 6): what stands between the app and its students, and
 * who has each piece. Through the whole App against a recording `Platform`, every read the
 * person's own session. A map: nothing on it is theirs to press yet.
 */
const g = words.goingLive
const TZ = 'America/Vancouver'
const NOW = new Date('2026-09-30T19:00:00.000Z')
const SLUG = 'reading-responses'
const PROJECT: Schemas['Project'] = {
  ...fixtures.PROJECT,
  name: 'Reading responses',
  slug: SLUG,
  launchedAt: null,
}
/** 3:12pm on 18 September in Vancouver. */
const CANDIDATE: Schemas['Release'] = {
  ...fixtures.RELEASE,
  createdAt: '2026-09-18T22:12:00.000Z',
}
const NOTHING_RECORDED: Schemas['LaunchRecords'] = {
  projectId: PROJECT.id,
  iamRegistration: null,
  privacyAssessment: null,
  stagingRegistration: null,
}
/** The checklist that goes with nothing recorded: the assessment and production's registration unmet. */
const CLOCKS_UNMET: Schemas['LaunchReadiness'] = {
  ...fixtures.LAUNCH_READINESS,
  items: fixtures.LAUNCH_READINESS.items.map((i) =>
    i.id === 'iam-registration' || i.id === 'privacy-assessment'
      ? { ...i, state: 'unmet' as const }
      : i,
  ),
}

/** F5b Task 7: the assessment approved, nothing else on file. */
const APPROVED_ONLY: Schemas['LaunchRecords'] = {
  ...NOTHING_RECORDED,
  privacyAssessment: {
    ...fixtures.PRIVACY_ASSESSMENT,
    state: 'approved',
    approvedAt: '2026-09-25T19:00:00.000Z',
    externalTicketRef: 'PIA-2026-0088',
  },
}
const PIA_MET: Schemas['LaunchReadiness'] = {
  ...CLOCKS_UNMET,
  items: CLOCKS_UNMET.items.map((i) =>
    i.id === 'privacy-assessment' ? { ...i, state: 'met' as const } : i,
  ),
}
/** A registration drafted (FE-46 1.8.0: never sent), from the mock's package at a stage. */
const draftedIam = (
  environment: 'staging' | 'production',
  stage: 'drafted' | 'assessed' = 'assessed',
): Schemas['IamRegistration'] => ({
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
  package: fixtures.registrationPackage(environment, stage, '2026-09-29T16:30:00.000Z'),
})

/** F5b Task 7: trying-out's registration drafted, or the students'. */
const STAGING_DRAFTED_OF = (): Schemas['LaunchRecords'] => ({
  ...APPROVED_ONLY,
  stagingRegistration: draftedIam('staging'),
})
const PRODUCTION_DRAFTED_OF = (): Schemas['LaunchRecords'] => ({
  ...APPROVED_ONLY,
  stagingRegistration: fixtures.STAGING_REGISTRATION,
  iamRegistration: draftedIam('production'),
})

const refused = (status: number, code: string) =>
  new ManifestApiError(status, { error: { code, message: 'x' } } as never, 'test')
const never = () => new Promise<never>(() => undefined)

type World = {
  launchedAt: string | null
  readiness: Schemas['LaunchReadiness']
  records: Schemas['LaunchRecords']
  /** The candidate's newest decision; null when nobody has decided (Task 8). */
  approval: Schemas['Approval'] | null
}

function stage(
  world: Partial<World> = {},
  refuse: Partial<Record<string, () => unknown>> = {},
) {
  const w: World = {
    launchedAt: null,
    readiness: fixtures.LAUNCH_READINESS,
    records: fixtures.LAUNCH_RECORDS,
    approval: fixtures.APPROVAL,
    ...world,
  }
  const calls: [string, ...unknown[]][] = []
  const answer =
    <T,>(name: string, value: (...args: never[]) => T) =>
    (...args: never[]) => {
      calls.push([name, ...args])
      const refusal = refuse[name]?.()
      return refusal === undefined
        ? Promise.resolve(value(...args))
        : Promise.reject(refusal)
    }
  const environments = fixtures.ENVIRONMENTS.map((e) => ({
    ...e,
    hostname: e.hostname.replace('mock-app', SLUG),
  }))
  const platform: Platform = {
    getMe: () => Promise.resolve(fixtures.ME),
    listProjects: answer('listProjects', () => [
      { ...PROJECT, launchedAt: w.launchedAt },
    ]),
    getProject: never,
    getRelease: answer('getRelease', () => CANDIDATE),
    listEnvironments: answer('listEnvironments', () => environments),
    listInstances: never,
    listIncidents: never,
    runRehearsal: () => new Promise<never>(() => undefined),
    runLoadRehearsal: () => new Promise<never>(() => undefined),
    getLoadRehearsal: () => new Promise<never>(() => undefined),
    listLoadRehearsals: () => new Promise<never>(() => undefined),
    getLaunchReadiness: answer('getLaunchReadiness', () => w.readiness),
    getLaunchRecords: answer('getLaunchRecords', () => w.records),
    getApproval: answer('getApproval', () => w.approval),
    requestApproval: never,
    draftPrivacyAssessment: never,
    sendPrivacyAssessment: never,
    draftIamRegistration: never,
    sendIamRegistration: never,
    getBuild: answer('getBuild', () => fixtures.BUILD),
    getSpec: answer('getSpec', () => fixtures.SPEC),
    getEnvironment: answer('getEnvironment', (id: string) =>
      environments.find((e) => e.id === id)!,
    ),
    startIntakeSession: never,
    endIntakeSession: never,
    checkSlug: never,
    listBlueprints: never,
    createProject: never,
    mintToken: never,
    deploy: never,
    listAppSecrets: never,
    setAppSecret: never,
    listMembers: never,
    revokeToken: never,
    addMember: never,
    removeMember: never,
    listTokens: never,
    listPendingActions: never,
    confirmPendingAction: never,
    rejectPendingAction: never,
    archiveProject: never,
    restoreProject: never,
    deleteProject: never,
    watchProject: () => ({ ready: never(), close: () => undefined }),
  }
  const called = (name: string) =>
    calls.filter((c) => c[0] === name).map((c) => c.slice(1))
  return { platform, called, world: w }
}

const reports: Record<string, unknown>[] = []
beforeEach(() => {
  reports.length = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/problems')
        reports.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
      return new Response(null, { status: 204 })
    }),
  )
})
/** A test that set the page's visibility gives jsdom's own back (minors m48). */
const restoreVisibility = () => Reflect.deleteProperty(document, 'visibilityState')
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  restoreVisibility()
})

async function open(s = stage()) {
  window.history.pushState({}, '', `/apps/${SLUG}/going-live`)
  render(<App platform={s.platform} timeZone={TZ} now={() => NOW} />)
  await screen.findByRole('heading', { level: 1, name: g.title })
  return s
}
/** The page has read its checklist: the short jobs are drawn. */
const jobs = () => screen.findByRole('region', { name: g.shortJobs.title })
const clocks = () => [...document.querySelectorAll<HTMLElement>('.mf-clockitem')]
/** The page's words, without hostnames (mono, allowed: C3). */
function wordsOn(element: HTMLElement = document.body): string {
  const copy = element.cloneNode(true) as HTMLElement
  copy.querySelectorAll('.mono, .mock-banner').forEach((mono) => mono.remove())
  return copy.textContent ?? ''
}

describe('the page: letting your students in (moment 11)', () => {
  it('its heading and lead, in Rich’s words, once it has read what stands (it may turn out launched)', async () => {
    await open()
    expect(await screen.findByText(g.lead)).toBeTruthy()
    expect(g.lead).toBe(
      'Going live isn’t a button. Most of it takes minutes, but three things are answered by other people, one after another, and each may take several days. That’s why this page exists from day one.',
    )
  })

  it('m3: its headings go down one level at a time: the h1, then the clocks and the short jobs at h2', async () => {
    await open()
    await jobs()
    const levels = [
      ...document.querySelectorAll('main h1, main h2, main h3, main h4'),
    ].map((h) => Number(h.tagName[1]))
    expect(levels[0]).toBe(1)
    levels.forEach((level, i) => {
      if (i > 0)
        expect(level, `heading ${i}: ${levels.join(',')}`).toBeLessThanOrEqual(
          levels[i - 1]! + 1,
        )
    })
    for (const clock of clocks())
      expect(clock.querySelector('.mf-clockitem__title')?.tagName).toBe('H2')
  })

  it('the version that would go live: the one on the trying-out address, by its date', async () => {
    const s = await open()
    await jobs()
    expect(
      screen.getByText(
        'What goes live is the version on your trying-out address: the one from 18 September, 3:12pm.',
      ),
    ).toBeTruthy()
    expect(s.called('getRelease')).toEqual([
      [fixtures.LAUNCH_READINESS.candidateReleaseId],
    ])
  })

  it('nothing on trying-out yet: says so, with a way to it', async () => {
    const s = await open(
      stage({ readiness: { ...fixtures.LAUNCH_READINESS, candidateReleaseId: null } }),
    )
    await jobs()
    expect(screen.getByText(g.noVersion)).toBeTruthy()
    expect(screen.getByRole('link', { name: g.toTryingOut }).getAttribute('href')).toBe(
      `/apps/${SLUG}/preview?tab=trying-out`,
    )
    expect(s.called('getRelease')).toEqual([])
  })

  it('one numbered list of three steps in UBC’s order, one card (the assessment’s), and F5’s staging line gone (D2)', async () => {
    await open()
    await jobs()
    const steps = screen.getByRole('list', { name: g.steps.label })
    expect(steps.tagName).toBe('OL')
    // The card's title read by its class, not its tag: its level is the page's (m3).
    expect(
      within(steps)
        .getAllByRole('listitem')
        .map(
          (li) =>
            li.querySelector('.mf-clockitem__title, .going-live__name')?.textContent,
        ),
    ).toEqual([g.steps.assessment.title, g.steps.staging.title, g.steps.production.title])
    expect(clocks()).toHaveLength(1)
    expect(clocks()[0]!.querySelector('.mf-clockitem__title')?.textContent).toBe(
      g.steps.assessment.title,
    )
    expect(document.body.textContent).not.toContain('a registration of its own')
  })

  it('each step says what its record says: the assessment with the Privacy Office since the day it was sent, both registrations registered', async () => {
    await open()
    await jobs()
    const [assessment] = clocks()
    expect(assessment!.querySelector('.mf-chip')?.textContent).toBe(
      g.steps.assessment.with,
    )
    expect(assessment!.textContent).toContain('since 18 September')
    expect(assessment!.textContent).toContain('waiting 12 days')
    const steps = screen.getByRole('list', { name: g.steps.label })
    expect(steps.textContent).toContain('Registered 8 September')
    expect(steps.textContent).toContain('Registered 14 September')
  })

  it('a registration the checklist counts unmet never says done (Rich, 2026-09-30): a step to come, saying what it needs (F5b Task 9)', async () => {
    await open(
      stage({
        readiness: {
          ...fixtures.LAUNCH_READINESS,
          items: fixtures.LAUNCH_READINESS.items.map((i) =>
            i.id === 'iam-registration' ? { ...i, state: 'unmet' as const } : i,
          ),
        },
      }),
    )
    await jobs()
    const third = within(screen.getByRole('list', { name: g.steps.label })).getAllByRole(
      'listitem',
    )[2]!
    // The assessment is with UBC, so the students' address is not theirs yet: never done.
    expect(third.querySelector('.mf-chip')?.textContent).toBe(g.state.notyet)
    expect(third.textContent).toContain(g.steps.needsChange)
    expect(third.textContent).not.toContain(g.steps.done)
  })

  it('every step done: three steady lines, and no card', async () => {
    await open(
      stage({
        records: {
          ...fixtures.LAUNCH_RECORDS,
          privacyAssessment: {
            ...fixtures.PRIVACY_ASSESSMENT,
            state: 'approved',
            approvedAt: '2026-09-21T19:00:00.000Z',
          },
        },
        readiness: {
          ...fixtures.LAUNCH_READINESS,
          items: fixtures.LAUNCH_READINESS.items.map((i) => ({
            ...i,
            state: 'met' as const,
          })),
        },
      }),
    )
    await jobs()
    expect(clocks()).toHaveLength(0)
    const steps = screen.getByRole('list', { name: g.steps.label })
    expect(steps.querySelectorAll('.mf-is-steady')).toHaveLength(3)
  })

  it('nothing recorded (F5b sitting 3): step 1 needs them, with [Start] and no admission; the others say what they wait for', async () => {
    await open(stage({ records: NOTHING_RECORDED, readiness: CLOCKS_UNMET }))
    await jobs()
    expect(clocks()).toHaveLength(1)
    const [c] = clocks()
    expect(c!.querySelector('.mf-chip')?.textContent).toBe(g.steps.notStarted)
    expect(c!.querySelector('.mf-is-attention')).not.toBeNull()
    expect(c!.textContent).toContain(g.steps.duration)
    expect(c!.textContent).toContain(g.steps.assessment.yours)
    expect(c!.textContent).not.toContain('Manifest can’t start this one for you yet.')
    expect(c!.querySelector('.mf-pulse, .mf-bar__fill--working')).toBeNull()
    const steps = screen.getByRole('list', { name: g.steps.label })
    expect(within(steps).getByRole('button', { name: g.assessment.start })).toBeTruthy()
    expect(steps.textContent).toContain(g.steps.waitsFor.assessment)
    expect(steps.textContent).toContain(g.steps.waitsFor.staging)
  })

  it('no stopgap: no mailto anywhere; the one thing to press on the steps is the assessment’s [Start] (sitting 3)', async () => {
    await open(stage({ records: NOTHING_RECORDED, readiness: CLOCKS_UNMET }))
    await jobs()
    expect(document.querySelector('a[href^="mailto:"]')).toBeNull()
    const steps = screen.getByRole('list', { name: g.steps.label })
    expect([...steps.querySelectorAll('a, button')].map((b) => b.textContent)).toEqual([
      g.assessment.start,
    ])
  })

  it('the assessment approved, trying-out’s not started (Task 7): its card needs them, F5’s admission gone for good, and [Start] drafts trying-out’s registration', async () => {
    const s = await open(stage({ records: APPROVED_ONLY, readiness: PIA_MET }))
    await jobs()
    const [c] = clocks()
    expect(c!.textContent).toContain(g.steps.staging.title)
    expect(c!.querySelector('.mf-is-attention')).not.toBeNull()
    expect(c!.textContent).not.toContain('Manifest can’t start this one for you yet.')
    const steps = screen.getByRole('list', { name: g.steps.label })
    expect([...steps.querySelectorAll('a, button')].map((b) => b.textContent)).toEqual([
      g.assessment.start,
    ])
    const draftedWith: unknown[][] = []
    s.platform.draftIamRegistration = (...args) => {
      draftedWith.push(args)
      return never()
    }
    await act(async () =>
      within(steps).getByRole('button', { name: g.assessment.start }).click(),
    )
    expect(draftedWith).toEqual([[PROJECT.id, 'staging', expect.any(String)]])
  })

  it('switched off (Decision 16): every step and row says where it stands, and none has a button', async () => {
    const s = stage({
      readiness: {
        ...fixtures.LAUNCH_READINESS,
        // A dry run theirs to run, and a sign-off refused: each would draw its button.
        items: fixtures.LAUNCH_READINESS.items.map((i) =>
          i.id === 'rehearsal' || i.id === 'admin-approval'
            ? { ...i, state: 'unmet' as const }
            : i,
        ),
      },
      approval: { ...fixtures.APPROVAL, decision: 'rejected', reason: 'Not this one.' },
    })
    s.platform.listProjects = () =>
      Promise.resolve([
        {
          ...PROJECT,
          state: 'archived',
          archivedAt: '2026-09-29T17:00:00.000Z',
        },
      ])
    await open(s)
    const region = await jobs()
    expect(within(region).getByText(g.rows.rehearsal.name)).toBeTruthy()
    expect(within(region).getByText(g.rows.approval.name)).toBeTruthy()
    expect(region.querySelector('button, a.mf-btn')).toBeNull()
    expect(
      screen.getByRole('list', { name: g.steps.label }).querySelector('button'),
    ).toBeNull()
    expect(clocks()).toHaveLength(1)
  })

  it('the same app switched on: the dry run and Talk it through are there (the control for the test above)', async () => {
    await open(
      stage({
        readiness: {
          ...fixtures.LAUNCH_READINESS,
          items: fixtures.LAUNCH_READINESS.items.map((i) =>
            i.id === 'rehearsal' || i.id === 'admin-approval'
              ? { ...i, state: 'unmet' as const }
              : i,
          ),
        },
        approval: { ...fixtures.APPROVAL, decision: 'rejected', reason: 'Not this one.' },
      }),
    )
    const region = await jobs()
    expect(within(region).getByRole('button', { name: g.dryRun.button })).toBeTruthy()
    expect(
      within(region).getByRole('button', { name: g.rows.approval.talk }),
    ).toBeTruthy()
  })

  it('the short jobs, for the end: the rows, and code review last, set apart', async () => {
    await open()
    const region = await jobs()
    expect(region.textContent).toContain(g.shortJobs.lead)
    const rows = within(region).getAllByRole('listitem')
    // The mock's checklist less its two clocks: domain, rehearsal, scans, sign-off, code review.
    expect(rows).toHaveLength(5)
    const last = rows[rows.length - 1]!
    expect(last.classList.contains('going-live__row--apart')).toBe(true)
    expect(
      rows.filter((r) => r.classList.contains('going-live__row--apart')),
    ).toHaveLength(1)
    expect(last.textContent).toContain(g.rows.codeReview.name)
    // Its address in mono (a hostname is allowed on screen, and is not a word).
    const address = within(region).getByText(`${SLUG}.manifest.internal`, {
      exact: false,
    })
    expect(address.closest('.mono')).not.toBeNull()
  })

  it('m2: the short jobs are one list, named by their heading, so no list goes unnamed', async () => {
    await open()
    const region = await jobs()
    const lists = within(region).getAllByRole('list')
    expect(lists).toHaveLength(1)
    expect(within(region).getByRole('list', { name: g.shortJobs.title })).toBe(lists[0])
  })

  it.each([
    ['without code review', (id: string) => id !== 'code-review'],
    ['with code review alone', (id: string) => id === 'code-review'],
  ])('m2: a checklist %s draws no empty list', async (_, keep) => {
    const readiness: Schemas['LaunchReadiness'] = {
      ...fixtures.LAUNCH_READINESS,
      items: fixtures.LAUNCH_READINESS.items.filter(
        (i) => keep(i.id) || i.id === 'iam-registration' || i.id === 'privacy-assessment',
      ),
    }
    await open(stage({ readiness }))
    const region = await jobs()
    for (const list of within(region).getAllByRole('list'))
      expect(within(list).queryAllByRole('listitem').length).toBeGreaterThan(0)
  })

  it('each row says its state in a word, its owner, and one sentence', async () => {
    await open()
    const region = await jobs()
    const scans = within(region).getByText(g.rows.scans.name).closest('li') as HTMLElement
    expect(scans.querySelector('.mf-chip')?.textContent).toBe(g.state.steady)
    expect(scans.textContent).toContain(g.rows.scans.met)
    expect(scans.textContent).toContain(g.owners.forYou)
  })

  it('never offers to let their students in while the checklist is not ready (Task 10 draws it)', async () => {
    await open()
    await jobs()
    expect(screen.queryByRole('button', { name: /let your students in/i })).toBeNull()
    expect(screen.queryByRole('link', { name: /let your students in/i })).toBeNull()
  })

  it('says several days, never weeks, and none of the platform’s words (C3)', async () => {
    await open(stage({ records: NOTHING_RECORDED, readiness: CLOCKS_UNMET }))
    await jobs()
    // No word boundary: textContent runs one element's words into the next ("weeksManifest").
    expect(document.body.textContent).not.toMatch(/week/i)
    expect(machineryIn(wordsOn())).toEqual([])
  })

  it('reads again when the page is shown again', async () => {
    const s = await open()
    await jobs()
    expect(s.called('getLaunchReadiness')).toHaveLength(1)
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await waitFor(() => expect(s.called('getLaunchReadiness')).toHaveLength(2))
    expect(s.called('getLaunchRecords')).toHaveLength(2)
  })

  it('m17: shown again and the read refused: the good page stays, nothing is reported, and the next showing reads again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    let failing = false
    const s = await open(
      stage(
        {},
        { getLaunchReadiness: () => (failing ? refused(500, 'INTERNAL') : undefined) },
      ),
    )
    await jobs()
    const rowsBefore = screen.getAllByRole('listitem').length
    failing = true
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    })
    for (let showing = 0; showing < 2; showing++) {
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await act(async () => undefined)
    }
    await waitFor(() => expect(s.called('getLaunchReadiness')).toHaveLength(3))
    await act(async () => undefined)
    expect(screen.queryByText(words.refused.body)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getAllByRole('listitem')).toHaveLength(rowsBefore)
    expect(reports).toEqual([])
    vi.restoreAllMocks()
  })

  it('hidden again, it reads nothing (minors m48)', async () => {
    const s = await open()
    await jobs()
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await act(async () => undefined)
    expect(s.called('getLaunchReadiness')).toHaveLength(1)
    expect(s.called('getLaunchRecords')).toHaveLength(1)
    // What afterEach does gives jsdom's own back (asserted here, never by the order of tests).
    restoreVisibility()
    expect(Object.getOwnPropertyDescriptor(document, 'visibilityState')).toBeUndefined()
    expect(document.visibilityState).toBe('visible')
  })

  it('a read refused says what is still true, with a reference, reported once; Try again reads again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    let refusing = true
    const s = await open(
      stage(
        {},
        { getLaunchRecords: () => (refusing ? refused(500, 'INTERNAL') : undefined) },
      ),
    )
    expect(await screen.findByText(words.refused.body)).toBeTruthy()
    const reference = /quote ([0-9A-F]{4}-[0-9A-F]{4})\./.exec(
      document.body.textContent ?? '',
    )?.[1]
    await waitFor(() =>
      expect(reports).toEqual([expect.objectContaining({ reference, code: 'INTERNAL' })]),
    )
    refusing = false
    await act(async () => {
      screen.getByRole('button', { name: words.refused.button }).click()
    })
    await jobs()
    expect(s.called('getLaunchRecords')).toHaveLength(2)
    vi.restoreAllMocks()
  })

  it('a version whose date cannot be read goes undated, and the page stands', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await open(stage({}, { getRelease: () => refused(500, 'INTERNAL') }))
    await jobs()
    expect(screen.getByText(g.version(null))).toBeTruthy()
    vi.restoreAllMocks()
  })

  it('a session that ends while it reads is the shell’s to say', async () => {
    window.history.pushState({}, '', `/apps/${SLUG}/going-live`)
    render(
      <App
        platform={
          stage({}, { getLaunchReadiness: () => refused(401, 'UNAUTHENTICATED') })
            .platform
        }
        timeZone={TZ}
        now={() => NOW}
      />,
    )
    expect(await screen.findByText(words.expired.body)).toBeTruthy()
  })
})

describe('an app already launched (Decision 2, Review Focus 5)', () => {
  it('says it is live, links to the Overview, and draws no clocks and no rows', async () => {
    await open(stage({ launchedAt: '2026-10-03T17:00:00.000Z' }))
    expect(await screen.findByText(g.live)).toBeTruthy()
    // Live is a fact; that it works is not ours to say without reading it (never "It works").
    expect(g.live).toBe('It’s live.')
    expect(document.body.textContent).not.toMatch(/can use it|works/i)
    expect(screen.getByRole('link', { name: g.toOverview }).getAttribute('href')).toBe(
      `/apps/${SLUG}`,
    )
    expect(clocks()).toHaveLength(0)
    expect(screen.queryByRole('region', { name: g.shortJobs.title })).toBeNull()
  })

  it('launched since the App read the project (sitting 3’s carried minor): the checklist says so, and so does the page', async () => {
    await open(
      stage({
        launchedAt: null,
        readiness: { ...fixtures.LAUNCH_READINESS, launched: true },
      }),
    )
    expect(await screen.findByText(g.live)).toBeTruthy()
    expect(screen.getByRole('link', { name: g.toOverview })).toBeTruthy()
    expect(clocks()).toHaveLength(0)
    expect(screen.queryByRole('region', { name: g.shortJobs.title })).toBeNull()
    expect(screen.queryByText(g.lead)).toBeNull()
  })

  it('launched since: once the checklist has said so, it stays said: a later read that fails never turns it back', async () => {
    let failing = false
    const s = await open(
      stage(
        { launchedAt: null, readiness: { ...fixtures.LAUNCH_READINESS, launched: true } },
        { getLaunchReadiness: () => (failing ? refused(500, 'INTERNAL') : undefined) },
      ),
    )
    expect(await screen.findByText(g.live)).toBeTruthy()
    failing = true
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await act(async () => undefined)
    expect(screen.getByText(g.live)).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByText(g.lead)).toBeNull()
    expect(s.called('getLaunchReadiness')).toHaveLength(1)
  })

  it('launched since: the first launch’s lead is never shown while the checklist is read', async () => {
    const s = stage({
      launchedAt: null,
      readiness: { ...fixtures.LAUNCH_READINESS, launched: true },
    })
    let answer: ((value: Schemas['LaunchReadiness']) => void) | undefined
    s.platform.getLaunchReadiness = () =>
      new Promise((resolve) => {
        answer = resolve
      })
    await open(s)
    expect(screen.queryByText(g.lead)).toBeNull()
    // Answered only once the page has asked: under the whole suite's load it may not have yet
    // (F6 sitting 6's closing run: an answer given to nobody, and the wait timed out).
    await waitFor(() => expect(answer).toBeDefined())
    await act(async () => answer!({ ...fixtures.LAUNCH_READINESS, launched: true }))
    expect(await screen.findByText(g.live)).toBeTruthy()
    expect(screen.queryByText(g.lead)).toBeNull()
  })
})

describe('minors m139: shown again, a read that fails in part keeps what it knew', () => {
  // The review's Minor 7: restored whatever a test's end, never only when it passes.
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  })
  afterEach(() => vi.restoreAllMocks())
  /** The sign-off refused: its row says why. */
  const REFUSED_SIGN_OFF: Partial<World> = {
    readiness: {
      ...fixtures.LAUNCH_READINESS,
      items: fixtures.LAUNCH_READINESS.items.map((i) =>
        i.id === 'admin-approval' ? { ...i, state: 'unmet' as const } : i,
      ),
    },
    approval: { ...fixtures.APPROVAL, decision: 'rejected', reason: 'Not this one.' },
  }
  const NOT_SIGNED =
    'Not signed off: ‘Not this one.’ A new version is needed, and it’s looked at afresh.'
  /** Shown again, and its read answered. */
  async function showAgain(s: ReturnType<typeof stage>) {
    const reads = s.called('getLaunchReadiness').length
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await waitFor(() =>
      expect(s.called('getLaunchReadiness').length).toBeGreaterThan(reads),
    )
    await act(async () => undefined)
  }

  it('the version’s date not read this time: still dated', async () => {
    let failing = false
    const s = await open(
      stage({}, { getRelease: () => (failing ? refused(500, 'INTERNAL') : undefined) }),
    )
    await jobs()
    const dated = g.version('18 September, 3:12pm')
    expect(screen.getByText(dated)).toBeTruthy()
    failing = true
    await showAgain(s)
    expect(screen.getByText(dated)).toBeTruthy()
  })

  it('the sign-off not read this time: its row as it was, and nothing reported', async () => {
    let failing = false
    const s = await open(
      stage(REFUSED_SIGN_OFF, {
        getApproval: () => (failing ? refused(500, 'INTERNAL') : undefined),
      }),
    )
    await jobs()
    expect(screen.getByText(NOT_SIGNED)).toBeTruthy()
    failing = true
    await showAgain(s)
    expect(screen.getByText(NOT_SIGNED)).toBeTruthy()
    expect(screen.queryByText(g.rows.approval.cantTell)).toBeNull()
    expect(reports).toEqual([])
  })

  it('a later version on trying-out whose sign-off is not read: we can’t tell, never the earlier one’s decision', async () => {
    let failing = false
    const s = await open(
      stage(REFUSED_SIGN_OFF, {
        getApproval: () => (failing ? refused(500, 'INTERNAL') : undefined),
      }),
    )
    await jobs()
    expect(screen.getByText(NOT_SIGNED)).toBeTruthy()
    s.world.readiness = {
      ...REFUSED_SIGN_OFF.readiness!,
      candidateReleaseId: '88888888-8888-4888-8888-888888888889',
    }
    failing = true
    await showAgain(s)
    expect(screen.getByText(g.rows.approval.cantTell)).toBeTruthy()
    expect(screen.queryByText(NOT_SIGNED)).toBeNull()
  })

  it('a read they asked for (the gate refused their press): a sign-off not read is said, never the one before', async () => {
    const READY: Schemas['LaunchReadiness'] = {
      ...fixtures.LAUNCH_READINESS,
      ready: true,
      items: fixtures.LAUNCH_READINESS.items.map((i) => ({
        ...i,
        state: 'met' as const,
      })),
    }
    let failing = false
    const s = await open(
      stage(
        { readiness: READY },
        { getApproval: () => (failing ? refused(500, 'INTERNAL') : undefined) },
      ),
    )
    const button = await screen.findByRole('button', { name: g.letIn.button })
    s.world.readiness = REFUSED_SIGN_OFF.readiness!
    failing = true
    await act(async () => {
      button.click()
    })
    expect(await screen.findByText(g.rows.approval.cantTell)).toBeTruthy()
  })
})

/**
 * F5b TASK 7: THE REGISTRATIONS' CARDS ON THE PAGE, AND A STALE DRAFT TOLD BY STRUCTURE (Decision
 * 12; S1: M4): trying-out's draft against the newest valid manifest (`getSpec`), the students'
 * against the version on trying-out's build (`getRelease` → `getBuild`); read only for a draft theirs
 * to check and send.
 */
describe('the registrations’ cards (F5b Task 7)', () => {
  const st = g.stale
  const STAGING_DRAFTED: Schemas['LaunchRecords'] = {
    ...APPROVED_ONLY,
    stagingRegistration: draftedIam('staging'),
  }
  const PRODUCTION_DRAFTED: Schemas['LaunchRecords'] = {
    ...APPROVED_ONLY,
    stagingRegistration: fixtures.STAGING_REGISTRATION,
    iamRegistration: draftedIam('production'),
  }
  /** Its words with the closed disclosures and hostnames left out (C3). */
  const open$ = () => {
    const copy = document.body.cloneNode(true) as HTMLElement
    copy
      .querySelectorAll('details:not([open]), .mono, .mock-banner')
      .forEach((x) => x.remove())
    return copy.textContent ?? ''
  }

  it('trying-out’s drafted, from the newest valid manifest: what it asks UBC for, and [Send it to the Manifest team]; getSpec read, never getBuild', async () => {
    const s = await open(stage({ records: STAGING_DRAFTED, readiness: PIA_MET }))
    const steps = await screen.findByRole('list', { name: g.steps.label })
    expect(await within(steps).findByText(g.registration.whatItAsks)).toBeTruthy()
    expect(within(steps).getByRole('button', { name: g.assessment.send })).toBeTruthy()
    expect(within(steps).queryByText(st.changed)).toBeNull()
    expect(s.called('getSpec')).toEqual([[PROJECT.id]])
    expect(s.called('getBuild')).toEqual([])
    expect(machineryIn(open$())).toEqual([])
  })

  it('trying-out’s drafted from a manifest since replaced: changed, [Draft it again], no send', async () => {
    const s = stage({ records: STAGING_DRAFTED, readiness: PIA_MET })
    s.platform.getSpec = () =>
      Promise.resolve({ ...fixtures.SPEC, commitSha: 'f'.repeat(40) })
    await open(s)
    const steps = await screen.findByRole('list', { name: g.steps.label })
    expect(await within(steps).findByText(st.changed)).toBeTruthy()
    expect(within(steps).getByRole('button', { name: st.draftAgain })).toBeTruthy()
    expect(within(steps).queryByRole('button', { name: g.assessment.send })).toBeNull()
  })

  it('trying-out’s drafted before the assessment was approved: says so, [Draft it again], no send', async () => {
    await open(
      stage({
        records: {
          ...APPROVED_ONLY,
          stagingRegistration: draftedIam('staging', 'drafted'),
        },
        readiness: PIA_MET,
      }),
    )
    const steps = await screen.findByRole('list', { name: g.steps.label })
    expect(await within(steps).findByText(st.beforeApproval)).toBeTruthy()
    expect(within(steps).queryByRole('button', { name: g.assessment.send })).toBeNull()
  })

  it('getSpec refused: claims nothing stale, and the send stands', async () => {
    const s = stage({ records: STAGING_DRAFTED, readiness: PIA_MET })
    s.platform.getSpec = () => Promise.reject(refused(422, 'SPEC_INVALID'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await open(s)
    const steps = await screen.findByRole('list', { name: g.steps.label })
    expect(
      await within(steps).findByRole('button', { name: g.assessment.send }),
    ).toBeTruthy()
    expect(within(steps).queryByText(st.changed)).toBeNull()
    warn.mockRestore()
  })

  it('the students’ drafted from the version on trying-out: read through its build; the same commit, sendable', async () => {
    const s = await open(stage({ records: PRODUCTION_DRAFTED, readiness: PIA_MET }))
    const steps = await screen.findByRole('list', { name: g.steps.label })
    expect(
      await within(steps).findByRole('button', { name: g.assessment.send }),
    ).toBeTruthy()
    expect(s.called('getBuild')).toEqual([[CANDIDATE.buildId]])
    expect(s.called('getSpec')).toEqual([])
  })

  it('the students’ drafted from a version no longer on trying-out: changed, [Draft it again]', async () => {
    const s = stage({ records: PRODUCTION_DRAFTED, readiness: PIA_MET })
    s.platform.getBuild = () =>
      Promise.resolve({ ...fixtures.BUILD, commitSha: 'e'.repeat(40) })
    await open(s)
    const steps = await screen.findByRole('list', { name: g.steps.label })
    expect(await within(steps).findByText(st.changed)).toBeTruthy()
    expect(within(steps).queryByRole('button', { name: g.assessment.send })).toBeNull()
  })

  it('the students’ with nothing on trying-out: says so, and nothing to press', async () => {
    await open(
      stage({
        records: {
          ...APPROVED_ONLY,
          stagingRegistration: fixtures.STAGING_REGISTRATION,
          iamRegistration: null,
        },
        readiness: { ...PIA_MET, candidateReleaseId: null },
      }),
    )
    const steps = await screen.findByRole('list', { name: g.steps.label })
    expect(await within(steps).findByText(st.nothingOnTryingOut)).toBeTruthy()
    expect(steps.querySelector('a, button')).toBeNull()
  })

  it('the assessment’s draft drawn from a version no longer on trying-out: changed there too', async () => {
    const s = stage({
      records: {
        ...NOTHING_RECORDED,
        privacyAssessment: {
          ...fixtures.PRIVACY_ASSESSMENT,
          state: 'draft',
          reviewer: null,
          approvedAt: null,
          externalTicketRef: null,
          sentAt: null,
          sentBy: null,
          gapAnswers: null,
          submittedAt: null,
          submittedBy: null,
          draft: fixtures.assessmentDraft('2026-09-29T16:30:00.000Z'),
        },
      },
      readiness: CLOCKS_UNMET,
    })
    s.platform.getBuild = () =>
      Promise.resolve({ ...fixtures.BUILD, commitSha: 'e'.repeat(40) })
    await open(s)
    const steps = await screen.findByRole('list', { name: g.steps.label })
    expect(await within(steps).findByText(st.changed)).toBeTruthy()
  })

  /**
   * MINORS m184: nothing serves trying-out, so the assessment's draft is drawn from the newest valid
   * manifest (the contract's `fromCommit`): it is held against `getSpec`'s commit, never nothing.
   */
  const DRAFTED_PIA: Schemas['LaunchRecords'] = {
    ...NOTHING_RECORDED,
    privacyAssessment: {
      ...fixtures.PRIVACY_ASSESSMENT,
      state: 'draft',
      reviewer: null,
      approvedAt: null,
      externalTicketRef: null,
      sentAt: null,
      sentBy: null,
      gapAnswers: null,
      submittedAt: null,
      submittedBy: null,
      draft: fixtures.assessmentDraft('2026-09-29T16:30:00.000Z'),
    },
  }
  const NOTHING_ON_TRYING_OUT = { ...CLOCKS_UNMET, candidateReleaseId: null }

  it('the assessment’s draft with nothing on trying-out, from a manifest since replaced: changed (minors m184)', async () => {
    const s = stage({ records: DRAFTED_PIA, readiness: NOTHING_ON_TRYING_OUT })
    s.platform.getSpec = () =>
      Promise.resolve({ ...fixtures.SPEC, commitSha: 'f'.repeat(40) })
    await open(s)
    const steps = await screen.findByRole('list', { name: g.steps.label })
    expect(await within(steps).findByText(st.changed)).toBeTruthy()
    expect(within(steps).getByRole('button', { name: st.draftAgain })).toBeTruthy()
  })

  it('the assessment’s draft with nothing on trying-out, from the newest manifest: read by getSpec, not stale (minors m184)', async () => {
    const s = await open(
      stage({ records: DRAFTED_PIA, readiness: NOTHING_ON_TRYING_OUT }),
    )
    const steps = await screen.findByRole('list', { name: g.steps.label })
    await waitFor(() => expect(s.called('getSpec')).toEqual([[PROJECT.id]]))
    expect(s.called('getBuild')).toEqual([])
    expect(within(steps).queryByText(st.changed)).toBeNull()
  })

  /**
   * MINORS m165: a draft the page has just called changed stays changed when it is shown again and
   * the read that would say so fails: never offered to send (m139's pattern, for the same step and
   * the same draft).
   */
  it.each([
    ['the students’ (getBuild)', PRODUCTION_DRAFTED_OF(), 'getBuild'],
    ['trying-out’s (getSpec)', STAGING_DRAFTED_OF(), 'getSpec'],
  ] as const)(
    '%s changed, then shown again with its read refused: still changed, no send (minors m165)',
    async (_, records, read) => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      let failing = false
      const s = stage(
        { records, readiness: PIA_MET },
        { [read]: () => (failing ? refused(503, 'PLATFORM_UNAVAILABLE') : undefined) },
      )
      const changed =
        read === 'getBuild'
          ? { ...fixtures.BUILD, commitSha: 'e'.repeat(40) }
          : { ...fixtures.SPEC, commitSha: 'f'.repeat(40) }
      const original = s.platform[read] as (...args: never[]) => Promise<unknown>
      ;(s.platform as unknown as Record<string, unknown>)[read] = (...args: never[]) =>
        original(...args).then(() => changed)
      await open(s)
      const steps = await screen.findByRole('list', { name: g.steps.label })
      expect(await within(steps).findByText(st.changed)).toBeTruthy()
      failing = true
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'visible',
      })
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await waitFor(() => expect(s.called(read)).toHaveLength(2))
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
      expect(within(steps).getByText(st.changed)).toBeTruthy()
      expect(within(steps).queryByRole('button', { name: g.assessment.send })).toBeNull()
    },
  )

  it('its commit read refused, the approval’s number changed since: drafted before approval, told without the commit (the review’s Minor 6)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    let failing = false
    const s = stage(
      { records: STAGING_DRAFTED_OF(), readiness: PIA_MET },
      { getSpec: () => (failing ? refused(503, 'PLATFORM_UNAVAILABLE') : undefined) },
    )
    await open(s)
    const steps = await screen.findByRole('list', { name: g.steps.label })
    expect(
      await within(steps).findByRole('button', { name: g.assessment.send }),
    ).toBeTruthy()
    failing = true
    s.world.records = {
      ...STAGING_DRAFTED_OF(),
      privacyAssessment: {
        ...APPROVED_ONLY.privacyAssessment!,
        externalTicketRef: 'PIA-2026-0099',
      },
    }
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(await within(steps).findByText(st.beforeApproval)).toBeTruthy()
    expect(within(steps).queryByRole('button', { name: g.assessment.send })).toBeNull()
  })

  it('drafted again elsewhere meanwhile, and its read refused: the old verdict is not the new draft’s, so it claims nothing (minors m165)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    let failing = false
    const s = stage(
      { records: PRODUCTION_DRAFTED_OF(), readiness: PIA_MET },
      { getBuild: () => (failing ? refused(503, 'PLATFORM_UNAVAILABLE') : undefined) },
    )
    const original = s.platform.getBuild
    s.platform.getBuild = (...args) =>
      original(...args).then(() => ({ ...fixtures.BUILD, commitSha: 'e'.repeat(40) }))
    await open(s)
    const steps = await screen.findByRole('list', { name: g.steps.label })
    expect(await within(steps).findByText(st.changed)).toBeTruthy()
    failing = true
    s.world.records = {
      ...PRODUCTION_DRAFTED_OF(),
      iamRegistration: {
        ...draftedIam('production'),
        package: fixtures.registrationPackage(
          'production',
          'assessed',
          '2026-09-30T17:00:00.000Z',
        ),
      },
    }
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(
      await within(steps).findByRole('button', { name: g.assessment.send }),
    ).toBeTruthy()
    expect(within(steps).queryByText(st.changed)).toBeNull()
  })
})

/**
 * F5b TASK 9: THE STUDENTS' ADDRESS WHILE UBC'S REGISTRATION IS IN FORCE (I1 (a), Rich's (a), 2026-10-09;
 * the platform's F16(b)). Registered, and no longer covering what goes live, with nothing asked: it needs
 * them, its own [Start] drafting the change in their session, then [Send it to the Manifest team].
 * Covering it, a change in flight holds nothing back.
 */
describe('the students’ address while UBC’s registration is in force (F5b Task 9)', () => {
  const st = g.stale
  /** The assessment approved, both addresses registered (the fixtures'). */
  const REGISTERED: Schemas['LaunchRecords'] = {
    ...fixtures.LAUNCH_RECORDS,
    privacyAssessment: APPROVED_ONLY.privacyAssessment,
  }
  const iamUnmet = (since: string | null = null): Schemas['LaunchReadiness'] => ({
    ...PIA_MET,
    items: PIA_MET.items.map((i) =>
      i.id === 'iam-registration' ? { ...i, state: 'unmet' as const, since } : i,
    ),
  })
  /** A change drawn from the live registration: the newest valid manifest's, one attribute more. */
  const change = (generatedAt: string) => {
    const pkg = fixtures.registrationPackage('production', 'assessed', generatedAt)
    return {
      ...pkg,
      attributes: [
        ...pkg.attributes,
        { ...pkg.attributes[0]!, name: 'eduPersonAffiliation', unused: false },
      ],
    }
  }
  const third = async () => {
    const steps = await screen.findByRole('list', { name: g.steps.label })
    await jobs()
    return within(steps).getAllByRole('listitem')[2]!
  }

  it('m196: [Start] refused as asking UBC for nothing new: the way out is said, and the step’s note no longer asks them to start the change', async () => {
    const s = stage({ records: REGISTERED, readiness: iamUnmet() })
    s.platform.draftIamRegistration = () => Promise.reject(refused(409, 'LAUNCH_NOT_CWL'))
    await open(s)
    const card = await third()
    expect(card.textContent).toContain(g.steps.startChange)
    await act(async () => {
      within(card).getByRole('button', { name: g.assessment.start }).click()
    })
    await waitFor(() => expect(card.textContent).toContain(g.registration.nothingNew))
    expect(card.textContent).not.toContain(g.steps.startChange)
    expect(within(card).queryByRole('button', { name: g.assessment.start })).toBeNull()
  })

  it('m197: that way out holds while the newest version stands; moved on, [Start] and its note come back', async () => {
    const s = stage({ records: REGISTERED, readiness: iamUnmet() })
    s.platform.draftIamRegistration = () => Promise.reject(refused(409, 'LAUNCH_NOT_CWL'))
    await open(s)
    const card = await third()
    await act(async () => {
      within(card).getByRole('button', { name: g.assessment.start }).click()
    })
    await waitFor(() => expect(card.textContent).toContain(g.registration.nothingNew))
    const reads = s.called('getSpec').length
    // Shown again, the same newest version: the way out stands.
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await waitFor(() => expect(s.called('getSpec').length).toBeGreaterThan(reads))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(card.textContent).toContain(g.registration.nothingNew)
    // A new version since: what it asks may need UBC again.
    s.platform.getSpec = () =>
      Promise.resolve({ ...fixtures.SPEC, commitSha: 'f'.repeat(40) })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(
      await within(card).findByRole('button', { name: g.assessment.start }),
    ).toBeTruthy()
    expect(card.textContent).not.toContain(g.registration.nothingNew)
    expect(card.textContent).toContain(g.steps.startChange)
  })

  it('I1 (a): needs you, its note, and [Start]; pressed, the change drafted in their session, then [Send it to the Manifest team] sends what was drawn', async () => {
    const s = stage({ records: REGISTERED, readiness: iamUnmet() })
    const drawn: Schemas['IamRegistration'] = {
      ...fixtures.IAM_REGISTRATION,
      package: change('2026-09-30T18:00:00.000Z'),
      updatedAt: '2026-09-30T18:00:00.000Z',
    }
    const drafts: unknown[][] = []
    const sends: unknown[][] = []
    s.platform.draftIamRegistration = (...args) => {
      drafts.push(args)
      return Promise.resolve(drawn)
    }
    s.platform.sendIamRegistration = (...args) => {
      sends.push(args)
      const sent: Schemas['IamRegistration'] = {
        ...drawn,
        state: 'sent',
        sentFrom: 'active',
        sentAt: '2026-09-30T18:30:00.000Z',
        requestedAttributes: drawn.package!.attributes.map((a) => a.name),
        updatedAt: '2026-09-30T18:30:00.000Z',
      }
      s.world.records = { ...REGISTERED, iamRegistration: sent }
      s.world.readiness = iamUnmet(sent.sentAt)
      return Promise.resolve(sent)
    }
    await open(s)
    const card = await third()
    expect(clocks()).toHaveLength(1)
    expect(card.querySelector('.mf-clockitem__title')?.textContent).toBe(
      g.steps.production.title,
    )
    expect(card.querySelector('.mf-chip')?.textContent).toBe(g.state.attention)
    expect(card.textContent).toContain('Registered 14 September')
    expect(card.textContent).toContain(g.steps.needsChange)
    expect(card.textContent).toContain(g.steps.startChange)
    expect(within(card).queryByRole('button', { name: g.assessment.send })).toBeNull()
    await act(async () => {
      within(card).getByRole('button', { name: g.assessment.start }).click()
    })
    expect(drafts).toHaveLength(1)
    expect(drafts[0]!.slice(0, 2)).toEqual([PROJECT.id, 'production'])
    expect(await within(card).findByText(g.registration.whatItAsks)).toBeTruthy()
    expect(card.textContent).toContain(g.registration.attributes.eduPersonAffiliation)
    await act(async () => {
      within(card).getByRole('button', { name: g.assessment.send }).click()
    })
    expect(sends).toHaveLength(1)
    expect(sends[0]!.slice(0, 3)).toEqual([
      PROJECT.id,
      'production',
      { draftGeneratedAt: '2026-09-30T18:00:00.000Z' },
    ])
    // Read again: with the Manifest team since today, who send it on.
    await waitFor(() =>
      expect(card.querySelector('.mf-chip')?.textContent).toBe(g.steps.withTeam),
    )
    expect(card.textContent).toContain(g.steps.production.onward)
    expect(machineryIn(wordsOn())).toEqual([])
  })

  it('a change drawn and not sent is held against the newest valid manifest (getSpec), never trying-out’s build (D9.4)', async () => {
    const s = stage({
      records: {
        ...REGISTERED,
        iamRegistration: {
          ...fixtures.IAM_REGISTRATION,
          package: change('2026-09-29T16:30:00.000Z'),
          updatedAt: '2026-09-29T16:30:00.000Z',
        },
      },
      readiness: iamUnmet(),
    })
    // The app has moved on: trying-out's build is not the newest valid manifest.
    s.platform.getBuild = () =>
      Promise.resolve({ ...fixtures.BUILD, commitSha: 'e'.repeat(40) })
    await open(s)
    const card = await third()
    expect(
      await within(card).findByRole('button', { name: g.assessment.send }),
    ).toBeTruthy()
    expect(within(card).queryByText(st.changed)).toBeNull()
    expect(s.called('getSpec')).toEqual([[PROJECT.id]])
    expect(s.called('getBuild')).toEqual([])
  })

  it('(F16(b)) covering what goes live, a change with the Manifest team: three done lines, no card, and [Let your students in]', async () => {
    const READY: Schemas['LaunchReadiness'] = {
      ...fixtures.LAUNCH_READINESS,
      ready: true,
      items: fixtures.LAUNCH_READINESS.items.map((i) => ({
        ...i,
        state: 'met' as const,
      })),
    }
    await open(
      stage({
        readiness: READY,
        records: {
          ...REGISTERED,
          iamRegistration: {
            ...fixtures.IAM_REGISTRATION,
            state: 'sent',
            sentFrom: 'active',
            sentAt: '2026-09-29T17:15:00.000Z',
            requestedAttributes: ['eduPersonAffiliation', 'givenName', 'mail', 'sn'],
            package: change('2026-09-29T16:45:00.000Z'),
            updatedAt: '2026-09-29T17:15:00.000Z',
          },
        },
      }),
    )
    expect(await screen.findByRole('button', { name: g.letIn.button })).toBeTruthy()
    const line = await third()
    expect(clocks()).toHaveLength(0)
    expect(line.querySelector('.mf-chip')?.textContent).toBe(g.steps.done)
    expect(line.textContent).toContain('Registered 14 September')
    expect(line.textContent).toContain('A change is with the Manifest team.')
    expect(machineryIn(wordsOn())).toEqual([])
  })
})

/**
 * THE RE-REVIEW (F5b Task 9): a change on the record that asks UBC for nothing new is still held
 * against the newest valid manifest. Moved on since, it is *changed*, with [Draft it again]; not, the
 * way out to trying-out.
 */
describe('a change asking UBC for nothing new, held against the newest version (F5b Task 9)', () => {
  const live = fixtures.IAM_REGISTRATION
  const base = fixtures.registrationPackage(
    'production',
    'assessed',
    '2026-09-29T16:30:00.000Z',
  )
  const records: Schemas['LaunchRecords'] = {
    ...fixtures.LAUNCH_RECORDS,
    privacyAssessment: APPROVED_ONLY.privacyAssessment,
    iamRegistration: {
      ...live,
      package: {
        ...base,
        fromCommit: fixtures.SPEC.commitSha,
        acsUrl: live.acsUrl,
        sloUrl: live.sloUrl,
        attributes: live.registeredAttributes.map((name) => ({
          ...base.attributes[0]!,
          name,
        })),
      },
      updatedAt: '2026-09-29T16:30:00.000Z',
    },
  }
  const readiness: Schemas['LaunchReadiness'] = {
    ...PIA_MET,
    items: PIA_MET.items.map((i) =>
      i.id === 'iam-registration' ? { ...i, state: 'unmet' as const, since: null } : i,
    ),
  }
  const card = async () => {
    const steps = await screen.findByRole('list', { name: g.steps.label })
    await jobs()
    return within(steps).getAllByRole('listitem')[2]!
  }

  it('the newest version the one it was drawn from: the way out, read by getSpec', async () => {
    const s = await open(stage({ records, readiness }))
    const third = await card()
    expect(await within(third).findByText(g.registration.nothingNew)).toBeTruthy()
    expect(within(third).queryByRole('button')).toBeNull()
    expect(s.called('getSpec')).toEqual([[PROJECT.id]])
    expect(s.called('getBuild')).toEqual([])
  })

  it('the newest version moved on since: changed, and [Draft it again], never the way out', async () => {
    const s = stage({ records, readiness })
    s.platform.getSpec = () =>
      Promise.resolve({ ...fixtures.SPEC, commitSha: 'f'.repeat(40) })
    await open(s)
    const third = await card()
    expect(await within(third).findByText(g.stale.changed)).toBeTruthy()
    expect(within(third).getByRole('button', { name: g.stale.draftAgain })).toBeTruthy()
    expect(within(third).queryByText(g.registration.nothingNew)).toBeNull()
  })
})
