// @vitest-environment jsdom
import { ManifestApiError, type Schemas } from '@manifest/contract'
import { fixtures } from '@manifest/mock'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Ours } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { words } from '../../words.js'
import { machineryIn } from '../machinery.js'
import { NewVersion } from './new-version.js'

/**
 * F6b TASK 10: WAITING TO REACH YOUR STUDENTS (moment 17; design §1; Decision 11). On a launched app,
 * while the version on trying-out is not the one the live address serves: the two facts; an owner's
 * press when it is self-serve (F5's, after a launch: back to `?then=new-version`), a helper told an
 * owner does it; re-escalated, the fields in words and F5b's ask, never a deploy; another item unmet,
 * its words and [Going live]; a failed press, the students' version still theirs.
 */
const TZ = 'America/Vancouver'
const NOW = new Date('2026-10-03T19:00:00.000Z')
const SLUG = 'reading-responses'
const PROJECT: Schemas['Project'] = {
  ...fixtures.PROJECT,
  name: 'Reading responses',
  slug: SLUG,
  launchedAt: '2026-09-18T22:30:00.000Z',
}
/** The students' version, from 18 September at 3:12pm in Vancouver. */
const OLD: Schemas['Release'] = {
  ...fixtures.RELEASE,
  id: '88888888-8888-4888-8888-888888888881',
  createdAt: '2026-09-18T22:12:00.000Z',
}
/** The version on trying-out, from today at 9:00am in Vancouver. */
const NEW: Schemas['Release'] = {
  ...fixtures.RELEASE,
  id: '88888888-8888-4888-8888-888888888882',
  createdAt: '2026-10-03T16:00:00.000Z',
}
const PRODUCTION: Schemas['Environment'] = {
  ...fixtures.ENVIRONMENTS.find((e) => e.kind === 'production')!,
  hostname: `${SLUG}.manifest.internal`,
  url: `https://${SLUG}.manifest.internal`,
  instance: {
    ...fixtures.INSTANCE,
    id: '99999999-9999-4999-8999-999999999991',
    releaseId: OLD.id,
    state: 'healthy',
  },
}
const SELF_SERVE: Schemas['LaunchReadiness'] = {
  ...fixtures.SELF_SERVE_READINESS,
  candidateReleaseId: NEW.id,
  baselineReleaseId: OLD.id,
}
const item = (
  readiness: Schemas['LaunchReadiness'],
  id: string,
  patch: Partial<Schemas['LaunchReadinessItem']>,
) => readiness.items.map((i) => (i.id === id ? { ...i, ...patch } : i))
const REESCALATED: Schemas['LaunchReadiness'] = {
  ...SELF_SERVE,
  ready: false,
  reescalated: true,
  sensitiveFields: ['egress.allow'],
  items: item(SELF_SERVE, 'admin-approval', { state: 'unmet', since: null }),
}
const SCANS_UNMET: Schemas['LaunchReadiness'] = {
  ...SELF_SERVE,
  ready: false,
  items: item(SELF_SERVE, 'scans', { state: 'unmet' }),
}

const FACTS =
  'The version from today, 9:00am is on your trying-out address. Your students have the version from 18 September, 3:12pm.'
const PRESS = 'Let your students have this version'
const HELPER = 'An owner lets your students have it.'
const never = () => new Promise<never>(() => undefined)
const refused = (status: number, code: string) =>
  new ManifestApiError(
    status,
    { error: { code, message: 'x', hint: null } } as never,
    'test',
  )

function stage(
  readiness: Schemas['LaunchReadiness'] | (() => Schemas['LaunchReadiness']),
  over: Partial<Platform> = {},
) {
  const calls: [string, ...unknown[]][] = []
  const read = () => (typeof readiness === 'function' ? readiness() : readiness)
  // The live address as the platform has it: a deploy that answers healthy serves its version there
  // (minors m137: the panel reads it in its own reading).
  let live = PRODUCTION
  const serve = (releaseId: string) => {
    live = { ...live, instance: { ...live.instance!, releaseId } }
  }
  const deploy = over.deploy
  const base: Partial<Platform> = {
    getLaunchReadiness: (...args) => {
      calls.push(['getLaunchReadiness', ...args])
      return Promise.resolve(read())
    },
    getRelease: (id) => Promise.resolve(id === NEW.id ? NEW : OLD),
    getApproval: () => Promise.reject(refused(404, 'NOT_FOUND')),
    listInstances: (environmentId) =>
      Promise.resolve({ environmentId, instances: [], truncated: false }),
    listEnvironments: () => Promise.resolve([live]),
    ...over,
    ...(deploy === undefined
      ? {}
      : {
          deploy: async (...args: Parameters<Platform['deploy']>) => {
            const answered = await deploy(...args)
            if (answered.state === 'healthy') serve(answered.releaseId)
            return answered
          },
        }),
  }
  const platform = new Proxy(base, {
    get: (target, key: string) => target[key as keyof Platform] ?? never,
  }) as Platform
  const ours = new Proxy({} as Partial<Ours>, {
    get: (target, key: string) => target[key as keyof Ours] ?? never,
  }) as Ours
  return { platform, ours, calls, serve }
}

function draw(
  s: ReturnType<typeof stage>,
  props: Partial<Parameters<typeof NewVersion>[0]> = {},
) {
  let changed = 0
  const view = render(
    <NewVersion
      platform={s.platform}
      ours={s.ours}
      project={PROJECT}
      production={PRODUCTION}
      role="owner"
      arrived={false}
      expire={() => undefined}
      now={() => NOW}
      timeZone={TZ}
      onChanged={() => void changed++}
      {...props}
    />,
  )
  return { ...view, changed: () => changed }
}
const shown = () => document.body.textContent ?? ''

afterEach(() => cleanup())

