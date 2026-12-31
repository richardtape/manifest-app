import { describe, expect, it, vi } from 'vitest'
import { holderOf, waitsOnOthersOf, waitsOnPerson } from '../../api/line-state.js'
import { ModelError, openAiCompatible } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import { dumpAll } from '../../store/testing.js'
import { WAITS } from '../rounds.js'
import {
  TOKEN,
  NEW_TOKEN,
  ALICE,
  PROJECT,
  BASE,
  read,
  commit,
  done,
  held,
  until,
  type Options,
  harness,
  type H,
  viewOf,
  leadPrompts,
  startedRound,
  untilStatus,
  STRAIGHT,
} from '../testing/harness.js'

describe('neither model can be reached: we pause, and carry on by ourselves (Rich, 2026-12-21)', () => {
  const down = () => new ModelError('MODEL_UNREACHABLE', 401)
  const SHORT = { pollMs: 60_000, buildMs: 60_000, draftMs: 60_000 }
  const again = (againMs: number[], awayMs = 60_000) => ({ ...SHORT, againMs, awayMs })
  const PAUSED = { kind: 'unreachable', what: 'model', resumes: true }
  const leads = (h: H) => leadPrompts(h).length
  const problems = (h: H) =>
    JSON.parse(dumpAll(h.file)['problems']!) as { code: string; reference: string }[]
  const rounds = (h: H) =>
    h.frames.flatMap((f) => (f.kind === 'state' && f.round !== null ? [f.round] : []))
  const paused = (h: H, id: string) =>
    until(
      () => viewOf(h, id)?.needs?.kind === 'unreachable' && !h.hub.busy(id),
      () => viewOf(h, id),
    )

  /** A gateway whose answer begins, headers and some words, and then breaks off, each time it is asked. */
  function breaking(how: 'ends' | 'errors') {
    let asked = 0
    const fetch = (async () => {
      asked++
      const words = { choices: [{ delta: { content: '{"partly":"' } }] }
      const error = how === 'errors' ? 'data: {"error":{"code":"500"}}\n\n' : ''
      return new Response(`data: ${JSON.stringify(words)}\n\n${error}`, {
        headers: { 'x-litellm-attempted-fallbacks': '0' },
      })
    }) as unknown as typeof globalThis.fetch
    return { fetch, asked: () => asked }
  }

  it.each(['ends', 'errors'] as const)(
    'an answer that began and broke off (its stream %s) is not a model we could not reach: today’s card and its button, never a wait, and never asked and paid for again',
    async (how) => {
      const gateway = breaking(how)
      const { h, id } = await startedRound({
        script: {},
        waits: again([5]),
        modelFor: (session, onAnswer, signal, onHeaders) =>
          openAiCompatible({
            ...session,
            fetch: gateway.fetch,
            onAnswer,
            signal,
            onHeaders,
          }),
      })
      await paused(h, id)
      await new Promise((resolve) => setTimeout(resolve, 60))
      expect(gateway.asked()).toBe(1)
      expect(viewOf(h, id)).toMatchObject({ status: 'needs-you' })
      expect(viewOf(h, id)?.needs).toEqual({ kind: 'unreachable', what: 'model' })
      expect(viewOf(h, id)?.reference).toBe(problems(h)[0]!.reference)
      expect(h.store.latestRun(id)?.detail?.away ?? null).toBeNull()
      // Its button is theirs, and asks once.
      h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
      await until(
        () => gateway.asked() === 2 && !h.hub.busy(id),
        () => h.did,
      )
    },
  )

  it('at a try of ours, an answer that began and broke off ends the wait: today’s card, and no more tries', async () => {
    const broke = new ModelError(
      'MODEL_UNREACHABLE',
      null,
      { chars: 9000, firstWordMs: 5, ms: 90, longestQuietMs: 20 },
      null,
      null,
      null,
      false,
    )
    const { h, id } = await startedRound({
      script: { lead: [down(), broke, broke] },
      waits: again([5]),
    })
    await until(
      () => leads(h) === 2 && !h.hub.busy(id),
      () => h.did,
    )
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(leads(h)).toBe(2)
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'unreachable', what: 'model' })
    expect(h.store.latestRun(id)?.detail?.away).toBeNull()
  })

  it('after 1, 2 and 5 minutes, then every 10, for a day', () => {
    expect(WAITS).toMatchObject({
      againMs: [60_000, 120_000, 300_000, 600_000],
      awayMs: 24 * 60 * 60_000,
    })
  })

  it('waits on the model, on nobody, and holds its app; the next try is the very move, and the round finishes with no press', async () => {
    const { h, id } = await startedRound({
      script: { lead: [read('server.js'), down(), down(), down(), commit(), done()] },
      autoBuild: true,
      waits: again([100, 1]),
    })
    await paused(h, id)
    const run = h.store.latestRun(id)!
    const conversation = h.store.getConversation(id, ALICE.id)!
    expect(viewOf(h, id)?.needs).toEqual(PAUSED)
    expect(viewOf(h, id)?.steps.map((s) => s.state)).not.toContain('halted')
    expect(waitsOnOthersOf(run)).toBe('model')
    expect(waitsOnPerson(conversation, run, false)).toBe(false)
    // A change waiting behind it stays behind it.
    expect(holderOf(h.store, PROJECT.id, () => false)?.id).toBe(id)
    await untilStatus(h, id, 'done')
    // The move it met is the move it asks again, with nothing lost and nothing made twice.
    const [, met, ...tries] = leadPrompts(h)
    expect(tries.slice(0, 3)).toEqual([met, met, met])
    expect(h.commits).toHaveLength(1)
    expect(h.started).toHaveLength(1)
    expect(h.sessionStarts).toHaveLength(1)
    // One problem, and one reference, however many tries.
    expect(problems(h).map((p) => p.code)).toEqual(['MODEL_UNREACHABLE'])
  })

  it('a try says nothing until the model answers: never working, then waiting, then working', async () => {
    const { h, id } = await startedRound({
      script: { lead: [down(), down(), down(), commit(), done()] },
      autoBuild: true,
      waits: again([5]),
    })
    await untilStatus(h, id, 'done')
    const from = rounds(h).findIndex((r) => r.needs !== null)
    const states = rounds(h)
      .slice(from)
      .map((r) => (r.status === 'needs-you' ? 'paused' : r.status))
    const changes = states.filter((s, i) => s !== states[i - 1])
    expect(changes).toEqual(['paused', 'working', 'done'])
  })

  it('what a try costs when it fails: the one model call, on the session it had, and three reads of the app and one of the cost', async () => {
    const { h, id } = await startedRound({
      script: { lead: [down(), down()] },
      waits: again([30, 60_000]),
    })
    await paused(h, id)
    const before = h.did.length
    await until(
      () => leads(h) === 2,
      () => h.did,
    )
    await paused(h, id)
    const did = h.did.slice(before).map((d) => d.split(' ')[0])
    expect(did).toEqual(['getTree', 'getFile', 'getFile', 'budget'])
    expect(h.sessionStarts).toHaveLength(1)
  })

  it('after a day of trying: today’s card, theirs to carry on, and no more tries', async () => {
    let at = Date.parse('2026-12-21T22:00:00.000Z')
    const { h, id } = await startedRound({
      script: { lead: [down(), down(), down(), commit()] },
      // Long enough that the clock is a day on before the next try, on a busy machine too.
      waits: again([250], 24 * 60 * 60_000),
      now: () => new Date(at),
    })
    await paused(h, id)
    at += 24 * 60 * 60_000
    await until(
      () => leads(h) === 2,
      () => h.did,
    )
    await until(
      () => !h.hub.busy(id),
      () => h.did,
    )
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'unreachable', what: 'model' })
    expect(viewOf(h, id)?.reference).toBe(problems(h)[0]!.reference)
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(leads(h)).toBe(2)
    // Carry on begins a day of its own.
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => leads(h) === 3,
      () => h.did,
    )
    await paused(h, id)
    expect(viewOf(h, id)?.needs).toEqual(PAUSED)
  })

  it('Stop while it waits: no more tries, and the session ended', async () => {
    const { h, id, conversation } = await startedRound({
      script: { lead: [down(), commit()] },
      waits: again([30]),
    })
    await paused(h, id)
    h.rounds.stop(conversation)
    expect(viewOf(h, id)?.status).toBe('stopped')
    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(leads(h)).toBe(1)
    expect(h.ended).toEqual(['session-1'])
    expect(holderOf(h.store, PROJECT.id, () => false)).toBeUndefined()
  })

  it('Stop while a try is under way: stopped at once, and its answer is never done', async () => {
    const answer = held<unknown>()
    const { h, id, conversation } = await startedRound({
      script: { lead: [down(), () => answer.promise, done()] },
      waits: again([5]),
    })
    await until(
      () => leads(h) === 2,
      () => h.did,
    )
    h.rounds.stop(conversation)
    expect(viewOf(h, id)?.status).toBe('stopped')
    answer.resolve(commit())
    await until(
      () => !h.hub.busy(id),
      () => h.did,
    )
    expect([viewOf(h, id)?.status, h.commits.length, leads(h)]).toEqual(['stopped', 0, 2])
  })

  it('carried on by hand while it waits: once, never by both', async () => {
    const answer = held<unknown>()
    const { h, id } = await startedRound({
      script: { lead: [down(), () => answer.promise, done()] },
      autoBuild: true,
      waits: again([40]),
    })
    await paused(h, id)
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(leads(h)).toBe(2)
    answer.resolve(commit())
    await untilStatus(h, id, 'done')
    expect(h.commits).toHaveLength(1)
  })

  it('carried on by hand and still nobody: one next try, not two', async () => {
    const { h, id } = await startedRound({
      script: { lead: Array.from({ length: 9 }, down) },
      waits: again([80, 60_000]),
    })
    await paused(h, id)
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(leads(h)).toBe(2)
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(leads(h)).toBe(3)
  })

  it.each([
    ['a whole answer since', false],
    ['stopped, and carried on', true],
  ])('a day is counted from the wait at hand: %s begins another', async (_, stop) => {
    let at = Date.parse('2026-12-21T22:00:00.000Z')
    const { h, id, conversation } = await startedRound({
      script: { lead: stop ? [down(), down()] : [down(), read('server.js'), down()] },
      waits: again(stop ? [60_000] : [30, 60_000], 24 * 60 * 60_000),
      now: () => new Date(at),
    })
    await paused(h, id)
    at += 23 * 60 * 60_000
    if (stop) {
      h.rounds.stop(conversation)
      at += 2 * 60 * 60_000
      h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    }
    await until(
      () => leads(h) === (stop ? 2 : 3),
      () => h.did,
    )
    await paused(h, id)
    expect(h.store.latestRun(id)?.detail?.away).toEqual({
      since: new Date(at).toISOString(),
      tries: 1,
    })
  })

  it('the platform away, or a model that takes the request and never answers, at a try: still waiting, still trying', async () => {
    let trees = 0
    const { h, id } = await startedRound({
      script: {
        lead: [down(), new ModelError('MODEL_STALLED', null, null), commit(), done()],
      },
      fallback: () => false,
      autoBuild: true,
      waits: again([5]),
      tree: () => {
        if (++trees === 2) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
        return { commitSha: BASE }
      },
    })
    await untilStatus(h, id, 'done')
    expect(rounds(h).flatMap((r) => (r.needs === null ? [] : [r.needs]))).toEqual(
      expect.arrayContaining([PAUSED]),
    )
    for (const r of rounds(h)) if (r.needs !== null) expect(r.needs).toEqual(PAUSED)
  })

  it('a fault of the platform’s at a try, for a builder that works in no room: refused, as ever', async () => {
    let trees = 0
    const { h, id } = await startedRound({
      script: { lead: [down()] },
      waits: again([5]),
      tree: () => {
        if (++trees === 2) throw new PlatformRefusal('INTERNAL', 500)
        return { commitSha: BASE }
      },
    })
    await until(
      () => viewOf(h, id)?.needs?.kind === 'refused',
      () => viewOf(h, id),
    )
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code: 'INTERNAL' })
  })

  it('a refusal that is theirs to answer, met at a try, is said as ever', async () => {
    const { h, id } = await startedRound({
      script: { lead: [down(), new ModelError('MODEL_NOT_AVAILABLE', 400)] },
      waits: again([5]),
    })
    await until(
      () => viewOf(h, id)?.needs?.kind === 'refused',
      () => viewOf(h, id),
    )
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code: 'MODEL_NOT_AVAILABLE' })
    expect(problems(h)).toHaveLength(2)
  })

  it('its session near its end is renewed for a try, for what was left of its $2, and never asked about', async () => {
    let at = Date.parse('2026-12-21T22:00:00.000Z')
    const { h, id } = await startedRound({
      script: { lead: [down(), down()] },
      spent: [0.5],
      waits: again([20, 60_000], 24 * 60 * 60_000),
      now: () => new Date(at),
    })
    await paused(h, id)
    at += 239 * 60_000
    await until(
      () => leads(h) === 2,
      () => h.did,
    )
    expect(h.sessionStarts.map((s) => s.options)).toEqual([
      { capUsd: 2, durationMinutes: 240 },
      { capUsd: 1.5, durationMinutes: 240 },
    ])
    expect(h.ended).toEqual(['session-1'])
  })

  describe('what is left of its $2 is kept until a session has started with it', () => {
    const START = Date.parse('2026-12-21T22:00:00.000Z')
    const FULL = { capUsd: 2, durationMinutes: 240 }
    const LEFT = { capUsd: expect.closeTo(0.1, 6) as number, durationMinutes: 240 }
    const gatewayDown = () => new ModelError('MODEL_UNREACHABLE', 503)
    /** A round that waits, $1.90 of its $2 spent, and its session then near its end. */
    async function nearItsEnd(options: Partial<Options>) {
      let at = START
      const begun = await startedRound({
        script: { lead: [down(), down()] },
        spent: [1.9],
        waits: again([30, 5, 5, 5, 5, 60_000], 24 * 60 * 60_000),
        now: () => new Date(at),
        ...options,
      })
      await paused(begun.h, begun.id)
      at += 239 * 60_000
      return begun
    }
    const starts = (h: H) => h.sessionStarts.map((s) => s.options)

    it.each([1, 3])('through %i starts that failed', async (fails) => {
      const { h, id } = await nearItsEnd({
        // The first start is the round's own.
        startFails: (n) => (n >= 1 && n <= fails ? gatewayDown() : undefined),
      })
      await until(
        () => leads(h) === 2,
        () => h.did,
      )
      await paused(h, id)
      expect(starts(h)).toEqual([FULL, LEFT])
      expect(h.ended).toEqual(['session-1'])
      // It has its session: nothing is kept for another.
      expect(h.store.latestRun(id)?.detail?.capLeftUsd ?? null).toBeNull()
    })

    it('what it spent not known (the gateway did not say): still waiting, its session kept, until it is known', async () => {
      const spent: (number | null)[] = [null]
      const { h, id } = await nearItsEnd({ spent })
      await until(
        () => (h.store.latestRun(id)?.detail?.away?.tries ?? 0) >= 4,
        () => h.store.latestRun(id)?.detail,
      )
      expect(viewOf(h, id)?.needs).toEqual(PAUSED)
      expect([starts(h), h.ended, leads(h)]).toEqual([[FULL], [], 1])
      expect(problems(h)).toHaveLength(1)
      spent[0] = 1.9
      await until(
        () => leads(h) === 2,
        () => h.did,
      )
      expect(starts(h)).toEqual([FULL, LEFT])
    })

    it('our server restarted before a session started with it: the next is still for what was left', async () => {
      const kept: unknown[] = []
      const { h, id, conversation } = await nearItsEnd({
        // Enough for a Carry on to begin with (cap.test.ts).
        spent: [1.5],
        waits: again([30, 60_000], 24 * 60 * 60_000),
        startFails: (n) => {
          if (n === 0) return undefined
          // Already in the store, were our server to stop here.
          kept.push(h.store.latestRun(id)?.detail?.capLeftUsd)
          return gatewayDown()
        },
      })
      await until(
        () => h.ended.length === 1 && !h.hub.busy(id),
        () => h.did,
      )
      expect(kept).toEqual([0.5])
      const after = harness(
        { script: STRAIGHT, autoBuild: true, sessionIds: 'after' },
        h.file,
      )
      after.rounds.interruptedOnBoot()
      after.rounds.carryOn(conversation, NEW_TOKEN)
      await untilStatus(after, id, 'done')
      expect(starts(after)).toEqual([{ ...FULL, capUsd: 0.5 }])
    })

    it('none left: the $2 is theirs to give again, as ever, and Carry on gives it whole', async () => {
      const { h, id } = await nearItsEnd({ spent: [2] })
      await until(
        () => viewOf(h, id)?.needs?.kind === 'checkpoint' && !h.hub.busy(id),
        () => viewOf(h, id),
      )
      expect(starts(h)).toEqual([FULL])
      h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
      await until(
        () => leads(h) === 2,
        () => h.did,
      )
      expect(starts(h)).toEqual([FULL, FULL])
    })
  })

  it('our server restarted: no token to act with, so nothing promised; a page that watched hands one over, and it carries on', async () => {
    const { h, id } = await startedRound({
      script: { lead: [down()] },
      waits: again([60_000]),
    })
    await paused(h, id)
    const after = harness(
      { script: STRAIGHT, autoBuild: true, sessionIds: 'after' },
      h.file,
    )
    after.rounds.interruptedOnBoot()
    expect(viewOf(after, id)).toMatchObject({
      status: 'needs-you',
      needs: { kind: 'token' },
      reference: null,
    })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(after.model.calls).toEqual([])
    after.rounds.carryOn(after.store.getConversation(id, ALICE.id)!, NEW_TOKEN)
    await untilStatus(after, id, 'done')
  })

  it('its app deleted while it waits: nothing is tried, and nothing thrown', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const { h, id, conversation } = await startedRound({
        script: { lead: [down(), commit()] },
        waits: again([20]),
      })
      await paused(h, id)
      h.rounds.stop(conversation)
      h.store.forgetApp(PROJECT.id)
      await new Promise((resolve) => setTimeout(resolve, 60))
      expect([leads(h), errors.mock.calls]).toEqual([1, []])
    } finally {
      errors.mockRestore()
    }
  })
})
