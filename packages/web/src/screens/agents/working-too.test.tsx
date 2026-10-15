// @vitest-environment jsdom
import { ManifestApiError, type Schemas } from '@manifest/contract'
import type { TheirAgent } from '@manifest-app/server/progress'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OurRefusal, type Ours } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { machineryIn } from '../machinery.js'
import { AT_WORK_READ_MS } from './at-work.js'
import { AtWork } from './working-too.js'

/**
 * F7 TASK 3 (design §5e): *"… IS WORKING ON IT TOO"*, beside our line and never holding it. Read from
 * our server and the person's own session, and again every minute while it is drawn; nothing drawn
 * when none is at work, or when its reads are refused.
 */
const ME = { id: '11111111-1111-4111-8111-111111111111' }
const SAM = 'c0000000-0000-4000-8000-000000000001'
const PROJECT = { id: '22222222-2222-4222-8222-222222222222', slug: 'reading-responses' }
const NOW = new Date('2026-10-03T21:30:00.000Z')
const T1 = '20000000-0000-4000-8000-000000000001'
const T2 = '20000000-0000-4000-8000-000000000002'
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString()

const token = (id: string, over: Partial<Schemas['Token']> = {}): Schemas['Token'] => ({
  id,
  projectId: PROJECT.id,
  name: 'Claude Code',
  mintedBy: SAM,
  capabilities: ['project:read', 'source:write'],
  rateLimit: 600,
  expiresAt: '2026-11-01T19:00:00Z',
  expired: false,
  revokedAt: null,
  lastUsedAt: ago(60_000),
  createdAt: '2026-10-01T00:00:00Z',
  ...over,
})
const agent = (tokenId: string, over: Partial<TheirAgent> = {}): TheirAgent => ({
  tokenId,
  name: 'Claude Code',
  maker: 'Sam Helper',
  lastAt: ago(60_000),
  building: false,
  asking: false,
  acts: [{ kind: 'changed', at: ago(60_000) }],
  ...over,
})

type Read<T> = T | Error | (() => Promise<T>)
const answer = <T,>(read: Read<T>): Promise<T> =>
  typeof read === 'function'
    ? (read as () => Promise<T>)()
    : read instanceof Error
      ? Promise.reject(read)
      : Promise.resolve(read)

