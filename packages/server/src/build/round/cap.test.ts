import { describe, expect, it } from 'vitest'
import { ModelError } from '../../model/client.js'
import {
  ALICE,
  BASE,
  commit,
  done,
  harness,
  NEW_TOKEN,
  read,
  startedRound,
  STRAIGHT,
  TOKEN,
  until,
  untilStatus,
  viewOf,
  write,
  type H,
  type Options,
} from '../testing/harness.js'
import { cleanups } from '../testing/fixtures.js'
import { finished, pretend, saves } from '../testing/pretend.js'
import { away, pause } from '../testing/room-waits.js'

/**
 * ONE PIECE OF WORK HAS ONE CAP (Rich, 2026-12-30): after a Stop, or a restart of our server, Carry on has what is left of
 * it. Only the card that names the money gives a whole one more.
 */

const FULL = 2
const capsOf = (h: H) =>
  h.sessionStarts.map(({ options }) => (options as { capUsd: number }).capUsd)
const about = (usd: number) => expect.closeTo(usd, 6) as number
const carryOn = (h: H, id: string, token = TOKEN) =>
  h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, token)
const idle = (h: H, id: string) =>
  until(
    () => !h.hub.busy(id),
    () => h.did,
  )
const sessions = (h: H, count: number) =>
  until(
    () => h.sessionStarts.length === count,
    () => ({ did: h.did, starts: h.sessionStarts }),
  )
const CHECKPOINT = { kind: 'checkpoint', capUsd: FULL, monthLeftUsd: 9.6 }
const NEVER: Promise<unknown> = new Promise(() => undefined)
const never = () => NEVER
/** It works until it is stopped, or its session ends, as pi does. `began`: what it does first. */
const pis = (began: (turn: Parameters<Parameters<typeof pretend>[0]>[0]) => unknown) => {
  const { builder } = pretend(async (turn) => {
    await began(turn)
    while (!turn.desk.stopped()) await pause(1)
    return { kind: 'stopped' }
  })
  return { script: {}, builder: { ...builder, inRooms: true } } satisfies Partial<Options>
}

/** A round at work, whose one session has spent this much. */
async function atWork(spentUsd: number | null, options: Partial<Options> = {}) {
  const spent = [spentUsd]
  const its: Options = { script: { lead: [never] }, spent, ...options }
  const begun = await startedRound(its)
  const { h, id, conversation } = begun
  await sessions(h, 1)
  await until(
    () => h.model.calls.length > 0 || options.builder !== undefined,
    () => h.did,
  )
  const stop = async () => {
    h.rounds.stop(h.store.getConversation(id, ALICE.id)!)
    // A model that never answers holds its leg: what is under way is let go of here.
    await until(
      () => h.ended.includes(`session-${h.sessionStarts.length}`),
      () => h.did,
    )
  }
  if (options.builder !== undefined)
    // One at work as the test ends must not find the store closed.
    cleanups.push(async () => {
      h.rounds.stop(conversation)
      await idle(h, id)
    })
  return { ...begun, conversation, spent, stop, options: its }
}