describe('Waiting to reach your students (F6b Task 10)', () => {
  it('says nothing while the students have the version on trying-out, nor before a launch', async () => {
    const same = stage({ ...SELF_SERVE, candidateReleaseId: OLD.id })
    const a = draw(same)
    await waitFor(() => expect(same.calls).toHaveLength(1))
    expect(a.container.textContent).toBe('')
    cleanup()
    const before = stage({ ...fixtures.LAUNCH_READINESS, candidateReleaseId: NEW.id })
    const b = draw(before)
    await waitFor(() => expect(before.calls).toHaveLength(1))
    expect(b.container.textContent).toBe('')
  })

  it('names the two versions, and offers an owner the press when it can go straight to them', async () => {
    draw(stage(SELF_SERVE))
    expect(
      await screen.findByRole('heading', { name: 'Waiting to reach your students' }),
    ).toBeTruthy()
    expect(screen.getByText(FACTS)).toBeTruthy()
    expect(screen.getByRole('button', { name: PRESS })).toBeTruthy()
    expect(machineryIn(shown())).toEqual([])
  })

  it('a helper is told an owner lets the students have it, and has no press', async () => {
    draw(stage(SELF_SERVE), { role: 'helper' })
    expect(await screen.findByText(HELPER)).toBeTruthy()
    expect(screen.getByText(FACTS)).toBeTruthy()
    expect(screen.queryByRole('button', { name: PRESS })).toBeNull()
  })

  it('the press: exactly the candidate to the live address; landed, the students have it', async () => {
    const deployed: unknown[] = []
    const s = stage(SELF_SERVE, {
      deploy: (environmentId, releaseId) => {
        deployed.push([environmentId, releaseId])
        return Promise.resolve({
          ...fixtures.INSTANCE,
          id: '99999999-9999-4999-8999-999999999992',
          releaseId,
          state: 'healthy',
        } as Schemas['Instance'])
      },
    })
    const view = draw(s)
    const pressed = await screen.findByRole('button', { name: PRESS })
    await act(async () => {
      fireEvent.click(pressed)
    })
    expect(
      await screen.findByText('Your students have the version from today, 9:00am.'),
    ).toBeTruthy()
    expect(deployed).toEqual([[PRODUCTION.id, NEW.id]])
    expect(view.changed()).toBeGreaterThan(0)
    expect(machineryIn(shown())).toEqual([])
  })

  it("the press asks the second sign-in, which comes back to the Overview's ?then=new-version, said so", async () => {
    const s = stage(SELF_SERVE, {
      deploy: () => Promise.reject(refused(403, 'STEP_UP_REQUIRED')),
    })
    draw(s)
    const pressed = await screen.findByRole('button', { name: PRESS })
    await act(async () => {
      fireEvent.click(pressed)
    })
    const again = await screen.findByRole('link', { name: words.tryingOut.stepUp.again })
    expect(again.getAttribute('href')).toContain(
      encodeURIComponent(`/apps/${SLUG}?then=new-version`),
    )
    cleanup()
    draw(stage(SELF_SERVE), { arrived: true })
    expect(await screen.findByText(words.goingLive.letIn.again)).toBeTruthy()
    expect(screen.getByRole('button', { name: PRESS })).toBeTruthy()
  })

  it('a failed start: the students still have their version, and what went wrong', async () => {
    const s = stage(SELF_SERVE, {
      deploy: (_environmentId, releaseId) =>
        Promise.resolve({
          ...fixtures.INSTANCE,
          id: '99999999-9999-4999-8999-999999999993',
          releaseId,
          state: 'failed',
        } as Schemas['Instance']),
      listEnvironments: () => Promise.resolve([PRODUCTION] as Schemas['EnvironmentList']),
      listIncidents: (environmentId) => Promise.resolve({ environmentId, incidents: [] }),
    })
    draw(s)
    const pressed = await screen.findByRole('button', { name: PRESS })
    await act(async () => {
      fireEvent.click(pressed)
    })
    expect(
      await screen.findByText(
        'Your students still have the version from 18 September, 3:12pm.',
      ),
    ).toBeTruthy()
    expect(screen.queryByText(words.goingLive.letIn.nothingReached)).toBeNull()
  })

  it('minors m105: a failed start with its own incident: [What went wrong] starts a fix of the live address, never of trying-out', async () => {
    const ATTEMPT = '99999999-9999-4999-8999-999999999993'
    const INCIDENT: Schemas['Incident'] = {
      ...fixtures.INCIDENTS.incidents[0]!,
      id: '44444444-4444-4444-8444-444444444441',
      instanceId: ATTEMPT,
      releaseId: NEW.id,
      createdAt: '2026-10-03T18:59:40.000Z',
    }
    const asked: unknown[] = []
    const s = stage(SELF_SERVE, {
      deploy: (_environmentId, releaseId) =>
        Promise.resolve({
          ...fixtures.INSTANCE,
          id: ATTEMPT,
          releaseId,
          state: 'failed',
        } as Schemas['Instance']),
      listEnvironments: () => Promise.resolve([PRODUCTION] as Schemas['EnvironmentList']),
      listIncidents: (environmentId) =>
        Promise.resolve({ environmentId, incidents: [INCIDENT] }),
      mintToken: (projectId, request) => {
        asked.push(['mintToken', projectId, request])
        return Promise.resolve({
          token: { id: 't-fix' },
          secret: 'mft_test_fix',
        } as Schemas['MintedToken'])
      },
    })
    Object.assign(s.ours, {
      fixFor: () => Promise.resolve(null),
      startChange: (projectId: string, body: unknown) => {
        asked.push(['startChange', projectId, body])
        return Promise.resolve({ id: 'c-fix' })
      },
    })
    draw(s)
    const pressed = await screen.findByRole('button', { name: PRESS })
    await act(async () => {
      fireEvent.click(pressed)
    })
    const wentWrong = await screen.findByRole('button', {
      name: words.tryingOut.whatWentWrong,
    })
    await act(async () => {
      fireEvent.click(wentWrong)
    })
    await waitFor(() =>
      expect(window.location.pathname).toBe(`/apps/${SLUG}/conversations/c-fix`),
    )
    expect(asked).toEqual([
      ['mintToken', PROJECT.id, expect.objectContaining({ name: expect.any(String) })],
      [
        'startChange',
        PROJECT.id,
        {
          fix: { incidentId: INCIDENT.id, environment: 'production' },
          token: 'mft_test_fix',
          tokenId: 't-fix',
        },
      ],
    ])
  })

  it("re-escalated: what changed in words, and F5b's ask; never the press", async () => {
    draw(stage(REESCALATED))
    expect(
      await screen.findByText(
        "This change needs a Manifest administrator's look before it reaches your students, because it changes what it can reach.",
      ),
    ).toBeTruthy()
    expect(
      await screen.findByRole('button', {
        name: words.goingLive.rows.approval.ask,
      }),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: PRESS })).toBeNull()
    expect(machineryIn(shown())).toEqual([])
  })

  it.each(['helper', 'unknown'] as const)(
    're-escalated, read by a %s (minors m120, Rich: "Yes, any member"): the same sign-off and its ask, as before a launch; never "An owner lets…"',
    async (role) => {
      draw(stage(REESCALATED), { role })
      expect(
        await screen.findByRole('button', {
          name: words.goingLive.rows.approval.ask,
        }),
      ).toBeTruthy()
      expect(screen.queryByText(HELPER)).toBeNull()
      expect(screen.queryByRole('button', { name: PRESS })).toBeNull()
    },
  )

  it('minors m98: re-escalated, its sign-off row is drawn in Going live’s list, and says nothing its chip says (no lone “you”)', async () => {
    draw(stage(REESCALATED))
    const name = await screen.findByText(words.goingLive.rows.approval.name)
    const row = name.closest('li')!
    expect(row.parentElement?.tagName).toBe('UL')
    expect(within(row).getByText(words.goingLive.state.attention)).toBeTruthy()
    expect(
      within(row).queryByText(words.goingLive.owners.you, { exact: true }),
    ).toBeNull()
  })

  it('minors m98: asked, the row still names who has it (a wait on someone else)', async () => {
    draw(
      stage({
        ...REESCALATED,
        items: item(REESCALATED, 'admin-approval', {
          state: 'unmet',
          since: '2026-10-02T17:00:00.000Z',
        }),
      }),
    )
    const row = (await screen.findByText(words.goingLive.rows.approval.asked)).closest(
      'li',
    )!
    expect(row.parentElement?.tagName).toBe('UL')
    expect(within(row).getByText(words.goingLive.owners.admin)).toBeTruthy()
  })

  it('re-escalated and already asked: waiting on a Manifest administrator, no ask again', async () => {
    draw(
      stage({
        ...REESCALATED,
        items: item(REESCALATED, 'admin-approval', {
          state: 'unmet',
          since: '2026-10-02T17:00:00.000Z',
        }),
      }),
    )
    expect(await screen.findByText(words.goingLive.rows.approval.asked)).toBeTruthy()
    expect(
      screen.queryByRole('button', { name: words.goingLive.rows.approval.ask }),
    ).toBeNull()
    expect(screen.queryByRole('button', { name: PRESS })).toBeNull()
  })

  it('another item unmet: said, its row in F5’s words, and no press; never a link to Going live, which says only that it is live (the review’s I2)', async () => {
    draw(stage(SCANS_UNMET))
    expect(
      await screen.findByText(
        'Before your students can have it, this needs doing first.',
      ),
    ).toBeTruthy()
    expect(screen.getByText(words.goingLive.rows.scans.name)).toBeTruthy()
    // m98: its rows in Going live's list too.
    expect(
      screen.getByText(words.goingLive.rows.scans.name).closest('li')!.parentElement
        ?.tagName,
    ).toBe('UL')
    expect(screen.queryByRole('link', { name: 'Going live' })).toBeNull()
    expect(screen.queryByRole('button', { name: PRESS })).toBeNull()
    expect(machineryIn(shown())).toEqual([])
  })

  it("UBC's registration, or the privacy assessment, unmet: named in our words (the review's I2)", async () => {
    draw(
      stage({
        ...SELF_SERVE,
        ready: false,
        items: item(SELF_SERVE, 'iam-registration', { state: 'unmet' }),
      }),
    )
    expect(
      await screen.findByText(
        "UBC's identity team registers what this version asks for.",
      ),
    ).toBeTruthy()
    cleanup()
    draw(
      stage({
        ...SELF_SERVE,
        ready: false,
        items: item(SELF_SERVE, 'privacy-assessment', { state: 'unmet' }),
      }),
    )
    expect(
      await screen.findByText("UBC's Privacy Office approves its privacy assessment."),
    ).toBeTruthy()
  })

  it('a sign-off that cannot be read: we can’t tell, with a reference reported once as getApproval (m11, as Going live)', async () => {
    const reports: Record<string, unknown>[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === '/api/problems')
          reports.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
        return new Response(null, { status: 204 })
      }),
    )
    try {
      const UNREAD = {
        ...SELF_SERVE,
        ready: false,
        reescalated: false,
        items: item(SELF_SERVE, 'admin-approval', { state: 'unmet', since: null }),
      }
      draw(stage(UNREAD, { getApproval: () => Promise.reject(refused(500, 'INTERNAL')) }))
      expect(await screen.findByText(words.goingLive.rows.approval.cantTell)).toBeTruthy()
      const reference = /quote ([0-9A-F]{4}-[0-9A-F]{4})\./.exec(
        document.body.textContent ?? '',
      )?.[1]
      expect(reference).toBeDefined()
      await waitFor(() =>
        expect(reports).toEqual([
          expect.objectContaining({
            reference,
            code: 'INTERNAL',
            operation: 'getApproval',
          }),
        ]),
      )
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('a sign-off refused: its reason, and Talk it through; never an undecided ask (the review’s I2)', async () => {
    const REFUSED = {
      ...SELF_SERVE,
      ready: false,
      reescalated: false,
      items: item(SELF_SERVE, 'admin-approval', { state: 'unmet', since: null }),
    }
    draw(
      stage(REFUSED, {
        getApproval: () =>
          Promise.resolve({
            id: 'a-1',
            releaseId: NEW.id,
            projectId: PROJECT.id,
            decision: 'rejected',
            decidedBy: 'u-admin',
            decidedByName: 'Pat Admin',
            decidedAt: '2026-10-03T17:00:00.000Z',
            imageDigest: 'x',
            reason: 'It reaches a host we have not reviewed.',
            diff: null,
            previewId: null,
          } as never),
      }),
    )
    expect(
      await screen.findByText(
        'Not signed off: ‘It reaches a host we have not reviewed.’ A new version is needed, and it’s looked at afresh.',
      ),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Talk it through' })).toBeTruthy()
    expect(
      screen.queryByRole('button', { name: words.goingLive.rows.approval.ask }),
    ).toBeNull()
    expect(screen.queryByText(/something on Going live/)).toBeNull()
  })

  it('re-escalated with no field named: something reviewed at launch, never "straight to your students" (the review’s M9)', async () => {
    draw(stage({ ...REESCALATED, sensitiveFields: [] }))
    expect(
      await screen.findByText(
        "This change needs a Manifest administrator's look before it reaches your students, because it changes something reviewed at launch.",
      ),
    ).toBeTruthy()
    expect(screen.queryByText(/straight to your students/)).toBeNull()
  })

  it('while we do not know whether they own it: the facts alone, never "An owner lets…" to an owner (the review’s M6)', async () => {
    draw(stage(SELF_SERVE), { role: 'unknown' })
    expect(await screen.findByText(FACTS)).toBeTruthy()
    expect(screen.queryByText(HELPER)).toBeNull()
    expect(screen.queryByRole('button', { name: PRESS })).toBeNull()
  })

  it("after a launch, the press never speaks of going live: its stations, and a version changed under it (the review's M5)", async () => {
    const NEWER = { ...NEW, id: '88888888-8888-4888-8888-888888888883' }
    let reads = 0
    const s = stage(
      () => (++reads <= 2 ? SELF_SERVE : { ...SELF_SERVE, candidateReleaseId: NEWER.id }),
      {
        deploy: () => Promise.reject(refused(409, 'RELEASE_NOT_STAGED')),
        getRelease: (id) =>
          Promise.resolve(id === NEWER.id ? NEWER : id === NEW.id ? NEW : OLD),
      },
    )
    draw(s)
    const pressed = await screen.findByRole('button', { name: PRESS })
    await act(async () => {
      fireEvent.click(pressed)
    })
    expect(
      await screen.findByText(
        'The version on your trying-out address changed a moment ago. Let your students have the new one?',
      ),
    ).toBeTruthy()
    expect(screen.queryByText(/Go live/)).toBeNull()
    cleanup()
    draw(stage(SELF_SERVE, { deploy: () => never() }))
    const again = await screen.findByRole('button', { name: PRESS })
    await act(async () => {
      fireEvent.click(again)
    })
    expect(
      await screen.findByRole('region', { name: 'Letting your students have it' }),
    ).toBeTruthy()
  })

  it('m10: back from the second sign-in, then the gate refused: the press drawn again never says "signed in again" again', async () => {
    const s = stage(SELF_SERVE, {
      deploy: () => Promise.reject(refused(409, 'RELEASE_REESCALATED')),
    })
    draw(s, { arrived: true })
    expect(await screen.findByText(words.goingLive.letIn.again)).toBeTruthy()
    const pressed = await screen.findByRole('button', { name: PRESS })
    await act(async () => {
      fireEvent.click(pressed)
    })
    // Read again after the gate, ready again: the press is back.
    expect(await screen.findByRole('button', { name: PRESS })).toBeTruthy()
    expect(screen.queryByText(words.goingLive.letIn.again)).toBeNull()
  })

  it('the gate refuses the press: no press offered again while the panel reads again (minors m102)', async () => {
    let reads = 0
    const s = stage(SELF_SERVE, {
      getLaunchReadiness: () =>
        ++reads <= 2 ? Promise.resolve(SELF_SERVE) : new Promise(() => undefined),
      deploy: () => Promise.reject(refused(409, 'RELEASE_REESCALATED')),
    })
    draw(s)
    const pressed = await screen.findByRole('button', { name: PRESS })
    await act(async () => {
      fireEvent.click(pressed)
    })
    await waitFor(() => expect(reads).toBe(3))
    await act(async () => undefined)
    expect(screen.queryByRole('button', { name: PRESS })).toBeNull()
    // Nor "needs doing first" with nothing under it (the review of m102).
    expect(screen.queryByText(words.overview.newVersion.unmet)).toBeNull()
  })

  it('the gate refuses, and the read after it fails: still no press, and nothing said to be undone (the review of m102)', async () => {
    let reads = 0
    const s = stage(SELF_SERVE, {
      getLaunchReadiness: () =>
        ++reads <= 2
          ? Promise.resolve(SELF_SERVE)
          : Promise.reject(refused(503, 'UNAVAILABLE')),
      deploy: () => Promise.reject(refused(409, 'RELEASE_REESCALATED')),
    })
    draw(s)
    const pressed = await screen.findByRole('button', { name: PRESS })
    await act(async () => {
      fireEvent.click(pressed)
    })
    await waitFor(() => expect(reads).toBe(3))
    await act(async () => undefined)
    expect(screen.queryByRole('button', { name: PRESS })).toBeNull()
    expect(screen.queryByText(words.overview.newVersion.unmet)).toBeNull()
  })

  it('the gate refuses the press (RELEASE_REESCALATED): the panel reads again, and asks instead', async () => {
    let reads = 0
    const s = stage(() => (++reads <= 2 ? SELF_SERVE : REESCALATED), {
      deploy: () => Promise.reject(refused(409, 'RELEASE_REESCALATED')),
    })
    draw(s)
    const pressed = await screen.findByRole('button', { name: PRESS })
    await act(async () => {
      fireEvent.click(pressed)
    })
    expect(
      await screen.findByRole('button', { name: words.goingLive.rows.approval.ask }),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: PRESS })).toBeNull()
  })
})

