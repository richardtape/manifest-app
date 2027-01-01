import { describe, expect, it, vi } from 'vitest'
import { OURS_FOR_EVERYBODY } from '../builders/choice.js'
import { endWork } from '../api/work-end.js'
import type { Places } from '../builders/places.js'
import type { Run } from '../store/db.js'
import type { Line } from './line.js'
import {
  ALICE,
  PAGE,
  PROJECT,
  TOKEN,
  agreed,
  harness,
  startedRound,
  until,
  untilStatus,
  write,
} from './testing/harness.js'
import { finished, pretend, saves } from './testing/pretend.js'
import { pretendRooms } from './testing/rooms.js'
import { placeKeeper } from './places.js'

const DAY = 24 * 60 * 60_000
const PAGES = write('public/weeks.html', PAGE)

/** Places that only record what they are asked, over these runs' own. */
/** `stuck`: those that would go and cannot. */
function recording(
  there: string[] = [],
  over: Partial<Places> = {},
  stuck: string[] = [],
) {
  const did: string[] = []
  const places: Places = {
    unsaved: (place) => place === 'unsaved',
    begun: () => true,
    async sweep(keep) {
      did.push('sweep')
      for (const run of there)
        if (!keep(run) && !stuck.includes(run)) did.push(`went ${run}`)
      return stuck
    },
    rest: async (run) => void did.push(`rest ${run}`),
    down: async (run) => void did.push(`down ${run}`),
    ...over,
  }
  const { builder } = pretend(() => finished(), { is: { name: 'pi' } })
  const asked: string[] = []
  const builderNamed = (name: string) => {
    asked.push(name)
    return name === 'pi'
      ? { ...builder, places }
      : pretend(() => finished(), { is: { name } }).builder
  }
  return { did, places, builderNamed }
}

/** A store with a run of pi's for each of these, by its id. */
function withRuns(runs: Record<string, Partial<Run> & { state?: 'set-aside' }>) {
  const h = harness({ script: {} })
  for (const [id, { state, ...run }] of Object.entries(runs)) {
    const conversation = agreed(h)
    h.rounds.withoutToken(conversation)
    const made = h.store.latestRun(conversation.id)!
    h.store.saveRun({ ...made, id, builder: 'pi', place: 'there', ...run })
    if (state !== undefined) h.store.setState(conversation.id, state)
  }
  return h
}
const choice = OURS_FOR_EVERYBODY
const PI_FOR_ALICE = { everybody: 'ours', people: { [ALICE.email]: 'pi' } }

