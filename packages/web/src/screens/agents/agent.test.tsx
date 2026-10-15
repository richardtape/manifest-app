// @vitest-environment jsdom
import { ManifestApiError, type Schemas } from '@manifest/contract'
import { fixtures } from '@manifest/mock'
import type { AgentAct, TheirAgent } from '@manifest-app/server/progress'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { KeptTokens } from '@manifest-app/server/progress'
import { OurRefusal, type Ours } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { words } from '../../words.js'
import { machineryIn } from '../machinery.js'
import { AgentPage } from './agent.js'

/**
 * F7 TASK 2 (design §5d, D7.6): AN AGENT'S PAGE, `/apps/:slug/agents/:tokenId`, against recording
 * fakes: what an agent of theirs has done, everything we've seen, newest first under the person's
 * days, in our words and never its own; read-only for every member; revoking stays on *Agents*.
 */
const SLUG = 'reading-responses'
const PROJECT: Schemas['Project'] = {
  ...fixtures.PROJECT,
  name: 'Reading responses',
  slug: SLUG,
}
const ME: Schemas['Me'] = { ...fixtures.ME, displayName: 'Alex Owner' }
const SAM = 'c0000000-0000-4000-8000-000000000001'
const TZ = 'America/Vancouver'
/** 2:30pm in Vancouver, Saturday 3 October. */
const NOW = new Date('2026-10-03T21:30:00Z')
const T = '20000000-0000-4000-8000-000000000001'
const R1 = '60000000-0000-4000-8000-000000000001'
const R2 = '60000000-0000-4000-8000-000000000002'
/** A commit's own message, as an agent writes it: never on the page (Q3, C3). */
const MESSAGE = 'bump express in package.json'

const token = (id: string, over: Partial<Schemas['Token']> = {}): Schemas['Token'] => ({
  id,
  projectId: PROJECT.id,
  name: 'Claude Code',
  mintedBy: SAM,
  capabilities: ['project:read', 'source:write'],
  rateLimit: 600,
  expiresAt: '2026-11-13T19:00:00Z',
  expired: false,
  revokedAt: null,
  lastUsedAt: '2026-10-03T21:14:00Z',
  createdAt: '2026-09-29T00:00:00Z',
  ...over,
})
const ACTS: AgentAct[] = [
  // 2:14pm today.
  {
    kind: 'deployed',
    at: '2026-10-03T21:14:00.000Z',
    releaseId: R1,
    place: 'trying-out',
  },
  // A field our server never sends, as if it had: the page draws the act's own words alone.
  { kind: 'changed', at: '2026-10-03T21:02:00.000Z', message: MESSAGE } as AgentAct,
  // 10:00am yesterday.
  { kind: 'built', at: '2026-10-02T17:00:00.000Z', buildId: 'b1' },
  {
    kind: 'deploy-failed',
    at: '2026-10-02T16:30:00.000Z',
    releaseId: R1,
    place: 'draft',
  },
  // 9:05am, Wednesday 30 September.
  { kind: 'deployed', at: '2026-09-30T16:05:00.000Z', releaseId: R2, place: 'draft' },
]
const AGENT: TheirAgent = {
  tokenId: T,
  name: 'Claude Code',
  maker: 'Sam Helper',
  lastAt: ACTS[0]!.at,
  building: false,
  asking: false,
  acts: ACTS,
}

const refused = (status: number, code: string) =>
  new ManifestApiError(status, { error: { code, message: 'x' } } as never, 'test')
const never = () => new Promise<never>(() => undefined)

const member = (userId: string, displayName: string): Schemas['Member'] => ({
  userId,
  puid: `puid-${userId.slice(-4)}`,
  cwlLogin: null,
  displayName,
  email: 'someone@ubc.ca',
  role: 'collaborator',
})
const NO_MINTED: KeptTokens = { ours: [], agents: [] }

function stage(
  options: {
    agents?: TheirAgent[] | (() => Promise<TheirAgent[]>)
    tokens?: Schemas['Token'][] | (() => Promise<Schemas['Token'][]>)
    releases?: Record<string, string | { status: number; code: string }>
    minted?: KeptTokens | (() => Promise<KeptTokens>)
    members?: Schemas['Member'][] | (() => Promise<Schemas['Member'][]>)
  } = {},
) {
  const calls: [string, ...unknown[]][] = []
  const platform = {
    listTokens: (projectId: string) => {
      calls.push(['listTokens', projectId])
      const tokens = options.tokens ?? [token(T)]
      return typeof tokens === 'function' ? tokens() : Promise.resolve(tokens)
    },
    getRelease: (releaseId: string) => {
      calls.push(['getRelease', releaseId])
      const said = options.releases?.[releaseId]
      if (said === undefined || typeof said === 'object')
        return Promise.reject(refused(said?.status ?? 404, said?.code ?? 'NOT_FOUND'))
      return Promise.resolve({ ...fixtures.RELEASE, id: releaseId, createdAt: said })
    },
    listMembers: (projectId: string) => {
      calls.push(['listMembers', projectId])
      const members = options.members ?? []
      return typeof members === 'function' ? members() : Promise.resolve(members)
    },
  } as unknown as Platform
  const ours = {
    theirAgents: (projectId: string) => {
      calls.push(['theirAgents', projectId])
      const agents = options.agents ?? [AGENT]
      return typeof agents === 'function' ? agents() : Promise.resolve(agents)
    },
    minted: (projectId: string) => {
      calls.push(['minted', projectId])
      const minted = options.minted ?? NO_MINTED
      return typeof minted === 'function' ? minted() : Promise.resolve(minted)
    },
  } as unknown as Ours
  const expire = vi.fn()
  return {
    platform,
    ours,
    expire,
    called: (name: string) => calls.filter((c) => c[0] === name).map((c) => c.slice(1)),
  }
}

