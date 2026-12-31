import { describe, expect, it, vi } from 'vitest'
import type { Builder } from '../../builders/builder.js'
import type { BuilderChoice } from '../../builders/choice.js'
import { buildersOf } from '../../builders/index.js'
import { ModelError } from '../../model/client.js'
import { execOn } from '../../store/testing.js'
import {
  ALICE,
  NEW_TOKEN,
  PAGE,
  STRAIGHT,
  TOKEN,
  agreed,
  commit,
  done,
  harness,
  leadPrompts,
  startedRound,
  until,
  untilStatus,
  viewOf,
  write,
  type H,
  type Options,
} from '../testing/harness.js'
import { agreedChange } from '../testing/changes.js'
import { finished, pretend, saves, type Turn } from '../testing/pretend.js'

const builderNamed = buildersOf('tests', 'rooms')

const PAGES = write('public/weeks.html', PAGE)
/** The setting, as our server was started with it: pi for Alice. */
const PI_FOR_ALICE = (): BuilderChoice => ({
  everybody: 'ours',
  people: { [ALICE.email]: 'pi' },
})
const OURS: BuilderChoice = { everybody: 'ours', people: {} }

/** A pretend pi, found by its name beside our own real one. */
function withPi(
  go: Parameters<typeof pretend>[0],
  limits: Builder['limits'] = { capUsd: 5, durationMinutes: 240 },
) {
  const pi = pretend(go, { is: { name: 'pi', limits } })
  return {
    did: pi.did,
    builderNamed: (name: string) => (name === 'pi' ? pi.builder : builderNamed(name)),
  }
}
const writes = async ({ desk }: Turn) => {
  await saves(desk, PAGES)
  return finished()
}
const builderOf = (h: H, id: string) => h.store.latestRun(id)?.builder
const again = (h: H, id: string, token = TOKEN) =>
  h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, token)

describe('the builder of a piece of work', () => {
  it('keeps the builder a round began with after the setting changes, through Carry on and a restart', async () => {
    const pi = withPi((turn) =>
      turn.turn < 3 ? { kind: 'limit', reason: null } : writes(turn),
    )
    const choice = PI_FOR_ALICE()
    const { h, id } = await startedRound({
      script: STRAIGHT,
      choice,
      builderNamed: pi.builderNamed,
    })
    await untilStatus(h, id, 'needs-you')
    expect(pi.did).toEqual(['open 1', 'go 1', 'close 1'])

    choice.people = {}
    again(h, id)
    await until(
      () => pi.did.length === 6 && !h.hub.busy(id),
      () => pi.did,
    )
    expect(pi.did.slice(3)).toEqual(['open 2', 'go 2', 'close 2'])

    // Our server starts again, with the setting as it is now.
    const after = harness(
      {
        script: STRAIGHT,
        choice: OURS,
        builderNamed: pi.builderNamed,
        autoBuild: true,
        sessionIds: 'after',
      },
      h.file,
    )
    after.rounds.interruptedOnBoot()
    again(after, id, NEW_TOKEN)
    await untilStatus(after, id, 'done')
    expect(pi.did.slice(6)).toEqual(['open 3', 'go 3', 'close 3'])
    expect(builderOf(after, id)).toBe('pi')
    expect([...leadPrompts(h), ...leadPrompts(after)]).toEqual([])
  })

  it('gives the next piece of work on the same app the setting of then', async () => {
    const pi = withPi(writes)
    const choice: BuilderChoice = { ...OURS }
    const { h, id } = await startedRound({
      script: { lead: [commit(), done()] },
      choice,
      builderNamed: pi.builderNamed,
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect([builderOf(h, id), pi.did]).toEqual(['ours', []])

    choice.people = PI_FOR_ALICE().people
    const change = agreedChange(h)
    h.rounds.start(change, TOKEN)
    await untilStatus(h, change.id, 'done')
    expect(builderOf(h, change.id)).toBe('pi')
    expect(pi.did).toEqual(['open 1', 'go 1', 'close 1'])
    // The first piece is still said to be ours.
    expect(builderOf(h, id)).toBe('ours')
  })

  it('is everybody’s for a person whose email we do not know', async () => {
    const h = harness({ script: STRAIGHT, choice: PI_FOR_ALICE(), autoBuild: true })
    const conversation = agreed(h)
    execOn(h.file, 'update persons set email = null')
    h.rounds.start(conversation, TOKEN)
    await untilStatus(h, conversation.id, 'done')
    expect(builderOf(h, conversation.id)).toBe('ours')
  })

  it('is on a run made with no token held, and on one made at a restart', () => {
    const h = harness({ script: {}, choice: PI_FOR_ALICE() })
    const first = agreed(h)
    h.rounds.withoutToken(first)
    expect(builderOf(h, first.id)).toBe('pi')

    const second = harness({ script: {}, choice: PI_FOR_ALICE() })
    const left = agreed(second)
    second.rounds.interruptedOnBoot()
    expect(builderOf(second, left.id)).toBe('pi')
  })

  it('is one our server does not have: a problem of ours, said, with no session begun', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      const { h, id } = await startedRound({
        script: {},
        choice: PI_FOR_ALICE(),
        builderNamed: (name) => {
          throw new Error(`there is no builder named '${name}'`)
        },
      })
      await untilStatus(h, id, 'needs-you')
      expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code: 'INTERNAL' })
      expect(h.sessionStarts).toEqual([])
      expect(errors).toHaveBeenCalledOnce()
    } finally {
      errors.mockRestore()
    }
  })
})

