import { describe, expect, it, vi } from 'vitest'
import type { Desk } from '../builders/builder.js'
import type { RoomAsk, Rooms } from '../builders/rooms.js'
import { PlatformRefusal } from '../platform/refusal.js'
import type { PlatformRooms } from '../platform/rooms.js'
import { dumpAll } from '../store/testing.js'
import { roomsFor, roomsWithNoDesk, runsInTurn } from './desk-rooms.js'
import { ROOM_TOKEN_REFUSED } from './round/endings.js'
import { atTheDesk } from './testing/at-the-desk.js'
import {
  ALICE,
  NEW_TOKEN,
  PROJECT,
  TOKEN,
  held,
  startedRound,
  until,
  untilStatus,
} from './testing/harness.js'
import { pretend } from './testing/pretend.js'
import { pretendRooms } from './testing/rooms.js'

const ASK: RoomAsk = { image: 'agent', agentModel: 'default-chat', level: 'low' }
const ENDED = 'the model session has ended'
const FILES = [{ path: 'server.js', bytes: Buffer.from('1') }]
const LIMIT = { kind: 'limit', reason: null } as const
/** Long enough for every promise that has nothing to wait for. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 5))

/** The work of a finished run, with no desk. */
const RUN = { token: TOKEN, projectId: PROJECT.id, run: 'run-1' }
/** The room it left, running. */
const left = (platform: ReturnType<typeof pretendRooms>) =>
  platform.kept.set('run-1', { id: 'room-9', runs: true })

describe('what our side fills in', () => {
  it('open is given the run as its work, and the session and key of now; the builder has no id', async () => {
    const platform = pretendRooms()
    let run = ''
    await atTheDesk(
      async (desk) => {
        run = desk.run
        // Whatever a builder adds, whose room it is stays ours to say.
        const more = { ...ASK, work: 'another', sessionId: 'another', key: 'another' }
        expect(await desk.rooms().open(more)).toEqual({ state: 'new' })
        expect(await desk.rooms().open(ASK)).toEqual({ state: 'as-it-was' })
      },
      { rooms: platform.rooms },
    )
    const whole = { ...ASK, work: run, sessionId: 'session-1', key: 'sk-test-key-1' }
    expect(platform.calls).toEqual([
      ['open', TOKEN, PROJECT.id, whole],
      ['open', TOKEN, PROJECT.id, whole],
    ])
  })

  it('every other call is on the room that open made', async () => {
    const platform = pretendRooms()
    const on = () => undefined
    await atTheDesk(
      async (desk) => {
        const rooms = desk.rooms()
        await rooms.open(ASK)
        await rooms.set({ level: 'high' })
        await rooms.put('workspace', FILES)
        rooms.run(['pi'])
        rooms.door(4, on)
        expect(await rooms.runs()).toBe(true)
        await rooms.rest()
        expect(await rooms.runs()).toBe(false)
      },
      { rooms: platform.rooms },
    )
    expect(platform.calls.slice(1)).toEqual([
      ['set', TOKEN, 'room-1', { level: 'high' }],
      ['put', TOKEN, 'room-1', 'workspace', FILES],
      ['run', TOKEN, 'room-1', ['pi']],
      ['door', TOKEN, 'room-1', 4, on],
      ['runs', TOKEN, 'room-1'],
      ['rest', TOKEN, 'room-1'],
      ['runs', TOKEN, 'room-1'],
    ])
  })

  it('a new session: its key and the new token; and no key, session or room is stored or sent', async () => {
    const platform = pretendRooms()
    const { builder, did } = pretend(async ({ desk }) => {
      await desk.rooms().open(ASK)
      return LIMIT
    })
    const { h, id, conversation } = await startedRound({
      script: {},
      builder,
      rooms: platform.rooms,
    })
    await untilStatus(h, id, 'needs-you')
    h.rounds.stop(conversation)
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, NEW_TOKEN)
    await until(
      () => did.includes('close 2') && !h.hub.busy(id),
      () => did,
    )
    expect(platform.calls).toEqual([
      ['open', TOKEN, PROJECT.id, expect.objectContaining({ key: 'sk-test-key-1' })],
      [
        'open',
        NEW_TOKEN,
        PROJECT.id,
        expect.objectContaining({ key: 'sk-test-key-2', sessionId: 'session-2' }),
      ],
    ])
    expect(platform.kept.size).toBe(1)
    const all = JSON.stringify([dumpAll(h.file), h.frames])
    expect(all).not.toMatch(/sk-test-key|room-1/)
  })

  it('the token is the one of each call', async () => {
    const platform = pretendRooms()
    const rooms: Rooms[] = []
    const { builder } = pretend(async ({ desk }) => {
      rooms.push(desk.rooms())
      await rooms[0]!.rest()
      return LIMIT
    })
    const { h, id } = await startedRound({ script: {}, builder, rooms: platform.rooms })
    await untilStatus(h, id, 'needs-you')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, NEW_TOKEN)
    await until(
      () => rooms.length === 2 && !h.hub.busy(id),
      () => rooms.length,
    )
    expect(platform.calls.map(([, token]) => token)).toEqual([TOKEN, NEW_TOKEN])
  })
})

