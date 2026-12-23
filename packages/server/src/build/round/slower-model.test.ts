import { describe, expect, it } from 'vitest'
import { ModelError } from '../../model/client.js'
import type { Instance } from '../../platform/releases.js'
import {
  TOKEN,
  ALICE,
  read,
  commit,
  done,
  held,
  until,
  type H,
  viewOf,
  said,
  leadPrompts,
  startedRound,
  untilStatus,
  STRAIGHT,
} from '../testing/harness.js'

describe('a project at high or above offered only the on-campus model (Rich, 2026-09-28: carry on, and say so)', () => {
  it('carries on with it, and says so once in the conversation, never as the fallback, whatever the legs', async () => {
    const deploy = held<Instance>()
    const { h, id } = await startedRound({
      script: { lead: [read('server.js'), commit(), done(), done()] },
      autoBuild: true,
      deploy: () => deploy.promise,
      models: ['default-chat-onprem', 'default-chat-onprem-reasoning', 'default-embed'],
    })
    await until(
      () => h.deployed.length === 0 && h.releasesMade.length === 1,
      () => h.did,
    )
    expect(h.models.map((m) => m.model)).toEqual(['default-chat-onprem'])
    // A second leg, on a second session: Stop, then Carry on.
    h.rounds.stop(h.store.getConversation(id, ALICE.id)!)
    await untilStatus(h, id, 'stopped')
    deploy.resolve({ id: 'instance-1', releaseId: 'release-1', state: 'healthy' })
    // The stopped leg's deploy returns, and is discarded; then its leg is over.
    await new Promise((resolve) => setTimeout(resolve, 50))
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(h.models.map((m) => m.model)).toEqual([
      'default-chat-onprem',
      'default-chat-onprem',
    ])
    expect(said(h, id).filter((m) => m.kind === 'campus')).toEqual([
      { from: 'we', kind: 'campus', round: 1 },
    ])
    expect(said(h, id).filter((m) => m.kind === 'fallback')).toEqual([])
  })
})

describe('the fallback (Rich: carry on, and say so; Decision 4)', () => {
  it("the round's first fallback answer adds our one line, and carries on; a second adds nothing", async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      fallback: (agent, n) => agent === 'lead' && n <= 1,
    })
    await until(
      () => h.started.length === 1,
      () => h.did,
    )
    expect(said(h, id).filter((m) => m.kind === 'fallback')).toEqual([
      { from: 'we', kind: 'fallback', round: 1 },
    ])
    const models = h.store
      .listTrace(h.store.latestRun(id)!.id)
      .map((t) => t.entry as { kind: string; answered?: string; fallback?: boolean })
      .filter((e) => e.kind === 'model')
    expect(models.map((m) => m.fallback)).toEqual([true, true, false])
    expect(models[0]).toMatchObject({
      agent: 'lead',
      asked: 'default-chat-large',
      answered: 'ollama_chat/qwen3.5:4b',
    })
  })
})

describe('the slower model: known before the round’s first answer', () => {
  const lines = (h: H, id: string) => said(h, id).filter((m) => m.kind === 'fallback')

  it('said as the round starts, and not again when its own answers fall back', async () => {
    const thinking = held<unknown>()
    const { h, id } = await startedRound({
      // As measured: the fallback's headers come only with its first word.
      script: {},
      fellBack: (model) => model === 'default-chat-large',
      modelFor: (_session, _onAnswer, _signal, onHeaders) => ({
        async complete() {
          await thinking.promise
          onHeaders({ fallback: true })
          return new Promise<never>(() => undefined)
        },
      }),
    })
    await until(
      () => lines(h, id).length === 1,
      () => said(h, id),
    )
    const last = h.frames.filter((f) => f.kind === 'state').at(-1)
    expect(last?.kind === 'state' && last.thread.map((t) => t.kind)).toEqual(['fallback'])
    thinking.resolve(undefined)
    await until(
      () => h.store.latestRun(id)?.detail?.fallbackSaid === true,
      () => h.did,
    )
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(lines(h, id)).toHaveLength(1)
  })

  it('the usual model answering after all: what was said stays, once', async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      fellBack: () => true,
    })
    await untilStatus(h, id, 'done')
    expect(lines(h, id)).toHaveLength(1)
  })

  it('nothing known: nothing said; and an app on the on-campus model by choice asks of its own model alone', async () => {
    const asked: string[] = []
    const { h, id } = await startedRound({
      script: STRAIGHT,
      autoBuild: true,
      models: ['default-chat-onprem', 'default-embed'],
      fellBack: (model) => {
        asked.push(model)
        return model === 'default-chat-large'
      },
    })
    await untilStatus(h, id, 'done')
    expect(asked).toEqual(['default-chat-onprem'])
    expect(lines(h, id)).toEqual([])
    expect(said(h, id).filter((m) => m.kind === 'campus')).toHaveLength(1)
  })
})

