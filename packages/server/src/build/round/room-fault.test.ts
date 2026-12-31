import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest'
import { RoomWait } from '../../builders/rooms.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import { WAITS } from '../rounds.js'
import { ALICE, BASE, TOKEN, until, untilStatus, viewOf } from '../testing/harness.js'
import {
  away,
  begun,
  down,
  LINE,
  NEVER,
  none,
  pause,
  problems,
  QUICK,
  ROOMS,
  shown,
  waiting,
  waitsIn,
  WHILE,
} from '../testing/room-waits.js'

/**
 * A FAULT THAT PASSES ENDS NOBODY'S WAIT: they were told that nothing is needed of them. The waits themselves are in
 * room-wait.test.ts.
 */

const START = Date.parse('2026-12-30T10:00:00.000Z')
const MINUTE = 60_000
const MODEL = { kind: 'unreachable', what: 'model', resumes: true }
const refusal = (code: string, status: number) => () =>
  new PlatformRefusal(code, status, 'req-1')
/** `openAgentRoom` asks the gateway whose a key is, at every call. */
const gateway = refusal('AI_BACKEND_UNAVAILABLE', 503)
const internal = refusal('INTERNAL', 500)
const codes = (h: Parameters<typeof problems>[0]) => problems(h).map(({ code }) => code)

let warned: MockInstance<typeof console.warn>
beforeEach(() => {
  warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})
afterEach(() => warned.mockRestore())
const logged = (code: string) =>
  warned.mock.calls.flat().filter((line) => String(line).includes(code)).length

/** Answers that each come so much later than the one before them. */
function clock() {
  let at = START
  return {
    now: () => new Date(at),
    after: (ms: number, answer: Error | typeof waiting) => async () => {
      at += ms
      if (answer instanceof Error) throw answer
      return answer
    },
    pass: (ms: number) => void (at += ms),
  }
}

describe('our models’ gateway away as a room is asked for', () => {
  it('at a first asking: the wait for our models begins, in its own words, and goes on by itself', async () => {
    const { h, id, needs } = await begun([gateway(), gateway(), 'room'], {
      waits: { ...QUICK, againMs: [30] },
    })
    await needs('unreachable')
    expect(viewOf(h, id)).toMatchObject({ status: 'needs-you', needs: MODEL })
    expect(viewOf(h, id)?.reference).not.toBeNull()
    await untilStatus(h, id, 'done')
    expect(codes(h)).toEqual(['MODEL_UNREACHABLE'])
    expect(problems(h)[0]).toMatchObject({ platform_request_id: 'req-1' })
    expect(waitsIn(h, id)).toEqual([])
  })

  it('while a model is waited for already: the same wait, and one problem', async () => {
    const { h, id } = await begun(['room', gateway(), gateway(), 'room'], {
      work: [down()],
      waits: { ...QUICK, againMs: [5] },
    })
    await untilStatus(h, id, 'done')
    expect(shown(h)).toEqual(['working', 'unreachable', 'done'])
    expect(codes(h)).toEqual(['MODEL_UNREACHABLE'])
  })

  it('in line, while the place may still be ours: in line still, asked every 5 seconds, and nothing is said', async () => {
    const { h, id } = await begun([waiting, gateway(), gateway(), waiting, 'room'])
    await untilStatus(h, id, 'done')
    expect(shown(h)).toEqual(['working', 'line', 'working', 'done'])
    expect(problems(h)).toEqual([])
    expect(waitsIn(h, id)).toMatchObject([{ on: 'line', ended: 'room' }])
  })

  it('in line, for longer than a place is kept: the wait for our models, with its own tries', async () => {
    const { now, after } = clock()
    const { h, id, needs, opens } = await begun(
      [waiting, after(20_000, gateway()), after(20_000, gateway())],
      { now },
    )
    await needs('unreachable')
    expect(viewOf(h, id)?.needs).toEqual(MODEL)
    expect(shown(h)).toEqual(['working', 'line', 'unreachable'])
    expect(waitsIn(h, id)).toEqual([
      { kind: 'wait', on: 'line', ms: 40_000, ended: 'other' },
    ])
    await pause(WHILE)
    expect(opens).toHaveLength(3)
  })

  it('and then a place again, and the gateway away again: one problem, and the line is not of the models’ day', async () => {
    const { now, after } = clock()
    const { h, id, asked } = await begun(
      [
        ...[gateway(), waiting, after(MINUTE, waiting)],
        ...[after(MINUTE, gateway()), gateway()],
      ],
      { now, waits: { ...QUICK, againMs: [5, 5, NEVER] } },
    )
    await asked(5)
    expect(shown(h)).toEqual(['working', 'unreachable', 'line', 'unreachable'])
    expect(viewOf(h, id)).toMatchObject({ needs: MODEL })
    expect(viewOf(h, id)?.reference).not.toBeNull()
    expect(codes(h)).toEqual(['MODEL_UNREACHABLE'])
    expect(h.store.latestRun(id)!.detail!.away).toMatchObject({
      since: now().toISOString(),
      tries: 3,
    })
  })

  it('with no room to be had until then: it is our models that they wait for now', async () => {
    const { h, needs } = await begun([none(), gateway()])
    await needs('unreachable')
    expect(shown(h)).toEqual(['working', 'rooms', 'unreachable'])
  })

  it.each([
    ['AI_CATALOGUE_DISABLED', 'MODEL_NOT_AVAILABLE'],
    ['AI_CATALOGUE_EMPTY', 'AI_CATALOGUE_EMPTY'],
    ['AI_UNMAPPED', 'AI_UNMAPPED'],
  ])('at a first asking %s is what it is as a session starts: %s', async (code, as) => {
    const asked = await begun([refusal(code, 503)()])
    await asked.needs('refused')
    expect(viewOf(asked.h, asked.id)?.needs).toEqual({ kind: 'refused', code: as })
  })
})

