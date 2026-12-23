import { describe, expect, it, vi } from 'vitest'
import { openAiCompatible } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import type { Instance } from '../../platform/releases.js'
import { dumpAll } from '../../store/testing.js'
import {
  TOKEN,
  ALICE,
  PROJECT,
  read,
  commit,
  done,
  ask,
  held,
  leadPrompts,
  until,
  viewOf,
  stateOf,
  startedRound,
  untilStatus,
  STRAIGHT,
} from '../testing/harness.js'

describe('Stop (Review Focus 4)', () => {
  it('mid-build: the session is ended, the run is stopped, and nothing is deployed after it', async () => {
    const { h, id, conversation } = await startedRound({ script: STRAIGHT })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.rounds.stop(conversation)
    await untilStatus(h, id, 'stopped')
    h.emit('build.succeeded', { buildId: 'build-1' })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(h.ended).toEqual(['session-1'])
    expect(h.releasesMade).toEqual([])
    expect(h.deployed).toEqual([])
    expect(stateOf(h, id)).toBe('building')
    // Twice is once.
    h.rounds.stop(conversation)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(h.ended).toEqual(['session-1'])
  })

  it('pressed while the lead thinks: stopped at once, its session ended at once, and the move it then answers never runs', async () => {
    const thinking = held<unknown>()
    const { h, id, conversation } = await startedRound({
      script: { lead: [read('server.js'), () => thinking.promise] },
    })
    await until(
      () => h.model.calls.filter((c) => c.agent === 'lead').length === 2,
      () => h.did,
    )
    h.rounds.stop(conversation)
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(viewOf(h, id)?.status).toBe('stopped')
    expect(h.ended).toEqual(['session-1'])
    thinking.resolve(commit())
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(h.attempts).toEqual([])
    expect(viewOf(h, id)?.status).toBe('stopped')
    expect(stateOf(h, id)).toBe('building')
  })

  it('while startBuild is on its way: the build it answers is never waited for, and Carry on reads it, never starting a second', async () => {
    const starting = held<void>()
    const { h, id, conversation } = await startedRound({
      script: STRAIGHT,
      startBuild: () => starting.promise,
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.rounds.stop(conversation)
    starting.resolve()
    await until(
      () => !h.hub.busy(id),
      () => h.did,
    )
    expect(viewOf(h, id)?.status).toBe('stopped')
    expect(h.ended).toEqual(['session-1'])
    expect(h.releasesMade).toEqual([])

    h.buildStatus.set('build-1', 'succeeded')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(h.did).toContain('getBuild build-1')
    expect(h.started).toHaveLength(1)
    expect(h.releasesMade).toEqual([{ buildId: 'build-1', summary: expect.any(String) }])
  })

  it('pressed while a commit is out, and someone else had changed the app: counted, the app read again, and the lead told on Carry on', async () => {
    let stop = () => undefined as void
    const { h, id, conversation } = await startedRound({
      script: { lead: [read('server.js'), commit(), commit(), done()] },
      commit: (n) => {
        if (n > 1) return
        stop()
        throw new PlatformRefusal('SOURCE_CONFLICT', 409)
      },
    })
    stop = () => h.rounds.stop(conversation)
    await until(
      () => h.attempts.length === 1 && !h.hub.busy(id),
      () => h.did,
    )
    const told = 'Someone else changed the app while we worked'
    expect(viewOf(h, id)?.status).toBe('stopped')
    expect(h.trees()).toBe(2)
    expect(h.store.latestRun(id)).toMatchObject({
      status: 'stopped',
      tries: { conflict: 1 },
      last: { kind: 'commit', report: expect.stringContaining(told) },
    })
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    expect(leadPrompts(h)[2]).toContain(told)
  })

  it('pressed while we read whether the last build still answers: no second build is started', async () => {
    let replaced = false
    let deployed: Instance[] = []
    let stop = () => undefined as void
    const { h, id, conversation } = await startedRound({
      script: {
        lead: [
          ask('Should a TA see everything?', 'Only you can.'),
          commit(),
          done(),
          async () => {
            replaced = true
            return done()
          },
        ],
      },
      listInstances: () => {
        if (replaced) stop()
        // Not serving once replaced: a serving one is never built again, Stop or not.
        return deployed.map((one) => ({ ...one, serving: !replaced }))
      },
    })
    deployed = h.deployed
    stop = () => h.rounds.stop(conversation)
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    const [question] = viewOf(h, id)!.questions
    h.rounds.answer(conversation, question!.id, 'Yes, every TA.')
    h.emit('build.succeeded', { buildId: 'build-1' })
    await until(
      () => replaced && !h.hub.busy(id),
      () => h.did,
    )
    expect(h.started).toHaveLength(1)
    expect(viewOf(h, id)?.status).toBe('stopped')
    expect(h.ended).toEqual(['session-1'])
  })

  it('pressed while deploy is in flight: the run is still stopped when deploy answers, and nothing after it runs', async () => {
    const deploy = held<Instance>()
    const { h, id, conversation } = await startedRound({
      script: STRAIGHT,
      deploy: () => deploy.promise,
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    h.emit('build.succeeded', { buildId: 'build-1' })
    await until(
      () => h.did.some((d) => d.startsWith('deploy')),
      () => h.did,
    )
    h.rounds.stop(conversation)
    deploy.resolve({ id: 'instance-1', releaseId: 'release-1', state: 'healthy' })
    await untilStatus(h, id, 'stopped')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(viewOf(h, id)?.status).toBe('stopped')
    expect(h.outputs).toEqual([])
    expect(h.ended).toEqual(['session-1'])
  })

  it('minors m144: its app deleted while the round still ends (our DELETE stops it, then forgets its rows): it ends quietly, nothing written, nothing reported', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const deploy = held<Instance>()
      const { h, id, conversation } = await startedRound({
        script: STRAIGHT,
        deploy: () => deploy.promise,
      })
      await until(
        () => h.started.length === 1,
        () => h.did,
      )
      h.emit('build.succeeded', { buildId: 'build-1' })
      await until(
        () => h.did.some((d) => d.startsWith('deploy')),
        () => h.did,
      )
      // As `DELETE /api/apps/:projectId` does: Stop, then the app's rows forgotten.
      h.rounds.stop(conversation)
      h.store.forgetApp(PROJECT.id)
      // The leg still holds its claim: it ends once what is in flight answers (the review's Minor 3).
      expect(h.hub.busy(id)).toBe(true)
      deploy.resolve({ id: 'instance-1', releaseId: 'release-1', state: 'healthy' })
      await until(
        () => !h.hub.busy(id),
        () => h.did,
      )
      await new Promise((resolve) => setTimeout(resolve, 5))
      expect(errors).not.toHaveBeenCalled()
      const rows = dumpAll(h.file)
      expect(JSON.parse(rows['problems']!)).toEqual([])
      expect(JSON.parse(rows['runs']!)).toEqual([])
      expect(JSON.parse(rows['trace']!)).toEqual([])
      expect(h.store.getConversation(id, ALICE.id)).toBeUndefined()
      expect(h.ended).toEqual(['session-1'])
    } finally {
      errors.mockRestore()
    }
  })

  it('minors m144: and the lead’s answer arriving after it, from the fallback model, whose line it would say: nothing written, nothing reported', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const thinking = held<unknown>()
      const { h, id, conversation } = await startedRound({
        script: { lead: [read('server.js'), () => thinking.promise] },
        fallback: (agent, n) => agent === 'lead' && n === 1,
      })
      await until(
        () => h.model.calls.filter((c) => c.agent === 'lead').length === 2,
        () => h.did,
      )
      h.rounds.stop(conversation)
      h.store.forgetApp(PROJECT.id)
      expect(h.hub.busy(id)).toBe(true)
      thinking.resolve(commit())
      await until(
        () => !h.hub.busy(id),
        () => h.did,
      )
      await new Promise((resolve) => setTimeout(resolve, 5))
      expect(errors).not.toHaveBeenCalled()
      const rows = dumpAll(h.file)
      expect(JSON.parse(rows['problems']!)).toEqual([])
      expect(JSON.parse(rows['messages']!)).toEqual([])
      expect(JSON.parse(rows['trace']!)).toEqual([])
      expect(h.store.getConversation(id, ALICE.id)).toBeUndefined()
    } finally {
      errors.mockRestore()
    }
  })

  it('minors m144 (the review’s Minor 2): stopped and forgotten while a move runs, that move leaves no trace row', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const answer = held<unknown>()
      let midMove = () => undefined as void
      const { h, id, conversation } = await startedRound({
        script: { lead: [read('server.js'), () => answer.promise, done()] },
        commit: () => midMove(),
      })
      // As our DELETE does, while the commit is under way.
      midMove = () => {
        h.rounds.stop(conversation)
        h.store.forgetApp(PROJECT.id)
      }
      await until(
        () => h.model.calls.filter((c) => c.agent === 'lead').length === 2,
        () => h.did,
      )
      answer.resolve(commit())
      await until(
        () => h.attempts.length === 1 && !h.hub.busy(id),
        () => h.did,
      )
      await new Promise((resolve) => setTimeout(resolve, 5))
      expect(errors).not.toHaveBeenCalled()
      const rows = dumpAll(h.file)
      expect(JSON.parse(rows['problems']!)).toEqual([])
      expect(JSON.parse(rows['runs']!)).toEqual([])
      expect(JSON.parse(rows['trace']!)).toEqual([])
    } finally {
      errors.mockRestore()
    }
  })
})