describe('as our server starts, and once an hour', () => {
  it('keeps each run that may go on, stops what still runs of it, and lets the others go', async () => {
    const h = withRuns({
      waits: { status: 'interrupted' },
      stopped: { status: 'stopped' },
      done: { status: 'done' },
      aside: { status: 'stopped', state: 'set-aside' },
    })
    const { did, builderNamed } = recording([
      'waits',
      'stopped',
      'done',
      'aside',
      'nobody’s',
    ])
    const keeper = placeKeeper({ store: h.store, builderNamed, choice })
    await keeper.tidy(true)
    expect(did).toEqual([
      'sweep',
      'went done',
      'went aside',
      'went nobody’s',
      'rest waits',
      'rest stopped',
    ])
    expect(h.store.runsWithPlace().map(({ id }) => id)).toEqual(['waits', 'stopped'])
    did.length = 0
    await keeper.tidy(false)
    expect(did).not.toContain('rest waits')
  })

  it('a run whose place was never made is forgotten once a sweep worked, and one that is left is not', async () => {
    const h = withRuns({ never: { status: 'done' }, stuck: { status: 'done' } })
    const failing = recording([], { sweep: () => Promise.reject(new Error('away')) })
    const log = vi.fn()
    const { builderNamed } = failing
    await placeKeeper({ store: h.store, builderNamed, choice, log }).tidy(false)
    expect(h.store.runsWithPlace()).toHaveLength(2)
    const works = recording([], {}, ['stuck'])
    await placeKeeper({ store: h.store, builderNamed: works.builderNamed, choice }).tidy(
      false,
    )
    expect(h.store.runsWithPlace().map(({ id }) => id)).toEqual(['stuck'])
  })

  it('7 days after its last use a place goes; before that it stays', async () => {
    const h = withRuns({ old: { status: 'stopped' } })
    const { builderNamed } = recording(['old'])
    const after = (ms: number) =>
      placeKeeper({
        store: h.store,
        builderNamed,
        choice,
        now: () => new Date(Date.now() + ms),
      }).tidy(false)
    await after(7 * DAY - 60_000)
    expect(h.store.runsWithPlace()).toHaveLength(1)
    await after(7 * DAY + 60_000)
    expect(h.store.runsWithPlace()).toEqual([])
  })

  it('one whose last save may have landed without our knowing is never let go', async () => {
    const h = withRuns({
      old: { status: 'stopped', place: 'unsaved' },
      aside: { status: 'stopped', place: 'unsaved', state: 'set-aside' },
    })
    const { builderNamed } = recording(['old', 'aside'])
    const now = () => new Date(Date.now() + 100 * DAY)
    await placeKeeper({ store: h.store, builderNamed, choice, now }).tidy(false)
    expect(h.store.runsWithPlace()).toHaveLength(2)
  })

  it('with nobody on such a builder, and no place left of one, none is ever asked', async () => {
    const h = harness({ script: {} })
    const { did, builderNamed } = recording()
    await placeKeeper({ store: h.store, builderNamed, choice }).tidy(true)
    expect(did).toEqual([])
    // Somebody has it, or somebody had: then what is left over is looked for.
    await placeKeeper({ store: h.store, builderNamed, choice: PI_FOR_ALICE }).tidy(true)
    expect(did).toEqual(['sweep'])
  })

  it('a failure is logged, without its words, and the rest goes on', async () => {
    const h = withRuns({ one: { status: 'stopped' }, two: { status: 'stopped' } })
    const did: string[] = []
    const { builderNamed } = recording([], {
      rest: async (run) => {
        did.push(run)
        throw new Error('sk-not-for-a-log')
      },
    })
    const log = vi.fn()
    await placeKeeper({ store: h.store, builderNamed, choice, log }).tidy(true)
    expect(did).toEqual(['one', 'two'])
    const away = recording([], { sweep: () => Promise.reject(new Error('no Docker')) })
    await placeKeeper({
      store: h.store,
      builderNamed: away.builderNamed,
      choice,
      log,
    }).tidy(true)
    expect(log).toHaveBeenCalledTimes(3)
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/sk-|Docker/)
  })

  it('looks again each hour, until our server stops', async () => {
    const { did, builderNamed } = recording()
    const store = {
      runsWithPlace: () => [],
      forgetPlace: () => {},
      conversationById: () => undefined,
    }
    const keeper = placeKeeper({ store, builderNamed, choice: PI_FOR_ALICE, everyMs: 5 })
    keeper.start()
    await vi.waitFor(() => expect(did.length).toBeGreaterThan(2))
    keeper.stop()
    const seen = did.length
    await new Promise((done) => setTimeout(done, 30))
    expect(did).toHaveLength(seen)
  })
})

describe('as a round ends', () => {
  const round = async (ends: 'done' | 'limit', place = 'there') => {
    const { did, places } = recording()
    const { builder } = pretend(async ({ desk }) => {
      desk.keepPlace(place)
      await saves(desk, PAGES)
      return ends === 'done' ? finished() : { kind: 'limit', reason: null }
    })
    const begun = await startedRound({
      script: {},
      builder: { ...builder, places },
      autoBuild: true,
    })
    await untilStatus(begun.h, begun.id, ends === 'done' ? 'done' : 'needs-you')
    await until(
      () => !begun.h.hub.busy(begun.id),
      () => did,
    )
    return { ...begun, did, run: begun.h.store.latestRun(begun.id)! }
  }

  it('done: its place is taken away, and forgotten', async () => {
    const { did, run, h, id } = await round('done')
    await until(
      () => h.store.latestRun(id)?.place === null,
      () => did,
    )
    expect(did).toEqual([`down ${run.id}`])
  })

  it('at a limit it stays, for Carry on', async () => {
    const { did, run } = await round('limit')
    expect(did).toEqual([])
    expect(run.place).toBe('there')
  })

  it('done with a save not known to have landed: it stays', async () => {
    expect((await round('done', 'unsaved')).did).toEqual([])
  })
})

