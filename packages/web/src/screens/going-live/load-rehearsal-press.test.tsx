// @vitest-environment jsdom
import { ManifestApiError, type Schemas } from '@manifest/contract'
import type { Conversation } from '@manifest-app/server/progress'
import { fixtures } from '@manifest/mock'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Ours, StreamSource } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import type { Then } from '../../router.js'
import { machineryIn } from '../machinery.js'
import { mintRequest } from '../making/token.js'
import { GoingLive } from './going-live.js'
import { forgetLoadRehearsals, LOAD_POLL_S } from './load-rehearsal.js'

/**
 * M280, A TEST WITH EVERYONE AT ONCE, PRESSED (the platform's load rehearsal, contract 1.10.0; Rich's words of
 * 2026-10-16, manifest `c3c25955`, on the dry run's pattern): *Going live* against a recording `Platform` and `Ours`. The
 * person's own session starts it, stepped up; it answers at once with the run under way, which is read again at its
 * own `pollAfterSeconds` until it ends; our server is only ever handed what a run that didn't keep up saw, for a fix.
 */
const TZ = 'America/Vancouver'
const NOW = new Date('2026-10-16T17:00:00.000Z')
const SLUG = 'reading-responses'
const PROJECT: Schemas['Project'] = {
  ...fixtures.PROJECT,
  name: 'Reading responses',
  slug: SLUG,
  launchedAt: null,
}
const CANDIDATE = fixtures.RELEASE
const LOAD_ID = 'load-rehearsal'
/** Never on screen: the platform's own words for the checklist item, and its reason for a run. */
const WHY =
  'SENTINEL-why: the owner, a collaborator or an administrator runs it (runLoadRehearsal).'
const SENTINEL =
  'SENTINEL-66.6% of requests were answered (12990 of 19500); the mark is 99%'
const loadItem = (
  state: Schemas['LaunchReadinessItem']['state'],
): Schemas['LaunchReadinessItem'] => ({
  id: LOAD_ID,
  title: 'Load rehearsal passed',
  owner: 'Manifest',
  blocking: true,
  state,
  why: WHY,
  since: null,
})
const withLoad = (
  state: Schemas['LaunchReadinessItem']['state'] | null,
  more: Partial<Schemas['LaunchReadiness']> = {},
): Schemas['LaunchReadiness'] => ({
  ...fixtures.LAUNCH_READINESS,
  ready: false,
  candidateReleaseId: CANDIDATE.id,
  items: [
    ...fixtures.LAUNCH_READINESS.items,
    ...(state === null ? [] : [loadItem(state)]),
  ],
  ...more,
})
/** A version on trying-out, and the test not yet passed: theirs to start. */
const UNMET = withLoad('unmet')
const MET = withLoad('met')
const ours = (run: Schemas['LoadRehearsal']): Schemas['LoadRehearsal'] => ({
  ...run,
  projectId: PROJECT.id,
  releaseId: CANDIDATE.id,
})
/** `runLoadRehearsal`'s `202`: under way, nothing measured, read again in 10 s. */
const STARTED = ours(fixtures.LOAD_REHEARSAL_STARTED)
const RUN = STARTED.id
const RUNNING = ours(fixtures.LOAD_REHEARSAL_RUNNING)
const PASSED = ours(fixtures.LOAD_REHEARSAL_PASSED)
const FAILED: Schemas['LoadRehearsal'] = {
  ...ours(fixtures.LOAD_REHEARSAL_FAILED),
  evidence: { ...fixtures.LOAD_REHEARSAL_FAILED.evidence!, reason: SENTINEL },
}
const POLL_MS = (STARTED.pollAfterSeconds ?? LOAD_POLL_S) * 1000

const refused = (status: number, code: string) =>
  new ManifestApiError(
    status,
    { error: { code, message: 'x' } } as never,
    'runLoadRehearsal',
  )
const never = () => new Promise<never>(() => undefined)