describe('before a room is known', () => {
  it('run and door throw, and runs is false, with nothing asked', async () => {
    const platform = pretendRooms()
    left(platform)
    const rooms = roomsWithNoDesk(platform.rooms, RUN)
    expect(() => rooms.run(['pi'])).toThrow('no room')
    expect(() => rooms.door(0, () => undefined)).toThrow('no room')
    expect(await rooms.runs()).toBe(false)
    expect(platform.calls).toEqual([])
  })

  it('rest, remove, set and put look for it by the run’s id, and once', async () => {
    const platform = pretendRooms()
    left(platform)
    const rooms = roomsWithNoDesk(platform.rooms, RUN)
    await Promise.all([
      rooms.set({ inDoubt: true }),
      rooms.put('job', FILES),
      rooms.rest(),
    ])
    await rooms.remove()
    expect(platform.calls).toEqual([
      ['find', TOKEN, PROJECT.id, 'run-1'],
      ['set', TOKEN, 'room-9', { inDoubt: true }],
      ['put', TOKEN, 'room-9', 'job', FILES],
      ['rest', TOKEN, 'room-9'],
      ['remove', TOKEN, 'room-9'],
    ])
    expect(platform.kept.size).toBe(0)
  })

  it('with none, rest and remove do nothing, and set and put throw', async () => {
    const platform = pretendRooms()
    const rooms = roomsWithNoDesk(platform.rooms, RUN)
    await rooms.rest()
    await rooms.remove()
    await expect(rooms.set({ level: 'low' })).rejects.toThrow('no room')
    await expect(rooms.put('home', FILES)).rejects.toThrow('no room')
    expect(new Set(platform.did())).toEqual(new Set(['find']))
  })

  it('a search that was refused is thrown, and made again by the next', async () => {
    let asked = 0
    const platform = pretendRooms((real) => ({
      find: async (...whose) => {
        if (++asked === 1) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
        return real.find(...whose)
      },
    }))
    left(platform)
    const rooms = roomsWithNoDesk(platform.rooms, RUN)
    await expect(rooms.rest()).rejects.toMatchObject({ code: 'PLATFORM_UNAVAILABLE' })
    await rooms.rest()
    expect(platform.did()).toEqual(['find', 'find', 'rest'])
  })
})

describe('for work that is no round’s', () => {
  it('the room has the name we give it, and the token and the session of now', async () => {
    const platform = pretendRooms()
    const now: { token: string; session: { id: string; key: string } | null } = {
      token: TOKEN,
      session: { id: 'session-1', key: 'sk-test-key-1' },
    }
    const rooms = roomsFor(platform.rooms, {
      token: () => now.token,
      projectId: PROJECT.id,
      work: 'drawing-1',
      session: () => now.session,
    })
    expect(await rooms.open(ASK)).toEqual({ state: 'new' })
    Object.assign(now, {
      token: NEW_TOKEN,
      session: { id: 'session-2', key: 'sk-test-key-2' },
    })
    expect(await rooms.open(ASK)).toEqual({ state: 'as-it-was' })
    const whole = { ...ASK, work: 'drawing-1' }
    expect(platform.calls).toEqual([
      [
        ...['open', TOKEN, PROJECT.id],
        { ...whole, sessionId: 'session-1', key: 'sk-test-key-1' },
      ],
      [
        ...['open', NEW_TOKEN, PROJECT.id],
        { ...whole, sessionId: 'session-2', key: 'sk-test-key-2' },
      ],
    ])
    now.session = null
    await expect(rooms.open(ASK)).rejects.toThrow(ENDED)
    await rooms.remove()
    expect(platform.kept.size).toBe(0)
  })
})

