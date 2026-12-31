import { describe, expect, it, vi } from 'vitest'
import { cleanups } from '../../build/testing/fixtures.js'
import { BASE, until, viewOf } from '../../build/testing/harness.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import type { PlatformRooms } from '../../platform/rooms.js'
import { dumpAll } from '../../store/testing.js'
import { LINE, made, say, works } from './pi-round.testing.js'
import { roomRound } from './pretend-rooms.testing.js'

/**
 * pi THAT MUST WAIT FOR A ROOM, on the platform's own mock: whole rounds. What the person sees of each wait, and how it
 * ends, is in build/round/room-wait.test.ts.
 */

const SOON = {
  ...{ pollMs: 60_000, buildMs: 60_000, draftMs: 60_000 },
  ...{ againMs: [50], lineMs: 20 },
}
type Round = Awaited<ReturnType<typeof roomRound>>
/** A round in a room. A try that is under way as the test ends must not find the store closed. */
async function begun(...its: Parameters<typeof roomRound>): Promise<Round> {
  const round = await roomRound(...its)
  cleanups.push(async () => {
    round.stop()
    await until(
      () => !round.h.hub.busy(round.id),
      () => round.room.did,
    )
  })
  return round
}
const problems = ({ h }: Round) => JSON.parse(dumpAll(h.file)['problems']!) as unknown[]

/** Every place is taken until `free`. `asked`: all that the platform is asked of rooms, in order. */
function lineOf(isFull = true) {
  const asked: string[] = []
  let full = isFull
  const over = (real: PlatformRooms): Partial<PlatformRooms> => ({
    async open(...its) {
      asked.push('open')
      return full ? { state: 'waiting', place: 3 } : real.open(...its)
    },
    find: (...its) => (asked.push('find'), real.find(...its)),
    rest: (...its) => (asked.push('rest'), real.rest(...its)),
  })
  return { asked, over, free: () => void (full = false), fill: () => void (full = true) }
}

describe('in line', () => {
  it('pi begins by itself once there is a room, and nothing was a problem', async () => {
    const line = lineOf()
    const round = await begun([made()], { waits: SOON }, line)
    await round.reaches('needs-you', 'line')
    expect(viewOf(round.h, round.id)).toMatchObject({
      needs: { kind: 'line', place: 3 },
      reference: null,
    })
    line.free()
    await round.reaches('done')
    await round.forgotten()
    expect(round.h.commits).toHaveLength(1)
    expect(round.h.sessionStarts).toHaveLength(1)
    expect([problems(round), round.log]).toEqual([[], []])
  })

  it('a try asks the platform for the room alone, reads the app’s head, and writes nothing', async () => {
    const line = lineOf()
    const round = await begun([made()], { waits: SOON }, line)
    await round.reaches('needs-you', 'line')
    const [kept, frames, did] = [
      dumpAll(round.h.file),
      round.h.frames.length,
      round.h.did.length,
    ]
    const keeps = vi.spyOn(round.h.store, 'keepPlace')
    line.asked.length = 0
    await until(
      () => line.asked.length >= 5,
      () => line.asked,
    )
    expect(new Set(line.asked)).toEqual(new Set(['open']))
    expect(new Set(round.h.did.slice(did).map((one) => one.split(' ')[0]))).toEqual(
      new Set(['getTree']),
    )
    expect(dumpAll(round.h.file)).toEqual(kept)
    expect(round.h.frames).toHaveLength(frames)
    expect(keeps).not.toHaveBeenCalled()
  })

  it('somebody else’s commit meanwhile: the room begins with the level that the app has now', async () => {
    const line = lineOf()
    const files = { 'manifest.yaml': 'data:\n  classification: low\n' }
    let head = BASE
    const round = await begun(
      [made()],
      { waits: SOON, files, tree: () => ({ commitSha: head }) },
      line,
    )
    await round.reaches('needs-you', 'line')
    files['manifest.yaml'] = 'data:\n  classification: high\n'
    head = 'e'.repeat(40)
    line.free()
    await until(
      () => round.room.opens.length > 0,
      () => line.asked,
    )
    expect(round.room.opens[0]!.level).toBe('high')
  })

  it('a level that cannot be read is said once in our log, and not at each try', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const line = lineOf()
    const round = await begun(
      [made()],
      {
        waits: SOON,
        fileRead: (path) => {
          if (path === 'manifest.yaml')
            throw new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
        },
      },
      line,
    )
    await round.reaches('needs-you', 'line')
    await until(
      () => line.asked.length >= 5,
      () => line.asked,
    )
    const lines = warned.mock.calls.flat().filter((one) => /level/.test(String(one)))
    warned.mockRestore()
    expect(lines).toHaveLength(1)
  })

  it('in the middle of the work, its room stopped and another’s work in it: pi goes on in its conversation after', async () => {
    const line = lineOf(false)
    const round = await begun(
      [[{ say: 'x' }, { write: 'a.js', text: 'export {}\n' }, say(LINE), works], made()],
      { waits: SOON },
      line,
    )
    await until(
      () => viewOf(round.h, round.id)?.line === LINE,
      () => round.room.did,
      30_000,
    )
    line.fill()
    await round.room.stops()
    await round.reaches('needs-you', 'line')
    line.free()
    await round.reaches('done')
    await round.forgotten()
    expect(round.its.resumed()).toEqual([null, expect.stringMatching(/\.jsonl$/)])
    expect(round.h.commits[0]!.changes.map(({ path }) => path)).toEqual([
      'a.js',
      'public/weeks.html',
    ])
    expect(problems(round)).toEqual([])
  })
})