describe('Stop, and Carry on', () => {
  const page = write('public/a.html', '<p>a</p>\n')
  it.each<[string, number, () => Partial<Options>]>([
    ['ours, before a first call', 0, () => ({ script: { lead: [] } })],
    ['pi, before a first call', 0, () => pis(() => undefined)],
    ['pi, with a call under way', 0.5, () => pis(() => undefined)],
    ['pi, after a save', 0.7, () => pis(({ desk }) => saves(desk, page))],
  ])('%s: the next session has what is left', async (_, spentUsd, options) => {
    const answer: { now: (value: unknown) => void } = { now: () => undefined }
    const its = options()
    if (its.builder === undefined)
      its.script = { lead: [() => new Promise((resolve) => (answer.now = resolve))] }
    const { h, id, stop } = await atWork(spentUsd, its)
    await stop()
    answer.now(read('server.js'))
    await idle(h, id)
    carryOn(h, id)
    await sessions(h, 2)
    expect(capsOf(h)).toEqual([FULL, about(FULL - spentUsd)])
  })

  it.each([
    ['with a call under way', [read('server.js')], 0.5],
    ['after a save', [commit()], 0.7],
  ])('ours, %s: the same', async (_, before, spentUsd) => {
    const answer: { now: (value: unknown) => void } = { now: () => undefined }
    const { h, id, stop } = await atWork(spentUsd, {
      script: {
        lead: [
          ...before,
          () => new Promise((resolve) => (answer.now = resolve)),
          ...[commit(), done()],
        ],
      },
      autoBuild: true,
    })
    await until(
      () => h.model.calls.length === 2,
      () => h.did,
    )
    await stop()
    answer.now(read('server.js'))
    await idle(h, id)
    carryOn(h, id)
    await untilStatus(h, id, 'done')
    expect(capsOf(h)).toEqual([FULL, about(FULL - spentUsd)])
  })

  it('once, twice and three times: all that was spent, and the cap that is open, never come to more than the one cap', async () => {
    const { h, id, spent, stop } = await atWork(
      0.5,
      pis(() => undefined),
    )
    for (const [n, more] of [0.3, 0.4, 0.1].entries()) {
      await stop()
      await idle(h, id)
      carryOn(h, id)
      await sessions(h, n + 2)
      const all = spent.reduce<number>((sum, one) => sum + (one ?? 0), 0)
      expect(all + capsOf(h).at(-1)!).toBeCloseTo(FULL, 6)
      spent.push(more)
    }
    expect(capsOf(h)).toEqual([FULL, about(1.5), about(1.2), about(0.8)])
  })

  it('what the platform gave is the whole of it, when that is less than was asked for', async () => {
    const { h, id, stop } = await atWork(0.5, { ...pis(() => undefined), gives: () => 1 })
    await stop()
    await idle(h, id)
    carryOn(h, id)
    await sessions(h, 2)
    expect(capsOf(h)).toEqual([FULL, about(0.5)])
  })

  it('a new piece of work has a whole cap', async () => {
    const { h, id, conversation } = await startedRound({
      ...{ script: { lead: [...STRAIGHT['lead']!, ...STRAIGHT['lead']!] } },
      ...{ autoBuild: true, spent: [1.5] },
    })
    await untilStatus(h, id, 'done')
    await idle(h, id)
    h.rounds.start(conversation, TOKEN)
    await until(
      () => h.releasesMade.length === 2 && !h.hub.busy(id),
      () => h.did,
    )
    expect(capsOf(h)).toEqual([FULL, FULL])
  })
})

describe('what a session spent, when the platform’s own word for it is too low (FE-66)', () => {
  it.each([
    ['less', 0.1],
    ['nothing', 0],
    ['that it does not know', null],
  ])('read before it ends, and %s said after: the higher counts', async (_, after) => {
    const { h, id, spent, stop } = await atWork(0, {
      ...pis(() => undefined),
      ending: () => void (spent[0] = after),
    })
    // Landed since we last looked.
    spent[0] = 0.6
    await stop()
    await idle(h, id)
    carryOn(h, id)
    await sessions(h, 2)
    expect(capsOf(h)).toEqual([FULL, about(1.4)])
  })

  it('and more after: that counts, for each session of this work, whenever it is said', async () => {
    const { h, id, spent, stop } = await atWork(
      0.1,
      pis(() => undefined),
    )
    await stop()
    await idle(h, id)
    spent[0] = 0.6
    carryOn(h, id)
    await sessions(h, 2)
    spent.push(0.1)
    await stop()
    await idle(h, id)
    spent[0] = 0.7
    carryOn(h, id)
    await sessions(h, 3)
    expect(capsOf(h)).toEqual([FULL, about(1.4), about(1.2)])
  })

  it('what our builder was told its answers cost counts, where it is higher', async () => {
    const answer = {
      ...{ model: 'default-chat-large', costUsd: 0.4, fallback: false },
      ...{ firstWordMs: 5, longestQuietMs: 1, status: 200 },
    }
    const { h, id, stop } = await atWork(
      0.1,
      pis(({ desk }) => {
        desk.modelAnswered(answer)
        desk.modelAnswered(answer)
      }),
    )
    await stop()
    await idle(h, id)
    carryOn(h, id)
    await sessions(h, 2)
    expect(capsOf(h)).toEqual([FULL, about(1.2)])
  })

  it('it cannot be read any more: what we last read counts', async () => {
    let failing = false
    const { h, id, stop } = await atWork(0.5, {
      ...pis(() => undefined),
      listFails: () => (failing ? away() : undefined),
    })
    await until(
      () => viewOf(h, id)?.cost.conversationUsd === 0.5,
      () => viewOf(h, id),
    )
    failing = true
    await stop()
    await idle(h, id)
    carryOn(h, id)
    await sessions(h, 2)
    expect(capsOf(h)).toEqual([FULL, about(1.5)])
  })

  it.each<[string, number | null, Partial<Options>]>([
    ['is never said', null, {}],
    ['can never be read', 0.5, { listFails: away }],
  ])('it %s, and we know nothing either: a whole cap', async (_, spentUsd, options) => {
    const { h, id, stop } = await atWork(spentUsd, {
      ...pis(() => undefined),
      ...options,
    })
    await stop()
    await idle(h, id)
    carryOn(h, id)
    await sessions(h, 2)
    expect(capsOf(h)).toEqual([FULL, FULL])
  })
})

