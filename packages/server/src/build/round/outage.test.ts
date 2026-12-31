import { describe, expect, it, vi } from 'vitest'
import { ModelError } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import type { Instance } from '../../platform/releases.js'
import { WAITS } from '../rounds.js'
import {
  ALICE,
  BASE,
  commit,
  done,
  EXPLAINED,
  harness,
  leadPrompts,
  read,
  startedRound,
  STRAIGHT,
  TOKEN,
  until,
  untilStatus,
  viewOf,
  type H,
  type Options,
} from '../testing/harness.js'
import { TREE_PLAN } from '../testing/changes.js'
import { pause, problems, shown } from '../testing/room-waits.js'

/**
 * THE PLATFORM GOES AWAY UNDER A ROUND AT WORK, AND COMES BACK (Rich, 2026-12-30): the work goes on by itself, with no
 * press, whatever it was at. In a room it is pi's (builders/pi/pi-outage.test.ts).
 */

const NEVER = 60_000
const waits = (over: Options['waits'] | object = {}) => ({
  ...{ pollMs: NEVER, buildMs: NEVER, draftMs: NEVER, soonMs: [5], againMs: [5] },
  incidentMs: 20,
  ...over,
})
const WAITS_FOR_IT = { kind: 'unreachable', what: 'platform', resumes: true }
/** What the harness calls the first commit that lands. */
const HEAD = 'c1'.padEnd(40, '0')
const TODAYS_CARD = { kind: 'unreachable', what: 'platform' }
const away = () => new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
/** Away the first `n` times that it is asked. */
const awayFor = (n: number) => {
  let asked = 0
  return () => {
    if (asked++ < n) throw away()
  }
}
const codes = (h: H) => problems(h).map(({ code }) => code)
const waiting = (h: H, id: string) =>
  until(
    () => viewOf(h, id)?.needs?.kind === 'unreachable' && !h.hub.busy(id),
    () => ({ view: viewOf(h, id), did: h.did }),
  )
const carryOn = (h: H, id: string) =>
  h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
const explained = (h: H) => h.model.calls.filter((c) => c.agent === 'explaining')