describe('with no desk', () => {
  it('open always throws, and asks for nothing', async () => {
    const platform = pretendRooms()
    await expect(roomsWithNoDesk(platform.rooms, RUN).open(ASK)).rejects.toThrow(ENDED)
    expect(platform.calls).toEqual([])
  })
})

describe('an open that brings no room', () => {
  it('forbidden: said by a code of ours, since it is the token’s; from any other call it stays as it is', async () => {
    const forbidden = () => Promise.reject(new PlatformRefusal('FORBIDDEN', 403, 'req-1'))
    const platform = pretendRooms(() => ({
      ...{ open: forbidden, find: forbidden, rest: forbidden, set: forbidden },
    }))
    await atTheDesk(
      async (desk) => {
        const rooms = desk.rooms()
        await expect(rooms.open(ASK)).rejects.toMatchObject({
          ...{ code: ROOM_TOKEN_REFUSED, status: 403, requestId: 'req-1' },
        })
        const others = [rooms.rest(), rooms.set({ level: null })]
        for (const other of others)
          await expect(other).rejects.toMatchObject({ code: 'FORBIDDEN' })
      },
      { rooms: platform.rooms },
    )
  })

  it.each([
    ['AI_BACKEND_UNAVAILABLE', { name: 'ModelError', code: 'MODEL_UNREACHABLE' }],
    ['AI_CATALOGUE_DISABLED', { name: 'ModelError', code: 'MODEL_NOT_AVAILABLE' }],
    ['AI_CATALOGUE_EMPTY', { name: 'PlatformRefusal', code: 'AI_CATALOGUE_EMPTY' }],
    ['AI_UNMAPPED', { name: 'PlatformRefusal', code: 'AI_UNMAPPED' }],
  ])('refused by %s: as the start of a session is', async (code, as) => {
    const refused = new PlatformRefusal(code, 503, 'req-1')
    const platform = pretendRooms(() => ({ open: () => Promise.reject(refused) }))
    await atTheDesk(
      async (desk) => {
        await expect(desk.rooms().open(ASK)).rejects.toMatchObject({
          ...{ ...as, status: 503, requestId: 'req-1' },
        })
      },
      { rooms: platform.rooms },
    )
  })

  it('waiting has its place; refused is thrown; and the next one opens', async () => {
    let asked = 0
    const platform = pretendRooms((real) => ({
      open: async (...whose) => {
        asked++
        if (asked === 1) return { state: 'waiting', place: 3 }
        if (asked === 2) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
        return real.open(...whose)
      },
    }))
    await atTheDesk(
      async (desk) => {
        const rooms = desk.rooms()
        expect(await rooms.open(ASK)).toEqual({ state: 'waiting', place: 3 })
        expect(() => rooms.run(['pi'])).toThrow('no room')
        await expect(rooms.open(ASK)).rejects.toMatchObject({
          code: 'PLATFORM_UNAVAILABLE',
        })
        expect(await rooms.open(ASK)).toEqual({ state: 'new' })
        rooms.run(['pi'])
      },
      { rooms: platform.rooms },
    )
    expect(platform.did()).toEqual(['open', 'open', 'open', 'run'])
  })
})