describe('minors m99 (Rich, 23:31 PDT: “Line only while the press works”)', () => {
  it('offered: the version on trying-out is named once, by the facts, never the press’s “goes to” line', async () => {
    draw(stage(SELF_SERVE))
    expect(await screen.findByText(FACTS)).toBeTruthy()
    expect(screen.getByRole('button', { name: PRESS })).toBeTruthy()
    expect(shown()).not.toContain('goes to')
    expect(shown()).not.toContain('Your trying-out address stays as it is.')
    expect(shown().split('The version from today, 9:00am').length - 1).toBe(1)
  })

  it('while it works, the facts held: the press’s line names the version going, once', async () => {
    draw(stage(SELF_SERVE, { deploy: never }))
    const pressed = await screen.findByRole('button', { name: PRESS })
    await act(async () => {
      fireEvent.click(pressed)
    })
    expect(
      await screen.findByRole('region', {
        name: words.overview.newVersion.stationsLabel,
      }),
    ).toBeTruthy()
    expect(shown()).toContain(
      'The version from today, 9:00am goes to reading-responses.manifest.internal. Your trying-out address stays as it is.',
    )
    expect(shown().split('The version from today, 9:00am').length - 1).toBe(1)
  })

  it('trying-out changed under the button: the facts name the new one, and no “goes to” line', async () => {
    const NEWER: Schemas['Release'] = {
      ...fixtures.RELEASE,
      id: '88888888-8888-4888-8888-888888888883',
      createdAt: '2026-10-03T18:00:00.000Z',
    }
    const answers = [SELF_SERVE, { ...SELF_SERVE, candidateReleaseId: NEWER.id }]
    draw(
      stage(() => (answers.length > 1 ? answers.shift()! : answers[0]!), {
        getRelease: (id) =>
          Promise.resolve(id === NEWER.id ? NEWER : id === NEW.id ? NEW : OLD),
      }),
    )
    const pressed = await screen.findByRole('button', { name: PRESS })
    await act(async () => {
      fireEvent.click(pressed)
    })
    expect(await screen.findByText(words.overview.newVersion.changed)).toBeTruthy()
    await screen.findByText(
      'The version from today, 11:00am is on your trying-out address. Your students have the version from 18 September, 3:12pm.',
    )
    expect(shown()).not.toContain('goes to')
  })
})

