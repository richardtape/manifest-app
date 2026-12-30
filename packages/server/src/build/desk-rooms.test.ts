import { describe, expect, it } from 'vitest'
import type { Desk } from '../builders/builder.js'
import type { RoomAsk, Rooms } from '../builders/rooms.js'
import { PlatformRefusal } from '../platform/refusal.js'
import { dumpAll } from '../store/testing.js'
import { roomsWithNoDesk } from './desk-rooms.js'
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

describe('with no desk', () => {
  it('open always throws, and asks for nothing', async () => {
    const platform = pretendRooms()
    await expect(roomsWithNoDesk(platform.rooms, RUN).open(ASK)).rejects.toThrow(ENDED)
    expect(platform.calls).toEqual([])
  })
})

describe('an open that brings no room', () => {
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

  /** Stop pressed while the platform still makes the room, for a builder that never thinks of it again. */
  async function stoppedWhileOpening(answers: 'the room' | 'nothing') {
    const answer = held<void>()
    const platform = pretendRooms((real) => ({
      open: async (...whose) => {
        await answer.promise
        const opened = await real.open(...whose)
        if (answers === 'nothing') throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
        return opened
      },
    }))
    const failed: unknown[] = []
    const { builder, did } = pretend(async ({ desk }) => {
      void desk
        .rooms()
        .open(ASK)
        .catch((error: unknown) => failed.push(error))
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
    h.rounds.stop(conversation)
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

  it('pressed while it opens: the room it makes is stopped, and it throws', async () => {
    const { platform, failed } = await stoppedWhileOpening('the room')
    expect(platform.did()).toEqual(['open', 'rest'])
    expect([...platform.kept.values()]).toEqual([{ id: 'room-1', runs: false }])
    expect(failed).toEqual([new Error(ENDED)])
  })

  it('and so is one whose answer was lost: it is looked for', async () => {
    const { platform, failed } = await stoppedWhileOpening('nothing')
    expect(platform.did()).toEqual(['open', 'find', 'rest'])
    expect([...platform.kept.values()]).toEqual([{ id: 'room-1', runs: false }])
    expect(failed).toEqual([new Error(ENDED)])
  })
})