describe('Stop is as fast as it was', () => {
  it('the page is told at once, though what was spent is never answered; and the session is ended soon after', async () => {
    const reading: { waits?: Promise<unknown> } = {}
    const its = pis(() => undefined)
    const { h, id, conversation } = await atWork(0.5, {
      ...its,
      waits: { pollMs: 60_000, buildMs: 60_000, draftMs: 60_000, spentMs: 30 },
      listWaits: () => reading.waits,
    })
    reading.waits = NEVER
    h.rounds.stop(conversation)
    expect(viewOf(h, id)?.status).toBe('stopped')
    const last = h.frames.at(-1)
    expect(last?.kind === 'state' && last.round?.status).toBe('stopped')
    await idle(h, id)
    await until(
      () => h.ended.length === 1,
      () => h.did,
    )
  })

  it('carried on before that reading ends: what it says counts for the work of now, whose row it leaves as it is', async () => {
    let reading: Promise<unknown> | undefined
    let release = () => {}
    const { h, id, spent, stop, conversation } = await atWork(0, {
      ...pis(() => undefined),
      listWaits: () => reading,
    })
    reading = new Promise<void>((resolve) => (release = resolve))
    h.rounds.stop(conversation)
    await idle(h, id)
    // Only the reading of the Stop is held.
    reading = undefined
    carryOn(h, id)
    await sessions(h, 2)
    await until(
      () => viewOf(h, id)?.status === 'working' && h.trees() === 2,
      () => viewOf(h, id),
    )
    spent[0] = 0.6
    release()
    await until(
      () => h.ended.filter((one) => one === 'session-1').length === 2,
      () => h.ended,
    )
    // By the row itself, before anything else of the round is saved.
    const row = h.store.latestRun(id)!
    expect(row.detail!.cap!.spent['session-1']).toBe(0.6)
    expect(row).toMatchObject({
      status: 'working',
      sessionIds: ['session-1', 'session-2'],
    })
    spent[0] = 0
    await stop()
    await idle(h, id)
    carryOn(h, id)
    await sessions(h, 3)
    expect(capsOf(h)).toEqual([FULL, FULL, about(1.3)])
  })

  it('its app deleted meanwhile: nothing is written, and nothing thrown', async () => {
    const { h, id, conversation } = await atWork(
      0.5,
      pis(() => undefined),
    )
    h.rounds.stop(conversation)
    h.store.forgetApp(conversation.projectId!)
    await idle(h, id)
    await until(
      () => h.ended.length === 1,
      () => h.did,
    )
    expect(h.store.latestRun(id)).toBeUndefined()
  })
})