describe('what a builder may spend', () => {
  const starts = (h: H) => h.sessionStarts.map((s) => s.options)
  const spent = () => {
    throw new ModelError('MODEL_BUDGET_EXHAUSTED', 429)
  }
  const down = () => {
    throw new ModelError('MODEL_UNREACHABLE', 401)
  }

  it("starts a model session with the builder's own cap", async () => {
    const pi = withPi(writes, { capUsd: 5, durationMinutes: 90 })
    const { h, id } = await startedRound({
      script: {},
      choice: PI_FOR_ALICE(),
      builderNamed: pi.builderNamed,
      autoBuild: true,
    })
    await untilStatus(h, id, 'done')
    expect(starts(h)).toEqual([{ capUsd: 5, durationMinutes: 90 }])
  })

  it('says that cap when it is used', async () => {
    const { builderNamed } = withPi(spent)
    const { h, id } = await startedRound({
      script: {},
      choice: PI_FOR_ALICE(),
      builderNamed,
      remainingUsd: 30,
    })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({
      kind: 'checkpoint',
      capUsd: 5,
      monthLeftUsd: 30,
    })
  })

  it('says the cap the platform gave, where that is less than was asked for', async () => {
    const { builderNamed } = withPi(spent)
    const { h, id } = await startedRound({
      script: {},
      choice: PI_FOR_ALICE(),
      builderNamed,
      remainingUsd: 30,
      gives: () => 3,
    })
    await untilStatus(h, id, 'needs-you')
    expect(starts(h)).toEqual([{ capUsd: 5, durationMinutes: 240 }])
    expect(viewOf(h, id)?.needs).toMatchObject({ kind: 'checkpoint', capUsd: 3 })
  })

  describe('while no model answers', () => {
    /** A round that waits, its session then `minutes` old at the next try. */
    async function waiting(minutes: number, options: Partial<Options>) {
      let at = Date.parse('2026-12-23T22:00:00.000Z')
      const pi = withPi(down, { capUsd: 5, durationMinutes: 90 })
      const begun = await startedRound({
        script: {},
        choice: PI_FOR_ALICE(),
        builderNamed: pi.builderNamed,
        waits: {
          pollMs: 60_000,
          buildMs: 60_000,
          draftMs: 60_000,
          againMs: [20, 60_000],
          awayMs: 24 * 60 * 60_000,
        },
        now: () => new Date(at),
        ...options,
      })
      await until(
        () => viewOf(begun.h, begun.id)?.needs?.kind === 'unreachable',
        () => viewOf(begun.h, begun.id),
      )
      at += minutes * 60_000
      return { ...begun, pi }
    }

    it('renews its session by the builder’s own clock, for what is left of its own cap', async () => {
      const { h, pi } = await waiting(80, { spent: [1.5] })
      await until(
        () => pi.did.includes('go 2'),
        () => pi.did,
      )
      expect(starts(h)).toEqual([
        { capUsd: 5, durationMinutes: 90 },
        { capUsd: 3.5, durationMinutes: 90 },
      ])
    })

    it('counts what is left from what the platform gave, and still says the whole of it', async () => {
      const gives = (n: number) => (n === 0 ? 4 : undefined)
      const { h, pi } = await waiting(80, { spent: [1.5], gives })
      await until(
        () => pi.did.includes('go 2'),
        () => pi.did,
      )
      expect(starts(h)[1]).toMatchObject({ capUsd: 2.5 })
      const all = await waiting(80, { spent: [4], gives })
      await until(
        () => viewOf(all.h, all.id)?.needs?.kind === 'checkpoint',
        () => viewOf(all.h, all.id),
      )
      expect(viewOf(all.h, all.id)?.needs).toMatchObject({ capUsd: 4 })
    })

    it('asks when none of its own cap is left, and says that cap', async () => {
      const { h, id } = await waiting(80, { spent: [5] })
      await until(
        () => viewOf(h, id)?.needs?.kind === 'checkpoint',
        () => viewOf(h, id),
      )
      expect(viewOf(h, id)?.needs).toMatchObject({ capUsd: 5 })
      expect(starts(h)).toHaveLength(1)
    })
  })
})
