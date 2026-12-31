import { describe, expect, it, vi } from 'vitest'
import { stateFrame } from '../../api/events.js'
import { holderOf, waitsOnOthersOf, waitsOnPerson } from '../../api/line-state.js'
import { RoomWait } from '../../builders/rooms.js'
import { ModelError } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import { dumpAll } from '../../store/testing.js'
import { WAITS } from '../rounds.js'
import {
  ALICE,
  BASE,
  harness,
  held,
  NEW_TOKEN,
  PROJECT,
  TOKEN,
  until,
  untilStatus,
  viewOf,
} from '../testing/harness.js'
import {
  LINE,
  ROOMS,
  waiting,
  none,
  away,
  down,
  roomBuilder,
  QUICK,
  NEVER,
  begun,
  problems,
  rowsOf,
  waitsIn,
  shown,
  pause,
  WHILE,
} from '../testing/room-waits.js'

/** THE PERSON WHO WAITS FOR A ROOM: what they are told, and how a wait goes on and ends. Its session: room-session.test.ts. */

describe('in line for a room', () => {
  it('they are told so, with no problem and no press; and it starts by itself once there is a room', async () => {
    const free = held<void>()
    const { h, id, asked } = await begun([
      waiting,
      waiting,
      waiting,
      async () => free.promise,
    ])
    await until(
      () => viewOf(h, id)?.needs !== null,
      () => viewOf(h, id),
    )
    const view = viewOf(h, id)!
    expect(view).toMatchObject({ status: 'needs-you', needs: LINE, reference: null })
    expect(view.steps.map((s) => s.state)).not.toContain('halted')
    const run = h.store.latestRun(id)!
    expect(waitsOnOthersOf(run)).toBe('platform')
    const conversation = h.store.getConversation(id, ALICE.id)!
    expect(waitsOnPerson(conversation, run, false)).toBe(false)
    // A change that waits behind it stays behind it.
    expect(holderOf(h.store, PROJECT.id, () => false)?.id).toBe(id)
    free.resolve()
    await asked(4)
    await untilStatus(h, id, 'done')
    expect(shown(h)).toEqual(['working', 'line', 'working', 'done'])
    expect(problems(h)).toEqual([])
    expect(h.sessionStarts).toHaveLength(1)
  })

  it('asks again every 5 seconds, and the same for the first try when there is none to be had', () => {
    expect(WAITS).toMatchObject({ lineMs: 5_000 })
  })

  it('the page stops saying it as soon as there is a room, and not at the model’s first answer', async () => {
    const answer = held<void>()
    const { h, id } = await begun([waiting, 'room'], { work: [answer.promise] })
    await until(
      () => shown(h).at(-1) === 'working' && shown(h).includes('line'),
      () => shown(h),
    )
    expect(viewOf(h, id)).toMatchObject({ needs: null, status: 'working' })
    answer.resolve()
    await untilStatus(h, id, 'done')
  })

  it('what a try costs: the tree, and the asking; no row, no write and no frame', async () => {
    const { h, id, asked, opens } = await begun([waiting])
    await asked(2)
    await until(
      () => !h.hub.busy(id),
      () => h.did,
    )
    const run = h.store.latestRun(id)!.id
    const before = {
      rows: rowsOf(h, id).length,
      frames: h.frames.length,
      did: h.did.length,
    }
    const saved = vi.spyOn(h.store, 'saveRun')
    const kept = dumpAll(h.file)
    const from = opens.length
    await asked(from + 5)
    await until(
      () => !h.hub.busy(id),
      () => h.did,
    )
    expect(new Set(h.did.slice(before.did).map((d) => d.split(' ')[0]))).toEqual(
      new Set(['getTree']),
    )
    expect(h.did.length - before.did).toBeLessThanOrEqual(opens.length - from + 1)
    expect(rowsOf(h, id)).toHaveLength(before.rows)
    expect(h.frames).toHaveLength(before.frames)
    expect(saved).not.toHaveBeenCalled()
    expect(dumpAll(h.file)).toEqual(kept)
    // The first leg's alone: the app's events are listened to again once there is a room.
    expect(h.watches.map((w) => w.closed)).toEqual([true])
    expect(h.store.latestRun(id)!.id).toBe(run)
    expect(problems(h)).toEqual([])
  })

  it('somebody else’s commit while it waits is read, and the work begins on it', async () => {
    const other = 'e'.repeat(40)
    let head = BASE
    const { h, id, asked } = await begun([waiting, waiting, waiting, 'room'], {
      tree: (n) => {
        if (n === 3) head = other
        return { commitSha: head }
      },
    })
    await asked(4)
    await untilStatus(h, id, 'done')
    expect(h.commits.map((c) => c.baseCommit)).toEqual([other])
    expect(h.did.filter((d) => d === 'getFile package.json')).toHaveLength(2)
    // The first leg's, and the one with a room: not the try's that read it.
    expect(h.watches).toHaveLength(2)
  })

  it('the page closed: it starts by itself all the same; and one opened meanwhile, by any owner, reads of the line', async () => {
    const free = held<void>()
    const { h, id, asked, needs } = await begun([waiting, () => free.promise])
    const page = vi.fn()
    const leave = h.hub.subscribe(id, page, ALICE.id)
    await needs('line')
    leave()
    page.mockClear()
    const conversation = h.store.getConversation(id, ALICE.id)!
    expect(stateFrame(h.store, conversation, h.hub.doing)).toMatchObject({
      round: { status: 'needs-you', needs: LINE },
    })
    free.resolve()
    await asked(2)
    await untilStatus(h, id, 'done')
    expect(page).not.toHaveBeenCalled()
  })

  it('a new place in the line is kept, and says nothing else', async () => {
    const { h, id } = await begun([waiting, { state: 'waiting', place: 1 } as never])
    await until(
      () => (viewOf(h, id)?.needs as { place?: number } | null)?.place === 1,
      () => viewOf(h, id),
    )
    expect(waitsIn(h, id)).toEqual([])
  })
})