describe('the card that names the money', () => {
  const spentUp = new ModelError('MODEL_BUDGET_EXHAUSTED', 429)

  it('its Carry on gives a whole cap, and the next Stop leaves what is left of that one', async () => {
    const answer: { now: (value: unknown) => void } = { now: () => undefined }
    const { h, id } = await startedRound({
      script: {
        lead: [
          spentUp,
          () => new Promise((resolve) => (answer.now = resolve)),
          ...[commit(), done()],
        ],
      },
      spent: [2, 0.5],
      autoBuild: true,
    })
    await untilStatus(h, id, 'needs-you')
    await idle(h, id)
    carryOn(h, id)
    await until(
      () => h.model.calls.length === 2,
      () => h.did,
    )
    h.rounds.stop(h.store.getConversation(id, ALICE.id)!)
    answer.now(read('server.js'))
    await idle(h, id)
    carryOn(h, id)
    await untilStatus(h, id, 'done')
    expect(capsOf(h)).toEqual([FULL, FULL, about(1.5)])
  })

  it.each([
    ['the month is reset meanwhile: a whole one, and not what was given then', 9.6, FULL],
    ['less is left of the month than a whole one: that', 1.2, 1.2],
  ])('names what its Carry on asks for: %s', async (_, left, named) => {
    const options: Options = {
      script: {
        lead: [
          async () => {
            options.remainingUsd = left
            return spentUp
          },
        ],
      },
      // The platform gave no more than the month had.
      ...{ spent: [0.3], remainingUsd: 0.3, gives: () => 0.3 },
    }
    const { h, id } = await startedRound(options)
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({
      ...{ kind: 'checkpoint', capUsd: named, monthLeftUsd: left },
    })
  })

  it('nothing left of the cap, nor of the month: the month’s card', async () => {
    const { h, id, stop, options } = await atWork(
      FULL,
      pis(() => undefined),
    )
    await stop()
    await idle(h, id)
    options.remainingUsd = 0
    carryOn(h, id)
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toMatchObject({ kind: 'month' })
  })

  it('stopped at that card, Carry on has nothing left: the card again, and nothing started; its own Carry on gives a whole cap', async () => {
    const { h, id } = await startedRound({
      script: { lead: [spentUp, commit(), done()] },
      ...{ spent: [2], autoBuild: true },
    })
    await untilStatus(h, id, 'needs-you')
    await idle(h, id)
    h.rounds.stop(h.store.getConversation(id, ALICE.id)!)
    carryOn(h, id)
    await untilStatus(h, id, 'needs-you')
    await idle(h, id)
    expect(viewOf(h, id)).toMatchObject({ needs: CHECKPOINT, reference: null })
    expect(capsOf(h)).toEqual([FULL])
    carryOn(h, id)
    await untilStatus(h, id, 'done')
    expect(capsOf(h)).toEqual([FULL, FULL])
  })

  it('the card for a model that was withdrawn names no money: its Carry on has what is left', async () => {
    const { h, id } = await startedRound({
      script: { lead: [new ModelError('MODEL_KEY_REFUSED', 401), commit(), done()] },
      endReason: (n) => (n === 0 ? 'models_withdrawn' : null),
      modelsOf: (n) => [n === 0 ? 'default-chat-large' : 'default-chat-onprem'],
      ...{ spent: [0.5, 0], autoBuild: true },
    })
    await untilStatus(h, id, 'needs-you')
    await idle(h, id)
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'withdrawn' })
    carryOn(h, id)
    await untilStatus(h, id, 'done')
    expect(capsOf(h)).toEqual([FULL, about(1.5), about(1.5)])
  })

  it('next to nothing left is none: under 0.25 USD, Carry on goes to that card at once, and starts nothing', async () => {
    const { h, id, stop } = await atWork(
      1.76,
      pis(() => undefined),
    )
    await stop()
    await idle(h, id)
    carryOn(h, id)
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual(CHECKPOINT)
    expect(capsOf(h)).toEqual([FULL])
    await idle(h, id)
    carryOn(h, id)
    await sessions(h, 2)
    expect(capsOf(h)).toEqual([FULL, FULL])
  })

  it('and 0.25 USD is enough to go on with', async () => {
    const { h, id, stop } = await atWork(
      1.75,
      pis(() => undefined),
    )
    await stop()
    await idle(h, id)
    carryOn(h, id)
    await sessions(h, 2)
    expect(capsOf(h)).toEqual([FULL, about(0.25)])
  })
})

describe('a restart of our server', () => {
  it('under the work: what is left of the cap, by what we last knew of it', async () => {
    const { h, id } = await atWork(0.5, { tree: () => ({ commitSha: BASE }) })
    await until(
      () => viewOf(h, id)?.cost.conversationUsd === 0.5,
      () => viewOf(h, id),
    )
    const after = harness(
      { script: STRAIGHT, autoBuild: true, sessionIds: 'after' },
      h.file,
    )
    after.rounds.interruptedOnBoot()
    carryOn(after, id, NEW_TOKEN)
    await untilStatus(after, id, 'done')
    expect(capsOf(after)).toEqual([about(1.5)])
  })

  it('at the card that names the money: its Carry on still gives a whole cap', async () => {
    const { h, id } = await startedRound({
      script: { lead: [new ModelError('MODEL_BUDGET_EXHAUSTED', 429)] },
      spent: [2],
    })
    await untilStatus(h, id, 'needs-you')
    await idle(h, id)
    const after = harness(
      { script: STRAIGHT, autoBuild: true, sessionIds: 'after' },
      h.file,
    )
    after.rounds.interruptedOnBoot()
    carryOn(after, id, NEW_TOKEN)
    await untilStatus(after, id, 'done')
    expect(capsOf(after)).toEqual([FULL])
  })
})

it('a piece of work done in one go has one session, and one cap', async () => {
  const { builder } = pretend(async ({ desk }) => {
    await saves(desk, write('public/a.html', '<p>a</p>\n'))
    return finished()
  })
  const { h, id } = await startedRound({ script: {}, builder, autoBuild: true })
  await untilStatus(h, id, 'done')
  expect(capsOf(h)).toEqual([FULL])
})
