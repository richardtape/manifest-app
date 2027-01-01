import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { cleanups, held } from '../../build/testing/fixtures.js'
import { CAPABLE_MODEL } from '../../model/client.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import type { PlatformRooms } from '../../platform/rooms.js'
import { NoRoom, RoomWait, type Rooms } from '../rooms.js'
import { roomHere } from './kit/room.env.mjs'
import { given, KEY, wait } from './place.testing.js'
import { A_STRANGERS, doorLine, pretendRoom } from './pretend-room.testing.js'
import { ROOM_TIMING } from './room-place.js'

/** WHAT ONLY A ROOM DOES, over the platform's own mock. What it promises as any place does: place-contract.test.ts. */

const KIT = '/opt/manifest-pi'
/** What the round makes its own wait of, and says no word of a model for. */
const wanted = { name: 'RoomWait', needs: { kind: 'rooms' } }
const FROM_NOW = Number.MAX_SAFE_INTEGER
/** All that an `up` asks for, in its order. */
const UP = [
  'open',
  `door after ${FROM_NOW}`,
  'put',
  'sh -c until [ -e /tmp/.fresh ]; do sleep 0.2; done',
  `node ${KIT}/ended.mjs --all`,
  `node ${KIT}/fresh.mjs`,
]
const failure = (call: Promise<unknown>) =>
  call.then(
    () => {
      throw new Error('it did not fail')
    },
    (error: unknown) => error,
  )
/** Until so many of what is waited for have come. */
const until = (what: () => number, many = 1) => expect.poll(what).toBe(many)