describe('no room to be had', () => {
  it('is said as that, and never as the models’: the platform offers none', async () => {
    const round = await begun([made()], { waits: SOON }, { mock: { rooms: 'off' } })
    await round.reaches('needs-you', 'rooms')
    await until(
      () => round.room.opens.length > 2,
      () => round.room.did,
    )
    expect(viewOf(round.h, round.id)).toMatchObject({
      needs: { kind: 'rooms' },
      reference: null,
    })
    expect(problems(round)).toEqual([])
    expect(round.log[0]).toContain('ROOMS_NOT_OFFERED')
  })
})

describe('our models’ gateway away as its room is asked for', () => {
  it('pi waits for our models, and begins by itself once the gateway is back', async () => {
    let isAway = true
    const over = (real: PlatformRooms): Partial<PlatformRooms> => ({
      async open(...its) {
        if (isAway) throw new PlatformRefusal('AI_BACKEND_UNAVAILABLE', 503)
        return real.open(...its)
      },
    })
    const round = await begun([made()], { waits: SOON }, { over })
    await round.reaches('needs-you', 'unreachable')
    expect(viewOf(round.h, round.id)?.needs).toEqual({
      ...{ kind: 'unreachable', what: 'model', resumes: true },
    })
    isAway = false
    await round.reaches('done')
    await round.forgotten()
    expect(problems(round)).toHaveLength(1)
  })
})

describe('a room that is too large, and marked as in doubt', () => {
  const tooLarge = () => Promise.reject(new PlatformRefusal('ROOM_TOO_LARGE', 409))

  it('by a mark left over, with no save that we do not know of: the mark goes, and the work begins anew', async () => {
    let marked = true
    const round = await begun(
      [made()],
      {},
      {
        over: (real) => ({
          open: (...its) => (marked ? tooLarge() : real.open(...its)),
          async set(token, id, to) {
            if (to.inDoubt === false) marked = false
            else await real.set(token, id, to)
          },
          // There is one: it is only too large to be opened.
          find: async (...its) => (marked ? 'room-1' : real.find(...its)),
          rest: async (...its) => (marked ? undefined : real.rest(...its)),
        }),
      },
    )
    await round.reaches('done')
    await round.forgotten()
    expect(round.h.commits).toHaveLength(1)
    expect(problems(round)).toEqual([])
  })

  it('and still too large after that: refused, asked for twice and no more', async () => {
    let asked = 0
    const round = await begun(
      [made()],
      {},
      {
        over: () => ({
          open: () => ((asked += 1), tooLarge()),
          set: async () => undefined,
          find: async () => 'room-1',
          rest: async () => undefined,
        }),
      },
    )
    await round.reaches('needs-you', 'refused')
    expect(viewOf(round.h, round.id)?.needs).toMatchObject({ code: 'ROOM_TOO_LARGE' })
    expect(asked).toBe(2)
  })

  it('with a save that we do not know of: refused, and what may be the only copy stays', async () => {
    let large = false
    const round = await begun(
      [made()],
      {
        commit: () => {
          throw new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
        },
      },
      {
        over: (real) => ({ open: (...its) => (large ? tooLarge() : real.open(...its)) }),
      },
    )
    await round.reaches('needs-you', 'unreachable')
    large = true
    round.carryOn()
    await round.reaches('needs-you', 'refused')
    expect(viewOf(round.h, round.id)?.needs).toMatchObject({ code: 'ROOM_TOO_LARGE' })
    expect(round.room.sets).not.toContainEqual({ inDoubt: false })
    expect(round.room.did).not.toContain('remove')
    expect(await round.room.isThere(round.run())).toBe(true)
  })
})
