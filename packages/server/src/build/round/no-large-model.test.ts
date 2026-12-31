import { describe, expect, it } from 'vitest'
import type { Builder } from '../../builders/builder.js'
import { buildersOf } from '../../builders/index.js'
import { RoomWait } from '../../builders/rooms.js'
import { CAPABLE_MODEL, ModelError } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import {
  ALICE,
  NEW_TOKEN,
  PAGE,
  STRAIGHT,
  TOKEN,
  harness,
  leadPrompts,
  said,
  startedRound,
  until,
  untilStatus,
  viewOf,
  write,
  type H,
  type Options,
} from '../testing/harness.js'
import { away, problems, shown, waitsIn } from '../testing/room-waits.js'
import { finished, pretend, saves, type Turn } from '../testing/pretend.js'

/**
 * AN APP THAT MAY USE NONE OF THE MODELS A BUILDER ASKS (Rich, 2026-12-30): ours builds it. pi asks UBC's own models too,
 * and goes on with them (the last part here), so a builder of one model stands for it in the rest. The names of a session's models are known only
 * once it has started, so the run changes hands there.
 */

const real = buildersOf('tests', 'rooms')
const CAMPUS = ['default-chat-onprem', 'default-chat-onprem-reasoning', 'default-embed']
const LARGE = ['default-chat', CAPABLE_MODEL, 'default-embed']
/** The first session has pi's model, and those after it have not. */
const withdrawnAfterOne = (n: number) => (n === 0 ? LARGE : CAMPUS)

type Go = Parameters<typeof pretend>[0]
const writes: Go = async ({ desk }) => {
  await saves(desk, write('public/weeks.html', PAGE))
  return finished()
}
/** pi for everybody, and ours the real one. `begun`: whether pi's place says that pi had begun in it. */
async function round(
  go: Go,
  options: Partial<Options> = {},
  begun = false,
  asks: readonly string[] = [CAPABLE_MODEL],
) {
  const pi = pretend(go, {
    is: {
      ...{ name: 'pi', asks, wantsDetail: false, inRooms: true },
      limits: { capUsd: 10, durationMinutes: 240 },
      places: {
        begun: () => begun,
        unsaved: () => false,
        sweep: async () => [],
        rest: async () => undefined,
        down: async () => undefined,
      },
    },
  })
  const builderNamed = (name: string): Builder =>
    name === 'pi' ? pi.builder : real(name)
  const its = await startedRound({
    script: STRAIGHT,
    choice: { everybody: 'pi', people: {} },
    builderNamed,
    autoBuild: true,
    ...options,
  })
  return { ...its, did: pi.did, builderNamed }
}
const builderOf = (h: H, id: string) => h.store.latestRun(id)?.builder
const caps = (h: H) =>
  h.sessionStarts.map(({ options }) => (options as Builder['limits']).capUsd)
const changes = (h: H, id: string) =>
  h.store
    .listTrace(h.store.latestRun(id)!.id)
    .map(({ entry }) => entry as { kind: string })
    .filter(({ kind }) => kind === 'builder')
const campus = (h: H, id: string) => said(h, id).filter(({ kind }) => kind === 'campus')
const press = (h: H, id: string, token = TOKEN) =>
  h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, token)

/** What pi's proxy tells of an answer: from then on pi may have written something. */
const answers = ({ desk }: Turn) =>
  desk.modelAnswered({
    ...{ model: CAPABLE_MODEL, costUsd: 1, fallback: false },
    ...{ firstWordMs: 10, longestQuietMs: 10, status: 200 },
  })
const withdrawn = () => new ModelError('MODEL_KEY_REFUSED', 401)
const endReason = (n: number) => (n === 0 ? 'models_withdrawn' : null)