describe('up', () => {
  it('does the same for a room that is new, that runs, and that is woken: what ran there ends before pi’s folder is made', async () => {
    const { place, did } = await pretendRoom()
    const isUp = async (is: string) => {
      did.length = 0
      expect(await place.up('r1', given())).toBe(is)
      expect(did).toEqual(UP)
    }
    await isUp('new')
    await isUp('as-it-was')
    await place.rest('r1')
    await isUp('as-it-was')
  })

  it('asks for the room by our name for the image, with pi’s model and the level it is given', async () => {
    const { place, calls } = await pretendRoom()
    await place.up('r1', given())
    await place.up('r1', given({ level: 'high' }))
    const ask = { image: 'agent', agentModel: CAPABLE_MODEL }
    expect(calls.filter(([name]) => name === 'open')).toEqual([
      ['open', { ...ask, level: null }],
      ['open', { ...ask, level: 'high' }],
    ])
  })

  it('says where things are in a way that the kit reads, and the mirror that its lockfiles would name', async () => {
    const { place, read } = await pretendRoom()
    await place.up('r1', given())
    const folder = mkdtempSync(join(tmpdir(), 'room-place-'))
    cleanups.push(() => rmSync(folder, { recursive: true }))
    writeFileSync(join(folder, 'room.json'), read('/job/room.json')!)
    const room = roomHere(join(folder, 'room.json'))
    expect(room).toEqual({
      agentModels: 'http://door:4100/v1',
      appModels: 'http://door:4101/v1',
      mirror: 'http://door:4102/',
      database: 'mongodb://mongo:27017',
      models: null,
    })
    expect(place.mirror).toBe(room.mirror)
  })

  it('the key it is given goes nowhere: our side has the session’s own', async () => {
    const { place, calls, did, log } = await pretendRoom()
    await place.up('r1', given())
    place.run('r1', ['pi'])
    expect(JSON.stringify([calls, did, log.mock.calls])).not.toContain(KEY)
  })

  it('no room yet: it says so at once, and nothing is asked twice, stopped or listened to', async () => {
    const { place, did, listening, log } = await pretendRoom({ mock: { rooms: 'full' } })
    expect(await place.up('r1', given())).toEqual({ waiting: 1 })
    expect(did).toEqual(['open'])
    expect(listening()).toBe(0)
    expect(log).not.toHaveBeenCalled()
    expect(() => place.run('r1', ['pi'])).toThrow('not up')
  })

  it.each([
    ...['ROOMS_NOT_OFFERED', 'ROOM_ENGINE', 'ROOM_IMAGE_MISSING'],
    ...['ROOM_WALL_TOO_WEAK', 'ROOM_NOT_RUNNING', 'ROUTE_NOT_FOUND'],
  ])(
    'refused by %s: the wait that the round has, and one line with the code',
    async (code) => {
      const refused = new PlatformRefusal(code, 503)
      const { place, did, log } = await pretendRoom({
        over: () => ({ open: () => Promise.reject(refused) }),
      })
      const error = await failure(place.up('r1', given()))
      expect(error).toBeInstanceOf(RoomWait)
      expect(error).toMatchObject(wanted)
      expect(log.mock.calls[0]).toEqual([expect.stringContaining(code)])
      // Its answer may be what was lost: so it is stopped whatever `open` said.
      expect(did).toEqual(['open', 'rest'])
    },
  )

  it('with no rooms for us at all, our log names once the setting that gives everybody ours', async () => {
    const setting = /MANIFEST_APP_BUILDER=ours/
    for (const code of [
      ...['ROOMS_NOT_OFFERED', 'ROOM_IMAGE_MISSING', 'ROOM_IMAGE_NOT_ALLOWED'],
      ...['ROOM_WALL_TOO_WEAK', 'ROOM_ENGINE', 'ROUTE_NOT_FOUND', 'ROOM_NOT_RUNNING'],
    ]) {
      const { place, log } = await pretendRoom({
        over: () => ({ open: () => Promise.reject(new PlatformRefusal(code, 503)) }),
      })
      for (let tries = 0; tries < 3; tries++) await failure(place.up('r1', given()))
      const named = log.mock.calls.filter(([line]) => setting.test(line))
      // A room that stopped in the middle, or an engine that failed at one, may be well at the next try.
      const isPassing = ['ROOM_NOT_RUNNING', 'ROOM_ENGINE'].includes(code)
      expect([code, named.length]).toEqual([code, isPassing ? 0 : 1])
      if (named.length > 0) expect(named[0]![0]).toContain(code)
    }
  })

  it('names it again for another reason: the first may have been put right', async () => {
    const codes = ['ROOMS_NOT_OFFERED', 'ROOMS_NOT_OFFERED', 'ROOM_IMAGE_MISSING']
    const { place, log } = await pretendRoom({
      over: () => ({
        open: () => Promise.reject(new PlatformRefusal(codes.shift()!, 503)),
      }),
    })
    for (let tries = 0; tries < 3; tries++) await failure(place.up('r1', given()))
    const named = log.mock.calls.filter(([line]) => line.includes('MANIFEST_APP_BUILDER'))
    expect(named).toEqual([
      [expect.stringContaining('ROOMS_NOT_OFFERED')],
      [expect.stringContaining('ROOM_IMAGE_MISSING')],
    ])
  })

  it.each([
    ...['PLATFORM_UNAVAILABLE', 'ROOM_TOO_LARGE', 'ROOM_IMAGE_NOT_ALLOWED'],
    ...['ROOM_KEY_MISMATCH', 'FORBIDDEN', 'NOT_FOUND'],
  ])('refused by %s: as the platform said it, and the room is stopped', async (code) => {
    const refused = new PlatformRefusal(code, 409)
    const { place, did, log } = await pretendRoom({
      over: () => ({ open: () => Promise.reject(refused) }),
    })
    expect(await failure(place.up('r1', given()))).toBe(refused)
    expect(did).toEqual(['open', 'rest'])
    // Nobody waits, so no line says so.
    expect(JSON.stringify(log.mock.calls)).not.toContain('we wait')
  })
})