describe('calls that overlap', () => {
  /** A desk whose platform answers `open` only when it is let. */
  async function whileOpening(
    work: (rooms: Rooms, answered: () => void) => Promise<void>,
  ) {
    const answer = held<void>()
    const platform = pretendRooms((real) => ({
      open: async (...whose) => {
        await answer.promise
        return real.open(...whose)
      },
    }))
    await atTheDesk((desk) => work(desk.rooms(), () => answer.resolve()), {
      rooms: platform.rooms,
    })
    return platform
  }

  it('rest and remove called while it opens are done on the room it makes', async () => {
    const platform = await whileOpening(async (rooms, answered) => {
      const all = [rooms.open(ASK), rooms.rest(), rooms.remove()]
      await settled()
      answered()
      await Promise.all(all)
    })
    expect(platform.did()).toEqual(['open', 'rest', 'remove'])
    expect(platform.kept.size).toBe(0)
  })

  it('set and put wait for it, and look for nothing', async () => {
    const platform = await whileOpening(async (rooms, answered) => {
      const all = [rooms.open(ASK), rooms.set({ level: 'low' }), rooms.put('job', FILES)]
      await settled()
      answered()
      await Promise.all(all)
    })
    expect(platform.did()).toEqual(['open', 'set', 'put'])
  })

  it('an open called while it is stopped comes after, so the room is left running', async () => {
    const stopping = held<void>()
    const platform = pretendRooms((real) => ({
      rest: async (...room) => {
        await stopping.promise
        return real.rest(...room)
      },
    }))
    await atTheDesk(
      async (desk) => {
        const rooms = desk.rooms()
        await rooms.open(ASK)
        const both = [rooms.rest(), rooms.open(ASK)]
        await settled()
        stopping.resolve()
        await Promise.all(both)
        expect(await rooms.runs()).toBe(true)
      },
      { rooms: platform.rooms },
    )
  })

  it('a long put holds up no rest', async () => {
    const sent = held<void>()
    const platform = pretendRooms(() => ({ put: () => sent.promise }))
    left(platform)
    const rooms = roomsWithNoDesk(platform.rooms, RUN)
    const putting = rooms.put('workspace', FILES)
    await rooms.rest()
    expect(platform.kept.get('run-1')?.runs).toBe(false)
    sent.resolve()
    await putting
  })
})

describe('two bindings of one run', () => {
  /** A platform whose `rest` or `remove` answers only when it is let. */
  function slow(what: 'rest' | 'remove') {
    const answer = held<void>()
    const platform = pretendRooms((real) => ({
      [what]: async (token: string, id: string) => {
        await answer.promise
        return real[what](token, id)
      },
    }))
    return { platform, answered: () => answer.resolve() }
  }

  it('a rest that an old leg waited for no more is over before the next leg opens', async () => {
    const { platform, answered } = slow('rest')
    let desk: Desk | undefined
    const { builder, did } = pretend(
      async (turn) => {
        desk = turn.desk
        await desk.rooms().open(ASK)
        return LIMIT
      },
      {
        close: async () => {
          // As pi does: nobody waits for it.
          if (did.includes('close 2')) return
          void desk!.rooms().rest()
        },
      },
    )
    const { h, id } = await startedRound({ script: {}, builder, rooms: platform.rooms })
    await untilStatus(h, id, 'needs-you')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => did.includes('go 2'),
      () => did,
    )
    await settled()
    expect(platform.did()).toEqual(['open', 'rest'])
    answered()
    await until(
      () => did.includes('close 2') && !h.hub.busy(id),
      () => did,
    )
    expect(platform.did()).toEqual(['open', 'rest', 'open'])
    expect([...platform.kept.values()]).toEqual([{ id: 'room-1', runs: true }])
  })

  it('a remove with no desk is over before a desk opens, and one called as it opens comes after', async () => {
    const { platform, answered } = slow('remove')
    await atTheDesk(
      async (desk) => {
        const over = { ...RUN, run: desk.run }
        const rooms = desk.rooms()
        await rooms.open(ASK)
        const first = [roomsWithNoDesk(platform.rooms, over).remove(), rooms.open(ASK)]
        await settled()
        expect(platform.did()).toEqual(['open', 'find', 'remove'])
        answered()
        await Promise.all(first)
        // Its own, and not the one it had before.
        rooms.run(['pi'])
        expect(platform.calls.at(-1)?.[2]).toBe('room-2')
        await Promise.all([
          rooms.open(ASK),
          roomsWithNoDesk(platform.rooms, over).remove(),
        ])
      },
      { rooms: platform.rooms },
    )
    expect(platform.did().slice(3)).toEqual(['open', 'run', 'open', 'find', 'remove'])
    expect(platform.kept.size).toBe(0)
  })

  it('another run waits for none of it, and nothing is kept of a run whose turns are over', async () => {
    const { platform, answered } = slow('rest')
    left(platform)
    const resting = roomsWithNoDesk(platform.rooms, RUN).rest()
    await roomsWithNoDesk(platform.rooms, { ...RUN, run: 'run-2' }).rest()
    await settled()
    expect(runsInTurn(platform.rooms)).toEqual(['run-1'])
    answered()
    await resting
    await settled()
    expect(runsInTurn(platform.rooms)).toEqual([])
  })
})

