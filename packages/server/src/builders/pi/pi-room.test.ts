import { describe, expect, it, vi } from 'vitest'
import { OURS_FOR_EVERYBODY } from '../choice.js'
import { placeKeeper } from '../../build/places.js'
import { NEW_TOKEN, TOKEN, until, viewOf } from '../../build/testing/harness.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import { LINE, made, piRound, restarted, say, works } from './pi-round.testing.js'
import { refusal } from './pretend-place.testing.js'
import { roomRound } from './pretend-rooms.testing.js'

/** pi OVER THE PLATFORM'S ROOMS, a place for each desk: whole rounds, on the platform's own mock. */

const SOON = {
  pollMs: 60_000,
  buildMs: 60_000,
  draftMs: 60_000,
  againMs: [50],
  lineMs: 50,
}
type Round = Awaited<ReturnType<typeof roomRound>>
/** Until pi has said its line: it is in the middle of its work. */
const midway = ({ h, id, room }: Pick<Round, 'h' | 'id' | 'room'>) =>
  until(
    () => viewOf(h, id)?.line === LINE,
    () => room.did,
    30_000,
  )
describe('a piece of work in a room', () => {
  it('has the run’s own room; once it is saved the room rests, and then it is taken away', async () => {
    const round = await roomRound([made()])
    await round.reaches('done')
    await round.forgotten()
    expect(round.h.commits).toHaveLength(1)
    expect(round.room.opens.map(({ work }) => work)).toEqual([round.run()])
    expect(round.room.did.filter((one) => !one.startsWith('set'))).toEqual([
      'open',
      'rest',
      'remove',
    ])
    expect(await round.room.isThere(round.run())).toBe(false)
  })

  it('one that cannot be taken away is left to the platform: the next look forgets it, and says nothing', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const round = await roomRound(
      [made()],
      {},
      {
        over: () => ({
          remove: () => Promise.reject(new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)),
        }),
      },
    )
    await round.reaches('done')
    await vi.waitFor(() =>
      expect(warned).toHaveBeenCalledWith(expect.stringContaining('taken away')),
    )
    expect(round.kept()).not.toBeNull()
    const log = vi.fn()
    const builderNamed = () => round.builder
    const asked = round.room.did.length
    await placeKeeper({
      store: round.h.store,
      builderNamed,
      choice: OURS_FOR_EVERYBODY,
      log,
    }).tidy(false)
    expect(round.kept()).toBeNull()
    expect(log).not.toHaveBeenCalled()
    expect(round.room.did).toHaveLength(asked)
    warned.mockRestore()
  })

  it('set aside, it is the platform’s to clear: we hold no token then, and ask nothing', async () => {
    const round = await roomRound([[say(LINE), works]])
    await midway(round)
    round.stop()
    await round.reaches('stopped')
    await until(
      () => round.room.did.at(-1) === 'rest',
      () => round.room.did,
    )
    const asked = round.room.did.length
    round.h.rounds.setAside(round.conversation)
    await round.forgotten()
    expect(round.room.did).toHaveLength(asked)
    expect(await round.room.isThere(round.run())).toBe(true)
  })

  it('after a restart its row stays for Carry on, and no look of ours asks or says anything of it', async () => {
    const round = await roomRound([[say(LINE), works]])
    await midway(round)
    round.stop()
    await round.reaches('stopped')
    const asked = round.room.did.length
    const log = vi.fn()
    const builderNamed = () => round.builder
    const keeper = placeKeeper({
      store: round.h.store,
      builderNamed,
      choice: OURS_FOR_EVERYBODY,
      log,
    })
    await keeper.tidy(true)
    await keeper.tidy(false)
    expect(round.kept()).not.toBeNull()
    expect(round.room.did).toHaveLength(asked)
    expect(log).not.toHaveBeenCalled()
  })
})

describe('no room yet', () => {
  it('is a wait of ours, asked again by itself; Stop ends the asking, and no room is left', async () => {
    const round = await roomRound([made()], { waits: SOON }, { mock: { rooms: 'full' } })
    await round.reaches('needs-you', 'line')
    const { opens } = round.room
    await until(
      () => opens.length > 2,
      () => round.room.did,
    )
    round.stop()
    await round.reaches('stopped')
    const asked = opens.length
    await new Promise((done) => setTimeout(done, 200))
    expect(opens).toHaveLength(asked)
    expect(await round.room.isThere(round.run())).toBe(false)
    expect(round.its.prompts()).toEqual([])
  })
})