describe('the platform away under work', () => {
  const tree = (gone: () => void, from = 1) => ({
    tree: (n: number) => {
      if (n >= from) gone()
      return { commitSha: BASE }
    },
  })
  it.each<[string, (gone: () => void) => Partial<Options>]>([
    ['as the app is read', (gone) => tree(gone)],
    [
      'as a file is read',
      (gone) => ({ fileRead: (path) => void (path === 'server.js' && gone()) }),
    ],
    ['as the build is asked for', (gone) => ({ startBuild: async () => gone() })],
    ['as it is checked that it answers', (gone) => ({ listInstances: listed(gone) })],
  ])('%s: it goes on by itself, and no try is counted', async (_, options) => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      waits: waits(),
      ...options(awayFor(3)),
    })
    await untilStatus(h, id, 'done')
    expect(h.frames.some((f) => 'round' in f && f.round?.needs != null)).toBe(true)
    for (const f of h.frames)
      if (f.kind === 'state' && f.round?.needs != null)
        expect(f.round.needs).toEqual(WAITS_FOR_IT)
    expect(h.store.latestRun(id)!.tries).toEqual({ build: 0, draft: 0, conflict: 0 })
    // One session, and each move asked for once.
    expect(h.sessionStarts).toHaveLength(1)
    expect(leadPrompts(h)).toHaveLength(3)
    expect(h.commits).toHaveLength(1)
  })
  /** The sandbox serves what was deployed, once the platform answers. */
  const listed = (gone: () => void) => () => {
    gone()
    return [
      {
        ...{ id: 'instance-1', releaseId: 'release-1', state: 'healthy' as const },
        serving: true,
      },
    ]
  }

  it('as a session is started: the same', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      waits: waits(),
      startFails: (n) => (n < 3 ? away() : undefined),
    })
    await untilStatus(h, id, 'done')
    expect(shown(h)).toEqual(['working', 'unreachable', 'working', 'done'])
    expect(codes(h)).toEqual(['PLATFORM_UNAVAILABLE'])
  })

  it('as it saves: what the model answered is saved, and never asked for and paid for again', async () => {
    const gone = awayFor(3)
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      waits: waits(),
      commit: gone,
    })
    await untilStatus(h, id, 'done')
    expect([leadPrompts(h).length, h.attempts.length, h.commits.length]).toEqual([
      3, 4, 1,
    ])
    // One absence, and one problem, however many tries.
    expect(codes(h)).toEqual(['PLATFORM_UNAVAILABLE'])
  })

  it('as their words are added to the plan: the work is done, and is not asked for again', async () => {
    let round: { h: H; id: string } | null = null
    const { h, id, conversation } = await startedRound({
      script: {
        lead: [
          commit(),
          async () => {
            round!.h.rounds.message(conversation, 'And a list of late posts, please.')
            return read('server.js')
          },
          done(),
        ],
      },
      files: { 'docs/plan.md': TREE_PLAN },
      // The app's head is our own newest commit.
      tree: () => ({
        commitSha: round === null || round.h.commits.length === 0 ? BASE : HEAD,
      }),
      autoBuild: true,
      waits: waits(),
      commit: (n) => {
        if (n > 1 && n < 5) throw away()
      },
    })
    round = { h, id }
    await untilStatus(h, id, 'done')
    expect(leadPrompts(h)).toHaveLength(3)
    expect(h.commits.map((c) => c.changes[0]!.path)).toEqual([
      'public/weeks.html',
      'docs/plan.md',
    ])
  })

  it('says the platform’s own words, keeps the app, and says that we work only once the platform is back', async () => {
    let gone = true
    const { h, id, conversation } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      waits: waits(),
      tree: () => {
        if (gone) throw away()
        return { commitSha: BASE }
      },
    })
    await waiting(h, id)
    await until(
      () => h.trees() > 4,
      () => h.did,
    )
    expect(viewOf(h, id)).toMatchObject({ status: 'needs-you', needs: WAITS_FOR_IT })
    expect(viewOf(h, id)?.steps.map((s) => s.state)).not.toContain('halted')
    expect(shown(h)).toEqual(['working', 'unreachable'])
    expect(conversation.id).toBe(id)
    gone = false
    await untilStatus(h, id, 'done')
    expect(shown(h)).toEqual(['working', 'unreachable', 'working', 'done'])
  })
})