describe('a place that is a room of the platform’s', () => {
  it('goes by the token of its round, in the same turn as what its builder asked of it last', async () => {
    const platform = pretendRooms()
    const { places } = recording()
    const { builder } = pretend(async ({ desk }) => {
      desk.keepPlace('there')
      const rooms = desk.rooms()
      await rooms.open({ image: 'agent', agentModel: 'm', level: null })
      await saves(desk, PAGES)
      // Asked for and not waited for, as pi does.
      void rooms.rest()
      return finished()
    })
    const { h, id } = await startedRound({
      script: {},
      rooms: platform.rooms,
      builder: {
        ...builder,
        places: { ...places, down: async (_run, rooms) => rooms?.remove() },
      },
      autoBuild: true,
    })
    const run = h.store.latestRun(id)!.id
    await until(
      () => h.store.latestRun(id)?.place === null && platform.did().length === 4,
      () => platform.did(),
    )
    expect(platform.did()).toEqual(['open', 'rest', 'find', 'remove'])
    expect(platform.calls[2]).toEqual(['find', TOKEN, PROJECT.id, run])
    expect(platform.calls[3]).toEqual(['remove', TOKEN, 'room-1'])
  })
})

describe('a change set aside', () => {
  it.each([
    ['its place goes then, and is forgotten', 'there', ['down aside'], null],
    ['but not one whose last save may have landed', 'unsaved', [], 'unsaved'],
  ])('%s', async (_, place, does, left) => {
    const { did, builderNamed } = recording()
    const h = harness({ script: {}, builderNamed })
    const conversation = agreed(h)
    h.rounds.withoutToken(conversation)
    const made = h.store.latestRun(conversation.id)!
    h.store.saveRun({ ...made, id: 'aside', builder: 'pi', place })
    const waiting = h.store.setState(conversation.id, 'waiting')
    const line = { released: () => undefined } as unknown as Line
    const drawings = { stop: async () => undefined, record: () => undefined }
    endWork({ store: h.store, hub: h.hub, rounds: h.rounds, line, drawings }, waiting, {
      by: ALICE.id,
      why: 'stopped',
    })
    expect(h.store.conversationById(conversation.id)?.state).toBe('set-aside')
    expect(did).toEqual(does)
    await until(
      () => h.store.getRun('aside')?.place === left,
      () => did,
    )
  })
})

describe('where a builder works, as the desk keeps it', () => {
  it('is there after a pause and a restart; and never holds what is shaped like a credential', async () => {
    const seen: (string | null)[] = []
    const { builder } = pretend(({ desk }) => {
      seen.push(desk.place())
      expect(() => desk.keepPlace('{"key":"sk-abc"}')).toThrow('credential')
      desk.keepPlace(`leg ${seen.length}`)
      return { kind: 'limit', reason: null }
    })
    const { h, id } = await startedRound({ script: {}, builder })
    await untilStatus(h, id, 'needs-you')
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => seen.length === 2 && !h.hub.busy(id),
      () => seen,
    )
    const after = harness({ script: {}, builder, sessionIds: 'after' }, h.file)
    after.rounds.interruptedOnBoot()
    after.rounds.carryOn(after.store.getConversation(id, ALICE.id)!, TOKEN)
    await until(
      () => seen.length === 3,
      () => seen,
    )
    expect(seen).toEqual([null, 'leg 1', 'leg 2'])
  })
})