describe('any other fault that passes, at a try of ours', () => {
  it.each([
    ['INTERNAL', 500],
    ['RATE_LIMITED', 429],
    ['AI_UNMAPPED', 503],
    ['AI_CATALOGUE_DISABLED', 503],
  ])('in line, %s: in line still, and nothing is said', async (code, status) => {
    const { h, id } = await begun([
      ...[waiting, refusal(code, status)(), refusal(code, status)()],
      'room',
    ])
    await untilStatus(h, id, 'done')
    expect(shown(h)).toEqual(['working', 'line', 'working', 'done'])
    expect(problems(h)).toEqual([])
  })

  it('in line, SOURCE_GIT_FAILED as the app is read: the same', async () => {
    const { h, id } = await begun([waiting, 'room'], {
      tree: (n) => {
        // Asked for twice each time.
        if (n > 1 && n < 6) throw refusal('SOURCE_GIT_FAILED', 409)()
        return { commitSha: BASE }
      },
    })
    await untilStatus(h, id, 'done')
    expect(shown(h)).toEqual(['working', 'line', 'working', 'done'])
    expect(logged('SOURCE_GIT_FAILED')).toBe(1)
  })

  it('but an app whose files another driver keeps is refused at once, as it begins and at a try of ours', async () => {
    for (const first of [1, 2]) {
      const { h, id } = await begun([waiting, 'room'], {
        tree: (n) => {
          if (n >= first) throw refusal('SOURCE_PROVIDER_MISMATCH', 409)()
          return { commitSha: BASE }
        },
      })
      await until(
        () => viewOf(h, id)?.needs?.kind === 'refused',
        () => viewOf(h, id),
      )
      expect(viewOf(h, id)).toMatchObject({
        needs: { kind: 'refused', code: 'SOURCE_PROVIDER_MISMATCH' },
        reference: expect.stringMatching(/^[0-9A-F]{4}-/),
      })
      // Read once, unlike git's own failure, and nothing is tried again.
      const reads = h.trees()
      await new Promise((resolve) => setTimeout(resolve, 40))
      expect([h.trees(), h.hub.busy(id)]).toEqual([reads, false])
      expect(reads).toBe(first)
    }
  })

  it('for longer than a place is kept: we cannot start just now, and it is asked ever later', async () => {
    const { now, after } = clock()
    const { h, id, asked, opens } = await begun(
      [waiting, after(20_000, internal()), after(20_000, internal()), internal()],
      { now },
    )
    await asked(4)
    expect(viewOf(h, id)).toMatchObject({ needs: ROOMS, reference: null })
    expect(shown(h)).toEqual(['working', 'line', 'rooms'])
    await pause(WHILE)
    expect(opens).toHaveLength(4)
    expect(problems(h)).toEqual([])
  })

  it('our log has its code once a wait, and again in another wait', async () => {
    const { h, id } = await begun(
      [
        ...[waiting, internal(), internal(), waiting, internal()],
        'room',
        ...[waiting, internal()],
        'room',
      ],
      { work: [new PlatformRefusal('SOMETHING_ELSE', 409)] },
    )
    await until(
      () => viewOf(h, id)?.needs?.kind === 'refused' && !h.hub.busy(id),
      () => viewOf(h, id),
    )
    expect(logged('INTERNAL')).toBe(1)
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await untilStatus(h, id, 'done')
    expect(logged('INTERNAL')).toBe(2)
  })

  it('and in a wait that comes after a room was had and lost, with no press between them', async () => {
    const { h, id } = await begun([waiting, internal(), 'room', internal(), 'room'], {
      work: [new RoomWait(ROOMS)],
      waits: { ...QUICK, againMs: [5] },
    })
    await untilStatus(h, id, 'done')
    expect(logged('INTERNAL')).toBe(2)
  })

  it('while a model is waited for: that wait goes on, with its words and its one problem', async () => {
    const { h, id } = await begun(['room', internal(), 'room'], {
      work: [down()],
      waits: { ...QUICK, againMs: [5] },
    })
    await untilStatus(h, id, 'done')
    expect(shown(h)).toEqual(['working', 'unreachable', 'done'])
    expect(codes(h)).toEqual(['MODEL_UNREACHABLE'])
  })

  it('with no wait before it: refused, as ever', async () => {
    const { h, needs } = await begun([internal()])
    await needs('refused')
    expect(codes(h)).toEqual(['INTERNAL'])
  })

  it('once there was a room: refused, as ever', async () => {
    const { h, needs } = await begun([waiting, 'room'], { work: [internal()] })
    await needs('refused')
    expect(codes(h)).toEqual(['INTERNAL'])
  })

  it('a refusal that is meant, in line: refused at once', async () => {
    const { h, id, needs, opens } = await begun([
      waiting,
      refusal('ROOM_IMAGE_NOT_ALLOWED', 409)(),
    ])
    await needs('refused')
    expect(viewOf(h, id)?.needs).toMatchObject({ code: 'ROOM_IMAGE_NOT_ALLOWED' })
    expect(opens).toHaveLength(2)
  })
})