class FakeSource implements StreamSource {
  readyState = 0
  onmessage: ((event: MessageEvent<string>) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  close() {
    this.readyState = 2
  }
}

type World = {
  readiness: Schemas['LaunchReadiness']
  /** `listLoadRehearsals`' answer, the newest first. */
  runs: Schemas['LoadRehearsal'][]
  /** `getLoadRehearsal`'s answer for the run asked, as it stands now. */
  run: Schemas['LoadRehearsal']
  /** `getLoadRehearsal` refused instead, once. */
  readRefused: unknown
  /** `listLoadRehearsals` refused instead, once. */
  listRefused: unknown
  /** `listLoadRehearsals` answers only once this settles; null, at once. */
  listGate: Promise<void> | null
  /** Our server's `startChange` refused instead. */
  changeRefused: unknown
  /** The test's fix already under way, by its conversation's id. */
  fix: string | null
}

const problems: unknown[] = []

function stage(start: Partial<World> = {}) {
  const world: World = {
    readiness: UNMET,
    runs: [],
    run: RUNNING,
    readRefused: undefined,
    listRefused: undefined,
    listGate: null,
    changeRefused: undefined,
    fix: null,
    ...start,
  }
  const calls: [string, ...unknown[]][] = []
  const oursCalls: [string, ...unknown[]][] = []
  const starts: {
    resolve: (r: Schemas['LoadRehearsal']) => void
    reject: (e: unknown) => void
  }[] = []
  const record =
    <T,>(name: string, value: (...args: never[]) => T) =>
    (...args: never[]) => {
      calls.push([name, ...args])
      return Promise.resolve(value(...args))
    }
  const platform: Platform = {
    getMe: () => Promise.resolve(fixtures.ME),
    listProjects: never,
    getProject: never,
    getRelease: record('getRelease', () => CANDIDATE),
    listEnvironments: record('listEnvironments', () => fixtures.ENVIRONMENTS),
    listInstances: record('listInstances', (environmentId: string) => ({
      environmentId,
      instances: [],
      truncated: false,
    })),
    listIncidents: record('listIncidents', (environmentId: string) => ({
      environmentId,
      incidents: [],
    })),
    getLaunchReadiness: record('getLaunchReadiness', () => world.readiness),
    getLaunchRecords: record('getLaunchRecords', () => fixtures.LAUNCH_RECORDS),
    getApproval: record('getApproval', () => fixtures.APPROVAL),
    requestApproval: never,
    draftPrivacyAssessment: never,
    sendPrivacyAssessment: never,
    draftIamRegistration: never,
    sendIamRegistration: never,
    getBuild: never,
    getSpec: never,
    getEnvironment: never,
    startIntakeSession: never,
    endIntakeSession: never,
    checkSlug: never,
    listBlueprints: never,
    createProject: never,
    mintToken: record(
      'mintToken',
      () =>
        ({ token: { id: 't-fix' }, secret: 'mft_test_fix' }) as Schemas['MintedToken'],
    ),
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
    deploy: never,
    runRehearsal: never,
    runLoadRehearsal: (projectId, key) => {
      calls.push(['runLoadRehearsal', projectId, key])
      return new Promise((resolve, reject) => starts.push({ resolve, reject }))
    },
    getLoadRehearsal: (...args) => {
      calls.push(['getLoadRehearsal', ...args])
      const refusal = world.readRefused
      world.readRefused = undefined
      return refusal === undefined ? Promise.resolve(world.run) : Promise.reject(refusal)
    },
    listLoadRehearsals: (...args) => {
      calls.push(['listLoadRehearsals', ...args])
      const refusal = world.listRefused
      world.listRefused = undefined
      if (refusal !== undefined) return Promise.reject(refusal)
      const answer = () => ({ loadRehearsals: world.runs })
      return world.listGate === null
        ? Promise.resolve(answer())
        : world.listGate.then(answer)
    },
    listAppSecrets: never,
    setAppSecret: never,
  }
  const theirs: Ours = {
    startConversation: never,
    readConversation: never,
    handIntakeKey: never,
    intake: never,
    stories: never,
    storiesWrong: never,
    looks: never,
    showMockups: never,
    skipMockups: never,
    chooseMockup: never,
    resumeMockups: never,
    changeMockup: never,
    mockupPage: never,
    names: never,
    blueprint: never,
    handProject: never,
    plan: never,
    correct: never,
    agree: never,
    build: never,
    message: never,
    answer: never,
    stop: never,
    startChange: (...args) => {
      oursCalls.push(['startChange', ...args])
      return world.changeRefused === undefined
        ? Promise.resolve({ id: 'c-fix' } as Conversation)
        : Promise.reject(world.changeRefused)
    },
    conversationsOn: () => Promise.resolve([]),
    conversationFor: () => Promise.resolve(null),
    askedSecrets: () => Promise.resolve([]),
    fixFor: () => Promise.resolve(null),
    fixForDryRun: () => Promise.resolve(null),
    fixForLoadRehearsal: (...args) => {
      oursCalls.push(['fixForLoadRehearsal', ...args])
      return Promise.resolve(world.fix === null ? null : { id: world.fix })
    },
    fixForOutage: () => Promise.resolve(null),
    agreedRows: () => Promise.resolve(null),
    changeForRefusal: () => Promise.resolve(null),
    changeForAttribute: () => Promise.resolve(null),
    keeping: never,
    handWatch: never,
    minted: never,
    theirAgents: never,
    keepAgent: never,
    leave: never,
    needs: never,
    since: never,
    history: never,
    forget: never,
    suggest: never,
    assessment: never,
    saveAnswer: never,
    events: () => new FakeSource(),
  }
  const called = (name: string) =>
    calls.filter((c) => c[0] === name).map((c) => c.slice(1))
  /** The platform's `202`, to the press waiting on it. */
  const answer = (run: Schemas['LoadRehearsal']) =>
    act(async () => {
      starts.at(-1)!.resolve(run)
    })
  const refuse = (error: unknown) =>
    act(async () => {
      starts.at(-1)!.reject(error)
    })
  return { world, platform, ours: theirs, oursCalls, called, answer, refuse }
}
type Stage = ReturnType<typeof stage>

beforeEach(() => {
  problems.length = 0
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/problems') problems.push(JSON.parse(String(init?.body)))
      return new Response(null, { status: 204 })
    }),
  )
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  // A fresh page: nothing pressed in an earlier test is remembered.
  forgetLoadRehearsals()
})

