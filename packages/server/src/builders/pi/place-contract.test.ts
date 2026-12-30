import { describe, expect, it, vi } from 'vitest'
import { cleanups } from '../../build/testing/fixtures.js'
import type { ModelHeard } from '../builder.js'
import type { Place } from './place-is.js'
import { given, KEY, make, wait } from './place.testing.js'
import { doorLine, pretendRoom } from './pretend-room.testing.js'
import { answer } from './pretend-place.testing.js'

/**
 * WHAT EVERY `Place` PROMISES (place-is.ts), held for both: over a `docker` that is not one, and over a room of the
 * platform's own mock. What only one of them does is in its own tests: place*.test.ts and room-place.test.ts.
 */
interface Over {
  place: Place
  /** The wait that a round makes of it when what runs it is away, or stopped. */
  wanted: object
  log: { mock: { calls: unknown[][] } }
  /** All of the run's is stopped, and by nobody of ours. */
  stops(): Promise<void>
  /** From now on what runs it does not answer, or refuses. */
  away(): void
  /** Whether anything of the run still runs. */
  runs(): Promise<boolean>
  /** The programs we started there, as they came. */
  programs(): { go(code: number): void; written: string[] }[]
  /** Whether anything was sent to be written there under that name. */
  wrote(name: string): boolean
  /** From now on nobody in there can say that a program is gone. */
  unsure(): void
  /** An answer of pi's model, as what passes it on tells of it. */
  says(answer: ModelHeard): void
}

const overDocker = async (): Promise<Over> => {
  let [isAway, isUnsure] = [false, false]
  const all = make((args) => {
    if (isAway) return { code: 1, out: '', why: 'Cannot connect to the Docker daemon' }
    return isUnsure && args.includes('/opt/manifest-pi/ended.mjs') ? all.say(1) : null
  })
  return {
    ...{ place: all.place, log: all.log },
    wanted: { name: 'ModelError', code: 'MODEL_UNREACHABLE', fallback: null },
    async stops() {
      for (const one of all.containers.values()) one.state = 'exited'
    },
    away: () => void (isAway = true),
    runs: async () => [...all.containers.values()].some((one) => one.state === 'running'),
    programs: () =>
      all.programs.map((one) => ({
        go: one.go,
        written: one.written
          .filter((text) => text !== '<end>')
          .map((text) => text.trimEnd()),
      })),
    wrote: (name) => all.asked.some(({ input }) => input?.includes(name)),
    unsure: () => void (isUnsure = true),
    says: (its) => all.proxies.at(-1)!.line(JSON.stringify(its)),
  }
}
const overRoom = async (): Promise<Over> => {
  let isAway = false
  // As one whose administrator has turned rooms off: every call is refused by that code.
  const real = globalThis.fetch
  const fetched = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation((input, init) =>
      isAway
        ? Promise.resolve(
            Response.json(
              { error: { code: 'ROOMS_NOT_OFFERED', message: 'x', hint: 'x' } },
              { status: 503 },
            ),
          )
        : real(input, init),
    )
  const all = await pretendRoom()
  cleanups.push(() => fetched.mockRestore())
  return {
    ...{ place: all.place, log: all.log, stops: all.stops, runs: all.runs },
    wanted: { name: 'RoomWait', needs: { kind: 'rooms' } },
    away: () => void (isAway = true),
    programs: () => all.programs,
    wrote: (name) =>
      all.calls.some(
        ([call, , files]) => call === 'put' && JSON.stringify(files).includes(name),
      ),
    unsure: () => void Object.assign(all.inside, { ends: false, code: 1 }),
    says: ({ model, costUsd, fallback, ...heard }) =>
      all.says(
        doorLine({
          model,
          cost: costUsd === null ? undefined : String(costUsd),
          fallbacks: fallback ? '1' : '0',
          heard,
        }),
      ),
  }
}

const file = (path: string) => [{ path, bytes: Buffer.from('x') }]