describe('an up that does not come to its end leaves nothing', () => {
  /** What may be left: a room that runs, somebody at its door. */
  const nothingLeft = async (all: Awaited<ReturnType<typeof pretendRoom>>) => {
    expect(await all.runs()).toBe(false)
    expect(all.listening()).toBe(0)
    expect(() => all.place.run('r1', ['pi'])).toThrow('not up')
    // And the next is as any other.
    for (const step of ['mark', 'before', 'fresh'] as const) delete all.steps[step]
    expect(await all.place.up('r1', given())).toBe('as-it-was')
  }
  const STEPS = ['mark', 'before', 'fresh'] as const

  it.each(STEPS)(
    'a step that fails (%s): ours to mend, and said in our words',
    async (step) => {
      const all = await pretendRoom()
      all.steps[step] = () => 7
      const error = await failure(all.place.up('r1', given()))
      expect(error).toBeInstanceOf(Error)
      expect(error).not.toBeInstanceOf(RoomWait)
      expect(all.log.mock.calls).toEqual([[expect.stringMatching(/did not work \(7\)$/)]])
      expect(String(all.log.mock.calls) + String(error)).not.toContain(A_STRANGERS)
      await nothingLeft(all)
    },
  )

  it.each(STEPS)('a step that never comes back (%s)', async (step) => {
    const all = await pretendRoom({ timing: { stepMs: 100 } })
    all.steps[step] = () => null
    const error = await failure(all.place.up('r1', given()))
    expect(error).not.toBeInstanceOf(RoomWait)
    expect(all.log.mock.calls).toEqual([[expect.stringMatching(/not in time\)$/)]])
    await nothingLeft(all)
  })

  it.each(STEPS)('the room stops in the middle of a step (%s): we wait', async (step) => {
    const all = await pretendRoom()
    all.steps[step] = () => {
      void all.stops()
      return null
    }
    expect(await failure(all.place.up('r1', given()))).toMatchObject(wanted)
    await nothingLeft(all)
  })

  it('a program that was killed as the room stopped is no failure of the kit’s', async () => {
    const all = await pretendRoom()
    // The real platform may say 137 of one, and not null.
    all.steps.fresh = () => 137
    vi.spyOn(all.rooms, 'runs').mockResolvedValueOnce(false)
    expect(await failure(all.place.up('r1', given()))).toMatchObject(wanted)
    await nothingLeft(all)
  })

  it.each(STEPS)(
    'Stop in the middle of a step (%s): at once, and not when it is over',
    async (step) => {
      const all = await pretendRoom({ timing: { stepMs: 60_000 } })
      let stopped = false
      all.steps[step] = () => {
        stopped = true
        return null
      }
      const from = Date.now()
      expect(await all.place.up('r1', given({ stopped: () => stopped }))).toBe('stopped')
      expect(Date.now() - from).toBeLessThan(1_000)
      expect(all.log).not.toHaveBeenCalled()
      await nothingLeft(all)
    },
  )

  it('Stop while a file is being put, which the platform is slow to take', async () => {
    let stopped = false
    let slow = true
    const all = await pretendRoom({
      over: (real) => ({
        put: (...its) => {
          if (!slow) return real.put(...its)
          stopped = true
          return new Promise(() => undefined)
        },
      }),
    })
    expect(await all.place.up('r1', given({ stopped: () => stopped }))).toBe('stopped')
    slow = false
    await nothingLeft(all)
  })

  it('Stop while the room is opened: `open` itself then throws, and that is no fault', async () => {
    const all = await pretendRoom({
      over: (real) => ({
        open: (ask) => {
          const opening = real.open(ask)
          all.live.stopped = true
          return opening
        },
      }),
    })
    const stopped = () => all.live.stopped
    expect(await all.place.up('r1', given({ stopped }))).toBe('stopped')
    expect(await all.runs()).toBe(false)
    expect(all.listening()).toBe(0)
  })

  it('a stop that fails too: what is said is what went wrong first, and nobody listens', async () => {
    const refused = new PlatformRefusal('ROOM_ENGINE', 500)
    const all = await pretendRoom({
      over: () => ({ rest: () => Promise.reject(refused) }),
    })
    all.steps.fresh = () => 1
    const error = await failure(all.place.up('r1', given()))
    expect(String(error)).toMatch(/did not work/)
    expect(all.listening()).toBe(0)
  })
})