async function open(s: Stage, then: Then = null) {
  window.history.pushState(
    {},
    '',
    `/apps/${SLUG}/going-live${then === null ? '' : `?then=${then}`}`,
  )
  render(
    <GoingLive
      platform={s.platform}
      ours={s.ours}
      project={PROJECT}
      expire={() => undefined}
      now={() => NOW}
      timeZone={TZ}
      then={then}
    />,
  )
  const li = await row()
  await settle()
  return li
}
/** The test's row, once the page has read its checklist. */
const row = async () =>
  (await screen.findByText('A test with everyone at once')).closest('li')!
/**
 * Every promise queued so far, settled: `waitFor` polls with `setInterval`, which these tests fake, so it re-checks only
 * when the page changes, and a call made after an async read changes nothing.
 */
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
/** The run's own `pollAfterSeconds` passes, and what it read is drawn. */
const poll = async (ms = POLL_MS) => {
  await act(async () => {
    vi.advanceTimersByTime(ms)
  })
  await settle()
}
const runButton = (li: HTMLElement) =>
  within(li).getByRole('button', { name: 'Run the test' })
const press = async (s: Stage, then: Then = null) => {
  const li = await open(s, then)
  fireEvent.click(runButton(li))
  await settle()
  expect(s.called('runLoadRehearsal')).toHaveLength(1)
  return li
}
/** Pressed, and under way. */
const started = async (s: Stage) => {
  const li = await press(s)
  await s.answer(STARTED)
  return li
}
/** Pressed, and ended as `end` once its first read comes round. */
const ended = async (s: Stage, end: Schemas['LoadRehearsal']) => {
  const li = await started(s)
  s.world.run = end
  await poll()
  return li
}

