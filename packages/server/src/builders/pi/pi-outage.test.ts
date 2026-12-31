import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BASE, until, viewOf } from '../../build/testing/harness.js'
import { cleanups } from '../../build/testing/fixtures.js'
import { pause, problems, shown } from '../../build/testing/room-waits.js'
import { PlatformRefusal } from '../../platform/refusal.js'
import type { PlatformRooms } from '../../platform/rooms.js'
import { DONE_WORDS, LINE, made, say, works } from './pi-round.testing.js'
import { roomRound } from './pretend-rooms.testing.js'

/**
 * THE PLATFORM STARTS AGAIN WHILE pi IS AT WORK IN A ROOM, as in the trial of 2026-12-30: its rooms stop, nothing
 * answers for a while, and then the work goes on by itself, in the same room, session and conversation.
 */

// What our server's own log says of a room that could not be stopped is not looked at here.
beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => undefined))
afterEach(() => vi.restoreAllMocks())

const SOON = {
  ...{ pollMs: 60_000, buildMs: 60_000, draftMs: 60_000 },
  ...{ soonMs: [20], againMs: [20], lineMs: 20 },
}
const away = () => new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)

/** A round whose platform can be gone: for the app, and for all that is asked of rooms. */
async function begun(
  turns: Parameters<typeof roomRound>[0],
  options: Parameters<typeof roomRound>[1] = {},
  /** Told of each program that is to run in the room, by its name: one that it answers ends unseen. */
  meets: (command: string[]) => Promise<void> | undefined = () => undefined,
  /** Asked at each `open` of a room: what it answers is the platform's refusal of it. */
  refuses: () => Error | undefined = () => undefined,
) {
  const platform = { gone: false }
  const there = () => {
    if (platform.gone) throw away()
  }
  const over = (real: PlatformRooms): Partial<PlatformRooms> => ({
    run(token, id, command) {
      const cut = meets(command)
      if (cut === undefined) return real.run(token, id, command)
      return {
        ...{ write: () => undefined, end: () => undefined },
        lines: (async function* () {})(),
        closed: cut.then(() => null),
      }
    },
    async open(...its) {
      there()
      const refusal = refuses()
      if (refusal !== undefined) throw refusal
      return real.open(...its)
    },
    find: async (...its) => (there(), real.find(...its)),
    runs: async (...its) => (there(), real.runs(...its)),
    put: async (...its) => (there(), real.put(...its)),
    set: async (...its) => (there(), real.set(...its)),
    rest: async (...its) => (there(), real.rest(...its)),
  })
  const has: { round?: Awaited<ReturnType<typeof roomRound>> } = {}
  const round = await roomRound(
    turns,
    {
      waits: SOON,
      tree: () => {
        there()
        const landed = has.round?.h.commits.length ?? 0
        return { commitSha: landed === 0 ? BASE : `c${landed}`.padEnd(40, '0') }
      },
      ...options,
    },
    { over },
  )
  has.round = round
  cleanups.push(async () => {
    round.stop()
    await until(
      () => !round.h.hub.busy(round.id),
      () => round.room.did,
    )
  })
  return { ...round, platform }
}