describe('minors m103: a version we cannot date is never said to be newer or earlier', () => {
  const unread = () => Promise.reject(refused(500, 'INTERNAL'))
  it.each([
    [
      'the one on trying-out',
      [NEW.id],
      'A different version is on your trying-out address. Your students have the version from 18 September, 3:12pm.',
    ],
    [
      'the students’',
      [OLD.id],
      'The version from today, 9:00am is on your trying-out address. Your students have a different one.',
    ],
    [
      'neither',
      [NEW.id, OLD.id],
      'Your trying-out address has a different version from the one your students have.',
    ],
  ])('%s undated: only what we know', async (_, undated, facts) => {
    draw(
      stage(SELF_SERVE, {
        getRelease: (id) =>
          undated.includes(id) ? unread() : Promise.resolve(id === NEW.id ? NEW : OLD),
      }),
    )
    expect(await screen.findByText(facts)).toBeTruthy()
    expect(shown()).not.toMatch(/newer|earlier/i)
  })
})

describe('minors m101: after a launch, the landed moment gives way to a later version', () => {
  /** The version a colleague put on trying-out meanwhile, from today at 11:00am in Vancouver. */
  const NEWER: Schemas['Release'] = {
    ...fixtures.RELEASE,
    id: '88888888-8888-4888-8888-888888888883',
    createdAt: '2026-10-03T18:00:00.000Z',
  }
  const LANDED = 'Your students have the version from today, 9:00am.'

  /** Pressed and landed; then the Overview reads its addresses again, the students on NEW. */
  async function landedThenRead(
    after: Schemas['LaunchReadiness'],
    whileLanded: () => void = () => undefined,
  ) {
    let readiness = SELF_SERVE
    const s = stage(() => readiness, {
      getRelease: (id) =>
        Promise.resolve(id === NEWER.id ? NEWER : id === NEW.id ? NEW : OLD),
      deploy: (_environmentId, releaseId) =>
        Promise.resolve({
          ...fixtures.INSTANCE,
          id: '99999999-9999-4999-8999-999999999992',
          releaseId,
          state: 'healthy',
        } as Schemas['Instance']),
    })
    const view = draw(s)
    const pressed = await screen.findByRole('button', { name: PRESS })
    await act(async () => {
      fireEvent.click(pressed)
    })
    expect(await screen.findByText(LANDED)).toBeTruthy()
    whileLanded()
    readiness = after
    const reads = s.calls.length
    view.rerender(
      <NewVersion
        platform={s.platform}
        ours={s.ours}
        project={PROJECT}
        production={{
          ...PRODUCTION,
          instance: { ...PRODUCTION.instance!, releaseId: NEW.id },
        }}
        role="owner"
        arrived={false}
        expire={() => undefined}
        now={() => NOW}
        timeZone={TZ}
        onChanged={() => undefined}
      />,
    )
    await waitFor(() => expect(s.calls.length).toBeGreaterThan(reads))
    await act(async () => undefined)
  }

  it('a reading older than the press names its own candidate: the moment stays (the review)', async () => {
    // Trying-out changed under the button (NEWER), and the reading that should have followed failed,
    // so the panel still names NEW; the second press sends NEWER, and it lands.
    const answers: (Schemas['LaunchReadiness'] | Error)[] = [
      SELF_SERVE,
      { ...SELF_SERVE, candidateReleaseId: NEWER.id },
      refused(500, 'INTERNAL'),
      { ...SELF_SERVE, candidateReleaseId: NEWER.id },
    ]
    const s = stage(
      () => {
        const next = answers.length > 1 ? answers.shift()! : answers[0]!
        if (next instanceof Error) throw next
        return next
      },
      {
        getRelease: (id) =>
          Promise.resolve(id === NEWER.id ? NEWER : id === NEW.id ? NEW : OLD),
        deploy: (_environmentId, releaseId) =>
          Promise.resolve({
            ...fixtures.INSTANCE,
            id: '99999999-9999-4999-8999-999999999992',
            releaseId,
            state: 'healthy',
          } as Schemas['Instance']),
      },
    )
    const view = draw(s)
    const first = await screen.findByRole('button', { name: PRESS })
    await act(async () => {
      fireEvent.click(first)
    })
    // m136: the facts are a status region too, so the changed words are found by their own.
    await screen.findByText(words.overview.newVersion.changed)
    const again = screen.getByRole('button', { name: PRESS })
    await act(async () => {
      fireEvent.click(again)
    })
    const landed = 'Your students have the version from today, 11:00am.'
    expect(await screen.findByText(landed)).toBeTruthy()
    // The Overview draws the panel again (its quiet read): the reading still names NEW.
    view.rerender(
      <NewVersion
        platform={s.platform}
        ours={s.ours}
        project={PROJECT}
        production={PRODUCTION}
        role="owner"
        arrived={false}
        expire={() => undefined}
        now={() => NOW}
        timeZone={TZ}
        onChanged={() => undefined}
      />,
    )
    await act(async () => undefined)
    expect(screen.getByText(landed)).toBeTruthy()
    expect(screen.queryByRole('button', { name: PRESS })).toBeNull()
  })

  it('the reading after it names the version that landed: the moment stays', async () => {
    await landedThenRead({ ...SELF_SERVE, baselineReleaseId: NEW.id })
    expect(screen.getByText(LANDED)).toBeTruthy()
    expect(screen.queryByRole('button', { name: PRESS })).toBeNull()
  })

  it('it names a later one on trying-out: that one’s facts, and the press again', async () => {
    await landedThenRead({
      ...SELF_SERVE,
      candidateReleaseId: NEWER.id,
      baselineReleaseId: NEW.id,
    })
    expect(
      await screen.findByText(
        'The version from today, 11:00am is on your trying-out address. Your students have the version from today, 9:00am.',
      ),
    ).toBeTruthy()
    expect(screen.queryByText(LANDED)).toBeNull()
    expect(screen.getByRole('button', { name: PRESS })).toBeTruthy()
  })

  it('minors m136: the give-way is said to a screen reader, the later one’s facts in a live region the panel already held', async () => {
    let region: HTMLElement | undefined
    await landedThenRead(
      { ...SELF_SERVE, candidateReleaseId: NEWER.id, baselineReleaseId: NEW.id },
      () => {
        // While the moment holds, the facts' region stays, empty: their return is a change in it.
        region = screen.getAllByRole('status').find((el) => el.textContent === '')
        expect(region).toBeDefined()
      },
    )
    await waitFor(() =>
      expect(region!.textContent).toBe(
        'The version from today, 11:00am is on your trying-out address. Your students have the version from today, 9:00am.',
      ),
    )
    expect(region!.isConnected).toBe(true)
  })

  it('minors m138: a reading taken while the press works names a colleague’s later version; landed, the moment gives way to it at the reading after, never before', async () => {
    let readiness = SELF_SERVE
    let finish: ((instance: Schemas['Instance']) => void) | undefined
    const s = stage(() => readiness, {
      getRelease: (id) =>
        Promise.resolve(id === NEWER.id ? NEWER : id === NEW.id ? NEW : OLD),
      deploy: () =>
        new Promise<Schemas['Instance']>((resolve) => {
          finish = resolve
        }),
    })
    // The reading after the landing, held until the test lets it read (the review of m138).
    const listed = s.platform.listEnvironments
    let release: (() => void) | undefined
    let holding = false
    s.platform.listEnvironments = (projectId) => {
      if (!holding) return listed(projectId)
      holding = false
      return new Promise((resolve) => {
        release = () => void listed(projectId).then(resolve)
      })
    }
    draw(s)
    const pressed = await screen.findByRole('button', { name: PRESS })
    await act(async () => {
      fireEvent.click(pressed)
    })
    await waitFor(() => expect(finish).toBeDefined())
    // They leave, as "You can leave: it keeps going" invites; a colleague puts NEWER on trying-out.
    readiness = { ...SELF_SERVE, candidateReleaseId: NEWER.id }
    try {
      const reads = s.calls.length
      await showAgain()
      await waitFor(() => expect(s.calls.length).toBeGreaterThan(reads))
      await act(async () => undefined)
    } finally {
      Reflect.deleteProperty(document, 'visibilityState')
    }
    holding = true
    await act(async () =>
      finish!({
        ...fixtures.INSTANCE,
        id: '99999999-9999-4999-8999-999999999992',
        releaseId: NEW.id,
        state: 'healthy',
      } as Schemas['Instance']),
    )
    // Until the reading after it answers, the moment, drawn again as it lands: never the reading
    // taken while the press worked, whose students were on OLD.
    expect(await screen.findByText(LANDED)).toBeTruthy()
    expect(shown()).not.toContain('18 September')
    await waitFor(() => expect(release).toBeDefined())
    readiness = { ...SELF_SERVE, candidateReleaseId: NEWER.id, baselineReleaseId: NEW.id }
    await act(async () => release!())
    expect(
      await screen.findByText(
        'The version from today, 11:00am is on your trying-out address. Your students have the version from today, 9:00am.',
      ),
    ).toBeTruthy()
    expect(screen.queryByText(LANDED)).toBeNull()
    expect(screen.getByRole('button', { name: PRESS })).toBeTruthy()
  })

  it('minors m138 (the review’s I1): a reading begun while the press works that answers after the landing is never drawn: the panel reads again', async () => {
    let readiness = SELF_SERVE
    let finish: ((instance: Schemas['Instance']) => void) | undefined
    const s = stage(() => readiness, {
      getRelease: (id) =>
        Promise.resolve(id === NEWER.id ? NEWER : id === NEW.id ? NEW : OLD),
      deploy: () =>
        new Promise<Schemas['Instance']>((resolve) => {
          finish = resolve
        }),
    })
    // The live address as one reading read it before the deploy answered, held until after it.
    const listed = s.platform.listEnvironments
    let held: (() => void) | undefined
    let holding = false
    s.platform.listEnvironments = (projectId) =>
      holding
        ? new Promise((resolve) => {
            holding = false
            held = () => resolve([PRODUCTION])
          })
        : listed(projectId)
    draw(s)
    const pressed = await screen.findByRole('button', { name: PRESS })
    await act(async () => {
      fireEvent.click(pressed)
    })
    await waitFor(() => expect(finish).toBeDefined())
    readiness = { ...SELF_SERVE, candidateReleaseId: NEWER.id }
    holding = true
    try {
      await showAgain()
      await waitFor(() => expect(held).toBeDefined())
    } finally {
      Reflect.deleteProperty(document, 'visibilityState')
    }
    await act(async () =>
      finish!({
        ...fixtures.INSTANCE,
        id: '99999999-9999-4999-8999-999999999992',
        releaseId: NEW.id,
        state: 'healthy',
      } as Schemas['Instance']),
    )
    // That reading answers now, its students on OLD: never said. (The panel's own reading after
    // the landing may already have given way: m101's, with true facts.)
    await act(async () => held!())
    expect(shown()).not.toContain('18 September')
    // The reading after the landing names NEWER, and the students on NEW.
    expect(
      await screen.findByText(
        'The version from today, 11:00am is on your trying-out address. Your students have the version from today, 9:00am.',
      ),
    ).toBeTruthy()
    expect(shown()).not.toContain('18 September')
  })
})