describe('a program', () => {
  it('is started by the kit’s own way in, with a mark of ours that the command sets', async () => {
    const { place, programs } = await pretendRoom()
    await place.up('r1', given())
    place.run('r1', ['node', 'x.js', '--all'])
    await until(() => programs.length)
    const { command } = programs[0]!
    expect(command[1]).toMatch(/^MFA_PI_PROGRAM=other\.[0-9a-f-]{36}$/)
    expect(command).toEqual([
      ...['env', command[1], `${KIT}/in-room`, 'node', 'x.js', '--all'],
    ])
  })

  it('pi’s first ends what is left of the last pi, whoever’s that was', async () => {
    const { place, programs } = await pretendRoom()
    await place.up('r1', given())
    const other = place.run('r1', ['node', 'x.js'])
    await until(() => programs.length)
    const first = place.run('r1', ['pi', '--mode', 'rpc'])
    await until(() => programs.length, 2)
    place.run('r1', ['pi', '--mode', 'rpc'])
    await until(() => programs.length, 3)
    expect(await first.closed).toBe(137)
    expect(programs.map(({ gone }) => gone)).toEqual([false, true, false])
    const { command, mark } = programs[2]!
    expect(mark).toMatch(/^pi\./)
    expect(command.slice(2)).toEqual([
      ...['sh', '-c', `node ${KIT}/ended.mjs pi. "$0" && exec "$@"`, mark],
      ...[`${KIT}/in-room`, 'pi', '--mode', 'rpc'],
    ])
    other.end()
    await other.closed
  })

  it('ended, is looked for by its mark also when it went by itself, since what it started may not have', async () => {
    const { place, programs, did } = await pretendRoom()
    await place.up('r1', given())
    const pipe = place.run('r1', ['pi'])
    // Asked for before its end, as whoever reads its lines does.
    const { closed } = pipe
    await until(() => programs.length)
    pipe.end()
    await until(() => Number(programs[0]!.shut))
    programs[0]!.go(0)
    expect(await closed).toBe(0)
    expect(did.at(-1)).toBe(`node ${KIT}/ended.mjs ${programs[0]!.mark}`)
  })

  it('gone by itself, and what it started is still there: the room is stopped', async () => {
    const all = await pretendRoom()
    await all.place.up('r1', given())
    const pipe = all.place.run('r1', ['pi'])
    await until(() => all.programs.length)
    Object.assign(all.inside, { ends: false, code: 1 })
    all.programs[0]!.go(0)
    expect(await pipe.closed).toBe(0)
    pipe.end()
    expect(await pipe.closed).toBe(137)
    expect(await all.runs()).toBe(false)
  })

  it('said to be gone, while its talk goes on: it may have dropped our mark, so the room is stopped', async () => {
    const all = await pretendRoom()
    await all.place.up('r1', given())
    const pipe = all.place.run('r1', ['bash'])
    await until(() => all.programs.length)
    all.inside.ends = false
    pipe.end()
    // The room has stopped, and with it all that ran there: that is seen.
    expect(await pipe.closed).toBe(137)
    expect(await all.runs()).toBe(false)
    expect(all.listening()).toBe(0)
  })

  it('not seen to be gone, in a room not seen to stop: no code in time, nothing more runs there, and the next up waits for that stop', async () => {
    const stop = held<void>()
    const all = await pretendRoom({
      timing: { restedMs: 100 },
      platformOver: (real) => ({
        rest: (...its) => stop.promise.then(() => real.rest(...its)),
      }),
    })
    await all.place.up('r1', given())
    const pipe = all.place.run('r1', ['pi'])
    await until(() => all.programs.length)
    Object.assign(all.inside, { ends: false, code: 1 })
    pipe.end()
    expect(await pipe.closed).toBeNull()
    // Two pis must never write in one conversation, and it may still be at work.
    expect(() => all.place.run('r1', ['pi'])).toThrow(RoomWait)
    await expect(all.place.there('r1')).rejects.toMatchObject(wanted)
    all.inside.ends = true
    const next = all.place.up('r1', given())
    await wait(50)
    expect(all.platformDid).toEqual(['open', 'rest'])
    stop.resolve()
    expect(await next).toBe('as-it-was')
    expect(all.programs[0]!.gone).toBe(true)
    await all.place.there('r1')
  })

  it('one of before the last up, ended late, does not stop the room of now', async () => {
    const all = await pretendRoom()
    await all.place.up('r1', given())
    const old = all.place.run('r1', ['node', 'x.js'])
    await until(() => all.programs.length)
    await all.place.up('r1', given())
    all.inside.code = 1
    old.end()
    expect(await old.closed).toBe(137)
    expect(await all.runs()).toBe(true)
    await all.place.there('r1')
  })

  it('has no code when the room stops under it, and `there` says why', async () => {
    const all = await pretendRoom()
    await all.place.up('r1', given())
    const pipe = all.place.run('r1', ['pi'])
    await until(() => all.programs.length)
    await all.stops()
    expect(await pipe.closed).toBeNull()
    await expect(all.place.there('r1')).rejects.toMatchObject(wanted)
    // Nothing of it runs, so its end is a sure one.
    pipe.end()
    expect(await pipe.closed).toBe(137)
  })

  it('that is not begun by a fault of ours is that fault, and no wait', async () => {
    const fault = new Error('of ours')
    let failing = false
    const all = await pretendRoom({
      over: (real) => ({
        run(command) {
          if (failing) throw fault
          return real.run(command)
        },
      }),
    })
    await all.place.up('r1', given())
    failing = true
    expect(() => all.place.run('r1', ['pi'])).toThrow(fault)
    expect(all.log).not.toHaveBeenCalled()
  })

  it('ended calmly on a busy machine: it is seen to go though that takes long, and the room stays', async () => {
    const all = await pretendRoom({ timing: { endedMs: 40, calmMs: 5_000 } })
    await all.place.up('r1', given())
    const ordinary = all.place.run('r1', ['node', 'x.js'])
    const hangs = all.place.run('r1', ['node', 'y.js'])
    const beside = all.place.run('r1', ['node', 'z.js'])
    await until(() => all.programs.length, 3)
    all.inside.ms = 300
    all.programs[0]!.go(3)
    ordinary.end('calmly')
    hangs.end('calmly')
    expect(await ordinary.closed).toBe(3)
    expect(await hangs.closed).toBe(137)
    expect(all.programs[2]!.gone).toBe(false)
    expect(await all.runs()).toBe(true)
    // For a Stop it is as it was: what is not seen in time takes the room with it.
    beside.end()
    expect(await beside.closed).toBe(137)
    expect(await all.runs()).toBe(false)
  })

  it('ended calmly, and something of it is still there as we look: we look again', async () => {
    const all = await pretendRoom({ timing: { calmMs: 5_000 } })
    await all.place.up('r1', given())
    const pipe = all.place.run('r1', ['node', 'x.js'])
    await until(() => all.programs.length)
    Object.assign(all.inside, { ends: false, code: 1 })
    pipe.end('calmly')
    await until(() => Number(all.did.at(-1)!.includes('ended.mjs')))
    Object.assign(all.inside, { ends: true, code: 0 })
    expect(await pipe.closed).toBe(137)
    expect(await all.runs()).toBe(true)
  })

  it('ended calmly, and then they press Stop: that does not wait for it', async () => {
    const all = await pretendRoom({ timing: { endedMs: 100, calmMs: 60_000 } })
    await all.place.up('r1', given())
    const pipe = all.place.run('r1', ['node', 'x.js'])
    await until(() => all.programs.length)
    all.inside.ms = 60_000
    pipe.end('calmly')
    await wait(300)
    const pressed = performance.now()
    pipe.end()
    expect(await pipe.closed).toBe(137)
    expect(performance.now() - pressed).toBeLessThan(5_000)
    expect(await all.runs()).toBe(false)
  }, 20_000)

  it('has ended, sure or not, within the 5 seconds that a Stop may take', () => {
    const { byItselfMs, endedMs, letGoMs, restedMs } = ROOM_TIMING
    expect(byItselfMs + endedMs + letGoMs + restedMs).toBeLessThan(5_000)
  })

  it('in a room that the platform has removed: we wait', async () => {
    const all = await pretendRoom()
    await all.place.up('r1', given())
    await all.rooms.remove()
    expect(() => all.place.run('r1', ['pi'])).toThrow(RoomWait)
    await expect(all.place.there('r1')).rejects.toMatchObject(wanted)
  })
})