describe('the room stops under pi', () => {
  it('pi goes on in the same conversation, and nobody is asked anything', async () => {
    const round = await roomRound([
      [{ say: 'x' }, { write: 'a.js', text: 'export {}\n' }, say(LINE), works],
      made(),
    ])
    await midway(round)
    await round.room.stops()
    await round.reaches('done')
    await round.forgotten()
    expect(round.its.resumed()).toEqual([null, expect.stringMatching(/\.jsonl$/)])
    expect(round.its.prompts()[1]).toContain('Go on from where we were')
    expect(round.h.commits[0]!.changes.map(({ path }) => path)).toEqual([
      'a.js',
      'public/weeks.html',
    ])
  })

  it('each time: that is no fault of the app’s, and Carry on goes on', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    let stopping = true
    const round = await roomRound([
      ...[1, 2, 3, 4].map((n) => [{ say: 'x' }, say(`${LINE} ${n}`), works]),
      made(),
    ])
    const stops = (async () => {
      for (let n = 1; stopping && n <= 4; n += 1) {
        await until(
          () => viewOf(round.h, round.id)?.line === `${LINE} ${n}`,
          () => round.room.did,
          30_000,
        )
        await round.room.stops()
      }
    })()
    await round.reaches('needs-you', 'unreachable')
    stopping = false
    await stops
    expect(errors).not.toHaveBeenCalled()
    round.carryOn()
    await round.reaches('done')
    await round.forgotten()
    errors.mockRestore()
  })

  it('and it is gone, with all that was in it: the work begins again by itself, with no memory of what was there', async () => {
    const round = await roomRound([[{ say: 'x' }, say(LINE), works], made()], {
      waits: SOON,
    })
    await midway(round)
    await round.room.goes()
    await round.reaches('done')
    await round.forgotten()
    expect(round.its.resumed()).toEqual([null, null])
    expect(round.its.prompts()[1]).toMatch(/^Read \/job\/brief\.md, whole/)
    expect(round.h.commits).toHaveLength(1)
  })
})

describe('pi that cannot be seen to end', () => {
  it('takes its room along; its work is read once the room is up again, and saved once', async () => {
    const round = await roomRound([made()])
    round.room.ends.sure = false
    const { rest } = round.platform
    round.platform.rest = (...its) => {
      round.room.ends.sure = true
      return rest(...its)
    }
    await round.reaches('done')
    await round.forgotten()
    expect(round.h.commits).toHaveLength(1)
    expect(round.room.did.filter((one) => !one.startsWith('set'))).toEqual([
      ...['open', 'rest', 'open', 'rest', 'remove'],
    ])
  })
})

describe('a room that is new in the middle of the work', () => {
  const refused = [...made().slice(0, -1), { say: 'x'.repeat(250) }]
  /** The room goes as pi words a sentence again, for which nobody waits. `fails`: the first write of the new one. */
  async function goesInASentence(fails: ((path: string) => boolean) | null) {
    let failing = false
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const round = await roomRound(
      [refused, [works], made()],
      {},
      {
        over: (real) => ({
          put(token, id, where, files) {
            if (failing && files.some(({ path }) => fails!(path))) {
              failing = false
              return Promise.reject(new PlatformRefusal('PLATFORM_UNAVAILABLE', 502))
            }
            return real.put(token, id, where, files)
          },
        }),
      },
    )
    await round.told(2)
    failing = fails !== null
    await round.room.goes()
    await round.reaches('needs-you', 'rooms')
    expect(failing).toBe(false)
    // If nobody ever carries on, nothing would forget it later.
    expect(JSON.parse(round.kept()!)).toMatchObject({ session: null, saving: null })
    round.carryOn()
    await round.reaches('done')
    await round.forgotten()
    expect(round.h.commits).toHaveLength(1)
    expect(errors).not.toHaveBeenCalled()
    errors.mockRestore()
  }

  it.each<[string, ((path: string) => boolean) | null]>([
    ['is up', null],
    ['failed as it was begun', (path) => path === 'room.json'],
    ['failed as it was given the brief', (path) => path === 'brief.md'],
  ])(
    'as pi only words a sentence, and the new one %s: a wait of ours, and it begins again',
    (_, fails) => goesInASentence(fails),
  )

  it('leaves nothing remembered that only the last one had, though nobody ever carries on', async () => {
    const round = await roomRound([[{ say: 'x' }, say(LINE), works]])
    await midway(round)
    expect(JSON.parse(round.kept()!).session).not.toBeNull()
    await round.room.goes()
    // The wait before the next try is longer than this test.
    await round.reaches('needs-you', 'rooms')
    expect(JSON.parse(round.kept()!)).toMatchObject({ session: null, saving: null })
  })
})