describe('the review of m136 (M1): the facts are said only when a landed moment gives way', () => {
  /** The version put on trying-out under the button, from today at 11:00am. */
  const NEWER: Schemas['Release'] = {
    ...fixtures.RELEASE,
    id: '88888888-8888-4888-8888-888888888883',
    createdAt: '2026-10-03T18:00:00.000Z',
  }
  const region = () => document.querySelector('.overview__new-version-facts')!

  it('not yet pressed: the facts on the page, and nothing in the region', async () => {
    draw(stage(SELF_SERVE))
    expect(await screen.findByText(FACTS)).toBeTruthy()
    expect(region().getAttribute('role')).toBe('status')
    expect(region().textContent).toBe('')
  })

  it('trying-out changed under the button: the press says so, and the old facts are never said again with it', async () => {
    const answers = [SELF_SERVE, { ...SELF_SERVE, candidateReleaseId: NEWER.id }]
    const s = stage(() => (answers.length > 1 ? answers.shift()! : answers[0]!), {
      getRelease: (id) =>
        Promise.resolve(id === NEWER.id ? NEWER : id === NEW.id ? NEW : OLD),
    })
    draw(s)
    const pressed = await screen.findByRole('button', { name: PRESS })
    await act(async () => {
      fireEvent.click(pressed)
    })
    expect(await screen.findByText(words.overview.newVersion.changed)).toBeTruthy()
    await screen.findByText(
      'The version from today, 11:00am is on your trying-out address. Your students have the version from 18 September, 3:12pm.',
    )
    expect(region().textContent).toBe('')
  })
})