describe('the next leg, which has a desk and a place of its own, and the same room', () => {
  const slowly = {
    timing: { restedMs: 50 },
    platformOver: (real: PlatformRooms): Partial<PlatformRooms> => ({
      rest: async (...its) => {
        await wait(200)
        return real.rest(...its)
      },
    }),
  }
  it.each([
    ['rest', 'as-it-was', ['open', 'rest', 'rest', 'open']],
    ['down', 'new', ['open', 'rest', 'remove', 'open']],
  ] as const)(
    'has the room it opened, when the last one closed (%s) with a stop still under way',
    async (ends, is, asked) => {
      const all = await pretendRoom(slowly)
      await all.place.up('r1', given())
      const pipe = all.place.run('r1', ['pi'])
      await until(() => all.programs.length)
      Object.assign(all.inside, { ends: false, code: 1 })
      pipe.end()
      expect(await pipe.closed).toBeNull()
      // As `pi` does it when it closes (index.ts): nobody waits.
      const closing = all.place[ends]('r1')
      Object.assign(all.inside, { ends: true, code: 0 })
      const next = all.nextLeg()
      expect(await next.up('r1', given())).toBe(is)
      await closing
      await wait(300)
      expect(all.platformDid).toEqual(asked)
      await next.there('r1')
    },
  )

  it.each(['rest', 'down'] as const)(
    'nor is it stopped by a program of the last one that is ended after its %s',
    async (ends) => {
      const all = await pretendRoom()
      await all.place.up('r1', given())
      const pipe = all.place.run('r1', ['node', 'x.js'])
      await until(() => all.programs.length)
      await all.place[ends]('r1')
      const next = all.nextLeg()
      await next.up('r1', given())
      const before = [...all.platformDid]
      all.inside.code = 1
      pipe.end()
      expect(await pipe.closed).toBe(137)
      expect(all.platformDid).toEqual(before)
      await next.there('r1')
    },
  )

  it.each(['rest', 'down'] as const)(
    'nor by an `up` of the last one that a %s came into',
    async (ends) => {
      const all = await pretendRoom()
      const begun = held<void>()
      all.steps.fresh = () => {
        begun.resolve()
        return null
      }
      const up = failure(all.place.up('r1', given()))
      await begun.promise
      const closing = all.place[ends]('r1')
      delete all.steps.fresh
      const next = all.nextLeg()
      await next.up('r1', given())
      expect(await up).toMatchObject(wanted)
      await closing
      await wait(50)
      const asked = ends === 'rest' ? 'rest' : 'remove'
      expect(all.platformDid).toEqual(['open', asked, 'open'])
      expect(all.listening()).toBe(0)
      await next.there('r1')
    },
  )

  it('an `up` that was at its last step when they closed is not up', async () => {
    const all = await pretendRoom(slowly)
    let closing: Promise<void> | undefined
    all.steps.fresh = () => {
      closing = all.place.rest('r1')
      return 0
    }
    expect(await failure(all.place.up('r1', given()))).toMatchObject(wanted)
    await closing
    expect(() => all.place.run('r1', ['pi'])).toThrow('not up')
    expect(all.platformDid).toEqual(['open', 'rest'])
  })
})