describe('a room that went while its id was known', () => {
  /** A desk that knows a room, which somebody else has taken away. */
  async function gone(work: (rooms: Rooms) => Promise<void>) {
    const platform = pretendRooms()
    await atTheDesk(
      async (desk) => {
        await desk.rooms().open(ASK)
        await roomsWithNoDesk(platform.rooms, { ...RUN, run: desk.run }).remove()
        await work(desk.rooms())
        // The dead id is known no more.
        expect(() => desk.rooms().run(['pi'])).toThrow('no room')
      },
      { rooms: platform.rooms },
    )
    return platform.did().slice(3)
  }

  it.each(['rest', 'remove'] as const)(
    '%s finds none, and does nothing',
    async (what) => {
      expect(await gone((rooms) => rooms[what]())).toEqual([what, 'find'])
    },
  )

  it.each(['rest', 'remove'] as const)(
    '%s is done on the newer room, when the answer that named it was lost',
    async (what) => {
      let asked = 0
      const platform = pretendRooms((real) => ({
        open: async (...whose) => {
          const opened = await real.open(...whose)
          if (++asked === 2) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
          return opened
        },
      }))
      await atTheDesk(
        async (desk) => {
          const rooms = desk.rooms()
          await rooms.open(ASK)
          await roomsWithNoDesk(platform.rooms, { ...RUN, run: desk.run }).remove()
          await expect(rooms.open(ASK)).rejects.toThrow(PlatformRefusal)
          await rooms[what]()
        },
        { rooms: platform.rooms },
      )
      expect(platform.calls.at(-1)).toEqual([what, TOKEN, 'room-2'])
      expect([...platform.kept.values()].filter(({ runs }) => runs)).toEqual([])
    },
  )

  it('runs is false', async () => {
    expect(await gone(async (rooms) => expect(await rooms.runs()).toBe(false))).toEqual([
      'runs',
    ])
  })

  it.each([
    ['set', (rooms: Rooms) => rooms.set({ level: 'low' })],
    ['put', (rooms: Rooms) => rooms.put('job', FILES)],
  ] as const)('%s throws', async (what, call) => {
    const did = await gone((rooms) =>
      expect(call(rooms)).rejects.toMatchObject({ code: 'NOT_FOUND' }),
    )
    expect(did).toEqual([what])
  })

  it('a set that hears it late forgets no newer room', async () => {
    const answer = held<void>()
    const platform = pretendRooms(() => ({
      set: async () => {
        await answer.promise
        throw new PlatformRefusal('NOT_FOUND', 404)
      },
    }))
    await atTheDesk(
      async (desk) => {
        const rooms = desk.rooms()
        await rooms.open(ASK)
        const setting = rooms.set({ level: 'low' })
        await rooms.remove()
        await rooms.open(ASK)
        answer.resolve()
        await expect(setting).rejects.toMatchObject({ code: 'NOT_FOUND' })
        rooms.run(['pi'])
      },
      { rooms: platform.rooms },
    )
    expect(platform.calls.at(-1)?.[2]).toBe('room-2')
  })

  it('any other refusal of a rest is thrown, and the id is kept', async () => {
    const platform = pretendRooms(() => ({
      rest: () => Promise.reject(new PlatformRefusal('PLATFORM_UNAVAILABLE', null)),
    }))
    left(platform)
    const rooms = roomsWithNoDesk(platform.rooms, RUN)
    await expect(rooms.rest()).rejects.toMatchObject({ code: 'PLATFORM_UNAVAILABLE' })
    rooms.run(['pi'])
  })
})

describe('after remove', () => {
  it.each(['done', 'refused'])('that was %s, the id is forgotten', async (how) => {
    let removals = 0
    const platform = pretendRooms((real) => ({
      remove: async (...room) => {
        await real.remove(...room)
        // It went, and the answer was lost.
        if (how === 'refused' && ++removals === 1)
          throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
      },
    }))
    await atTheDesk(
      async (desk) => {
        const rooms = desk.rooms()
        await rooms.open(ASK)
        const removing = rooms.remove()
        if (how === 'done') await removing
        else await expect(removing).rejects.toThrow(PlatformRefusal)
        expect(() => rooms.run(['pi'])).toThrow('no room')
        expect(await rooms.runs()).toBe(false)
        await rooms.remove()
        expect(await rooms.open(ASK)).toEqual({ state: 'new' })
        rooms.run(['pi'])
      },
      { rooms: platform.rooms },
    )
    expect(platform.did()).toEqual(['open', 'remove', 'find', 'open', 'run'])
    expect(platform.calls.at(-1)?.[2]).toBe('room-2')
  })
})