describe('a piece of work on an app that may not use pi’s model', () => {
  it('is ours’ from its first moment, with ours’ own cap, and pi is never opened', async () => {
    const { h, id, did } = await round(writes, { models: CAMPUS })
    await untilStatus(h, id, 'done')
    expect(did).toEqual([])
    expect(builderOf(h, id)).toBe('ours')
    expect(leadPrompts(h).length).toBeGreaterThan(0)
    // pi's, which could not serve: ended before the next is asked for, with nothing spent on it.
    expect(caps(h)).toEqual([10, 2])
    expect(h.ended[0]).toBe('session-1')
    expect(h.models.map(({ model }) => model)).toEqual(['default-chat-onprem'])
    expect(h.store.latestRun(id)?.detail?.cap).toMatchObject({ wholeUsd: 2 })
    // One row for us, and for them what they are told today.
    expect(changes(h, id)).toMatchObject([
      { kind: 'builder', from: 'pi', to: 'ours', offered: 'default-chat-onprem' },
    ])
    expect(campus(h, id)).toHaveLength(1)
    expect(JSON.stringify(said(h, id))).not.toMatch(/\bpi\b|ours|builder|default-chat/)
  })

  it('begins no second session once they have pressed Stop', async () => {
    let letGo = () => {}
    const ending = new Promise<void>((resolve) => (letGo = resolve))
    const { h, id } = await round(writes, { models: CAMPUS, ending: () => ending })
    await until(
      () => h.ended.length === 1,
      () => h.did,
    )
    h.rounds.stop(h.store.getConversation(id, ALICE.id)!)
    letGo()
    await until(
      () => !h.hub.busy(id),
      () => h.did,
    )
    expect(viewOf(h, id)?.status).toBe('stopped')
    expect(caps(h)).toEqual([10])
  })

  it('goes on with the session it has, when that one was given no more than ours may spend', async () => {
    const { h, id } = await round(writes, { models: CAMPUS, gives: () => 2 })
    await untilStatus(h, id, 'done')
    expect(builderOf(h, id)).toBe('ours')
    expect(caps(h)).toEqual([10])
  })

  it('is ours’ on default-chat too, and nothing is said of a model at UBC', async () => {
    const { h, id } = await round(writes, { models: ['default-chat', 'default-embed'] })
    await untilStatus(h, id, 'done')
    expect(builderOf(h, id)).toBe('ours')
    expect(campus(h, id)).toEqual([])
  })

  it('is pi’s where the model is offered, with one session', async () => {
    const { h, id, did } = await round(writes)
    await untilStatus(h, id, 'done')
    expect(did).toEqual(['open 1', 'go 1', 'close 1'])
    expect(builderOf(h, id)).toBe('pi')
    expect(caps(h)).toEqual([10])
    expect(changes(h, id)).toEqual([])
  })

  it('with no model that we build with, is the same refusal as ever, and changes no hands', async () => {
    const { h, id } = await round(writes, { models: ['default-embed'] })
    await untilStatus(h, id, 'needs-you')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code: 'BUILD_MODEL_NONE' })
    expect(builderOf(h, id)).toBe('pi')
  })

  it('stays ours’ when its next session cannot be had, and after a restart', async () => {
    const { h, id, builderNamed } = await round(writes, {
      models: CAMPUS,
      startFails: (n) => (n === 1 ? new PlatformRefusal('X_REFUSED', 409) : undefined),
    })
    await untilStatus(h, id, 'needs-you')
    expect(builderOf(h, id)).toBe('ours')
    const after = harness(
      {
        ...{ script: STRAIGHT, choice: { everybody: 'pi', people: {} }, builderNamed },
        ...{ autoBuild: true, sessionIds: 'after', models: CAMPUS },
      },
      h.file,
    )
    after.rounds.interruptedOnBoot()
    press(after, id, NEW_TOKEN)
    await untilStatus(after, id, 'done')
    expect(builderOf(after, id)).toBe('ours')
    expect(caps(after)).toEqual([2])
    expect(changes(after, id)).toHaveLength(1)
  })
})