describe('when we try again', () => {
  it('after 5, 10 and 20 seconds, and then as for our models, for the same day', () => {
    expect(WAITS).toMatchObject({
      soonMs: [5_000, 10_000, 20_000],
      againMs: [60_000, 120_000, 300_000, 600_000],
      awayMs: 24 * 60 * 60_000,
    })
  })

  it('the soon ones first, and then the slower', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      waits: waits({ soonMs: [5, 5], againMs: [NEVER] }),
      tree: () => {
        throw away()
      },
    })
    await until(
      () => h.trees() === 3 && !h.hub.busy(id),
      () => h.did,
    )
    await pause(60)
    expect(h.trees()).toBe(3)
  })

  it('a second absence begins with the soon ones again, once a step was done between them', async () => {
    const [reading, building] = [awayFor(1), awayFor(1)]
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      waits: waits({ soonMs: [5], againMs: [NEVER] }),
      // The lead's own reading of it is the first; the check that it holds together, with no model, is the next.
      fileRead: (path, n) => void (path === 'server.js' && n > 1 && reading()),
      startBuild: async () => building(),
    })
    await untilStatus(h, id, 'done')
    expect(codes(h)).toHaveLength(2)
  })

  it('for a day: then today’s card with its button, and no more tries; the button begins another day', async () => {
    let at = Date.parse('2026-12-30T10:00:00.000Z')
    const { h, id } = await startedRound({
      script: STRAIGHT,
      waits: waits({ soonMs: [150] }),
      now: () => new Date(at),
      tree: () => {
        throw away()
      },
    })
    await waiting(h, id)
    at += 24 * 60 * 60_000
    await until(
      () => h.trees() === 2 && !h.hub.busy(id),
      () => h.did,
    )
    expect(viewOf(h, id)?.needs).toEqual(TODAYS_CARD)
    expect(viewOf(h, id)?.reference).not.toBeNull()
    await pause(200)
    expect(h.trees()).toBe(2)
    carryOn(h, id)
    await until(
      () => h.trees() === 3 && !h.hub.busy(id),
      () => h.did,
    )
    expect(viewOf(h, id)?.needs).toEqual(WAITS_FOR_IT)
  })

  it('a save that the platform never answers, though all else is well: three more tries, and then today’s card; the model is asked once', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      waits: waits({ soonMs: [5, 5, 5], againMs: [NEVER] }),
      commit: () => {
        throw away()
      },
    })
    await until(
      () => h.attempts.length === 4 && !h.hub.busy(id),
      () => h.did,
    )
    await pause(60)
    expect([h.attempts.length, leadPrompts(h).length]).toEqual([4, 2])
    expect(codes(h)).toEqual(['PLATFORM_UNAVAILABLE'])
    // The platform is there, so this is no outage: theirs to carry on, and tried no more by us.
    expect(viewOf(h, id)).toMatchObject({ status: 'needs-you', needs: TODAYS_CARD })
    expect(viewOf(h, id)?.needs).not.toHaveProperty('resumes')
    carryOn(h, id)
    await until(
      () => h.attempts.length > 4 && !h.hub.busy(id),
      () => h.did,
    )
    expect(viewOf(h, id)?.needs).toEqual(WAITS_FOR_IT)
    expect(leadPrompts(h)).toHaveLength(2)
  })

  it('but a platform that is away in between is an outage: those tries are not counted together', async () => {
    let saves = 0
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      waits: waits(),
      // Every second try finds the platform away altogether.
      tree: (n) => {
        if (n % 2 === 0) throw away()
        return { commitSha: BASE }
      },
      commit: () => {
        if (++saves < 6) throw away()
      },
    })
    await untilStatus(h, id, 'done')
    expect(h.attempts).toHaveLength(6)
  })
})