describe('m60: Stop cuts an answer still streaming', () => {
  it('the request is aborted at Stop, not paid for to its ceiling', async () => {
    const signals: AbortSignal[] = []
    const gateway = (async (_url: string, init: RequestInit) => {
      signals.push(init.signal!)
      const encoder = new TextEncoder()
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          init.signal?.addEventListener('abort', () => {
            try {
              c.error(init.signal!.reason)
            } catch {
              // Already closed: nothing to cut.
            }
          })
          // Words begin, and never end.
          c.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                model: 'default-chat-large',
                choices: [{ delta: { content: '{"move":' } }],
              })}\n\n`,
            ),
          )
        },
      })
      return new Response(body, {
        status: 200,
        headers: {
          'content-type': 'text/event-stream',
          'x-litellm-attempted-fallbacks': '0',
        },
      })
    }) as unknown as typeof fetch
    const { h, id, conversation } = await startedRound({
      script: {},
      modelFor: (session, onAnswer, signal) =>
        openAiCompatible({
          baseUrl: session.baseUrl,
          key: session.key,
          model: session.model,
          fetch: gateway,
          onAnswer,
          signal,
        }),
    })
    await until(
      () => signals.length === 1,
      () => h.did,
    )
    expect(signals[0]!.aborted).toBe(false)
    h.rounds.stop(conversation)
    await until(
      () => signals[0]!.aborted,
      () => h.did,
    )
    await untilStatus(h, id, 'stopped')
    expect(signals).toHaveLength(1)
    // Its leg has ended (forgotten here, m58) before the store closes.
    await until(
      () => h.rounds.held() === 0,
      () => h.did,
    )
  })

  it('the review’s I1 (m58 with m36): carried on after that Stop, the cut answer’s later cost read never writes the stopped leg over the new one', async () => {
    const signals: AbortSignal[] = []
    const gateway = (async (_url: string, init: RequestInit) => {
      signals.push(init.signal!)
      const encoder = new TextEncoder()
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          init.signal?.addEventListener('abort', () => {
            try {
              c.error(init.signal!.reason)
            } catch {
              // Already closed: nothing to cut.
            }
          })
          c.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({
                model: 'default-chat-large',
                choices: [{ delta: { content: '{"move":' } }],
              })}\n\n`,
            ),
          )
        },
      })
      return new Response(body, {
        status: 200,
        headers: {
          'content-type': 'text/event-stream',
          'x-litellm-attempted-fallbacks': '0',
        },
      })
    }) as unknown as typeof fetch
    const { h, id, conversation } = await startedRound({
      script: {},
      waits: { pollMs: 20, buildMs: 60_000, draftMs: 60_000, settleMs: 200 },
      modelFor: (session, onAnswer, signal) =>
        openAiCompatible({
          baseUrl: session.baseUrl,
          key: session.key,
          model: session.model,
          fetch: gateway,
          onAnswer,
          signal,
        }),
    })
    await until(
      () => signals.length === 1,
      () => h.did,
    )
    h.rounds.stop(conversation)
    await untilStatus(h, id, 'stopped')
    await until(
      () => h.rounds.held() === 0,
      () => h.did,
    )
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => signals.length === 2,
      () => h.did,
    )
    // Past the first leg's settle: its read is not the new leg's to write.
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(viewOf(h, id)?.status).toBe('working')
    h.rounds.stop(h.store.getConversation(id, ALICE.id)!)
    await untilStatus(h, id, 'stopped')
    await until(
      () => h.rounds.held() === 0,
      () => h.did,
    )
  })
})