describe('a fault that has been the only answer for an hour', () => {
  const often = { ...QUICK, againMs: [1] }

  it('is an hour, for real', () => {
    expect(WAITS).toMatchObject({ faultMs: 60 * MINUTE })
  })

  it.each([
    ['in line', [waiting], []],
    ['while a model is waited for', ['room' as const], [down()]],
  ])('%s: refused, with its reference, and no more tries', async (_, first, work) => {
    const { now, after } = clock()
    const { h, id, needs, opens } = await begun(
      [
        ...[...first, after(5 * MINUTE, internal()), after(59 * MINUTE, internal())],
        after(MINUTE, internal()),
      ],
      { now, waits: often, work },
    )
    await needs('refused')
    expect(viewOf(h, id)?.needs).toEqual({ kind: 'refused', code: 'INTERNAL' })
    expect(viewOf(h, id)?.reference).not.toBeNull()
    expect(problems(h).at(-1)).toMatchObject({
      ...{ code: 'INTERNAL', platform_request_id: 'req-1' },
    })
    await pause(WHILE)
    expect(opens).toHaveLength(4)
  })

  it.each([
    ['a place in the line', waiting],
    ['no room to be had', none()],
    ['the platform away', away()],
    ['another fault', refusal('RATE_LIMITED', 429)()],
  ])('but any other answer begins the hour anew: %s', async (_, other) => {
    const { now, after } = clock()
    const { h, id } = await begun(
      [
        ...[waiting, internal(), after(59 * MINUTE, internal()), other],
        ...[after(MINUTE, internal()), after(59 * MINUTE, internal())],
        'room',
      ],
      { now, waits: often },
    )
    await untilStatus(h, id, 'done')
    expect(problems(h)).toEqual([])
  })

  it('carried on after it: an hour of its own', async () => {
    const { now, after } = clock()
    const { h, id, needs, asked } = await begun(
      [
        ...[waiting, internal(), after(60 * MINUTE, internal())],
        ...[waiting, internal(), waiting],
      ],
      { now },
    )
    await needs('refused')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await asked(6)
    expect(viewOf(h, id)?.needs).toEqual(LINE)
    expect(logged('INTERNAL')).toBe(2)
  })
})
