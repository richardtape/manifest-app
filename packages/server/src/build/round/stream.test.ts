import { describe, expect, it } from 'vitest'
import { PlatformRefusal } from '../../platform/refusal.js'
import {
  TOKEN,
  NEW_TOKEN,
  ALICE,
  until,
  viewOf,
  stepOf,
  startedRound,
  untilStatus,
  STRAIGHT,
} from '../testing/harness.js'

describe('the stream (Decision 15; Review Focus 5)', () => {
  it('reconnected during a build whose success fell outside the replay: the build is read again, and ticks from what it reads', async () => {
    const { h, id } = await startedRound({ script: STRAIGHT })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.buildStatus.set('build-1', 'succeeded')
    h.watches.at(-1)!.handlers.reconnected()
    await untilStatus(h, id, 'done')
    expect(h.did).toContain('getBuild build-1')
  })

  it('a stream open but silent through a build: the build is read on a timer, and ticks from what it reads', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      waits: { pollMs: 20, buildMs: 60_000, draftMs: 60_000 },
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    await until(
      () => h.did.includes('getBuild build-1'),
      () => h.did,
    )
    expect(stepOf(h, id, 'build')?.state).toBe('now')
    h.buildStatus.set('build-1', 'succeeded')
    await untilStatus(h, id, 'done')
    expect(h.did.filter((d) => d.startsWith('startBuild'))).toHaveLength(1)
  })

  it('a stream open but silent while the draft starts: the instance is read on a timer, and ticks from what it reads', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      deploy: (releaseId) => ({ id: 'instance-1', releaseId, state: 'starting' }),
      waits: { pollMs: 20, buildMs: 60_000, draftMs: 60_000 },
    })
    await until(
      () => h.deployed.length === 1,
      () => h.did,
    )
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(stepOf(h, id, 'draft')?.state).toBe('now')
    h.deployed[0]!.state = 'healthy'
    await untilStatus(h, id, 'done')
    expect(h.outputs).toEqual(['instance-1'])
  })

  it('a build the platform never finishes: needs you, waiting on Manifest, with a reference, and its session kept', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      waits: { pollMs: 20, buildMs: 150, draftMs: 60_000 },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'unreachable', what: 'platform' })
    expect(viewOf(h, id)?.reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    expect(stepOf(h, id, 'build')?.state).toBe('halted')
    expect(h.releasesMade).toEqual([])
    expect(h.ended).toEqual([])

    // Carry on reads the build it started again, and never builds that commit twice.
    h.buildStatus.set('build-1', 'succeeded')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(h.did.filter((d) => d.startsWith('startBuild'))).toHaveLength(1)
  })

  it('an instance that never becomes healthy or failed: needs you, waiting on Manifest, with a reference', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      deploy: (releaseId) => ({ id: 'instance-1', releaseId, state: 'starting' }),
      waits: { pollMs: 20, buildMs: 60_000, draftMs: 150 },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'unreachable', what: 'platform' })
    expect(viewOf(h, id)?.reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
    expect(stepOf(h, id, 'draft')?.state).toBe('halted')
    expect(h.outputs).toEqual([])
  })

  it('the token refused on the stream: needs a token; Carry on with a new one resumes', async () => {
    const { h, id } = await startedRound({ script: STRAIGHT })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.watches.at(-1)!.handlers.refused()
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'token' })
    expect(viewOf(h, id)?.reference).toBeNull()
    expect(h.tokens.get(id)).toBeUndefined()

    h.buildStatus.set('build-1', 'succeeded')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, NEW_TOKEN)
    await untilStatus(h, id, 'done')
    expect(h.watches.at(-1)?.token).toBe(NEW_TOKEN)
    expect(h.did.filter((d) => d.startsWith('startBuild'))).toHaveLength(1)
  })

  it('m14: a secret answered after the token was refused is never sent with it: no token, until one is handed over', async () => {
    const { h, id } = await startedRound({ script: STRAIGHT })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.watches.at(-1)!.handlers.refused()
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'token' })
    // A secret still open from an earlier leg: the answer route takes it while building.
    const conversation = h.store.getConversation(id, ALICE.id)!
    h.store.addQuestion({
      id: 'q-secret',
      runId: h.store.latestRun(id)!.id,
      conversationId: id,
      ask: 'What is the SIS key?',
      fallback: null,
      secret: 'SIS_KEY',
    })
    expect(h.rounds.answer(conversation, 'q-secret', 'the-secret-value-9f8e7d')).toBe(
      'token',
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(h.secretsSet).toEqual([])
    // The page hands a new token over (TOKEN_MISSING), and the answer goes with it.
    h.tokens.put(id, NEW_TOKEN)
    expect(h.rounds.answer(conversation, 'q-secret', 'the-secret-value-9f8e7d')).toBe(
      'taken',
    )
    await until(
      () => h.secretsSet.length === 1,
      () => h.secretsSet,
    )
    expect(h.secretsSet.map((set) => set.token)).toEqual([NEW_TOKEN])
  })

  it('any call refused 401: needs a token', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      tree: () => {
        throw new PlatformRefusal('UNAUTHENTICATED', 401)
      },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'token' })
  })

  it('the platform unreachable: a wait of ours, with a reference (outage.test.ts)', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      tree: () => {
        throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
      },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({
      ...{ kind: 'unreachable', what: 'platform', resumes: true },
    })
    expect(viewOf(h, id)?.reference).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/)
  })
})