const RUNNING_WORDS =
  'Pretending to be your whole class arriving together. It takes about ten minutes.'
const KEPT_UP = 'Done. It kept up with your whole class arriving together.'
const DIDNT = 'It didn’t keep up with your whole class arriving together.'
const UNFINISHED = 'It didn’t finish. Run it again.'
const BUSY =
  'Another app’s test is running, and Manifest runs one at a time. Try again in about ten minutes. Nothing has changed.'

describe('a test with everyone at once, yours to start (m280)', () => {
  it('a version on trying-out, not yet passed: needs you, its sentence, whose it is, and [Run the test]; a run under way asked for once', async () => {
    const s = stage()
    const li = await open(s)
    expect(within(li).getByText('Needs you')).toBeTruthy()
    expect(
      within(li).getByText(
        'We pretend to be your whole class arriving together, on your trying-out address. Nothing new can go on it until it ends.',
      ),
    ).toBeTruthy()
    expect(within(li).getByText('you, about ten minutes')).toBeTruthy()
    expect(runButton(li)).toBeTruthy()
    expect(s.called('listLoadRehearsals')).toEqual([[PROJECT.id]])
  })

  it('each press its own Idempotency-Key, never a fixed one (m52)', async () => {
    const first = stage()
    await press(first)
    cleanup()
    forgetLoadRehearsals()
    const second = stage()
    await press(second)
    const keyOf = (s: Stage) => (s.called('runLoadRehearsal') as [[string, string]])[0][1]
    expect(keyOf(second)).not.toBe(keyOf(first))
    expect(keyOf(first).length).toBeGreaterThanOrEqual(8)
  })

  it('the press sends one runLoadRehearsal for this project; under way: working, Rich’s words, you can leave, and nothing to press', async () => {
    const s = stage()
    const li = await started(s)
    expect(s.called('runLoadRehearsal')[0]![0]).toBe(PROJECT.id)
    expect(within(li).getByText('Working')).toBeTruthy()
    expect(within(li).getByText(RUNNING_WORDS)).toBeTruthy()
    expect(within(li).getByText('You can leave: it carries on.')).toBeTruthy()
    expect(within(li).queryAllByRole('button')).toEqual([])
  })

  it('read again at the run’s own pollAfterSeconds (7 s here, not our default), never sooner, until it ends; passed: done, and the page reads the checklist again', async () => {
    const s = stage()
    const li = await press(s)
    await s.answer({ ...STARTED, pollAfterSeconds: 7 })
    expect(LOAD_POLL_S).not.toBe(7)
    await poll(6_999)
    expect(s.called('getLoadRehearsal')).toEqual([])
    await poll(1)
    expect(s.called('getLoadRehearsal')).toEqual([[PROJECT.id, RUN]])
    expect(within(li).getByText(RUNNING_WORDS)).toBeTruthy()
    const before = s.called('getLaunchReadiness').length
    s.world.run = PASSED
    s.world.readiness = MET
    await poll(7_000)
    expect(within(await row()).getByText(KEPT_UP)).toBeTruthy()
    expect(s.called('getLaunchReadiness').length).toBeGreaterThan(before)
    expect(within(await row()).queryAllByRole('button')).toEqual([])
    // Ended: never read again.
    const reads = s.called('getLoadRehearsal').length
    await poll(7_000)
    await poll(7_000)
    expect(s.called('getLoadRehearsal')).toHaveLength(reads)
  })

  it('a run asking to be read again at once (pollAfterSeconds 0) is read once a second at most, never in a tight loop (the review’s M2)', async () => {
    const s = stage()
    await press(s)
    await s.answer({ ...STARTED, pollAfterSeconds: 0 })
    await poll(999)
    expect(s.called('getLoadRehearsal')).toEqual([])
    await poll(1)
    expect(s.called('getLoadRehearsal')).toHaveLength(1)
    await poll(1_000)
    expect(s.called('getLoadRehearsal')).toHaveLength(2)
  })

  it('it didn’t keep up: needs you, in Rich’s sentence, and [Fix it]; the platform’s reason is never shown', async () => {
    const s = stage()
    const li = await ended(s, FAILED)
    expect(within(li).getByText('Needs you')).toBeTruthy()
    expect(within(li).getByText(DIDNT)).toBeTruthy()
    expect(within(li).getByRole('button', { name: 'Fix it' })).toBeTruthy()
    expect(within(li).queryByRole('button', { name: 'Run the test' })).toBeNull()
    expect(document.body.textContent).not.toContain('SENTINEL')
  })

  it('[Fix it] mints a token named with Rich’s line, starts the fix with the run and the platform’s reason (for the agent), then opens it', async () => {
    const s = stage()
    const li = await ended(s, FAILED)
    fireEvent.click(within(li).getByRole('button', { name: 'Fix it' }))
    await settle()
    expect(s.oursCalls[0]).toEqual(['fixForLoadRehearsal', PROJECT.id, RUN])
    expect(s.called('mintToken')).toEqual([
      [
        PROJECT.id,
        mintRequest('The test with everyone at once didn’t keep up', 'changing'),
        expect.any(String),
      ],
    ])
    expect(s.oursCalls[1]).toEqual([
      'startChange',
      PROJECT.id,
      {
        fix: { loadRehearsal: { loadRehearsalId: RUN, reason: SENTINEL } },
        token: 'mft_test_fix',
        tokenId: 't-fix',
      },
    ])
    expect(window.location.pathname).toBe(`/apps/${SLUG}/conversations/c-fix`)
  })

  it('[Fix it] hands the platform’s reason over as one line, as much as our server keeps (500 characters)', async () => {
    const s = stage()
    const long = `  the first rule it broke\n\twith its number ${'x'.repeat(600)}`
    const li = await ended(s, {
      ...FAILED,
      evidence: { ...FAILED.evidence!, reason: long },
    })
    fireEvent.click(within(li).getByRole('button', { name: 'Fix it' }))
    await settle()
    const sent = s.oursCalls.find((c) => c[0] === 'startChange')![2] as {
      fix: { loadRehearsal: { reason: string } }
    }
    expect(sent.fix.loadRehearsal.reason).toBe(
      `the first rule it broke with its number ${'x'.repeat(600)}`.slice(0, 500),
    )
  })

  it('[Fix it] hands over a reason holding control characters (a daemon’s text) as one plain line, so our server keeps it (the review’s M1)', async () => {
    const s = stage()
    const ESC = String.fromCharCode(27)
    const NUL = String.fromCharCode(0)
    const li = await ended(s, {
      ...FAILED,
      evidence: {
        ...FAILED.evidence!,
        reason: `answered 66%${ESC}[31m of${NUL}requests${String.fromCharCode(0x2028)}in all`,
      },
    })
    fireEvent.click(within(li).getByRole('button', { name: 'Fix it' }))
    await settle()
    const sent = s.oursCalls.find((c) => c[0] === 'startChange')![2] as {
      fix: { loadRehearsal: { reason: string } }
    }
    expect(sent.fix.loadRehearsal.reason).toBe('answered 66% [31m of requests in all')
  })

  it('[Fix it] for a run that measured nothing (no evidence) still hands the agent a reason, never a blank our server refuses', async () => {
    const s = stage()
    const li = await ended(s, { ...FAILED, evidence: null })
    fireEvent.click(within(li).getByRole('button', { name: 'Fix it' }))
    await settle()
    const sent = s.oursCalls.find((c) => c[0] === 'startChange')![2] as {
      fix: { loadRehearsal: { reason: string } }
    }
    expect(sent.fix.loadRehearsal.reason).toBe('no reason was recorded')
    expect(document.body.textContent).not.toContain('no reason was recorded')
  })

  it('[Fix it] refused by our server: we couldn’t, with a reference, and [Fix it] again (the review’s M7)', async () => {
    const s = stage({ changeRefused: refused(500, 'INTERNAL') })
    const li = await ended(s, FAILED)
    fireEvent.click(within(li).getByRole('button', { name: 'Fix it' }))
    await settle()
    const alert = await within(li).findByRole('alert')
    expect(alert.textContent).toContain("We couldn't do that just now. Nothing is lost.")
    expect(
      within(li).getByRole('button', { name: 'Fix it' }).hasAttribute('disabled'),
    ).toBe(false)
    expect(within(li).getByText(DIDNT)).toBeTruthy()
  })

  it('[Fix it] with one already under way: opens it, and mints nothing', async () => {
    const s = stage({ fix: 'c-under' })
    const li = await ended(s, FAILED)
    fireEvent.click(within(li).getByRole('button', { name: 'Fix it' }))
    await settle()
    expect(window.location.pathname).toBe(`/apps/${SLUG}/conversations/c-under`)
    expect(s.called('mintToken')).toEqual([])
    expect(s.oursCalls.filter((c) => c[0] === 'startChange')).toEqual([])
  })

  it.each(['abandoned', 'teardown_failed'] as const)(
    'it could not finish (%s): Rich’s words, and the press again; nothing to fix',
    async (state) => {
      const s = stage()
      const li = await ended(s, { ...PASSED, state })
      expect(within(li).getByRole('status').textContent).toBe(UNFINISHED)
      expect(runButton(li)).toBeTruthy()
      expect(within(li).queryByRole('button', { name: 'Fix it' })).toBeNull()
      expect(li.textContent).not.toContain(KEPT_UP)
    },
  )

  it('another app’s test is running (LOAD_REHEARSAL_BUSY): Rich’s words, nothing changed, no reference or problem, and the press again', async () => {
    const s = stage()
    const li = await press(s)
    await s.refuse(refused(409, 'LOAD_REHEARSAL_BUSY'))
    expect(within(li).getByRole('status').textContent).toBe(BUSY)
    expect(within(li).queryByRole('alert')).toBeNull()
    expect(runButton(li)).toBeTruthy()
    await settle()
    expect(problems).toEqual([])
  })

  it('a second sign-in asked: the card in place, back to this page to run it, and nothing else to press', async () => {
    const s = stage()
    const li = await press(s)
    await s.refuse(refused(403, 'STEP_UP_REQUIRED'))
    const card = within(li).getByRole('alert')
    expect(within(card).getByText('Sign in once more')).toBeTruthy()
    const again = within(card).getByRole('link', { name: 'Sign in again' })
    expect(decodeURIComponent(again.getAttribute('href')!)).toContain(
      `returnTo=/apps/${SLUG}/going-live?then=load-rehearsal`,
    )
    expect(within(li).queryByRole('button', { name: 'Run the test' })).toBeNull()
  })

  it('back from signing in again: said once, beside the same button, and the address loses its ?then', async () => {
    const s = stage()
    const li = await open(s, 'load-rehearsal')
    expect(within(li).getByText('You’re signed in again.')).toBeTruthy()
    expect(window.location.search).toBe('')
    fireEvent.click(runButton(li))
    await settle()
    expect(s.called('runLoadRehearsal')).toHaveLength(1)
    expect(within(li).queryByText('You’re signed in again.')).toBeNull()
  })

  it('back from the dry run’s sign-in is not the test’s: nothing said on its row', async () => {
    const li = await open(stage(), 'dry-run')
    expect(within(li).queryByText('You’re signed in again.')).toBeNull()
  })

  it('one already running for this app (LOAD_REHEARSAL_RUNNING: another tab): that run followed, working, nothing sent again, and its end shown', async () => {
    const s = stage()
    const li = await press(s)
    s.world.runs = [RUNNING]
    await s.refuse(refused(409, 'LOAD_REHEARSAL_RUNNING'))
    await settle()
    expect(within(li).getByText(RUNNING_WORDS)).toBeTruthy()
    expect(within(li).queryAllByRole('button')).toEqual([])
    s.world.run = FAILED
    await poll()
    expect(within(await row()).getByText(DIDNT)).toBeTruthy()
    expect(s.called('getLoadRehearsal')).toEqual([[PROJECT.id, RUN]])
    expect(s.called('runLoadRehearsal')).toHaveLength(1)
  })

  it('one already running, but the app’s runs cannot be read just now: we couldn’t, with a reference, and the press again (the review’s M4)', async () => {
    const s = stage()
    const li = await press(s)
    s.world.listRefused = refused(503, 'PLATFORM_UNAVAILABLE')
    await s.refuse(refused(409, 'LOAD_REHEARSAL_RUNNING'))
    await settle()
    const alert = await within(li).findByRole('alert')
    expect(alert.textContent).toContain("We couldn't do that just now. Nothing is lost.")
    expect(runButton(li)).toBeTruthy()
    expect(li.textContent).not.toContain(RUNNING_WORDS)
  })

  it('a page forgotten while the run under way was being looked up (a fresh page) hears nothing of it (the review’s M4)', async () => {
    const s = stage()
    await press(s)
    let open_: () => void = () => undefined
    s.world.listGate = new Promise<void>((resolve) => (open_ = resolve))
    s.world.runs = [RUNNING]
    await s.refuse(refused(409, 'LOAD_REHEARSAL_RUNNING'))
    cleanup()
    forgetLoadRehearsals()
    await act(async () => open_())
    await settle()
    s.world.listGate = null
    s.world.runs = []
    const li = await open(s)
    expect(runButton(li)).toBeTruthy()
    expect(li.textContent).not.toContain(RUNNING_WORDS)
    await poll()
    expect(s.called('getLoadRehearsal')).toEqual([])
  })

  it('a run under way when the page opens (a reload, or another tab): working from the first, no press, read to its end', async () => {
    const s = stage({ runs: [RUNNING] })
    const li = await open(s)
    expect(within(li).getByText(RUNNING_WORDS)).toBeTruthy()
    expect(within(li).queryAllByRole('button')).toEqual([])
    s.world.run = PASSED
    s.world.readiness = MET
    await poll()
    expect(within(await row()).getByText(KEPT_UP)).toBeTruthy()
    expect(s.called('runLoadRehearsal')).toEqual([])
  })

  it('a run that ended before the page opened is not read back (m284): the press, as for one never run', async () => {
    const s = stage({ runs: [FAILED] })
    const li = await open(s)
    expect(runButton(li)).toBeTruthy()
    expect(within(li).queryByRole('button', { name: 'Fix it' })).toBeNull()
    expect(s.called('getLoadRehearsal')).toEqual([])
  })

  it('nothing on trying-out by the press (REHEARSAL_NO_CANDIDATE): the page reads again, and the row says so', async () => {
    const s = stage()
    await press(s)
    s.world.readiness = withLoad('unmet', { candidateReleaseId: null })
    await s.refuse(refused(409, 'REHEARSAL_NO_CANDIDATE'))
    expect(
      await within(await row()).findByText(
        'Once a version is on your trying-out address.',
      ),
    ).toBeTruthy()
  })

  it('not needed any more (LOAD_REHEARSAL_NOT_NEEDED: the app’s audience changed): the page reads again, and the row goes', async () => {
    const s = stage()
    await press(s)
    s.world.readiness = withLoad(null)
    await s.refuse(refused(409, 'LOAD_REHEARSAL_NOT_NEEDED'))
    await settle()
    expect(screen.queryByText('A test with everyone at once')).toBeNull()
  })

  it.each([
    [500, 'INTERNAL'],
    // manifest-coord5's ruling 3: the dry run running is said as any refusal until Rich has words for it.
    [409, 'REHEARSAL_RUNNING'],
  ])(
    'a refusal with no words of its own (%i %s): we couldn’t, with a reference, and the button again',
    async (status, code) => {
      const s = stage()
      const li = await press(s)
      await s.refuse(refused(status, code))
      const alert = await within(li).findByRole('alert')
      expect(alert.textContent).toContain(
        "We couldn't do that just now. Nothing is lost.",
      )
      expect(runButton(li)).toBeTruthy()
    },
  )

  it('a read of the run refused NOT_FOUND (it is gone): the press again', async () => {
    const s = stage()
    const li = await started(s)
    s.world.readRefused = refused(404, 'NOT_FOUND')
    await poll()
    expect(runButton(li)).toBeTruthy()
    expect(li.textContent).not.toContain(RUNNING_WORDS)
  })

  it('a read missed is the next one’s: still working, read again, and its end shown', async () => {
    const s = stage()
    const li = await started(s)
    s.world.readRefused = refused(503, 'PLATFORM_UNAVAILABLE')
    await poll()
    expect(within(li).getByText(RUNNING_WORDS)).toBeTruthy()
    expect(within(li).queryByRole('alert')).toBeNull()
    s.world.run = PASSED
    s.world.readiness = MET
    await poll()
    expect(within(await row()).getByText(KEPT_UP)).toBeTruthy()
    expect(s.called('getLoadRehearsal')).toHaveLength(2)
  })

  it('left while it runs and come back (it carries on): still working, never a second press, and its end shown when it comes', async () => {
    const s = stage()
    await started(s)
    cleanup()
    const li = await open(s)
    expect(within(li).getByText('Working')).toBeTruthy()
    expect(within(li).queryByRole('button', { name: 'Run the test' })).toBeNull()
    s.world.run = FAILED
    await poll()
    expect(within(await row()).getByText(DIDNT)).toBeTruthy()
    expect(s.called('runLoadRehearsal')).toHaveLength(1)
  })

  it('left after it didn’t keep up, and come back: its sentence and [Fix it] are still there', async () => {
    const s = stage()
    await ended(s, FAILED)
    cleanup()
    const li = await open(s)
    expect(within(li).getByText(DIDNT)).toBeTruthy()
    expect(within(li).getByRole('button', { name: 'Fix it' })).toBeTruthy()
  })

  it('m23: come back once a newer version is on trying-out: its own test to start, never the older one’s [Fix it]', async () => {
    const s = stage()
    await ended(s, FAILED)
    cleanup()
    s.world.readiness = withLoad('unmet', {
      candidateReleaseId: '55555555-5555-4555-8555-555555555559',
    })
    const li = await open(s)
    expect(await within(li).findByRole('button', { name: 'Run the test' })).toBeTruthy()
    expect(within(li).queryByRole('button', { name: 'Fix it' })).toBeNull()
    expect(li.textContent).not.toContain(DIDNT)
  })

  it('said to a screen reader as it goes: the working line when the button is replaced, and how it ended', async () => {
    const s = stage()
    const li = await started(s)
    expect(within(li).getByRole('status').textContent).toBe(RUNNING_WORDS)
    s.world.run = FAILED
    await poll()
    expect(within(li).getByRole('status').textContent).toBe(DIDNT)
    cleanup()
    forgetLoadRehearsals()
    const t = stage()
    const again = await started(t)
    t.world.run = PASSED
    t.world.readiness = MET
    await poll()
    expect(within(again).getByRole('status').textContent).toBe(KEPT_UP)
  })

  it('no word of machinery, and never the platform’s words or name for it, in any of its states (C3)', async () => {
    const seen: string[] = []
    const through = async (end: (s: Stage) => Promise<unknown>) => {
      const s = stage()
      const li = await started(s)
      seen.push(li.textContent ?? '')
      await end(s)
      seen.push((await row()).textContent ?? '')
      cleanup()
      forgetLoadRehearsals()
    }
    const finish = (run: Schemas['LoadRehearsal']) => async (s: Stage) => {
      s.world.run = run
      await poll()
    }
    await through(finish(PASSED))
    await through(finish(FAILED))
    await through(finish({ ...PASSED, state: 'abandoned' }))
    for (const said of seen) {
      expect(machineryIn(said), said).toEqual([])
      expect(said, said).not.toMatch(
        /rehears|load|staging|production|release|p95|SENTINEL/i,
      )
    }
  })
})