describe('files put in', () => {
  it('go by folder, one request for each that has any, in the order they were given', async () => {
    const { place, calls, read } = await pretendRoom()
    await place.up('r1', given())
    calls.length = 0
    const file = (path: string, text: string) => ({ path, bytes: Buffer.from(text) })
    await place.put('r1', [
      file('a/b.js', 'b'),
      file('/home/agent/.pi/agent/skills/x/SKILL.md', 's'),
      file('/workspace/c.js', 'c'),
      file('/job/files/1', '1'),
      file('/job/app', 'last'),
    ])
    expect(calls).toEqual([
      ['put', 'job', [file('files/1', '1'), file('app', 'last')]],
      ['put', 'workspace', [file('a/b.js', 'b'), file('c.js', 'c')]],
      ['put', 'home', [file('.pi/agent/skills/x/SKILL.md', 's')]],
    ])
    await place.run('r1', ['true'])
    await vi.waitFor(() =>
      expect(read('/home/agent/.pi/agent/skills/x/SKILL.md')).toBe('s'),
    )
  })

  it('a refusal is thrown as it is', async () => {
    const refused = new PlatformRefusal('ROOM_PATH_REFUSED', 400)
    let refusing = false
    const { place } = await pretendRoom({
      over: (real) => ({
        put: (...its) => (refusing ? Promise.reject(refused) : real.put(...its)),
      }),
    })
    await place.up('r1', given())
    refusing = true
    const put = place.put('r1', [{ path: 'a', bytes: Buffer.from('a') }])
    expect(await failure(put)).toBe(refused)
  })
})