const visibility = (state: 'visible' | 'hidden') =>
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  })
/** The page hidden, or shown again (m136: the panel's quiet reading). */
const showAgain = async (state: 'visible' | 'hidden' = 'visible') => {
  visibility(state)
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

describe('minors m136: shown again, the panel reads again', () => {
  /** The version a colleague put on trying-out while they were away, from today at 11:00am. */
  const NEWER: Schemas['Release'] = {
    ...fixtures.RELEASE,
    id: '88888888-8888-4888-8888-888888888883',
    createdAt: '2026-10-03T18:00:00.000Z',
  }
  afterEach(() => Reflect.deleteProperty(document, 'visibilityState'))

  it('a version put on trying-out while they were away: its facts once the page is shown again, never while hidden', async () => {
    let readiness = SELF_SERVE
    const s = stage(() => readiness, {
      getRelease: (id) =>
        Promise.resolve(id === NEWER.id ? NEWER : id === NEW.id ? NEW : OLD),
    })
    draw(s)
    expect(await screen.findByText(FACTS)).toBeTruthy()
    readiness = { ...SELF_SERVE, candidateReleaseId: NEWER.id }
    await showAgain('hidden')
    expect(s.calls).toHaveLength(1)
    await showAgain()
    expect(
      await screen.findByText(
        'The version from today, 11:00am is on your trying-out address. Your students have the version from 18 September, 3:12pm.',
      ),
    ).toBeTruthy()
    expect(s.calls).toHaveLength(2)
  })

  it('shown again and the read refused: the panel stands as it was, its press with it', async () => {
    let failing = false
    const s = stage(() => {
      if (failing) throw refused(500, 'INTERNAL')
      return SELF_SERVE
    })
    draw(s)
    expect(await screen.findByText(FACTS)).toBeTruthy()
    failing = true
    await showAgain()
    await waitFor(() => expect(s.calls).toHaveLength(2))
    await act(async () => undefined)
    expect(screen.getByText(FACTS)).toBeTruthy()
    expect(screen.getByRole('button', { name: PRESS })).toBeTruthy()
  })

  it('a panel no longer drawn reads nothing when the page is shown again', async () => {
    const s = stage(SELF_SERVE)
    const view = draw(s)
    expect(await screen.findByText(FACTS)).toBeTruthy()
    view.unmount()
    await showAgain()
    expect(s.calls).toHaveLength(1)
  })
})

describe('minors m137: shown again, the panel reads the live address itself', () => {
  /** The version put on trying-out while they were away, from today at 11:00am. */
  const NEWER: Schemas['Release'] = {
    ...fixtures.RELEASE,
    id: '88888888-8888-4888-8888-888888888883',
    createdAt: '2026-10-03T18:00:00.000Z',
  }
  const getRelease = (id: string) =>
    Promise.resolve(id === NEWER.id ? NEWER : id === NEW.id ? NEW : OLD)
  afterEach(() => Reflect.deleteProperty(document, 'visibilityState'))

  it('a colleague let the students have it while they were away: shown again, nothing waits, and no press sends it again', async () => {
    let readiness = SELF_SERVE
    const s = stage(() => readiness)
    const view = draw(s)
    expect(await screen.findByText(FACTS)).toBeTruthy()
    // The Overview is not read again: its live address still serves OLD.
    s.serve(NEW.id)
    readiness = { ...SELF_SERVE, baselineReleaseId: NEW.id }
    await showAgain()
    await waitFor(() => expect(view.container.textContent).toBe(''))
    expect(screen.queryByRole('button', { name: PRESS })).toBeNull()
  })

  it('and put a later one on trying-out: the students’ version is the one they have now', async () => {
    let readiness = SELF_SERVE
    const s = stage(() => readiness, { getRelease })
    draw(s)
    expect(await screen.findByText(FACTS)).toBeTruthy()
    s.serve(NEW.id)
    readiness = { ...SELF_SERVE, candidateReleaseId: NEWER.id, baselineReleaseId: NEW.id }
    await showAgain()
    expect(
      await screen.findByText(
        'The version from today, 11:00am is on your trying-out address. Your students have the version from today, 9:00am.',
      ),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: PRESS })).toBeTruthy()
  })

  it('shown again and the live address not read this time: what the panel last read stands, never the Overview’s older one', async () => {
    let readiness = SELF_SERVE
    let failing = false
    const s = stage(() => readiness, { getRelease })
    const listed = s.platform.listEnvironments
    s.platform.listEnvironments = (projectId) =>
      failing ? Promise.reject(refused(500, 'INTERNAL')) : listed(projectId)
    draw(s)
    expect(await screen.findByText(FACTS)).toBeTruthy()
    s.serve(NEW.id)
    readiness = { ...SELF_SERVE, candidateReleaseId: NEWER.id, baselineReleaseId: NEW.id }
    await showAgain()
    const later =
      'The version from today, 11:00am is on your trying-out address. Your students have the version from today, 9:00am.'
    expect(await screen.findByText(later)).toBeTruthy()
    failing = true
    const reads = s.calls.length
    await showAgain()
    await waitFor(() => expect(s.calls.length).toBeGreaterThan(reads))
    await act(async () => undefined)
    expect(screen.getByText(later)).toBeTruthy()
  })

  it('the live address not read at first: the Overview’s, as before', async () => {
    const s = stage(SELF_SERVE, {
      listEnvironments: () => Promise.reject(refused(500, 'INTERNAL')),
    })
    draw(s)
    expect(await screen.findByText(FACTS)).toBeTruthy()
    expect(screen.getByRole('button', { name: PRESS })).toBeTruthy()
  })

  it('the review’s Minor 5: a live address the panel reads newer than the Overview’s is told to it, so the page’s own rows read it again', async () => {
    let readiness = SELF_SERVE
    const s = stage(() => readiness)
    const view = draw(s)
    expect(await screen.findByText(FACTS)).toBeTruthy()
    expect(view.changed()).toBe(0)
    s.serve(NEW.id)
    readiness = { ...SELF_SERVE, baselineReleaseId: NEW.id }
    await showAgain()
    await waitFor(() => expect(view.changed()).toBe(1))
  })

  it('told once: a reading that cannot read the address this time tells nothing again (its last word is no new reading)', async () => {
    let readiness = SELF_SERVE
    let failing = false
    const s = stage(() => readiness, { getRelease })
    const listed = s.platform.listEnvironments
    s.platform.listEnvironments = (projectId) =>
      failing ? Promise.reject(refused(500, 'INTERNAL')) : listed(projectId)
    const view = draw(s)
    expect(await screen.findByText(FACTS)).toBeTruthy()
    s.serve(NEW.id)
    readiness = { ...SELF_SERVE, candidateReleaseId: NEWER.id, baselineReleaseId: NEW.id }
    await showAgain()
    await waitFor(() => expect(view.changed()).toBe(1))
    failing = true
    const reads = s.calls.length
    await showAgain()
    await waitFor(() => expect(s.calls.length).toBeGreaterThan(reads))
    await act(async () => undefined)
    expect(view.changed()).toBe(1)
  })
})