describe('the next leg', () => {
  it('after the cap: the room is opened with the new session’s key, and never again with the old', async () => {
    const round = await roomRound([
      [
        { proxy: refusal(429, 'budget_exceeded') },
        { fail: '429 budget_exceeded: out of budget' },
      ],
      made(),
    ])
    await round.reaches('needs-you', 'checkpoint')
    round.carryOn()
    await round.reaches('done')
    await round.forgotten()
    expect(round.room.opens.map(({ sessionId, key }) => [sessionId, key])).toEqual([
      ['session-1', 'sk-test-key-1'],
      ['session-2', 'sk-test-key-2'],
    ])
    // The room of the old key was at rest before it was opened again.
    expect(round.room.did.filter((one) => !one.startsWith('set'))).toEqual([
      ...['open', 'rest', 'open', 'rest', 'remove'],
    ])
  })

  it('after a restart of our server: the same room by another token, and the same conversation', async () => {
    const round = await roomRound([[{ say: 'x' }, say(LINE), works], made()])
    await midway(round)
    round.stop()
    await round.reaches('stopped')
    const tokens: string[] = []
    const { open } = round.platform
    round.platform.open = (token, ...rest) => {
      tokens.push(token)
      return open(token, ...rest)
    }
    const after = restarted(round, { rooms: round.platform })
    await after.reaches('done')
    await round.forgotten()
    expect(tokens).toEqual([NEW_TOKEN])
    expect(new Set(round.room.opens.map(({ work }) => work)).size).toBe(1)
    expect(round.its.resumed()).toEqual([null, expect.stringMatching(/\.jsonl$/)])
  })
})

describe('a token from before there were rooms', () => {
  it('may open none: with the new one pi begins, on a new session for what is left, and nothing is said', async () => {
    const may: string[] = []
    const round = await roomRound(
      [made()],
      {},
      {
        over: ({ open }) => ({
          open: (token, ...ask) => {
            may.push(token)
            return token === NEW_TOKEN
              ? open(token, ...ask)
              : Promise.reject(new PlatformRefusal('FORBIDDEN', 403))
          },
        }),
      },
    )
    await round.reaches('needs-you', 'token')
    expect(round.h.tokens.get(round.id)).toBeUndefined()
    round.carryOn(NEW_TOKEN)
    await round.reaches('done')
    expect(may).toEqual([TOKEN, NEW_TOKEN])
    expect(round.room.opens.map(({ key }) => key)).toEqual(['sk-test-key-2'])
    // 0.1 of the first's 10 was spent.
    expect(round.h.sessionStarts).toMatchObject([
      { token: TOKEN, options: { capUsd: 10 } },
      { token: NEW_TOKEN, options: { capUsd: 9.9 } },
    ])
    expect(round.log).toEqual([])
  })
})

describe('the platform away', () => {
  it('as a room is asked for: the person may carry on, and it is asked for once', async () => {
    let away = true
    let asked = 0
    const round = await roomRound(
      [made()],
      {},
      {
        over: (real) => ({
          open: (...its) => {
            if (!away) return real.open(...its)
            asked += 1
            return Promise.reject(new PlatformRefusal('PLATFORM_UNAVAILABLE', 502))
          },
        }),
      },
    )
    await round.reaches('needs-you', 'unreachable')
    expect(viewOf(round.h, round.id)?.needs).toMatchObject({ what: 'platform' })
    expect(asked).toBe(1)
    away = false
    round.carryOn()
    await round.reaches('done')
    await round.forgotten()
  })

  it('in the middle, when the room has stopped too: one asking for it, and not four', async () => {
    let away = false
    let asked = 0
    const refused = () => Promise.reject(new PlatformRefusal('PLATFORM_UNAVAILABLE', 502))
    const round = await roomRound(
      [[say(LINE), works], made()],
      {},
      {
        over: (real) => ({
          open(...its) {
            if (!away) return real.open(...its)
            asked += 1
            return refused()
          },
          runs: (...its) => (away ? refused() : real.runs(...its)),
        }),
      },
    )
    await midway(round)
    away = true
    await round.room.stops()
    await round.reaches('needs-you', 'unreachable')
    expect(asked).toBe(1)
    away = false
    round.carryOn()
    await round.reaches('done')
    await round.forgotten()
  })

  it('as pi is started again before it had a conversation: it is asked for once, and not at each of pi’s tries', async () => {
    let first = true
    const round = await piRound(
      [made()],
      {},
      {
        onPlace: (its) => {
          const { run } = its.place
          its.place.run = (id, command) => {
            if (command[0] !== 'pi' || !first) return run(id, command)
            first = false
            its.over.up = () => {
              throw new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
            }
            return {
              write: () => undefined,
              lines: (async function* () {})(),
              closed: Promise.resolve(null),
              end: () => undefined,
            }
          }
        },
      },
    )
    await round.reaches('needs-you', 'unreachable')
    expect(viewOf(round.h, round.id)?.needs).toMatchObject({ what: 'platform' })
    expect(round.its.did.filter((one) => one.startsWith('up'))).toHaveLength(2)
  })
})
