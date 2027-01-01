import { describe, expect, it, vi } from 'vitest'
import { RoomWait } from '../builders/rooms.js'
import { ModelError } from '../model/client.js'
import { PlatformRefusal } from '../platform/refusal.js'
import type { DrawEvents } from './drawer.js'
import { draws, drawingRoom, IDEAS, type PiScript } from './room.testing.js'

const thrown = (work: Promise<unknown>) =>
  work.then(
    (said) => {
      throw new Error(`it answered ${String(said)}`)
    },
    (error: unknown) => error,
  )
const BUDGET = '429: {"message":"Budget has been exceeded!","type":"budget_exceeded"}'
/** One that stays until it is ended, once the ideas are there. */
const stays: PiScript = async (pi) => {
  if (pi.design === 'ideas') return draws(pi)
  await pi.ended
}
const isDrawn = (one: string) => one.startsWith('drawn')
const isLost = (one: string) => one.startsWith('lost')

describe('Stop', () => {
  it('ends all three and what they started, within 5 seconds, and the room is stopped', async () => {
    const room = await drawingRoom(stays)
    const drawing = room.draw()
    await expect.poll(() => room.alive.length, { timeout: 10_000 }).toBe(3)
    const pressed = performance.now()
    room.wants.stop = true
    expect(await drawing).toBe('stopped')
    expect(performance.now() - pressed).toBeLessThan(5_000)
    expect(room.alive).toEqual([])
    expect(room.told.filter((one) => isDrawn(one) || isLost(one))).toEqual([])
    const asked = room.pis.length
    await expect.poll(room.runs).toBe(false)
    expect(room.pis).toHaveLength(asked)
  }, 20_000)

  it('before the room is open, and as the ideas are had', async () => {
    const room = await drawingRoom(async (pi) => {
      await pi.ended
    })
    room.wants.stop = true
    expect(await room.draw()).toBe('stopped')
    expect(room.pis).toEqual([])
    room.wants.stop = false
    const drawing = room.draw()
    await expect.poll(() => room.alive.length, { timeout: 10_000 }).toBe(1)
    room.wants.stop = true
    expect(await drawing).toBe('stopped')
    expect(room.alive).toEqual([])
  })
})

describe('what its model says', () => {
  it('the money is spent: it is thrown as a round has it, never as lost; and what was drawn stands', async () => {
    const room = await drawingRoom((pi) => {
      if (pi.design === 'ideas' || pi.design === 'two') return draws(pi)
      pi.door({
        status: 429,
        heard: {
          ...{ firstWordMs: null, longestQuietMs: null, status: 429 },
          refused: 'budget_exceeded',
        },
      })
      return { error: BUDGET }
    })
    const error = await thrown(room.draw())
    expect(error).toBeInstanceOf(ModelError)
    expect(error).toMatchObject({ code: 'MODEL_BUDGET_EXHAUSTED', status: 429 })
    expect(room.told.filter(isDrawn)).toEqual(['drawn two'])
    expect(room.told.filter(isLost)).toEqual([])
    expect(
      room.told.filter((one) => one === 'heard default-chat-large 429'),
    ).toHaveLength(2)
    // Each was asked once: nothing is asked again on money that is not there.
    expect(room.pis).toHaveLength(4)
  })

  it('one is refused: the others go on to their end, and are handed over before it is thrown', async () => {
    const room = await drawingRoom(async (pi) => {
      if (pi.design === 'one') return { error: BUDGET }
      if (pi.design !== 'ideas')
        await expect
          .poll(() => room.alive.map(({ design }) => design))
          .not.toContain('one')
      return draws(pi)
    })
    expect(await thrown(room.draw())).toMatchObject({ code: 'MODEL_BUDGET_EXHAUSTED' })
    expect(room.told.filter(isDrawn).sort()).toEqual(['drawn three', 'drawn two'])
  })

  it('refused as it looked once more, with every page there: it is drawn, and nothing is thrown', async () => {
    const room = await drawingRoom((pi) => {
      draws(pi)
      return pi.design === 'ideas' ? undefined : { error: BUDGET }
    })
    expect(await room.draw()).toBe('done')
    expect(room.told.filter(isDrawn)).toHaveLength(3)
  })

  it.each([
    [
      'nobody answered',
      '503: no',
      { firstWordMs: null, status: 503 },
      'MODEL_UNREACHABLE',
      null,
    ],
    [
      'an answer broke off',
      'terminated',
      { firstWordMs: 9, status: 502 },
      'MODEL_UNREACHABLE',
      false,
    ],
    [
      'it was quiet too long',
      'terminated',
      { firstWordMs: 9, status: 504 },
      'MODEL_STALLED',
      false,
    ],
    [
      'the key has ended',
      '401: no',
      { firstWordMs: null, status: 401, refused: 'expired_key' },
      'MODEL_KEY_REFUSED',
      null,
    ],
  ])('%s: thrown as that', async (_, error, heard, code, fallback) => {
    const room = await drawingRoom((pi) => {
      pi.door({ heard: { longestQuietMs: null, ...heard } })
      return { error }
    })
    expect(await thrown(room.draw())).toMatchObject({
      name: 'ModelError',
      code,
      fallback,
    })
    expect(room.pis).toHaveLength(1)
    expect(room.told.filter(isLost)).toEqual([])
  })

  it('a failure at the door is another conversation’s: this one’s own words decide', async () => {
    const room = await drawingRoom(
      async (pi) => {
        if (pi.design === 'ideas' || pi.design === 'three') return draws(pi)
        if (pi.design === 'two') {
          pi.door({ heard: { firstWordMs: null, longestQuietMs: null, status: 503 } })
          await pi.ended
          return
        }
        await expect.poll(() => room.told).toContain('heard default-chat-large 503')
        return { error: BUDGET }
      },
      { quietMs: 400 },
    )
    expect(await thrown(room.draw())).toMatchObject({ code: 'MODEL_BUDGET_EXHAUSTED' })
  })

  it('it gives no sign: pi is ended first, and then it is thrown as a stall', async () => {
    const room = await drawingRoom(stays, { quietMs: 150 })
    expect(await thrown(room.draw())).toMatchObject({ code: 'MODEL_STALLED' })
    expect(room.alive).toEqual([])
  })

  it('a program of pi’s own that never ends is no stall: pi is ended, and goes on', async () => {
    const room = await drawingRoom(
      async (pi) => {
        if (pi.design !== 'one' || pi.again > 0) return draws(pi)
        pi.say({ type: 'tool_execution_start', toolCallId: 'a', toolName: 'bash' })
        await pi.ended
      },
      { quietMs: 150, stuckMs: 50 },
    )
    expect(await room.draw()).toBe('done')
    expect(room.of('one')[1]!.into[0]).toBe('--session')
    expect(room.told.filter(isDrawn)).toHaveLength(3)
  })
})