describe.each([
  ['Docker', overDocker],
  ['a room', overRoom],
])('a place over %s', (_name, over) => {
  it('is new, then as it was after a rest and while it runs, and new again once it was taken away', async () => {
    const { place, log, runs } = await over()
    expect(await place.up('r1', given())).toBe('new')
    expect(await place.up('r1', given())).toBe('as-it-was')
    await place.rest('r1')
    expect(await runs()).toBe(false)
    expect(await place.up('r1', given())).toBe('as-it-was')
    await place.down('r1')
    expect(await runs()).toBe(false)
    expect(await place.up('r1', given())).toBe('new')
    expect(log).not.toHaveBeenCalled()
  })

  it('what runs it is away: the wait the round has already, and the log has why, without the key', async () => {
    const { place, log, away, wanted } = await over()
    away()
    const error = await place.up('r1', given()).catch((one: unknown) => one)
    expect(error).toMatchObject(wanted)
    expect(log.mock.calls).toHaveLength(1)
    expect(String(log.mock.calls[0])).toMatch(/^pi cannot work, and we wait: /)
    expect(String(log.mock.calls[0])).not.toContain(KEY)
  })

  it('away in the middle of a leg: what is asked next says so', async () => {
    const { place, away, wanted } = await over()
    await place.up('r1', given())
    await place.there('r1')
    away()
    await expect(place.there('r1')).rejects.toMatchObject(wanted)
    await expect(place.put('r1', file('a.js'))).rejects.toMatchObject(wanted)
  })

  it('stopped by nobody of ours: what is asked next says so, and the next up starts it again', async () => {
    const { place, stops, wanted } = await over()
    await place.up('r1', given())
    await stops()
    await expect(place.there('r1')).rejects.toMatchObject(wanted)
    await expect(place.put('r1', file('a.js'))).rejects.toMatchObject(wanted)
    expect(await place.up('r1', given())).toBe('as-it-was')
    await place.there('r1')
  })

  it('Stop before it is there: stopped, and nothing runs', async () => {
    const { place, runs } = await over()
    // At its first look it has not been pressed, or nothing would be begun at all.
    let looks = 0
    const stopped = () => (looks += 1) > 2
    expect(await place.up('r1', given({ stopped }))).toBe('stopped')
    expect(await runs()).toBe(false)
    expect(() => place.run('r1', ['pi'])).toThrow('not up')
  })

  it('in a run that is not up there is no program, and no file is put', async () => {
    const { place, wanted } = await over()
    expect(() => place.run('r1', ['pi'])).toThrow('not up')
    await expect(place.put('r1', file('a.js'))).rejects.toThrow('not up')
    await place.up('r1', given())
    await place.rest('r1')
    expect(() => place.run('r1', ['pi'])).toThrow('not up')
    await expect(place.there('r1')).rejects.toMatchObject(wanted)
    // Neither is an error for one that is not up.
    await place.rest('r1')
    await place.down('r1')
    await place.down('r1')
  })

  it.each([
    '/etc/passwd',
    '/opt/manifest-pi/proxy.mjs',
    '/job',
    '/job/../etc/x',
    '../x',
    'a/../../x',
    '/home/agent/.bashrc',
    '/jobs/x',
    'a\nb',
    '',
    'a//b',
  ])('a file is put nowhere else, and none beside it: %j', async (path) => {
    const { place, wrote } = await over()
    await place.up('r1', given())
    const put = place.put('r1', [...file('fine.js'), ...file(path)])
    await expect(put).rejects.toThrow('not a place')
    expect(wrote('fine.js')).toBe(false)
    await place.put('r1', file('fine.js'))
    expect(wrote('fine.js')).toBe(true)
  })

  it('a program has both its ends, and its own code', async () => {
    const { place, programs } = await over()
    await place.up('r1', given())
    const pipe = place.run('r1', ['cat', '-'])
    pipe.write('{"a":1}')
    await expect.poll(() => programs()[0]?.written).toEqual(['{"a":1}'])
    programs()[0]!.go(3)
    expect(await pipe.closed).toBe(3)
    pipe.end()
    expect(await pipe.closed).toBe(3)
  })

  it('one that does not go by itself is ended, and seen to be gone', async () => {
    const { place, programs } = await over()
    await place.up('r1', given())
    const pipe = place.run('r1', ['pi', '--mode', 'rpc'])
    await expect.poll(() => programs().length).toBe(1)
    const from = Date.now()
    pipe.end()
    pipe.end()
    expect(await pipe.closed).toBe(137)
    expect(Date.now() - from).toBeLessThan(3_000)
    await place.there('r1')
  })

  it('one that cannot be seen to be gone takes what it runs in along, within 5 seconds', async () => {
    const { place, programs, unsure, wanted } = await over()
    await place.up('r1', given())
    const pipe = place.run('r1', ['pi'])
    await expect.poll(() => programs().length).toBe(1)
    unsure()
    const from = Date.now()
    pipe.end()
    // Seen to be gone with what it ran in.
    expect(await pipe.closed).toBe(137)
    expect(Date.now() - from).toBeLessThan(5_000)
    await expect(place.there('r1')).rejects.toMatchObject(wanted)
  })

  it('an answer comes to whoever listens to that run, over its legs, until they stop', async () => {
    const { place, says } = await over()
    const [on, other] = [vi.fn(), vi.fn()]
    const stop = place.heard('r1', on)
    place.heard('r2', other)
    const its = answer({ costUsd: 0.0125 })
    for (const times of [1, 2]) {
      await place.up('r1', given())
      // A room's door is heard from the moment its socket is open.
      await vi.waitFor(async () => {
        if (on.mock.calls.length < times) says(its)
        await wait(20)
        expect(on.mock.calls.length).toBeGreaterThanOrEqual(times)
      })
    }
    expect(on).toHaveBeenCalledWith(its)
    stop()
    const before = on.mock.calls.length
    says(its)
    await wait(30)
    expect(on).toHaveBeenCalledTimes(before)
    expect(other).not.toHaveBeenCalled()
  })

  it('takes a word of a save in doubt', async () => {
    const { place } = await over()
    await place.up('r1', given())
    await place.doubt('r1', true)
    await place.doubt('r1', false)
  })
})