describe('how that wait ends, or gives way', () => {
  const gone = { tree: () => Promise.reject(away()) }

  it('Stop: no more tries, and the session ended', async () => {
    const { h, id, conversation } = await startedRound({
      ...{ script: STRAIGHT, waits: waits({ soonMs: [30] }), ...gone },
    })
    await waiting(h, id)
    h.rounds.stop(conversation)
    expect(viewOf(h, id)?.status).toBe('stopped')
    await pause(80)
    expect(h.trees()).toBe(1)
    expect(h.ended).toEqual(['session-1'])
  })

  it('their token refused at a try: that is what it needs', async () => {
    const { h, id } = await startedRound({
      ...{ script: STRAIGHT, waits: waits() },
      tree: (n) => {
        throw n < 3 ? away() : new PlatformRefusal('TOKEN_INVALID', 401)
      },
    })
    await until(
      () => viewOf(h, id)?.needs?.kind === 'token',
      () => viewOf(h, id),
    )
    expect(h.tokens.get(id)).toBeUndefined()
  })

  it('our server restarted: nothing is promised, and their page hands a token over', async () => {
    const { h, id } = await startedRound({
      ...{ script: STRAIGHT, waits: waits({ soonMs: [NEVER] }), ...gone },
    })
    await waiting(h, id)
    const after = harness({ script: STRAIGHT, sessionIds: 'after' }, h.file)
    after.rounds.interruptedOnBoot()
    expect(viewOf(after, id)).toMatchObject({ needs: { kind: 'token' }, reference: null })
  })

  it('the platform back, and our models away: the models’ wait, with its own problem and its own day', async () => {
    let at = Date.parse('2026-12-30T10:00:00.000Z')
    const { h, id } = await startedRound({
      script: { lead: [new ModelError('MODEL_UNREACHABLE', 401)] },
      waits: waits({ againMs: [NEVER] }),
      now: () => new Date(at),
      tree: (n) => {
        if (n < 2) throw away()
        at += 60 * 60_000
        return { commitSha: BASE }
      },
    })
    await until(
      () => codes(h).length === 2 && !h.hub.busy(id),
      () => viewOf(h, id),
    )
    expect(viewOf(h, id)?.needs).toEqual({ ...WAITS_FOR_IT, what: 'model' })
    expect(codes(h)).toEqual(['PLATFORM_UNAVAILABLE', 'MODEL_UNREACHABLE'])
    expect(h.store.latestRun(id)!.detail!.away).toEqual({
      since: new Date(at).toISOString(),
      tries: 1,
    })
  })

  it('a platform that has only just begun, and fails at what it is asked: the same wait', async () => {
    const { h, id } = await startedRound({
      ...{ script: STRAIGHT, autoBuild: true, waits: waits() },
      tree: (n) => {
        if (n === 1) throw away()
        if (n < 4) throw new PlatformRefusal('INTERNAL', 500)
        return { commitSha: BASE }
      },
    })
    await untilStatus(h, id, 'done')
    expect(shown(h)).toEqual(['working', 'unreachable', 'working', 'done'])
    expect(codes(h)).toEqual(['PLATFORM_UNAVAILABLE'])
  })
})