function stage(
  options: {
    agents?: Read<TheirAgent[]>[]
    tokens?: Read<Schemas['Token'][]>[]
    builds?: Record<
      string,
      Schemas['Build']['status'] | Error | (() => Promise<Schemas['Build']>)
    >
  } = {},
) {
  const calls: [string, ...unknown[]][] = []
  const turns: Record<string, number> = {}
  const turn = <T,>(name: string, list: Read<T>[]): Read<T> => {
    const n = turns[name] ?? 0
    turns[name] = n + 1
    return list[Math.min(n, list.length - 1)]!
  }
  const platform = {
    listTokens: (projectId: string) => {
      calls.push(['listTokens', projectId])
      return answer(turn('listTokens', options.tokens ?? [[token(T1)]]))
    },
    getBuild: (buildId: string) => {
      calls.push(['getBuild', buildId])
      const said = options.builds?.[buildId]
      if (typeof said === 'function') return said()
      if (said === undefined || said instanceof Error)
        return Promise.reject(
          said ??
            new ManifestApiError(
              404,
              { error: { code: 'NOT_FOUND', message: 'x' } } as never,
              'test',
            ),
        )
      return Promise.resolve({ id: buildId, status: said } as Schemas['Build'])
    },
  } as unknown as Platform
  const ours = {
    theirAgents: (projectId: string) => {
      calls.push(['theirAgents', projectId])
      return answer(turn('theirAgents', options.agents ?? [[agent(T1)]]))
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

function open(s: ReturnType<typeof stage>, starting = false) {
  return render(
    <AtWork
      platform={s.platform}
      ours={s.ours}
      project={PROJECT}
      me={ME}
      starting={starting}
      expire={s.expire}
      now={() => NOW}
    />,
  )
}
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('AtWork (design §5e)', () => {
  it('one at work: whose agent, that it is working on it too, a way to see what it has done, the working dot; no duration', async () => {
    const s = stage()
    const { container } = open(s)
    const line = await screen.findByText(
      "Sam Helper's agent 'Claude Code' is working on it too.",
    )
    const said = line.closest('p')!
    const see = screen.getByRole('link', { name: "See what it's done" })
    expect(see.getAttribute('href')).toBe(`/apps/${PROJECT.slug}/agents/${T1}`)
    expect(said.querySelector('.mf-chip__dot')).not.toBeNull()
    expect(container.textContent).not.toMatch(/minute|hour|second|ago|since/i)
    expect(machineryIn(container.textContent ?? '')).toEqual([])
    expect(s.called('theirAgents')).toEqual([[PROJECT.id]])
    expect(s.called('listTokens')).toEqual([[PROJECT.id]])
  })

  it('the reader’s own: "Your agent …"', async () => {
    open(stage({ tokens: [[token(T1, { mintedBy: ME.id })]] }))
    expect(
      await screen.findByText("Your agent 'Claude Code' is working on it too."),
    ).toBeTruthy()
  })

  it('two at work: two lines', async () => {
    open(
      stage({
        agents: [[agent(T1), agent(T2, { name: 'Codex' })]],
        tokens: [[token(T1), token(T2, { name: 'Codex', lastUsedAt: ago(30_000) })]],
      }),
    )
    await screen.findByText("Sam Helper's agent 'Codex' is working on it too.")
    expect(screen.getAllByText(/is working on it too\.$/)).toHaveLength(2)
  })

  it('none at work: nothing drawn', async () => {
    const s = stage({ tokens: [[token(T1, { lastUsedAt: ago(3_600_000) })]] })
    const { container } = open(s)
    await waitFor(() => expect(s.called('listTokens')).toHaveLength(1))
    await settle()
    expect(container.innerHTML).toBe('')
  })

  it('a build of its still running, read with getBuild, is at work; one getBuild says ended is not (BF-M1)', async () => {
    const building = agent(T1, {
      building: true,
      acts: [{ kind: 'building', at: ago(3_600_000), buildId: 'b1' }],
    })
    const quiet = [[token(T1, { lastUsedAt: ago(3_600_000) })]]
    const s = stage({ agents: [[building]], tokens: quiet, builds: { b1: 'running' } })
    open(s)
    expect(await screen.findByText(/is working on it too\./)).toBeTruthy()
    expect(s.called('getBuild')).toEqual([['b1']])
    cleanup()
    const ended = stage({
      agents: [[building]],
      tokens: quiet,
      builds: { b1: 'succeeded' },
    })
    const { container } = open(ended)
    await waitFor(() => expect(ended.called('getBuild')).toHaveLength(1))
    await settle()
    expect(container.innerHTML).toBe('')
  })

  it('m215: a build read still under way holds back nothing: one at work by its key is said at once, and the build folded in when it answers', async () => {
    let answer: (build: Schemas['Build']) => void = () => undefined
    const later = () =>
      new Promise<Schemas['Build']>((resolve) => {
        answer = resolve
      })
    const used = agent(T1, {
      building: true,
      acts: [{ kind: 'building', at: ago(3_600_000), buildId: 'b1' }],
    })
    const quiet = agent(T2, {
      name: 'Codex',
      building: true,
      acts: [{ kind: 'building', at: ago(3_600_000), buildId: 'b2' }],
    })
    const s = stage({
      agents: [[used, quiet]],
      tokens: [[token(T1), token(T2, { name: 'Codex', lastUsedAt: ago(3_600_000) })]],
      builds: { b1: () => new Promise<never>(() => undefined), b2: later },
    })
    open(s)
    expect(
      await screen.findByText("Sam Helper's agent 'Claude Code' is working on it too."),
    ).toBeTruthy()
    expect(screen.queryByText(/'Codex' is working on it too\./)).toBeNull()
    await act(async () => answer({ id: 'b2', status: 'running' } as Schemas['Build']))
    expect(
      await screen.findByText("Sam Helper's agent 'Codex' is working on it too."),
    ).toBeTruthy()
  })

  // A guard, green on the old code too (its one read waited for every build): red under its control
  // (the read before's state dropped at each read), so the line never flickers off as it reads.
  it('m215: at the next read, a build said running stays so until its new read answers, then that answer counts', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    let answer: (build: Schemas['Build']) => void = () => undefined
    let reads = 0
    const building = agent(T1, {
      building: true,
      acts: [{ kind: 'building', at: ago(3_600_000), buildId: 'b1' }],
    })
    const s = stage({
      agents: [[building]],
      tokens: [[token(T1, { lastUsedAt: ago(3_600_000) })]],
      builds: {
        b1: () =>
          ++reads === 1
            ? Promise.resolve({ id: 'b1', status: 'running' } as Schemas['Build'])
            : new Promise<Schemas['Build']>((resolve) => {
                answer = resolve
              }),
      },
    })
    open(s)
    await screen.findByText(/is working on it too\./)
    await act(() => vi.advanceTimersByTimeAsync(AT_WORK_READ_MS))
    await waitFor(() => expect(s.called('getBuild')).toHaveLength(2))
    await settle()
    expect(screen.getByText(/is working on it too\./)).toBeTruthy()
    await act(async () => answer({ id: 'b1', status: 'succeeded' } as Schemas['Build']))
    await settle()
    expect(screen.queryByText(/is working on it too\./)).toBeNull()
  })

  it('starting a change of their own: the rule at the moment it bites', async () => {
    open(stage(), true)
    expect(
      await screen.findByText(
        'If you both change the same thing, we read its changes first and carry on.',
      ),
    ).toBeTruthy()
  })

  it('reads again every minute while drawn: the line goes once the agent has stopped', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const s = stage({
      tokens: [[token(T1)], [token(T1, { lastUsedAt: ago(10 * 60_000) })]],
    })
    open(s)
    await screen.findByText(/is working on it too\./)
    await act(() => vi.advanceTimersByTimeAsync(AT_WORK_READ_MS))
    await waitFor(() => expect(s.called('listTokens')).toHaveLength(2))
    await settle()
    expect(screen.queryByText(/is working on it too\./)).toBeNull()
    expect(s.called('theirAgents')).toHaveLength(2)
  })

  it('its reads refused: nothing drawn, never an error on a page with its own work to show', async () => {
    const refused = stage({ agents: [new OurRefusal('UNREACHABLE', null)] })
    const { container } = open(refused)
    await waitFor(() => expect(refused.called('theirAgents')).toHaveLength(1))
    await settle()
    expect(container.innerHTML).toBe('')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(refused.expire).not.toHaveBeenCalled()
  })

  it('a later read refused keeps what was read (quietly)', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const s = stage({
      tokens: [
        [token(T1)],
        new ManifestApiError(
          503,
          { error: { code: 'UNAVAILABLE', message: 'x' } } as never,
          'test',
        ),
      ],
    })
    open(s)
    await screen.findByText(/is working on it too\./)
    await act(() => vi.advanceTimersByTimeAsync(AT_WORK_READ_MS))
    await waitFor(() => expect(s.called('listTokens')).toHaveLength(2))
    await settle()
    expect(screen.getByText(/is working on it too\./)).toBeTruthy()
  })

  it('the review’s I2: a later read refused forgets which builds were running: never working on a guess', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const building = agent(T1, {
      building: true,
      acts: [{ kind: 'building', at: ago(3_600_000), buildId: 'b1' }],
    })
    const s = stage({
      agents: [[building]],
      tokens: [
        [token(T1, { lastUsedAt: ago(3_600_000) })],
        new ManifestApiError(
          503,
          { error: { code: 'UNAVAILABLE', message: 'x' } } as never,
          'test',
        ),
      ],
      builds: { b1: 'running' },
    })
    open(s)
    await screen.findByText(/is working on it too\./)
    await act(() => vi.advanceTimersByTimeAsync(AT_WORK_READ_MS))
    await waitFor(() => expect(s.called('listTokens')).toHaveLength(2))
    await settle()
    expect(screen.queryByText(/is working on it too\./)).toBeNull()
  })

  it('signed out is the shell’s', async () => {
    const s = stage({
      tokens: [
        new ManifestApiError(
          401,
          { error: { code: 'UNAUTHENTICATED', message: 'x' } } as never,
          'test',
        ),
      ],
    })
    open(s)
    await waitFor(() => expect(s.expire).toHaveBeenCalled())
  })

  it('unmounted: no read after', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const s = stage()
    const { unmount } = open(s)
    await screen.findByText(/is working on it too\./)
    unmount()
    await act(() => vi.advanceTimersByTimeAsync(3 * AT_WORK_READ_MS))
    expect(s.called('theirAgents')).toHaveLength(1)
    expect(s.called('listTokens')).toHaveLength(1)
  })
})