describe('minors m139: a quiet reading that fails in part keeps what it knew', () => {
  /** The version put on trying-out while they were away, from today at 11:00am. */
  const NEWER: Schemas['Release'] = {
    ...fixtures.RELEASE,
    id: '88888888-8888-4888-8888-888888888883',
    createdAt: '2026-10-03T18:00:00.000Z',
  }
  /** The sign-off unmet, so the panel reads the candidate's decision. */
  const UNMET: Schemas['LaunchReadiness'] = {
    ...SELF_SERVE,
    ready: false,
    reescalated: false,
    items: item(SELF_SERVE, 'admin-approval', { state: 'unmet', since: null }),
  }
  const REJECTED = {
    id: 'a-1',
    releaseId: NEW.id,
    projectId: PROJECT.id,
    decision: 'rejected',
    decidedBy: 'u-admin',
    decidedByName: 'Pat Admin',
    decidedAt: '2026-10-03T17:00:00.000Z',
    imageDigest: 'x',
    reason: 'It reaches a host we have not reviewed.',
    diff: null,
    previewId: null,
  } as never as Schemas['Approval']
  const NOT_SIGNED =
    'Not signed off: ‘It reaches a host we have not reviewed.’ A new version is needed, and it’s looked at afresh.'
  const getRelease = (id: string) =>
    Promise.resolve(id === NEWER.id ? NEWER : id === NEW.id ? NEW : OLD)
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
  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(document, 'visibilityState')
  })
  /** Shown again, and its reading answered. */
  const readAgain = async (s: ReturnType<typeof stage>) => {
    const reads = s.calls.length
    await showAgain()
    await waitFor(() => expect(s.calls.length).toBeGreaterThan(reads))
    await act(async () => undefined)
  }

  it('the versions’ dates not read this time: the facts stay dated', async () => {
    let failing = false
    const s = stage(SELF_SERVE, {
      getRelease: (id) =>
        failing
          ? Promise.reject(refused(500, 'INTERNAL'))
          : Promise.resolve(id === NEW.id ? NEW : OLD),
    })
    draw(s)
    expect(await screen.findByText(FACTS)).toBeTruthy()
    failing = true
    await readAgain(s)
    expect(screen.getByText(FACTS)).toBeTruthy()
  })

  it('only a date read before is kept: a version new to the panel goes undated (m103’s words)', async () => {
    let readiness = SELF_SERVE
    let failing = false
    const s = stage(() => readiness, {
      getRelease: (id) =>
        failing
          ? Promise.reject(refused(500, 'INTERNAL'))
          : Promise.resolve(id === NEW.id ? NEW : OLD),
    })
    draw(s)
    expect(await screen.findByText(FACTS)).toBeTruthy()
    readiness = { ...SELF_SERVE, candidateReleaseId: NEWER.id }
    failing = true
    await readAgain(s)
    expect(
      screen.getByText(
        'A different version is on your trying-out address. Your students have the version from 18 September, 3:12pm.',
      ),
    ).toBeTruthy()
  })

  it('the sign-off not read this time: its row as it was, and nothing reported', async () => {
    let failing = false
    const s = stage(UNMET, {
      getApproval: () =>
        failing ? Promise.reject(refused(500, 'INTERNAL')) : Promise.resolve(REJECTED),
    })
    draw(s)
    expect(await screen.findByText(NOT_SIGNED)).toBeTruthy()
    failing = true
    await readAgain(s)
    expect(screen.getByText(NOT_SIGNED)).toBeTruthy()
    expect(screen.queryByText(words.goingLive.rows.approval.cantTell)).toBeNull()
    expect(reports).toEqual([])
  })

  it('a later version on trying-out whose sign-off is not read: we can’t tell, never the earlier one’s decision', async () => {
    let readiness = UNMET
    let failing = false
    const s = stage(() => readiness, {
      getRelease,
      getApproval: () =>
        failing ? Promise.reject(refused(500, 'INTERNAL')) : Promise.resolve(REJECTED),
    })
    draw(s)
    expect(await screen.findByText(NOT_SIGNED)).toBeTruthy()
    readiness = { ...UNMET, candidateReleaseId: NEWER.id }
    failing = true
    await readAgain(s)
    expect(screen.getByText(words.goingLive.rows.approval.cantTell)).toBeTruthy()
    expect(screen.queryByText(NOT_SIGNED)).toBeNull()
  })

  it('a reading they asked for (after their ask): a sign-off not read is said, with its reference, never the one before', async () => {
    let readiness = UNMET
    let failing = false
    const s = stage(() => readiness, {
      getApproval: () =>
        Promise.reject(failing ? refused(500, 'INTERNAL') : refused(404, 'NOT_FOUND')),
      requestApproval: () => Promise.resolve({} as never),
    })
    draw(s)
    const ask = await screen.findByRole('button', {
      name: words.goingLive.rows.approval.ask,
    })
    await act(async () => {
      fireEvent.click(ask)
    })
    readiness = {
      ...UNMET,
      items: item(UNMET, 'admin-approval', {
        state: 'unmet',
        since: '2026-10-03T18:30:00.000Z',
      }),
    }
    failing = true
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: words.goingLive.rows.approval.askThem }),
      )
    })
    expect(await screen.findByText(words.goingLive.rows.approval.cantTell)).toBeTruthy()
    await waitFor(() =>
      expect(reports).toEqual([
        expect.objectContaining({ code: 'INTERNAL', operation: 'getApproval' }),
      ]),
    )
  })
})
