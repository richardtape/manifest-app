import { describe, expect, it } from 'vitest'
import { ModelError } from '../../model/client.js'
import { dumpAll } from '../../store/testing.js'
import {
  TOKEN,
  ALICE,
  write,
  read,
  commit,
  done,
  until,
  viewOf,
  leadPrompts,
  startedRound,
  untilStatus,
  STRAIGHT,
} from '../testing/harness.js'

describe('the money and the clock (Decision 9)', () => {
  it("the session's cap: needs the checkpoint, and no new session until Carry on; then one, and it resumes at its step", async () => {
    const { h, id } = await startedRound({
      script: {
        lead: [
          read('server.js'),
          new ModelError('MODEL_BUDGET_EXHAUSTED', 429),
          commit(),
          done(),
        ],
      },
      remainingUsd: 4,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({
      kind: 'checkpoint',
      capUsd: 2,
      monthLeftUsd: 4,
    })
    expect(viewOf(h, id)?.reference).toBeNull()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(h.sessionStarts).toHaveLength(1)

    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => h.started.length === 1,
      () => viewOf(h, id),
    )
    expect(h.sessionStarts).toHaveLength(2)
    expect(h.store.latestRun(id)?.sessionIds).toEqual(['session-1', 'session-2'])
    // It carried on writing the pages: the read before the checkpoint is still its last move.
    expect(leadPrompts(h)[2]).toContain('Your last move (read)')
  })

  it('the month spent: needs the month, with when it comes back', async () => {
    const { h, id } = await startedRound({
      script: { lead: [new ModelError('MODEL_BUDGET_EXHAUSTED', 429)] },
      remainingUsd: 0,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({
      kind: 'month',
      resetsAt: '2026-10-01T07:00:00.000Z',
    })
  })

  it('nothing left of the month: needs the month, and no session is ever started', async () => {
    const { h, id } = await startedRound({ script: STRAIGHT, remainingUsd: 0 })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({
      kind: 'month',
      resetsAt: '2026-10-01T07:00:00.000Z',
    })
    expect(h.sessionStarts).toEqual([])
  })

  it("m126: a start refused for the month (its budget read seconds stale) needs the month, from the refusal's own limit, never the checkpoint", async () => {
    const ID = '1f758a00-2575-409b-bf48-dfbc4218b118'
    const { h, id } = await startedRound({
      script: STRAIGHT,
      // The read before the start and the read after it both say there is money (cached).
      remainingUsd: 4,
      startRefused: new ModelError('MODEL_BUDGET_EXHAUSTED', 409, null, ID, {
        amountUsd: 10,
        resetsAt: '2026-11-01T07:00:00.000Z',
      }),
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({
      kind: 'month',
      resetsAt: '2026-11-01T07:00:00.000Z',
    })
    const reference = viewOf(h, id)?.reference
    expect(JSON.parse(dumpAll(h.file)['problems']!)).toEqual([
      expect.objectContaining({
        reference,
        code: 'MODEL_BUDGET_EXHAUSTED',
        platform_request_id: ID,
      }),
    ])
  })

  it("m126: the start's limit names no reset: the month says the budget read's", async () => {
    const { h, id } = await startedRound({
      script: STRAIGHT,
      remainingUsd: 4,
      startRefused: new ModelError('MODEL_BUDGET_EXHAUSTED', 409, null, null, {
        amountUsd: 10,
        resetsAt: null,
      }),
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({
      kind: 'month',
      resetsAt: '2026-10-01T07:00:00.000Z',
    })
  })

  it("the session's clock: an expired key mid-round is the same checkpoint", async () => {
    const { h, id } = await startedRound({
      script: { lead: [read('server.js'), new ModelError('MODEL_KEY_REFUSED', 401)] },
      remainingUsd: 4,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({
      kind: 'checkpoint',
      capUsd: 2,
      monthLeftUsd: 4,
    })
  })

  it('40 moves in one step: needs you, never more (Review Focus 2)', async () => {
    const { h, id } = await startedRound({
      script: { lead: Array.from({ length: 45 }, () => read('server.js')) },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'moves' })
    expect(leadPrompts(h)).toHaveLength(40)
    expect(h.sessionStarts).toHaveLength(1)
  })

  it('the same refusal three times in a row: needs you as moves', async () => {
    const docker = commit([write('Dockerfile', 'FROM node')])
    const { h, id } = await startedRound({
      script: { lead: [docker, docker, docker, done()] },
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'moves' })
    expect(leadPrompts(h)).toHaveLength(3)
  })
})

describe('the cost (Decision 14)', () => {
  it("after a model call, the conversation's figure is its sessions' spend, and the month's is the budget's", async () => {
    const { h, id } = await startedRound({ script: STRAIGHT, spent: [0.4] })
    await until(
      () => viewOf(h, id)?.cost.conversationUsd === 0.4,
      () => viewOf(h, id),
    )
    expect(viewOf(h, id)?.cost).toEqual({
      conversationUsd: 0.4,
      monthLeftUsd: 9.6,
      resetsAt: '2026-10-01T07:00:00.000Z',
    })
  })

  it('m18: built, the figure is read again at the end: the last answers came inside the 5 s between reads', async () => {
    const spent = [0.1]
    const { h, id } = await startedRound({
      script: {
        lead: [
          read('server.js'),
          async () => {
            // Spend lands while the round answers, faster than the reads come.
            spent[0] = 0.3
            return commit()
          },
          done(),
        ],
      },
      spent,
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    await until(
      () => viewOf(h, id)?.cost.conversationUsd === 0.3,
      () => viewOf(h, id)?.cost,
    )
  })

  it('a spend the gateway did not say leaves the figure unknown', async () => {
    const { h, id } = await startedRound({ script: STRAIGHT, spent: [null] })
    await until(
      () => viewOf(h, id)?.cost.monthLeftUsd === 9.6,
      () => viewOf(h, id),
    )
    expect(viewOf(h, id)?.cost.conversationUsd).toBeNull()
  })
})