describe('the slower model: known at the headers', () => {
  it('the move after a fallback is shown as much as before: the fallback reads what the usual model does', async () => {
    const files = Object.fromEntries(
      ['a', 'b', 'c'].map((name) => [`routes/${name}.js`, `// ${name.repeat(20_000)}\n`]),
    )
    const { h } = await startedRound({
      script: { lead: [read(...Object.keys(files)), read('server.js')] },
      files,
      fallback: () => true,
    })
    await until(
      () => leadPrompts(h).length === 3,
      () => h.did,
    )
    for (const content of Object.values(files))
      expect(leadPrompts(h)[2]).toContain(content)
  })

  it('the sentence is there before the first move ends', async () => {
    const thinking = held<unknown>()
    const { h, id } = await startedRound({
      script: { lead: [() => thinking.promise] },
      fallback: () => true,
    })
    await until(
      () => said(h, id).some((m) => m.kind === 'fallback'),
      () => said(h, id),
    )
    // Not one move made, and the page is told: its thread, in a frame of the stream.
    expect(h.store.latestRun(id)?.moves).toBe(0)
    const last = h.frames.filter((f) => f.kind === 'state').at(-1)
    expect(last?.kind === 'state' && last.thread.map((t) => t.kind)).toEqual(['fallback'])
  })

  it("a stalled call's trace says whether the fallback was answering it", async () => {
    const received = { chars: 12, firstWordMs: 5, ms: 90, longestQuietMs: 85 }
    const { h, id } = await startedRound({
      script: {
        lead: [new ModelError('MODEL_STALLED', null, received, null, null, null, true)],
      },
      fallback: () => true,
    })
    await untilStatus(h, id, 'needs-you')
    expect(
      h.store
        .listTrace(h.store.latestRun(id)!.id)
        .map((t) => t.entry as { kind: string })
        .filter((e) => e.kind === 'model'),
    ).toEqual([
      expect.objectContaining({ answered: null, fallback: true, stalled: 'quiet' }),
    ])
  })
})

describe('a round that stopped on the smaller model says so (the slower model, Task 2)', () => {
  it.each([
    ['MODEL_STALLED', true, 'quiet', true],
    ['MODEL_TOO_LONG', true, 'ceiling', true],
    ['MODEL_STALLED', false, 'quiet', false],
    // No headers ever came: never guessed, though the round fell back before.
    ['MODEL_STALLED', null, 'quiet', false],
  ] as const)('%s, its headers saying %s', async (code, fallback, why, smaller) => {
    const received = { chars: 12, firstWordMs: 5, ms: 90, longestQuietMs: 85 }
    const { h, id } = await startedRound({
      script: {
        lead: [
          read('server.js'),
          new ModelError(code, null, received, null, null, null, fallback),
        ],
      },
      fallback: () => fallback !== false,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'stalled', why, smaller })
    // Two fallbacks in one round: said once.
    expect(said(h, id).filter((m) => m.kind === 'fallback')).toHaveLength(
      fallback === false ? 0 : 1,
    )
  })
})