describe('after Stop, and once close is called', () => {
  it.each(['Stop', 'close'])(
    'after %s open throws, with nothing asked; all else still works',
    async (when) => {
      const platform = pretendRooms()
      let desk: Desk | undefined
      const failed: unknown[] = []
      const { builder, did } = pretend(
        async (turn) => {
          desk = turn.desk
          await desk.rooms().open(ASK)
          if (when === 'close') return LIMIT
          await until(
            () => desk!.stopped(),
            () => 'not stopped',
          )
          return { kind: 'stopped' }
        },
        {
          close: async () => {
            const rooms = desk!.rooms()
            await rooms.open(ASK).catch((error: unknown) => failed.push(error))
            rooms.run(['kill'])
            rooms.door(0, () => undefined)
            await rooms.set({ inDoubt: true })
            await rooms.put('job', FILES)
            await rooms.rest()
            await rooms.remove()
          },
        },
      )
      const { h, id, conversation } = await startedRound({
        script: {},
        builder,
        rooms: platform.rooms,
      })
      await until(
        () => platform.calls.length > 0,
        () => did,
      )
      if (when === 'Stop') h.rounds.stop(conversation)
      await until(
        () => did.includes('close 1') && !h.hub.busy(id),
        () => did,
      )
      expect(failed).toEqual([new Error(ENDED)])
      expect(platform.did()).toEqual([
        'open',
        'run',
        'door',
        'set',
        'put',
        'rest',
        'remove',
      ])
    },
  )

  /** The work ends while the platform still makes the room, for a builder that never thinks of it again. */
  async function overWhileOpening(
    how: 'Stop' | 'close',
    answers: 'the room' | 'nothing' = 'the room',
    over: Partial<PlatformRooms> = {},
  ) {
    const answer = held<void>()
    const platform = pretendRooms((real) => ({
      open: async (...whose) => {
        await answer.promise
        const opened = await real.open(...whose)
        if (answers === 'nothing') throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
        return opened
      },
      ...over,
    }))
    const failed: unknown[] = []
    const { builder, did } = pretend(async ({ desk }) => {
      void desk
        .rooms()
        .open(ASK)
        .catch((error: unknown) => failed.push(error))
      if (how === 'close') return LIMIT
      await until(
        () => desk.stopped(),
        () => 'not stopped',
      )
      return { kind: 'stopped' }
    })
    const { h, id, conversation } = await startedRound({
      script: {},
      builder,
      rooms: platform.rooms,
    })
    await until(
      () => platform.calls.length === 1,
      () => did,
    )
    if (how === 'Stop') h.rounds.stop(conversation)
    await until(
      () => did.includes('close 1'),
      () => did,
    )
    await settled()
    // The next leg would have the same room: so this one is not over until its own is stopped.
    expect(h.hub.busy(id)).toBe(true)
    answer.resolve()
    await until(
      () => !h.hub.busy(id),
      () => platform.did(),
    )
    return { platform, failed }
  }

  it.each(['Stop', 'close'] as const)(
    '%s while it opens: the room it makes is stopped, and it throws',
    async (how) => {
      const { platform, failed } = await overWhileOpening(how)
      expect(platform.did()).toEqual(['open', 'rest'])
      expect([...platform.kept.values()]).toEqual([{ id: 'room-1', runs: false }])
      expect(failed).toEqual([new Error(ENDED)])
    },
  )

  it('one that could not be stopped is said in our log, by the code alone', async () => {
    const logged = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const { failed } = await overWhileOpening('Stop', 'the room', {
        rest: () => Promise.reject(new PlatformRefusal('PLATFORM_UNAVAILABLE', 503)),
      })
      expect(failed).toEqual([new Error(ENDED)])
      expect(logged.mock.calls).toEqual([
        ['A room opened as its work ended could not be stopped (PLATFORM_UNAVAILABLE).'],
      ])
    } finally {
      logged.mockRestore()
    }
  })

  it.each(['Stop', 'close'] as const)(
    '%s, and its answer was lost: it is looked for',
    async (how) => {
      const { platform, failed } = await overWhileOpening(how, 'nothing')
      expect(platform.did()).toEqual(['open', 'find', 'rest'])
      expect([...platform.kept.values()]).toEqual([{ id: 'room-1', runs: false }])
      expect(failed).toEqual([new Error(ENDED)])
    },
  )
})