describe('the platform starts again', () => {
  it('while pi is at work: it goes on in the same room, session and conversation, with no press', async () => {
    const { h, id, its, room, platform, reaches, forgotten, run } = await begun([
      [{ say: 'x' }, { write: 'a.js', text: 'export {}\n' }, say(LINE), works],
      made(),
    ])
    await until(
      () => viewOf(h, id)?.line === LINE,
      () => room.did,
      30_000,
    )
    platform.gone = true
    await room.stops()
    await reaches('needs-you', 'unreachable')
    expect(viewOf(h, id)?.needs).toEqual({
      ...{ kind: 'unreachable', what: 'platform', resumes: true },
    })
    const trees = h.trees()
    await until(
      () => h.trees() > trees + 2,
      () => h.did,
    )
    platform.gone = false
    await reaches('done')
    expect(shown(h)).toEqual(['working', 'unreachable', 'working', 'done'])
    // The same room, by its work; the same session; and pi's same conversation, with all that it had written.
    expect(new Set(room.opens.map(({ work }) => work))).toEqual(new Set([run()]))
    expect(room.did).not.toContain('remove')
    expect(h.sessionStarts).toHaveLength(1)
    expect(its.resumed()).toEqual([null, expect.stringMatching(/\.jsonl$/)])
    expect(h.commits.map((c) => c.changes.map(({ path }) => path))).toEqual([
      ['a.js', 'public/weeks.html'],
    ])
    expect(problems(h)).toHaveLength(1)
    await forgotten()
  })

  it('as what pi made is saved: it is saved after, and pi is not asked for anything more', async () => {
    const { h, id, its, reaches, forgotten } = await begun([made(), made('never')], {
      commit: (n) => {
        if (n < 4) throw away()
      },
    })
    await reaches('done')
    expect(its.prompts()).toHaveLength(1)
    expect([h.attempts.length, h.commits.length]).toEqual([4, 1])
    expect(viewOf(h, id)?.steps[0]!.changed).toBe(DONE_WORDS)
    expect(problems(h)).toHaveLength(1)
    await forgotten()
  })

  describe('its room stopped once pi has finished', () => {
    /** At the first listing of the files: the room stops, or goes with all that was in it. */
    async function atTheList(
      how: 'stops' | 'goes',
      turns: Parameters<typeof begun>[0],
      /** Of the first `open` after that. */
      refusal?: Error,
    ) {
      let isMet = false
      let unsaid = refusal
      const has: { room?: Awaited<ReturnType<typeof begun>>['room'] } = {}
      const round = await begun(
        turns,
        {},
        (command) => {
          const isList = command.includes('list') && !isMet
          if (!isList) return undefined
          isMet = true
          return has.room![how]()
        },
        () => {
          if (!isMet) return undefined
          const said = unsaid
          unsaid = undefined
          return said
        },
      )
      has.room = round.room
      await round.reaches('done')
      expect(isMet).toBe(true)
      await round.forgotten()
      return round
    }

    it('as its save reads the files: they are saved after, and pi is not asked for anything more', async () => {
      const { h, id, its } = await atTheList('stops', [made(), made('never')])
      expect(its.prompts()).toHaveLength(1)
      expect(h.commits).toHaveLength(1)
      expect(viewOf(h, id)?.steps[0]!.changed).toBe(DONE_WORDS)
    })

    it('as we look whether a sentence is worth asking for: that alone is asked for, and never to go on', async () => {
      const long = [...made().slice(0, -1), { say: 'x'.repeat(250) }]
      const { h, id, its } = await atTheList('stops', [long, [{ say: DONE_WORDS }]])
      expect(its.prompts()).toHaveLength(2)
      expect(its.prompts()[1]).not.toContain('The work had stopped')
      expect(h.commits).toHaveLength(1)
      expect(viewOf(h, id)?.steps[0]!.changed).toBe(DONE_WORDS)
    })

    it.each([
      ['ROOM_SESSION_INVALID', 409, 2],
      ['ROOM_KEY_MISMATCH', 409, 2],
      ['RATE_LIMITED', 429, 1],
      ['SOURCE_GIT_FAILED', 409, 1],
    ])(
      'and its opening refused by %s: saved after, with nothing more of pi',
      async (code, status, sessions) => {
        const refusal = new PlatformRefusal(code, status)
        const turns = [made(), made('never')]
        const { h, its } = await atTheList('stops', turns, refusal)
        // Another session only where the room would not take the one we had.
        expect(h.sessionStarts).toHaveLength(sessions)
        expect(its.prompts()).toHaveLength(1)
        expect(h.commits).toHaveLength(1)
      },
    )

    it('and gone with all of the work: pi is asked, from the beginning', async () => {
      const { h, its } = await atTheList('goes', [made('lost'), made('made again')])
      expect(its.prompts()).toHaveLength(2)
      expect(its.prompts()[1]).toContain('/job/brief.md')
      expect(h.commits.flatMap(({ changes }) => changes)).toEqual([
        expect.objectContaining({ path: 'public/weeks.html', content: 'made again' }),
      ])
    })
  })

  it('a save that is never answered, though all else is well: tried ever later, with nothing asked of pi', async () => {
    const { h, id, its } = await begun([made(), made('never')], {
      waits: { ...SOON, soonMs: [20, 20], againMs: [60_000] },
      commit: () => {
        throw away()
      },
    })
    await until(
      () => h.attempts.length === 3 && !h.hub.busy(id),
      () => h.did,
      30_000,
    )
    await pause(200)
    expect([h.attempts.length, its.prompts().length]).toEqual([3, 1])
  })
})