describe('no room to be had', () => {
  it('is said as that, tried again soon and then ever later, for as long as it takes', async () => {
    let at = Date.parse('2026-12-30T10:00:00.000Z')
    const { h, id, asked, opens } = await begun([none(), none(), none(), 'room'], {
      now: () => new Date(at),
      waits: { ...QUICK, againMs: [40, 80], awayMs: 1 },
    })
    await asked(1)
    expect(viewOf(h, id)).toMatchObject({
      status: 'needs-you',
      needs: ROOMS,
      reference: null,
    })
    // No day's limit, nor any.
    at += 48 * 60 * 60_000
    const from = Date.now()
    await asked(4)
    // 5, 40 and 80 ms.
    expect(Date.now() - from).toBeGreaterThanOrEqual(100)
    await untilStatus(h, id, 'done')
    expect(opens).toHaveLength(4)
    expect(shown(h)).toEqual(['working', 'rooms', 'working', 'done'])
    expect(problems(h)).toEqual([])
  })

  it('a room that is had, and lost before any answer came, each time: the tries come ever later all the same', async () => {
    const { h, id, asked, opens } = await begun(['room'], {
      work: Array.from({ length: 9 }, () => new RoomWait(ROOMS)),
      waits: { ...QUICK, againMs: [NEVER] },
    })
    await asked(2)
    await pause(WHILE)
    expect(opens).toHaveLength(2)
    expect(viewOf(h, id)?.needs).toEqual(ROOMS)
  })

  it('and then in line: the one sentence, and then the other', async () => {
    const { h, id } = await begun([none(), waiting, 'room'])
    await untilStatus(h, id, 'done')
    expect(shown(h)).toEqual(['working', 'rooms', 'line', 'working', 'done'])
    expect(waitsIn(h, id)).toMatchObject([
      { on: 'rooms', ended: 'other' },
      { on: 'line', ended: 'room' },
    ])
  })
})