describe('its door', () => {
  it('has one listener for each up, until it is stopped or taken away', async () => {
    const { place, listening } = await pretendRoom()
    for (const ends of ['rest', 'down'] as const) {
      await place.up('r1', given())
      await place.up('r1', given())
      expect(listening()).toBe(1)
      await place[ends]('r1')
      expect(listening()).toBe(0)
    }
  })

  it('has none while the room is waited for, though an earlier up had one', async () => {
    let full = false
    const all = await pretendRoom({
      over: (real) => ({
        open: async (ask) => (full ? { state: 'waiting', place: 2 } : real.open(ask)),
      }),
    })
    await all.place.up('r1', given())
    full = true
    expect(await all.place.up('r1', given())).toEqual({ waiting: 2 })
    expect(all.listening()).toBe(0)
  })

  it('an up that a newer one took the room from leaves the newer’s listener alone', async () => {
    // Long between two looks: the first finds out only once the second is up.
    const all = await pretendRoom({ timing: { lookMs: 400 } })
    const { place, steps, did, says, listening } = all
    steps.mark = () => null
    const first = failure(place.up('r1', given()))
    await until(() => did.filter((one) => one.includes('/tmp/.fresh')).length)
    delete steps.mark
    expect(await place.up('r1', given())).toBe('as-it-was')
    expect(await first).toMatchObject(wanted)
    expect(listening()).toBe(1)
    const on = vi.fn()
    place.heard('r1', on)
    await vi.waitFor(() => {
      says(doorLine({ model: 'now' }))
      expect(on).toHaveBeenCalled()
    })
  })

  it('has none after a stop that the platform refused', async () => {
    const { place, listening, log } = await pretendRoom({
      over: () => ({
        rest: () => Promise.reject(new PlatformRefusal('ROOM_ENGINE', 500)),
      }),
    })
    await place.up('r1', given())
    await expect(place.rest('r1')).rejects.toMatchObject(wanted)
    expect(listening()).toBe(0)
    // No work waits for it, so the line does not say that any does.
    expect(log.mock.calls).toEqual([
      [expect.stringMatching(/^pi’s room could not be .*ROOM_ENGINE/)],
    ])
  })

  it('tells of pi’s answers alone, each once: neither the app’s, nor those of an earlier leg', async () => {
    const { place, says } = await pretendRoom()
    const on = vi.fn()
    place.heard('r1', on)
    await place.up('r1', given())
    says(doorLine({ model: 'earlier' }))
    await vi.waitFor(() => {
      says(doorLine({ model: 'first' }))
      expect(on).toHaveBeenCalled()
    })
    await place.rest('r1')
    await place.up('r1', given())
    on.mockClear()
    // Open by now, as pi's first question comes later still.
    await wait(100)
    expect(on).not.toHaveBeenCalled()
    says(doorLine({ port: 'app' }))
    says(doorLine({ port: 'mirror' }))
    says(doorLine({ model: 'now' }))
    await vi.waitFor(() => expect(on).toHaveBeenCalled())
    expect(on.mock.calls.map(([its]) => (its as { model: string }).model)).toEqual([
      'now',
    ])
  })
})