describe('the model goes once the work has begun', () => {
  it('in line for a room, with nothing written: it is ours’, by itself, and the wait is over', async () => {
    let at = Date.parse('2026-12-30T10:00:00.000Z')
    const { h, id } = await round(
      () => {
        throw new RoomWait({ kind: 'line', place: 2 })
      },
      {
        modelsOf: withdrawnAfterOne,
        now: () => new Date(at),
        waits: { pollMs: 60_000, buildMs: 60_000, draftMs: 60_000, lineMs: 20 },
      },
    )
    await until(
      () => viewOf(h, id)?.needs?.kind === 'line',
      () => viewOf(h, id),
    )
    // Its session is about to end, so the next try has another: which no longer has the model.
    at += 230 * 60_000
    await untilStatus(h, id, 'done')
    expect(builderOf(h, id)).toBe('ours')
    expect(changes(h, id)).toHaveLength(1)
    expect(campus(h, id)).toHaveLength(1)
    expect(h.store.latestRun(id)?.detail).toMatchObject({ waited: null, needs: null })
  })

  /** The platform narrows the live session where it is, and the room refuses the model that it no longer holds. */
  const NARROWED: Partial<Options> = {
    modelsOf: withdrawnAfterOne,
    narrowed: (n) => (n === 0 ? CAMPUS : undefined),
  }
  const REFUSED = new PlatformRefusal('ROOM_MODEL_NOT_HELD', 409)
  const LINE = new RoomWait({ kind: 'line', place: 2 })
  const SOON = { pollMs: 60_000, buildMs: 60_000, draftMs: 60_000, lineMs: 20 }

  it.each([
    ['in line for a room', [LINE, REFUSED]],
    ['between the session’s start and the room', [REFUSED]],
  ])(
    'narrowed %s, with nothing made: it is ours’, with nothing to press and no problem',
    async (_, met) => {
      const { h, id } = await round(
        ({ turn }) => {
          throw met[turn - 1] ?? REFUSED
        },
        { ...NARROWED, waits: SOON },
      )
      await untilStatus(h, id, 'done')
      expect(builderOf(h, id)).toBe('ours')
      expect([changes(h, id).length, campus(h, id).length]).toEqual([1, 1])
      expect(caps(h).at(-1)).toBe(2)
      expect(h.store.latestRun(id)?.detail?.waited ?? null).toBeNull()
      expect(problems(h)).toEqual([])
      expect(shown(h).filter((one) => ['refused', 'withdrawn'].includes(one))).toEqual([])
    },
  )

  it('in line, and ours’ own session cannot be had at first: the line is over once it can', async () => {
    const { h, id } = await round(
      ({ turn }) => {
        throw turn === 1 ? LINE : REFUSED
      },
      {
        ...NARROWED,
        waits: SOON,
        // pi's, the one that shows what the app may use, and then ours', which meets an outage.
        startFails: (n) => (n === 2 ? away() : undefined),
      },
    )
    await untilStatus(h, id, 'done')
    expect(builderOf(h, id)).toBe('ours')
    // Nothing can begin while the platform is away; and then it is at work, and says so.
    expect(shown(h)).toEqual(['working', 'line', 'rooms', 'working', 'done'])
    expect(waitsIn(h, id)).toHaveLength(2)
    expect(h.store.latestRun(id)?.detail).toMatchObject({ waited: null, needs: null })
    expect(problems(h)).toEqual([])
  })

  it('withdrawn before pi had an answer: it is ours’, with nothing to press', async () => {
    const { h, id } = await round(
      () => {
        throw withdrawn()
      },
      { modelsOf: withdrawnAfterOne, endReason },
    )
    await untilStatus(h, id, 'done')
    expect(builderOf(h, id)).toBe('ours')
    expect(shown(h)).toEqual(['working', 'done'])
    // Never more than ours may spend, though pi's first session had more to give.
    expect(caps(h).at(-1)).toBe(2)
  })

  it.each([
    ['pi had an answer', false, answers],
    ['pi had begun in its place', true, ({ desk }: Turn) => desk.keepPlace('its')],
  ])(
    'withdrawn once %s: the work stays pi’s, since what is unsaved is in its room alone',
    async (_, begun, before) => {
      const { h, id } = await round(
        (turn) => {
          if (turn.turn > 1) throw REFUSED
          before(turn)
          throw withdrawn()
        },
        { modelsOf: withdrawnAfterOne, endReason },
        begun,
      )
      await untilStatus(h, id, 'needs-you')
      expect(viewOf(h, id)?.needs).toEqual({ kind: 'withdrawn' })
      press(h, id)
      await until(
        () => viewOf(h, id)?.needs?.kind === 'refused',
        () => viewOf(h, id),
      )
      expect(viewOf(h, id)?.needs).toEqual({
        kind: 'refused',
        code: 'ROOM_MODEL_NOT_HELD',
      })
      expect(builderOf(h, id)).toBe('pi')
      expect(changes(h, id)).toEqual([])
    },
  )
})

describe('pi on the models that keep everything at UBC', () => {
  const PIS = real('pi').asks
  const AT_UBC = ['default-chat-onprem', 'ubc-qwen-27b', 'default-embed']

  it('builds an app that may use no other, with the best of them, and says so once', async () => {
    const models: string[] = []
    const { h, id, did } = await round(
      async (turn) => {
        models.push(turn.desk.model.name)
        return writes(turn)
      },
      { models: AT_UBC },
      false,
      PIS,
    )
    await untilStatus(h, id, 'done')
    expect(did).toEqual(['open 1', 'go 1', 'close 1'])
    expect([builderOf(h, id), models, caps(h)]).toEqual(['pi', ['ubc-qwen-27b'], [10]])
    expect([changes(h, id).length, campus(h, id).length]).toEqual([0, 1])
  })

  it('goes on with one, in its own place, once the large model is withdrawn in the middle of its work', async () => {
    const models: string[] = []
    const { h, id } = await round(
      async (turn) => {
        models.push(turn.desk.model.name)
        if (turn.turn > 1) return writes(turn)
        answers(turn)
        turn.desk.keepPlace('its')
        throw withdrawn()
      },
      { modelsOf: (n) => (n === 0 ? LARGE : AT_UBC), endReason },
      true,
      PIS,
    )
    await untilStatus(h, id, 'needs-you')
    // They are told, and asked: what Carry on then does is what the card says.
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'withdrawn' })
    expect(h.store.latestRun(id)?.place).toBe('its')
    press(h, id)
    await untilStatus(h, id, 'done')
    expect([builderOf(h, id), models]).toEqual(['pi', [CAPABLE_MODEL, 'ubc-qwen-27b']])
    expect(changes(h, id)).toEqual([])
    expect(problems(h)).toEqual([])
  })
})