describe('a wait for a room is no sign of a model, nor of the platform', () => {
  const MODEL = { kind: 'unreachable', what: 'model', resumes: true }

  it('in line, then a room, then a model that is away: that wait begins there, with its own problem', async () => {
    let at = Date.parse('2026-12-30T10:00:00.000Z')
    const { h, id, needs, asked } = await begun([waiting, 'room'], {
      work: [down()],
      now: () => new Date((at += 1000)),
    })
    await asked(2)
    await needs('unreachable')
    expect(viewOf(h, id)?.needs).toEqual(MODEL)
    expect(shown(h)).toEqual(['working', 'line', 'working', 'unreachable'])
    expect(problems(h).map((p) => p.code)).toEqual(['MODEL_UNREACHABLE'])
    expect(viewOf(h, id)?.reference).not.toBeNull()
    expect(h.store.latestRun(id)?.detail).toMatchObject({ away: { tries: 1 } })
  })

  it('in line, then a room, then a model that says nothing: theirs to carry on, as on a first try', async () => {
    const { h, id, needs, opens } = await begun([waiting, 'room'], {
      work: [new ModelError('MODEL_STALLED', null, null)],
    })
    await needs('stalled')
    expect(viewOf(h, id)?.needs).not.toHaveProperty('resumes')
    expect(problems(h)).toHaveLength(1)
    await pause(WHILE)
    expect(opens).toHaveLength(2)
  })

  it('in line, then a room, then the platform away under the work: the wait for the platform, and it goes on', async () => {
    const { h, id } = await begun([waiting, 'room'], {
      work: [away()],
      waits: { ...QUICK, soonMs: [5] },
    })
    await untilStatus(h, id, 'done')
    expect(shown(h)).toEqual([
      ...['working', 'line', 'working', 'unreachable', 'working', 'done'],
    ])
    expect(problems(h)).toHaveLength(1)
  })

  it.each(['as the app is read', 'as a room is asked for'])(
    'in line, then the platform away %s, once: it is in line still, and nothing is said',
    async (when) => {
      let failing = true
      const reads = when === 'as the app is read'
      const { h, id } = await begun(
        reads ? [waiting, 'room'] : [waiting, away(), 'room'],
        {
          tree: (n) => {
            if (reads && n === 2 && failing) {
              failing = false
              throw away()
            }
            return { commitSha: BASE }
          },
        },
      )
      await untilStatus(h, id, 'done')
      expect(shown(h)).toEqual(['working', 'line', 'working', 'done'])
      expect(problems(h)).toEqual([])
      expect(waitsIn(h, id)).toMatchObject([{ on: 'line', ended: 'room' }])
    },
  )

  it('in line, then the platform away for ten seconds: asked every 5 seconds all the while, and nothing is said', async () => {
    let at = Date.parse('2026-12-30T10:00:00.000Z')
    const { h, id } = await begun([waiting, 'room'], {
      now: () => new Date(at),
      tree: (n) => {
        if (n === 1 || n > 4) return { commitSha: BASE }
        at += 3_500
        throw away()
      },
    })
    await untilStatus(h, id, 'done')
    expect(shown(h)).toEqual(['working', 'line', 'working', 'done'])
  })

  it('in line, then the platform away for longer than a place is kept: we cannot start; and it is asked ever later', async () => {
    let at = Date.parse('2026-12-30T10:00:00.000Z')
    const { h, id, needs } = await begun([waiting], {
      now: () => new Date(at),
      tree: (n) => {
        if (n === 1) return { commitSha: BASE }
        at += 11_000
        throw away()
      },
    })
    await needs('rooms')
    // 11 and 22 s were in line still; at 33 it is not, and one more try comes soon.
    await until(
      () => h.trees() === 5 && !h.hub.busy(id),
      () => h.trees(),
    )
    await pause(WHILE)
    expect(h.trees()).toBe(5)
    expect(shown(h)).toEqual(['working', 'line', 'rooms'])
    expect(problems(h)).toEqual([])
  })

  it.each([
    ['soon after a place was given', 0, ['working', 'line', 'working', 'done']],
    [
      'when the place was lost',
      31_000,
      ['working', 'line', 'rooms', 'line', 'rooms', 'working', 'done'],
    ],
  ])(
    'two lone faults with a place between them, %s: each is tried again soon',
    async (_, later, says) => {
      let at = Date.parse('2026-12-30T10:00:00.000Z')
      const fails = async () => {
        at += later
        throw none()
      }
      const { h, id } = await begun([waiting, fails, waiting, fails, 'room'], {
        now: () => new Date(at),
      })
      await untilStatus(h, id, 'done')
      expect(shown(h)).toEqual(says)
    },
  )

  it('the 5 seconds are counted from the last asking, and not from the end of a slow try', async () => {
    let at = Date.parse('2026-12-30T10:00:00.000Z')
    const slow = async () => {
      at += NEVER
      return waiting
    }
    const { h, id } = await begun([slow, 'room'], {
      waits: { ...QUICK, lineMs: NEVER },
      now: () => new Date(at),
    })
    await untilStatus(h, id, 'done')
    expect(shown(h)).toEqual(['working', 'line', 'working', 'done'])
  })

  it('a try that fails at once, long after the last asking, does not bring the next at once', async () => {
    let at = Date.parse('2026-12-30T10:00:00.000Z')
    const { h, asked } = await begun([waiting], {
      waits: { ...QUICK, lineMs: 40 },
      now: () => new Date(at),
      tree: (n) => {
        if (n > 1) throw away()
        return { commitSha: BASE }
      },
    })
    await asked(1)
    at += 10_000
    await pause(300)
    expect(h.trees()).toBeGreaterThan(2)
    expect(h.trees()).toBeLessThan(12)
  })

  it('the platform away before there was any wait for a room: the wait for the platform, which gives way to a line', async () => {
    const { h, id } = await begun([away(), away(), waiting, 'room'], {
      waits: { ...QUICK, soonMs: [5, 5] },
    })
    await untilStatus(h, id, 'done')
    expect(shown(h).slice(-5)).toEqual([
      ...['unreachable', 'working', 'line', 'working', 'done'],
    ])
    expect(problems(h)).toHaveLength(1)
  })

  it('a model that is away, then in line, then away again: one wait for the model, one problem', async () => {
    const start = Date.parse('2026-12-30T10:00:00.000Z')
    let at = start
    const { h, id, asked } = await begun(['room', waiting, 'room'], {
      work: [down(), down()],
      waits: { ...QUICK, againMs: [30, NEVER] },
      now: () => new Date(at++),
    })
    await asked(1)
    const { reference } = viewOf(h, id)!
    expect(reference).not.toBeNull()
    await until(
      () => viewOf(h, id)?.needs?.kind === 'line',
      () => viewOf(h, id),
    )
    // A problem of the models’ is none of the line’s.
    expect(viewOf(h, id)?.reference).toBeNull()
    await asked(3)
    expect(shown(h)).toEqual(['working', 'unreachable', 'line', 'working', 'unreachable'])
    expect(viewOf(h, id)).toMatchObject({ needs: MODEL, reference })
    expect(problems(h)).toHaveLength(1)
    const kept = h.store.latestRun(id)!.detail!.away!
    expect(kept.tries).toBe(2)
    expect(Date.parse(kept.since) - start).toBeLessThan(50)
  })

  it('a model that is away, then a day in line, then away again: that day is not counted as the models’', async () => {
    let at = Date.parse('2026-12-30T10:00:00.000Z')
    const DAY = 24 * 60 * 60_000
    const { h, id, asked } = await begun(
      ['room', waiting, async () => void (at += DAY), 'room'],
      {
        work: [down(), down()],
        waits: { ...QUICK, againMs: [5, NEVER], awayMs: DAY },
        now: () => new Date(at),
      },
    )
    await asked(3)
    expect(viewOf(h, id)?.needs).toEqual(MODEL)
    expect(h.store.latestRun(id)!.detail!.away).toMatchObject({
      since: new Date(at).toISOString(),
      tries: 2,
    })
  })

  it('a model that is away: a room at the next try does not end that wait, nor does its silence', async () => {
    const { h, id, asked } = await begun(['room'], {
      work: [down(), new ModelError('MODEL_STALLED', null, null), down()],
      waits: { ...QUICK, againMs: [5, 5, NEVER] },
    })
    await asked(3)
    expect(shown(h)).toEqual(['working', 'unreachable'])
    expect(viewOf(h, id)?.needs).toEqual(MODEL)
    expect(problems(h)).toHaveLength(1)
  })

  it('a model that is away, in line, a room, and then silent: still the wait for the model', async () => {
    const { h, id, asked } = await begun(['room', waiting, 'room'], {
      work: [down(), new ModelError('MODEL_STALLED', null, null)],
      waits: { ...QUICK, againMs: [5, NEVER] },
    })
    await asked(3)
    expect(viewOf(h, id)?.needs).toEqual(MODEL)
    expect(problems(h)).toHaveLength(1)
  })
})