describe('what the platform’s own restart ended', () => {
  const INTERRUPTED =
    'BUILD_INTERRUPTED: the control plane stopped while this build was running; start it again'

  it('a build, as the stream says: built again, no try, and no model asked why', async () => {
    const { h, id } = await startedRound({
      script: { ...STRAIGHT, explaining: [EXPLAINED] },
      waits: waits(),
    })
    const starts = (n: number) =>
      until(
        () => h.started.length === n,
        () => h.did,
      )
    await starts(1)
    h.emit('build.failed', {
      ...{ buildId: 'build-1', code: 'BUILD_INTERRUPTED', reason: INTERRUPTED },
    })
    await starts(2)
    h.emit('build.succeeded', { buildId: 'build-2' })
    await untilStatus(h, id, 'done')
    expect(h.store.latestRun(id)!.tries).toMatchObject({ build: 0 })
    expect(explained(h)).toEqual([])
    expect(shown(h)).toEqual(['working', 'done'])
  })

  /** Each build is interrupted as it starts, but those of these numbers. */
  const interrupting = (how: (n: number) => 'interrupted' | 'failed' | 'ok') => {
    const has: { h?: H } = {}
    let n = 0
    return {
      has,
      startBuild: async () => {
        const is = how((n += 1))
        const buildId = `build-${n}`
        setTimeout(() => {
          if (is === 'ok') return has.h!.emit('build.succeeded', { buildId })
          const code = is === 'failed' ? 'BUILD_FAILED' : 'BUILD_INTERRUPTED'
          if (is === 'failed') has.h!.buildStatus.set(buildId, 'failed')
          has.h!.emit('build.failed', { buildId, code, reason: 'x' })
        }, 5)
      },
    }
  }

  it('a build three times in a row: the platform’s card, theirs to carry on, and one more build for each press', async () => {
    let isWell = false
    const { has, startBuild } = interrupting(() => (isWell ? 'ok' : 'interrupted'))
    const { h, id } = await startedRound({ script: STRAIGHT, waits: waits(), startBuild })
    has.h = h
    await waiting(h, id)
    expect(viewOf(h, id)?.needs).toEqual(TODAYS_CARD)
    expect(viewOf(h, id)?.reference).not.toBeNull()
    await pause(60)
    expect(h.started).toHaveLength(3)
    expect(h.store.latestRun(id)!.tries).toMatchObject({ build: 0 })
    carryOn(h, id)
    await until(
      () => h.started.length === 4 && !h.hub.busy(id),
      () => h.did,
    )
    expect(viewOf(h, id)?.needs).toEqual(TODAYS_CARD)
    isWell = true
    carryOn(h, id)
    await untilStatus(h, id, 'done')
    expect(h.started).toHaveLength(5)
    expect(h.store.latestRun(id)!.detail!.interrupted).toBe(0)
  })

  it('a build that ended in any other way between them begins the count anew', async () => {
    const { has, startBuild } = interrupting((n) =>
      n === 3 ? 'failed' : n === 6 ? 'ok' : 'interrupted',
    )
    const { h, id } = await startedRound({
      script: { lead: [commit(), done(), commit(), done()], explaining: [EXPLAINED] },
      waits: waits(),
      startBuild,
    })
    has.h = h
    await untilStatus(h, id, 'done')
    expect(h.started).toHaveLength(6)
    expect(h.store.latestRun(id)!.tries).toMatchObject({ build: 1 })
  })

  it('a build, as it is read: the same', async () => {
    const { h, id } = await startedRound({
      script: { ...STRAIGHT, explaining: [EXPLAINED] },
      waits: waits({ pollMs: 5 }),
      buildError: INTERRUPTED,
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.buildStatus.set('build-1', 'failed')
    await until(
      () => h.started.length === 2,
      () => h.did,
    )
    h.buildStatus.set('build-2', 'succeeded')
    await untilStatus(h, id, 'done')
    expect(h.store.latestRun(id)!.tries).toMatchObject({ build: 0 })
    expect(explained(h)).toEqual([])
  })

  it.each([
    ['as we wait for the build', 'build'],
    ['as we wait for the draft', 'draft'],
  ])('away until our own limit, %s: it goes on by itself after', async (_, step) => {
    let gone = true
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: step === 'draft',
      waits: waits({ buildMs: 30, draftMs: 30 }),
      ...(step === 'draft'
        ? { deploy: (releaseId) => ({ id: 'instance-1', releaseId, state: 'starting' }) }
        : {}),
      listInstances: () => {
        if (gone) throw away()
        return [
          {
            ...{ id: 'instance-1', releaseId: 'release-1', state: 'healthy' as const },
            serving: true,
          },
        ]
      },
      getBuild: () => {
        if (gone) throw away()
      },
    })
    await waiting(h, id)
    expect(viewOf(h, id)?.needs).toEqual(WAITS_FOR_IT)
    h.buildStatus.set('build-1', 'succeeded')
    gone = false
    await untilStatus(h, id, 'done')
    expect(h.started).toHaveLength(1)
  })

  /** The deploy is cut, what it had begun is found starting and then failed, and we look again for its incident. */
  it('a Stop as we look again for why a draft failed: no try is counted, and nothing is logged', async () => {
    const logged = vi.spyOn(console, 'error')
    let reads = 0
    const { h, id, conversation } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      waits: waits({ incidentMs: NEVER }),
      deploy: () => {
        throw away()
      },
      listInstances: () => [
        { id: 'instance-cut', releaseId: 'release-1', state: 'starting', serving: false },
      ],
      // Written only after we first looked: so the app did fail, and a try would be counted.
      incidentsOf: () => (++reads === 1 ? [] : ['instance-cut']),
    })
    await until(
      () => h.store.latestRun(id)!.detail?.instanceId === 'instance-cut',
      () => h.did,
    )
    h.emit('instance.failed', { instanceId: 'instance-cut' })
    await until(
      () => reads === 1,
      () => h.did,
    )
    h.rounds.stop(conversation)
    await until(
      () => !h.hub.busy(id),
      () => h.did,
    )
    expect(viewOf(h, id)?.status).toBe('stopped')
    expect(h.store.latestRun(id)!.tries).toMatchObject({ draft: 0 })
    expect(logged).not.toHaveBeenCalled()
    logged.mockRestore()
  })

  describe('a deploy cut before it answered', () => {
    const failed = (id: string) => ({
      id,
      releaseId: 'release-1',
      state: 'failed' as const,
    })
    /** The first deploy is cut, and what it had begun is found failed. */
    const cut = (more: Partial<Options>) => {
      const has: (Instance & { serving: boolean })[] = []
      return startedRound({
        script: { ...STRAIGHT, explaining: [EXPLAINED] },
        autoBuild: true,
        waits: waits(),
        deploy: (releaseId, n) => {
          if (has.length === 0) {
            has.push({ ...failed('instance-cut'), serving: false })
            throw away()
          }
          const instance = { id: `instance-${n}`, releaseId, state: 'healthy' as const }
          has.push({ ...instance, serving: true })
          return instance
        },
        listInstances: () => has,
        ...more,
      })
    }

    it('by the restart, which leaves no incident: put there again, and no try', async () => {
      const { h, id } = await cut({})
      await untilStatus(h, id, 'done')
      expect(h.did.filter((d) => d.startsWith('deploy '))).toHaveLength(2)
      expect(h.store.latestRun(id)!.tries).toMatchObject({ draft: 0 })
      expect(explained(h)).toEqual([])
    })

    it('by us, and its incident is written a moment after it failed: a try, and it is not put there again', async () => {
      let reads = 0
      const { h, id } = await cut({
        incidentsOf: () => (++reads === 1 ? [] : ['instance-cut']),
      })
      await until(
        () => h.store.latestRun(id)!.tries['draft'] === 1,
        () => h.did,
      )
      expect(h.did.filter((d) => d.startsWith('deploy '))).toHaveLength(1)
    })

    it('by us, and the app itself had failed: a try, as ever', async () => {
      const { h, id } = await cut({ incidentsOf: () => ['instance-cut'] })
      await until(
        () => h.store.latestRun(id)!.tries['draft'] === 1,
        () => h.did,
      )
      expect(h.did.filter((d) => d.startsWith('deploy '))).toHaveLength(1)
      expect(explained(h)).toHaveLength(1)
    })
  })

  it('a draft that the platform says did not start, and that left no incident: a try, and not put there for ever', async () => {
    const { h, id } = await startedRound({
      script: { ...STRAIGHT, explaining: [EXPLAINED] },
      autoBuild: true,
      waits: waits(),
      deploy: (releaseId) => {
        setTimeout(() => h.emit('instance.failed', { instanceId: 'instance-1' }), 5)
        return { id: 'instance-1', releaseId, state: 'starting' }
      },
      incidentsOf: () => [],
    })
    await until(
      () => h.store.latestRun(id)!.tries['draft'] === 1,
      () => h.did,
    )
    expect(h.did.filter((d) => d.startsWith('deploy '))).toHaveLength(1)
  })

  it('a third failure, and the platform away as we read what is served: counted once, and explained once', async () => {
    let gone = false
    const { h, id } = await startedRound({
      script: {
        lead: [...[1, 2, 3].flatMap(() => [commit(), done()])],
        explaining: [EXPLAINED, EXPLAINED, EXPLAINED, EXPLAINED],
      },
      waits: waits(),
      listInstances: () => {
        if (gone) {
          gone = false
          throw away()
        }
        return []
      },
    })
    for (const n of [1, 2, 3]) {
      await until(
        () => h.started.length === n,
        () => h.did,
      )
      gone = n === 3
      h.buildStatus.set(`build-${n}`, 'failed')
      h.emit('build.failed', { buildId: `build-${n}`, code: 'BUILD_FAILED', reason: 'x' })
    }
    await until(
      () => viewOf(h, id)?.needs?.kind === 'tries',
      () => viewOf(h, id),
    )
    expect(h.store.latestRun(id)!.tries).toMatchObject({ build: 3 })
    expect(explained(h)).toHaveLength(3)
  })
})