function open(s: ReturnType<typeof stage>, tokenId = T) {
  return render(
    <AgentPage
      platform={s.platform}
      ours={s.ours}
      project={PROJECT}
      me={ME}
      tokenId={tokenId}
      expire={s.expire}
      now={() => NOW}
      timeZone={TZ}
    />,
  )
}
const text = () => document.body.textContent ?? ''

afterEach(() => cleanup())

describe('an agent’s page (design §5d)', () => {
  it('says whose agent it is, that it works directly, and everything we’ve seen it do, newest first under the person’s days', async () => {
    const s = stage({ releases: { [R1]: '2026-10-03T21:10:00.000Z' } })
    open(s)
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: "What Sam Helper's agent 'Claude Code' has done",
      }),
    ).toBeTruthy()
    expect(
      screen.getByText(
        "It works on Reading responses directly, not through us. This is everything we've seen it do.",
      ),
    ).toBeTruthy()
    await waitFor(() =>
      expect(
        screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
      ).toEqual(['Today', 'Yesterday', 'Wednesday 30 September']),
    )
    const items = (day: string) =>
      within(screen.getByRole('heading', { level: 2, name: day }).closest('section')!)
        .getAllByRole('listitem')
        .map((li) => li.textContent)
    await waitFor(() =>
      expect(items('Today')).toEqual([
        '2:14pm · Put the version from 3 October, 2:10pm on your trying-out address.',
        '2:02pm · Changed its code.',
      ]),
    )
    expect(items('Yesterday')).toEqual([
      '10:00am · Built it.',
      '9:30am · Tried to put the version from 3 October, 2:10pm on your draft address. It never answered.',
    ])
    // R2's read refused: "a version", never an id.
    expect(items('Wednesday 30 September')).toEqual([
      '9:05am · Put a version on your draft address.',
    ])
    expect(machineryIn(text())).toEqual([])
    expect(text()).not.toContain(MESSAGE)
    expect(text()).not.toContain(R2)
  })

  it('reads each release a deploy names once, in the person’s session, with the list of agents', async () => {
    const s = stage({ releases: { [R1]: '2026-10-03T21:10:00.000Z' } })
    open(s)
    await screen.findByText(/Put the version from 3 October/)
    expect(s.called('theirAgents')).toEqual([[PROJECT.id]])
    expect(s.called('listTokens')).toEqual([[PROJECT.id]])
    expect(s.called('getRelease').sort()).toEqual([[R1], [R2]])
  })

  it('the reader’s own: "What your agent … has done"', async () => {
    open(stage({ tokens: [token(T, { mintedBy: ME.id })] }))
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: "What your agent 'Claude Code' has done",
      }),
    ).toBeTruthy()
  })

  it('nothing to press: revoking stays on Agents, and the way back is a link there', async () => {
    open(stage())
    const back = await screen.findByRole('link', { name: 'Back to Agents' })
    expect(back.getAttribute('href')).toBe(`/apps/${SLUG}/agents`)
    await screen.findByText(/Changed its code/)
    expect(screen.queryAllByRole('button')).toEqual([])
  })

  it('a revoked one says when; an expired one when it stopped working', async () => {
    open(stage({ tokens: [token(T, { revokedAt: '2026-10-13T18:00:00Z' })] }))
    expect(await screen.findByText('It was revoked on 13 October.')).toBeTruthy()
    cleanup()
    open(
      stage({
        tokens: [token(T, { expired: true, expiresAt: '2026-10-02T19:00:00Z' })],
      }),
    )
    expect(await screen.findByText('It stopped working on 2 October.')).toBeTruthy()
    cleanup()
    // Past its own end, though the list read it before it said so.
    open(stage({ tokens: [token(T, { expiresAt: '2026-10-03T20:00:00Z' })] }))
    expect(await screen.findByText('It stopped working on 3 October.')).toBeTruthy()
    cleanup()
    open(stage())
    await screen.findByText(/Changed its code/)
    expect(text()).not.toMatch(/revoked on|stopped working on/)
  })

  it('one with access we have seen do nothing: "We haven\'t seen it do anything yet."', async () => {
    open(stage({ agents: [] }))
    expect(await screen.findByText("We haven't seen it do anything yet.")).toBeTruthy()
    // No event named its maker, nor the members: m129's words for one we cannot name.
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: "What an agent 'Claude Code' has done",
      }),
    ).toBeTruthy()
  })

  it('m219: one we have seen do nothing is named by its maker as the members name them, as Agents does', async () => {
    const s = stage({ agents: [], members: [member(SAM, 'Sam Helper')] })
    open(s)
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: "What Sam Helper's agent 'Claude Code' has done",
      }),
    ).toBeTruthy()
    expect(s.called('listMembers')).toEqual([[PROJECT.id]])
  })

  it('m219: the members read only when no event named its maker; a refused read keeps m129’s words', async () => {
    const s = stage({ releases: { [R1]: '2026-10-03T21:10:00.000Z' } })
    open(s)
    await screen.findByText(/Put the version from 3 October/)
    expect(s.called('listMembers')).toEqual([])
    cleanup()
    open(
      stage({ agents: [], members: () => Promise.reject(refused(503, 'UNAVAILABLE')) }),
    )
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: "What an agent 'Claude Code' has done",
      }),
    ).toBeTruthy()
  })

  it('m212: an id of one of our own agents, typed into the address, is a page we do not have', async () => {
    const OURS_ID = '20000000-0000-4000-8000-0000000000c1'
    open(
      stage({
        agents: [],
        tokens: [token(OURS_ID, { name: 'Manifest: Word count' })],
        minted: {
          ours: [
            {
              tokenId: OURS_ID,
              purpose: 'conversation',
              conversationId: 'c-1',
              title: 'Word count',
            },
          ],
          agents: [],
        },
      }),
      OURS_ID,
    )
    expect(await screen.findByText(words.notFound.body)).toBeTruthy()
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(text()).not.toMatch(/directly, not through us|anything yet/)
  })

  it('m212: an agent of their own made on our page is still theirs', async () => {
    open(stage({ agents: [], minted: { ours: [], agents: [{ tokenId: T }] } }))
    expect(await screen.findByText("We haven't seen it do anything yet.")).toBeTruthy()
  })

  it('m213: a CWL login or an email a question named sits in its sentence in mono, as the card has it', async () => {
    const asked = (
      namedBy: 'cwlLogin' | 'email',
      value: string,
      at: string,
    ): AgentAct => ({
      kind: 'asked',
      at,
      pendingActionId: `p-${namedBy}`,
      action: 'members:manage',
      object: {
        kind: 'member',
        person: { namedBy, value, member: null },
        role: 'collaborator',
      },
      expiresAt: '2026-10-04T21:00:00.000Z',
      answer: null,
    })
    open(
      stage({
        agents: [
          {
            ...AGENT,
            acts: [
              asked('cwlLogin', 'jdoe', '2026-10-03T21:20:00.000Z'),
              asked('email', 'jdoe@example.com', '2026-10-03T21:19:00.000Z'),
            ],
          },
        ],
      }),
    )
    const login = await screen.findByText('jdoe')
    expect(login.className).toBe('mono')
    expect(login.closest('li')!.textContent).toBe(
      '2:20pm · Asked to add someone with the CWL login jdoe to Reading responses as a helper.',
    )
    expect(screen.getByText('jdoe@example.com').className).toBe('mono')
  })

  it('an id in neither our answer nor the list is a page we do not have', async () => {
    open(stage({ agents: [], tokens: [] }))
    expect(await screen.findByText(words.notFound.body)).toBeTruthy()
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
  })

  it('someone our server does not keep on the app (404) finds nothing here', async () => {
    open(stage({ agents: () => Promise.reject(new OurRefusal('NOT_FOUND', 404)) }))
    expect(await screen.findByText(words.notFound.body)).toBeTruthy()
  })

  it('signed out, on any of its reads, is the shell’s', async () => {
    const out = stage({
      agents: () => Promise.reject(new OurRefusal('UNAUTHENTICATED', 401)),
    })
    open(out)
    await waitFor(() => expect(out.expire).toHaveBeenCalled())
    cleanup()
    const tokens = stage({
      tokens: () => Promise.reject(refused(401, 'UNAUTHENTICATED')),
    })
    open(tokens)
    await waitFor(() => expect(tokens.expire).toHaveBeenCalled())
    cleanup()
    const release = stage({
      releases: { [R1]: { status: 401, code: 'UNAUTHENTICATED' } },
    })
    open(release)
    await waitFor(() => expect(release.expire).toHaveBeenCalled())
  })

  it('a read that fails says so, with a way to try again; nothing is drawn as if it were known', async () => {
    open(stage({ agents: () => Promise.reject(new OurRefusal('UNREACHABLE', null)) }))
    expect(await screen.findByText(words.unreachable.body)).toBeTruthy()
    expect(screen.getByRole('button', { name: words.unreachable.button })).toBeTruthy()
    expect(screen.queryByText("We haven't seen it do anything yet.")).toBeNull()
  })

  it('a read still under way draws nothing yet', async () => {
    open(stage({ agents: never }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.queryByText(words.notFound.body)).toBeNull()
  })
})