describe('the ends of a wait', () => {
  it.each([
    ['line', waiting],
    ['rooms', none()],
  ] as const)(
    'by a room: a row says which wait, and how long (%s)',
    async (on, answer) => {
      let at = Date.parse('2026-12-30T10:00:00.000Z')
      const { h, id } = await begun([answer, async () => void (at += 61_000)], {
        now: () => new Date(at),
      })
      await untilStatus(h, id, 'done')
      expect(waitsIn(h, id)).toEqual([{ kind: 'wait', on, ms: 61_000, ended: 'room' }])
    },
  )

  it('by Stop, between two tries: nothing is asked after it, the session is ended, and a row says how long', async () => {
    let at = Date.parse('2026-12-30T10:00:00.000Z')
    const { h, id, conversation, asked, opens } = await begun([waiting], {
      waits: { ...QUICK, lineMs: 30 },
      now: () => new Date(at),
    })
    await asked(1)
    at += 9_000
    h.rounds.stop(conversation)
    expect(viewOf(h, id)?.status).toBe('stopped')
    const did = h.did.length
    await pause(WHILE)
    expect(opens).toHaveLength(1)
    expect(h.did.slice(did).filter((d) => !d.startsWith('endAgent'))).toEqual([])
    expect(h.ended).toEqual(['session-1'])
    expect(waitsIn(h, id)).toEqual([
      { kind: 'wait', on: 'line', ms: 9_000, ended: 'stopped' },
    ])
    expect(holderOf(h.store, PROJECT.id, () => false)).toBeUndefined()
  })

  it('by Stop, in the middle of a try: at once; nothing is asked after it, and the room it got is stopped', async () => {
    const answer = held<void>()
    const { h, id, conversation, opens, platform } = await begun([
      waiting,
      () => answer.promise,
    ])
    await until(
      () => opens.length === 2,
      () => h.did,
    )
    h.rounds.stop(conversation)
    expect(viewOf(h, id)?.status).toBe('stopped')
    answer.resolve()
    await until(
      () => !h.hub.busy(id),
      () => h.did,
    )
    await pause(WHILE)
    expect(opens).toHaveLength(2)
    expect([...platform.kept.values()].map(({ runs }) => runs)).toEqual([false])
    expect(viewOf(h, id)?.status).toBe('stopped')
    expect(waitsIn(h, id)).toMatchObject([{ on: 'line', ended: 'stopped' }])
    expect(h.commits).toEqual([])
  })

  it('by Stop, while a try reads the app: no room is asked for', async () => {
    const tree = held<void>()
    const { h, id, conversation, opens } = await begun([waiting], {
      tree: async (n) => {
        if (n === 2) await tree.promise
        return { commitSha: BASE }
      },
    })
    await until(
      () => h.trees() === 2,
      () => h.did,
    )
    h.rounds.stop(conversation)
    tree.resolve()
    await until(
      () => !h.hub.busy(id),
      () => h.did,
    )
    await pause(WHILE)
    expect(opens).toHaveLength(1)
  })

  it('their token refused: a new one is asked for, and with it the work takes a place again', async () => {
    const { h, id, needs, asked, opens } = await begun([waiting], {
      tree: (n) => {
        if (n === 2) throw new PlatformRefusal('UNAUTHENTICATED', 401)
        return { commitSha: BASE }
      },
    })
    await needs('token')
    expect(h.tokens.get(id)).toBeUndefined()
    expect(waitsIn(h, id)).toMatchObject([{ on: 'line', ended: 'other' }])
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, NEW_TOKEN)
    await asked(2)
    expect(opens.at(-1)!.token).toBe(NEW_TOKEN)
    await needs('line')
  })

  it('carried on by hand while it waits: one next try, not two', async () => {
    const { h, id, asked, opens } = await begun([waiting], {
      waits: { ...QUICK, lineMs: 60 },
    })
    await asked(1)
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await asked(2)
    await pause(20)
    expect(opens).toHaveLength(2)
    await pause(70)
    expect(opens).toHaveLength(3)
  })

  it('its app deleted: nothing more is asked, and nothing thrown', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { h, conversation, asked, opens } = await begun([waiting], {
      waits: { ...QUICK, lineMs: 20 },
    })
    await asked(1)
    h.rounds.stop(conversation)
    h.store.forgetApp(PROJECT.id)
    await pause(WHILE)
    expect([opens.length, errors.mock.calls]).toEqual([1, []])
    errors.mockRestore()
  })

  it.each([
    ['line', waiting],
    ['rooms', none()],
  ] as const)(
    'by our server that restarted (%s): nothing is promised; Carry on takes a new place',
    async (on, answer) => {
      const { h, id, asked, opens } = await begun([answer], {
        waits: { ...QUICK, lineMs: NEVER },
      })
      await asked(1)
      const after = harness(
        {
          script: {},
          sessionIds: 'after',
          autoBuild: true,
          builder: roomBuilder([]),
          waits: { ...QUICK, againMs: [NEVER] },
        },
        h.file,
      )
      after.rounds.interruptedOnBoot()
      expect(viewOf(after, id)).toMatchObject({
        status: 'needs-you',
        needs: { kind: 'token' },
        reference: null,
      })
      expect(waitsIn(after, id)).toMatchObject([{ on, ended: 'restart' }])
      await pause(30)
      expect(opens).toHaveLength(1)
      expect(after.did).toEqual([])
      after.rounds.carryOn(after.store.getConversation(id, ALICE.id)!, NEW_TOKEN)
      await untilStatus(after, id, 'done')
      expect(waitsIn(after, id)).toHaveLength(1)
    },
  )
})