describe('the room', () => {
  const ROOMS = { needs: { kind: 'rooms' } }

  it('none is free: our place in the line is thrown, and nothing is asked', async () => {
    const room = await drawingRoom(draws, { mock: { rooms: 'full' } })
    const error = await thrown(room.draw())
    expect(error).toBeInstanceOf(RoomWait)
    expect(error).toMatchObject({ needs: { kind: 'line', place: expect.any(Number) } })
    expect(room.pis).toEqual([])
  })

  it('stops in the middle: that wait is thrown, no design is lost, and each goes on later', async () => {
    const room = await drawingRoom(stays)
    const drawing = thrown(room.draw())
    await expect.poll(() => room.alive.length, { timeout: 10_000 }).toBe(3)
    await room.stops()
    const error = await drawing
    expect(error).toBeInstanceOf(RoomWait)
    expect(error).toMatchObject(ROOMS)
    expect(room.told.filter(isLost)).toEqual([])
    expect(room.pis).toHaveLength(4)
  })

  it('cannot say that a pi has gone: nothing goes on in its conversation, and the room is stopped', async () => {
    const room = await drawingRoom(
      (pi) => {
        if (pi.design === 'ideas') return draws(pi)
        room.ends.code = 1
        return { stop: 'length' }
      },
      { place: { calmMs: 300 } },
    )
    expect(await thrown(room.draw())).toMatchObject(ROOMS)
    expect(room.pis.filter(({ into }) => into[0] === '--session')).toEqual([])
    expect(await room.runs()).toBe(false)
  })

  it('its mirror cannot be reached: we wait, as for a room, and say nothing a stranger said', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const room = await drawingRoom(draws)
    room.npm.fails('ECONNREFUSED')
    const error = await thrown(room.draw())
    expect(error).toBeInstanceOf(RoomWait)
    expect(error).toMatchObject(ROOMS)
    expect(room.pis).toEqual([])
    const said = [...warned.mock.calls.flat(), ...room.log].join('\n')
    expect(said).toContain('The components could not be installed')
    expect(said).not.toMatch(/stranger|drawing-1/)
    warned.mockRestore()
  })

  it.each(['ETARGET', 'E404'])(
    'npm has no such version of the components (%s): a fault of ours is thrown, and never a wait',
    async (code) => {
      const room = await drawingRoom(draws)
      room.npm.fails(code)
      const error = await thrown(room.draw())
      expect(error).toEqual(new Error('npm has no such version of the components'))
      expect(room.pis).toEqual([])
    },
  )

  it('refuses us: the platform’s own refusal is thrown', async () => {
    const room = await drawingRoom(draws)
    const refusal = new PlatformRefusal('ROOM_TOO_LARGE', 409)
    const rooms = { ...room.orders().rooms, open: () => Promise.reject(refusal) }
    expect(await thrown(room.draw({ rooms }))).toBe(refusal)
  })
})

describe('a mistake of ours', () => {
  it.each(['latest', '^0.5.6', '0.5', '0.5.6; rm -rf /', '0.5.6\n', '', '--force'])(
    'a version that is none is thrown before a room is opened: %j',
    async (components) => {
      const room = await drawingRoom(draws)
      await expect(room.draw({ components })).rejects.toThrow('not a version')
      expect(await room.isThere()).toBe(false)
    },
  )

  it('the same work twice at once: the second is refused, and the first goes on', async () => {
    let goOn = () => {}
    const waits = new Promise<void>((done) => (goOn = done))
    const room = await drawingRoom(async (pi) => {
      await waits
      return draws(pi)
    })
    const first = room.draw()
    await expect(room.draw()).rejects.toThrow('this drawing is under way')
    goOn()
    expect(await first).toBe('done')
    expect(await room.draw({ ideas: IDEAS, done: ['one', 'two', 'three'] })).toBe('done')
  })

  const fault = new Error('the store is shut')
  const fails = () => {
    throw fault
  }
  it.each<[string, Partial<DrawEvents>]>([
    ['the ideas', { ideas: fails }],
    ['a conversation', { session: fails }],
    ['a design', { drawn: fails }],
    ['an answer', { heard: fails }],
    ['whether they pressed Stop', { stopped: fails }],
  ])(
    'whoever is told of %s throws: that is thrown on, with nothing left running',
    async (_, events) => {
      const room = await drawingRoom(async (pi) => {
        pi.door()
        draws(pi)
        if (pi.design === 'two') await pi.ended
      })
      expect(await thrown(room.draw({}, events))).toBe(fault)
      expect(room.alive).toEqual([])
    },
  )
})