describe('what the platform is told of a room', () => {
  it('a save in doubt, and the app’s level, each alone', async () => {
    const { place, calls } = await pretendRoom()
    await place.up('r1', given())
    calls.length = 0
    await place.doubt('r1', true)
    await place.doubt('r1', false)
    await place.level!('r1', 'low')
    await place.level!('r1', null)
    expect(calls).toEqual([
      ['set', { inDoubt: true }],
      ['set', { inDoubt: false }],
      ['set', { level: 'low' }],
      ['set', { level: null }],
    ])
  })

  it('is refused as anything else is', async () => {
    let code = 'ROOM_NOT_RUNNING'
    const set: Rooms['set'] = () => Promise.reject(new PlatformRefusal(code, 409))
    const { place, log } = await pretendRoom({ over: () => ({ set }) })
    await place.up('r1', given())
    await expect(place.level!('r1', 'low')).rejects.toMatchObject(wanted)
    // Nobody waits for a level.
    expect(log.mock.calls).toEqual([
      [expect.stringMatching(/level could not be said.*ROOM_NOT_RUNNING/)],
    ])
    expect(log.mock.calls.join()).not.toContain('we wait')
    code = 'PLATFORM_UNAVAILABLE'
    await expect(place.doubt('r1', true)).rejects.toMatchObject({ code })
  })

  it.each([
    ['removed by the platform', () => new PlatformRefusal('NOT_FOUND', 404)],
    ['of which nothing is known any more', () => new NoRoom()],
  ])('in a room %s: we wait, and the next up makes another', async (_, fault) => {
    let gone = false
    const { place, log } = await pretendRoom({
      over: (real) => ({
        set: (...its) => (gone ? Promise.reject(fault()) : real.set(...its)),
        put: (...its) => (gone ? Promise.reject(fault()) : real.put(...its)),
      }),
    })
    const file = [{ path: 'a', bytes: Buffer.from('a') }]
    for (const asks of [
      () => place.doubt('r1', true),
      () => place.level!('r1', 'low'),
      () => place.put('r1', file),
    ]) {
      gone = false
      await place.up('r1', given())
      gone = true
      await expect(asks()).rejects.toMatchObject(wanted)
      await expect(place.there('r1')).rejects.toMatchObject(wanted)
    }
    expect(log).toHaveBeenCalledWith(expect.stringContaining('gone'))
  })

  it('nothing of which rooms go: that is its own to do', async () => {
    const { place, isThere } = await pretendRoom()
    await place.up('r1', given())
    expect(await place.sweep(() => false)).toEqual({ gone: [], left: [] })
    expect(await isThere()).toBe(true)
  })
})
