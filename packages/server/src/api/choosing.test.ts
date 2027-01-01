import { describe, expect, it, vi } from 'vitest'
import { designFor } from '../build/round/design.js'
import { held } from '../build/testing/fixtures.js'
import { designOf } from '../draw/drawings.testing.js'
import { ModelError } from '../model/client.js'
import { PlatformRefusal } from '../platform/refusal.js'
import {
  all,
  codeOf,
  PLAN,
  planned,
  PROJECT,
  setUp,
  some,
  stopped,
  type S,
  type Script,
} from './mockups.testing.js'
import { pendingCorrection, type Said } from './intake-state.js'
import type { Progress } from './progress.js'
import { ALICE, AS_BOB, BOB } from './testing.js'

/** CHOOSING A MOCK-UP: yes to the plan as it stands, and to that design, together; and then the build. */
type Options = Parameters<typeof setUp>[0]
/** At the mock-ups, with so many drawn. */
async function choosing(options: Options = {}, drawn = 3) {
  const s = await planned(options, drawn)
  await s.show({ version: 1, answers: { late: 'Never' } })
  return s
}
/** What the three cost lands some seconds after them, and another session begins only then (draw/money.ts). */
const LANDS = { timeout: 9_000 }
const ids = (s: S) => s.store.mockups(s.id).map(({ id }) => id)
const agreed = (s: S, within = {}) =>
  vi.waitFor(() => expect(s.state()).toBe('agreed'), within)
const over = (s: S) => vi.waitFor(() => expect(s.hub.busy(s.id)).toBe(false))
const ALL = ['its room has gone', 'commit', 'round: agreed']
/** What our trace says that the mock-ups came to. */
const cameTo = (s: S) =>
  s.store
    .listTrace(s.id)
    .map(({ entry }) => entry as { kind: string })
    .filter(({ kind }) => kind === 'mockups')

describe('choosing one', () => {
  it('while two are still drawn: the drawing stops and its room goes, the plan is saved, and then the build begins', async () => {
    const s = await choosing({ script: some('one') }, 1)
    const letGo = s.holdRoom()
    expect(codeOf(await s.choose('one', { answers: { desk: 'Sam' } }))).toEqual([
      202,
      null,
    ])
    // Kept at once; and nothing is saved, or begun, while the room is still there.
    expect([s.row().chosen, s.row().status]).toEqual(['one', 'stopped'])
    await new Promise((done) => setTimeout(done, 20))
    expect([s.calls, s.state()]).toEqual([[], 'choosing'])
    expect(s.hub.working(s.id)).toMatchObject([{ step: 'agreeing', state: 'now' }])
    letGo()
    await agreed(s)
    expect(s.calls).toEqual(ALL)
    expect(s.commits[0]).toMatch(/Never[\s\S]*Sam/)
    expect(s.rooms.kept.size).toBe(0)
  })

  it('the others go as the build begins, and the chosen is kept whole', async () => {
    const s = await choosing()
    await s.choose('two')
    await agreed(s)
    expect([ids(s), s.row().chosen]).toEqual([['two'], 'two'])
    expect(s.store.drawnMockup(s.id, 'two')).toEqual(designOf('two'))
    expect(s.store.mockupPage(s.id, 'one', 'front', 'laptop')).toBeUndefined()
    expect(designFor(s.store, s.id)).toMatchObject({ name: 'The two', isOld: false })
  })

  it('the page is told which, once it is agreed; and a colleague may look at it', async () => {
    const s = await choosing({ script: some('one', 'two', 'three') })
    s.store.putMembers(PROJECT.id, [
      { userId: ALICE.id, role: 'owner', displayName: 'Alice', email: ALICE.email },
      { userId: BOB.id, role: 'owner', displayName: 'Bob', email: BOB.email },
    ])
    const letGo = s.holdRoom()
    expect(s.sent().mockups!.chosen).toBeNull()
    await s.choose('three')
    expect(s.sent().mockups!.chosen).toBeNull()
    letGo()
    await agreed(s)
    const { chosen, designs } = s.sent().mockups!
    expect([chosen, designs.map(({ id }) => id)]).toEqual(['three', ['three']])
    const page = await s.ask('GET', s.at('mockups/three/front/laptop'), {
      cookie: AS_BOB,
    })
    expect(page.statusCode).toBe(200)
  })

  it('one drawn before their last change may be chosen: the plan as it stands is saved with it', async () => {
    const s = await choosing()
    s.store.savePlan(s.id, {
      ...PLAN,
      studentsSee: 'The gear, and who has it.',
      changed: [],
    })
    expect(codeOf(await s.choose('one', { version: 2 }))).toEqual([202, null])
    await agreed(s)
    expect(s.commits[0]).toContain('The gear, and who has it.')
    expect(designFor(s.store, s.id)).toMatchObject({ name: 'The one', isOld: true })
  })

  it('a plan corrected in another window: refused, nothing is kept or saved, and the drawing goes on', async () => {
    const s = await choosing({ script: some('one') }, 1)
    s.store.savePlan(s.id, { ...PLAN, changed: [] })
    expect(codeOf(await s.choose())).toEqual([409, 'PLAN_CHANGED'])
    expect([s.state(), s.calls, s.row().status]).toEqual(['choosing', [], 'drawing'])
    expect([s.row().chosen, s.hub.busy(s.id)]).toEqual([null, false])
  })

  it('pressed in two windows at once, even for another one: one is taken, and it is one build', async () => {
    const s = await choosing({ script: some('one', 'two') }, 2)
    const letGo = s.holdRoom()
    const both = await Promise.all([s.choose('one'), s.choose('two')])
    letGo()
    // Either may be the first to arrive.
    const taken = both[0]!.statusCode === 202 ? 0 : 1
    expect(codeOf(both[taken]!)).toEqual([202, null])
    expect(codeOf(both[1 - taken]!)).toEqual([409, 'CONVERSATION_BUSY'])
    await agreed(s)
    expect([s.calls, ids(s)]).toEqual([ALL, [['one', 'two'][taken]]])
    expect(codeOf(await s.choose('one'))).toEqual([409, 'CONVERSATION_STATE'])
  })

  it('with no token nothing is kept or stopped, and the page brings one', async () => {
    const s = await choosing({ script: some('one') }, 1)
    s.tokens.drop(s.id)
    expect(codeOf(await s.choose())).toEqual([409, 'TOKEN_MISSING'])
    expect([s.row().status, s.row().chosen]).toEqual(['drawing', null])
  })

  it.each([
    ['nothing', {}, 400, 'CHOICE_INVALID'],
    ['no design', { version: 1, answers: {} }, 400, 'CHOICE_INVALID'],
    ['no name of one', { version: 1, answers: {}, design: 1 }, 400, 'CHOICE_INVALID'],
    [
      'something more',
      { version: 1, answers: {}, design: 'one', a: 1 },
      400,
      'CHOICE_INVALID',
    ],
    [
      'an answer to what was not asked',
      { version: 1, answers: { other: 'a' }, design: 'one' },
      ...[400, 'CHOICE_INVALID'],
    ],
    [
      'one there is not',
      { version: 1, answers: {}, design: 'redraw-1' },
      409,
      'MOCKUP_UNKNOWN',
    ],
  ] as [string, object, number, string][])(
    '%s: refused',
    async (_, body, status, code) => {
      const s = await choosing()
      expect(codeOf(await s.post('mockups/choose', body))).toEqual([status, code])
      expect([s.state(), s.row().chosen, s.calls]).toMatchObject(['choosing', null, {}])
    },
  )

  it('only its own person’s, from our own page, at the mock-ups, and in the mode they were drawn in', async () => {
    const s = await planned()
    expect(codeOf(await s.choose())).toEqual([409, 'CONVERSATION_STATE'])
    await s.show()
    expect(codeOf(await s.choose('one', {}, AS_BOB))).toEqual([404, 'NOT_FOUND'])
    const from = {
      body: { version: 1, design: 'one', answers: {} },
      origin: 'https://gear.staging.manifest.internal',
    }
    expect(codeOf(await s.ask('POST', s.at('mockups/choose'), from))).toEqual([
      ...[403, 'ORIGIN_REFUSED'],
    ])
    await s.close()
    const other = setUp({ file: s.file, mode: 'mock' })
    other.tokens.put(s.id, 'mft_test_x_two')
    expect(codeOf(await other.choose())).toEqual([409, 'CONVERSATION_STATE'])
  })

  it('a save that fails leaves them at the mock-ups, all of them; and then another may be chosen', async () => {
    let fails = true
    const commit = () => {
      if (fails) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
    }
    const s = await choosing({ commit })
    await s.choose('one')
    await over(s)
    expect(s.sent()).toMatchObject({
      conversation: { state: 'choosing' },
      mockups: { chosen: null, designs: [{ id: 'one' }, { id: 'two' }, { id: 'three' }] },
    })
    fails = false
    await s.choose('two')
    await agreed(s)
    expect([s.row().chosen, ids(s)]).toEqual(['two', ['two']])
  })

  it('built without them after that: the build is given none', async () => {
    let fails = true
    const commit = () => {
      if (fails) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
    }
    const s = await choosing({ commit })
    await s.choose('one')
    await over(s)
    fails = false
    expect((await s.skip()).statusCode).toBe(202)
    await agreed(s)
    expect([s.row().chosen, designFor(s.store, s.id)]).toEqual([null, null])
    expect(s.sent().mockups!.chosen).toBeNull()
  })

  it('set aside while the room goes: nothing is saved, and nothing begins', async () => {
    const s = await choosing({ script: some('one') }, 1)
    const letGo = s.holdRoom()
    await s.choose()
    s.store.setState(s.id, 'set-aside')
    letGo()
    await over(s)
    expect([s.state(), s.commits, ids(s)]).toEqual(['set-aside', [], ['one']])
    // They had pressed it; and nothing was agreed.
    await vi.waitFor(() => expect(cameTo(s)).toMatchObject([{ chose: null }]))
  })

  it.each([
    ['one of them', (s: S) => s.choose('two'), 'two'],
    ['without them', (s: S) => s.skip(), 'none'],
  ] as const)(
    'built, %s: what they came to is in our trace, once',
    async (_what, press, chose) => {
      const drawn = await choosing()
      await vi.waitFor(() => expect(drawn.row().hasRoom).toBe(false))
      // Nothing is at work on them here, which would write it as it ends.
      const s = setUp({ file: drawn.asItIs() })
      await s.tie()
      expect(cameTo(s)).toEqual([])
      await press(s)
      await agreed(s)
      await vi.waitFor(() => expect(cameTo(s)).toMatchObject([{ chose, redraws: 0 }]))
      expect(JSON.stringify(cameTo(s))).not.toMatch(/The two|Gear|gear|Blue/)
    },
  )
})

describe('choosing, with a change of theirs under way', { timeout: 20_000 }, () => {
  const NONE = { looks: null, does: null, cannot: [], redraw: false }
  const BLUE = { ...NONE, looks: 'Blue' }
  const model = (wish: () => unknown): Options => ({
    model: {
      complete: async (agent) => (agent === 'wish' ? await wish() : { ...PLAN }) as never,
    },
  })

  it('their words are being read, or the plan corrected: refused as busy, and nothing of the change is dropped', async () => {
    const read = held<unknown>()
    const s = await choosing(model(() => read.promise))
    await vi.waitFor(() => expect(s.row().status).toBe('done'))
    await s.wish('Blue')
    expect(codeOf(await s.choose())).toEqual([409, 'CONVERSATION_BUSY'])
    read.resolve(BLUE)
    await vi.waitFor(() => expect(s.row().redraws).toBe(1))
    expect([s.state(), s.row().chosen]).toEqual(['choosing', null])
  })

  /** No model answers the first asking; each after that is held, as the last of `tries`. */
  async function waiting(wish: unknown = BLUE, more: Options = {}) {
    const tries: ReturnType<typeof held<unknown>>[] = []
    const s = await choosing({
      hearing: ({ onHeaders }) => ({
        async complete(agent) {
          if (agent !== 'wish') return PLAN as never
          tries.push(held<unknown>())
          if (tries.length === 1) throw new ModelError('MODEL_UNREACHABLE')
          const its = await tries.at(-1)!.promise
          if (its === 'headers') {
            onHeaders?.({ fallback: false })
            return (await new Promise(() => undefined)) as never
          }
          return wish as never
        },
      }),
      again: { againMs: [60_000], awayMs: 600_000 },
      ...more,
    })
    await vi.waitFor(() => expect(s.row().status).toBe('done'))
    return { ...s, tries }
  }
  const TRIES = { againMs: [5], awayMs: 600_000 }
  const messages = (s: S, kind: Said['kind']) =>
    s.store.listMessages(s.id).filter(({ body }) => (body as Said).kind === kind)

  it('it waits for our models: they choose all the same, the wait is over, and the build hears their words', async () => {
    const s = await waiting()
    await s.wish('Blue, and send marks to Canvas', { from: 'two' })
    await over(s)
    expect(s.hub.working(s.id)).toMatchObject([{ step: 'sorting', state: 'waiting' }])
    expect(codeOf(await s.choose('two'))).toEqual([202, null])
    await agreed(s)
    await over(s)
    expect([s.calls.slice(-2), s.hub.working(s.id)]).toEqual([
      ['commit', 'round: agreed'],
      [],
    ])
    expect(designFor(s.store, s.id)!.undrawn).toEqual(['Blue, and send marks to Canvas'])
  })

  it('the same as a try of ours is made: nothing that comes of it is kept or drawn, and it is one build', async () => {
    const s = await waiting(BLUE, { again: TRIES })
    await s.wish('Blue')
    await vi.waitFor(() => expect(s.tries).toHaveLength(2))
    expect(s.hub.busy(s.id)).toBe(true)
    expect(codeOf(await s.choose())).toEqual([202, null])
    s.tries[1]!.resolve(null)
    await agreed(s)
    await over(s)
    await new Promise((done) => setTimeout(done, 30))
    expect([messages(s, 'wish-sorted'), s.row().redraws, s.draws.length]).toEqual([
      ...[[], 0, 1],
    ])
    expect([s.state(), s.hub.working(s.id), s.tries.length]).toEqual(['agreed', [], 2])
    expect(s.calls.filter((one) => one.startsWith('round'))).toHaveLength(1)
  })

  it('a try that fails once they have chosen does not wait again, and says nothing', async () => {
    const saving = held<void>()
    let hold: Promise<void> | undefined = undefined
    const s = await waiting(BLUE, { again: TRIES, read: () => hold })
    const frames: Progress[] = []
    s.hub.subscribe(s.id, (frame) => frames.push(frame))
    await s.wish('Blue')
    await vi.waitFor(() => expect(s.tries).toHaveLength(2))
    hold = saving.promise
    await s.choose()
    s.tries[1]!.resolve(Promise.reject(new ModelError('MODEL_TOO_LONG')))
    await new Promise((done) => setTimeout(done, 30))
    saving.resolve()
    await agreed(s)
    expect([frames.filter(({ kind }) => kind === 'refusal'), s.tries.length]).toEqual([
      ...[[], 2],
    ])
  })

  it('a model answers at last, and their words are being read: that is busy', async () => {
    const s = await waiting(BLUE, { again: TRIES })
    await s.wish('Blue')
    await vi.waitFor(() => expect(s.tries).toHaveLength(2))
    s.tries[1]!.resolve('headers')
    await vi.waitFor(() =>
      expect(s.hub.working(s.id)).toMatchObject([{ step: 'sorting', state: 'now' }]),
    )
    for (const press of [() => s.choose(), () => s.skip()])
      expect(codeOf(await press())).toEqual([409, 'CONVERSATION_BUSY'])
  })

  it('a choice that is refused ends no wait; nor does somebody else’s', async () => {
    const s = await waiting()
    await s.wish('Blue')
    await over(s)
    const before = s.hub.working(s.id)
    expect(codeOf(await s.choose('one', { version: 9 }))).toEqual([409, 'PLAN_CHANGED'])
    expect(codeOf(await s.choose('one', {}, AS_BOB))).toEqual([404, 'NOT_FOUND'])
    expect([before.length, s.hub.working(s.id)]).toEqual([1, before])
  })

  it('built without them as it waits: held no more than a choice', async () => {
    const s = await waiting()
    await s.wish('Blue')
    await over(s)
    expect(codeOf(await s.skip())).toEqual([202, null])
    await agreed(s)
  })

  it('the save fails after that: their words are still to be seen to, and go with the same choice again', async () => {
    let fails = true
    const s = await waiting(BLUE, {
      commit() {
        if (fails) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
      },
    })
    await s.wish('Blue')
    await over(s)
    await s.choose()
    await over(s)
    expect(s.sent().mockups!.change).toMatchObject({ words: 'Blue', done: null })
    expect(s.hub.working(s.id)).toEqual([])
    fails = false
    await s.choose()
    await agreed(s)
    expect(designFor(s.store, s.id)!.undrawn).toEqual(['Blue'])
  })

  it('sorted, and the plan waits: what we cannot do is not passed on, and no later change takes it for its own', async () => {
    const sorted = {
      ...{ looks: 'Blue', does: 'who has it', cannot: ['send marks to Canvas'] },
      redraw: true,
    }
    let plans = 0
    const s = await choosing({
      model: {
        async complete(agent) {
          if (agent === 'wish') return sorted as never
          if ((plans += 1) > 1) throw new ModelError('MODEL_UNREACHABLE')
          return { ...PLAN } as never
        },
      },
      again: { againMs: [60_000], awayMs: 600_000 },
    })
    await s.wish('Blue, who has it, and send marks to Canvas')
    await over(s)
    expect(s.hub.working(s.id)).toMatchObject([{ step: 'writing', state: 'waiting' }])
    await s.choose()
    await agreed(s)
    expect(designFor(s.store, s.id)!.undrawn).toEqual(['Blue', 'who has it'])
    expect(pendingCorrection(s.store, s.id)).toBeUndefined()
  })

  it('one is drawn with their change: it stops, and the build hears what they asked of the one they chose', async () => {
    const script: Script = (on, n, orders) =>
      orders.from === undefined ? all(on, n, orders) : stopped(on)
    const s = await choosing({ ...model(() => BLUE), script })
    await s.wish('Blue', { from: 'two' })
    await vi.waitFor(() => expect(s.draws).toHaveLength(2), LANDS)
    await over(s)
    s.calls.length = 0
    await s.choose('two')
    await agreed(s)
    expect([s.calls, ids(s)]).toEqual([ALL, ['two']])
    expect(designFor(s.store, s.id)).toMatchObject({ asked: [], undrawn: ['Blue'] })
  })

  it('the plan is written by a try as they choose: it is not kept, and the plan they chose by is the one saved', async () => {
    const [late, saving] = [held<unknown>(), held<void>()]
    let plans = 0
    const s = await choosing({
      model: {
        async complete(agent) {
          if (agent === 'wish')
            return { ...NONE, does: 'who has it', redraw: true } as never
          plans += 1
          if (plans === 1) return { ...PLAN } as never
          if (plans === 2) throw new ModelError('MODEL_UNREACHABLE')
          return (await late.promise) as never
        },
      },
      ...{ again: TRIES, read: () => (plans > 2 ? saving.promise : undefined) },
    })
    await s.wish('who has it')
    await vi.waitFor(() => expect(plans).toBe(3))
    expect(codeOf(await s.choose())).toEqual([202, null])
    late.resolve({ ...PLAN, studentsSee: 'The gear, and who has it.' })
    await new Promise((done) => setTimeout(done, 30))
    saving.resolve()
    await agreed(s)
    await over(s)
    expect([s.store.latestPlan(s.id)!.version, s.row().redraws]).toEqual([1, 0])
    expect(s.commits).toHaveLength(1)
    expect(s.commits[0]).not.toContain('who has it')
  })

  it('sorted before, and a try that begins its session as they choose: nothing is drawn beside the build', async () => {
    const [begins, saving] = [held<void>(), held<void>()]
    let isDown = false
    let tries = 0
    let hold: Promise<void> | undefined = undefined
    const script: Script = (on, n, orders) =>
      orders.from === undefined
        ? all(on, n, orders)
        : on.lost(orders.from.id, 'it was the same')
    const s = await choosing({
      ...{ ...model(() => BLUE), script, again: TRIES, read: () => hold },
      session() {
        if (!isDown) return undefined
        tries += 1
        if (tries === 1) throw new ModelError('MODEL_UNREACHABLE')
        return begins.promise
      },
    })
    await s.wish('Blue')
    await vi.waitFor(() => expect(s.sent().mockups!.undrawn).not.toBeNull(), LANDS)
    await over(s)
    const [draws, done] = [s.draws.length, messages(s, 'wish-done').length]
    isDown = true
    await s.wish('Blue')
    await vi.waitFor(() => expect(tries).toBe(2))
    hold = saving.promise
    expect(codeOf(await s.choose())).toEqual([202, null])
    begins.resolve()
    await new Promise((next) => setTimeout(next, 30))
    expect([s.state(), s.row().redraws]).toEqual(['choosing', 0])
    saving.resolve()
    await agreed(s)
    await over(s)
    expect([s.draws.length, messages(s, 'wish-done').length]).toEqual([draws, done])
    expect(designFor(s.store, s.id)!.undrawn).toEqual(['Blue'])
  })

  it('one is drawn with their change, and they said something since: the build hears of it all the same', async () => {
    const script: Script = (on, n, orders) =>
      orders.from === undefined ? all(on, n, orders) : stopped(on)
    let wishes = 0
    const s = await choosing({
      ...{ ...model(() => ((wishes += 1) === 1 ? BLUE : NONE)), script },
    })
    await s.wish('Blue')
    await vi.waitFor(() => expect(s.draws).toHaveLength(2), LANDS)
    await over(s)
    await s.wish('thanks')
    await vi.waitFor(() => expect(wishes).toBe(2))
    await over(s)
    await s.choose('one')
    await agreed(s)
    expect(designFor(s.store, s.id)!.undrawn).toEqual(['Blue'])
  })

  it('stopped, and that save fails; asked again, and drawn: the plain one is built with nothing more', async () => {
    let fails = true
    const script: Script = (on, n, orders) =>
      orders.from === undefined
        ? all(on, n, orders)
        : orders.from.id === 'redraw-1'
          ? stopped(on)
          : on.drawn(designOf(orders.from.id))
    const s = await choosing({
      ...{ ...model(() => BLUE), script },
      commit() {
        if (fails) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', 502)
      },
    })
    await s.wish('Blue')
    await vi.waitFor(() => expect(s.draws).toHaveLength(2), LANDS)
    await over(s)
    await s.choose('one')
    await over(s)
    expect(s.sent().mockups!.undrawn).toMatchObject({ words: 'Blue' })
    fails = false
    await s.wish('Blue')
    await vi.waitFor(() => expect(ids(s)).toContain('redraw-2'), LANDS)
    await over(s)
    await s.choose('one')
    await agreed(s)
    expect(designFor(s.store, s.id)).toMatchObject({ asked: [], undrawn: [] })
  })
})

describe('no longer theirs to build, as the plan is saved', () => {
  const gone: [string, (s: S) => void, string | undefined][] = [
    ['set aside', (s) => void s.store.setState(s.id, 'set-aside'), 'set-aside'],
    ['its app deleted', (s) => s.store.forgetApp(PROJECT.id), undefined],
    [
      'they are taken off the app',
      (s) =>
        s.store.putMembers(PROJECT.id, [
          { userId: BOB.id, role: 'owner', displayName: 'Bob', email: BOB.email },
        ]),
      'as it was',
    ],
  ]
  const yes: [string, (s: S) => Promise<unknown>, string][] = [
    ['a mock-up chosen', (s) => s.choose(), 'choosing'],
    [
      'yes to the plan alone',
      (s) => s.post('plan/agree', { version: 1, answers: {} }),
      'plan-ready',
    ],
  ]
  const cases = yes.flatMap(([how, press, state]) =>
    gone.map(([what, go, then]) => ({
      ...{ how, press, state, what, go },
      then: then === 'as it was' ? state : then,
    })),
  )
  async function pressed(
    { press, state, go }: (typeof cases)[number],
    when: 'read' | 'landed',
  ) {
    const failed = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    let isOn = false
    const its = () => void (isOn && go(s))
    const options: Options = when === 'read' ? { read: its } : { landed: its }
    const s: S = await (state === 'choosing' ? choosing(options) : planned(options))
    await vi.waitFor(() => expect(s.row().status).toBe('done'))
    const frames: Progress[] = []
    s.hub.subscribe(s.id, (frame) => frames.push(frame))
    isOn = true
    await press(s)
    await over(s)
    const errors = [...failed.mock.calls]
    failed.mockRestore()
    expect([errors, frames.filter(({ kind }) => kind === 'refusal')]).toEqual([[], []])
    return s
  }
  const rounds = (s: S) => s.calls.filter((one) => one.startsWith('round'))

  it.each(cases)('$how, and $what before it is sent: nothing is saved', async (one) => {
    const s = await pressed(one, 'read')
    expect([s.commits, rounds(s), s.state()]).toEqual([[], [], one.then])
  })

  it.each(cases)('$how, and $what as it is sent: no build begins', async (one) => {
    const s = await pressed(one, 'landed')
    expect([s.commits.length, rounds(s), s.state()]).toEqual([1, [], one.then])
    const said = s.store.listMessages(s.id).map(({ body }) => (body as Said).kind)
    expect(said).not.toContain('agreed')
  })
})

describe('our server stops in between: where they are then, and how it goes on', () => {
  /** A server over what was stored at that moment, and over the app as it was. */
  async function after(s: S, file: string) {
    const next = setUp({ file, app: s.files })
    await next.app.listen({ port: 0, host: '127.0.0.1' })
    return next
  }
  /** At the mock-ups, with a press that wants a token. Nothing goes on by itself: a build is begun by a press alone. */
  async function chosenAgain(s: S) {
    expect(s.sent().conversation.state).toBe('choosing')
    expect([s.hub.busy(s.id), s.sent().mockups!.chosen]).toEqual([false, null])
    // What they typed is not on the page any more; it was kept.
    expect(codeOf(await s.choose())).toEqual([409, 'TOKEN_MISSING'])
    await s.tie('mft_test_x_two')
    expect(codeOf(await s.choose())).toEqual([202, null])
    await agreed(s)
    expect(s.calls.filter((one) => one.startsWith('round'))).toHaveLength(1)
    expect([ids(s), s.row().chosen]).toEqual([['one'], 'one'])
    expect(s.files.get('docs/plan.md')).toMatch(/Never[\s\S]*Sam/)
    expect(s.draws).toEqual([])
  }
  const answers = { desk: 'Sam' }

  it('the choice is kept, and the room has not gone: they press again, and the room goes first', async () => {
    const s = await choosing({ script: some('one') }, 1)
    const letGo = s.holdRoom()
    await s.choose('one', { answers })
    const next = await after(s, s.asItIs())
    expect(next.row()).toMatchObject({ chosen: 'one', status: 'stopped', hasRoom: true })
    await chosenAgain(next)
    expect(next.rooms.did()).toContain('find')
    expect(next.row().hasRoom).toBe(false)
    expect(next.commits).toHaveLength(1)
    letGo()
    await agreed(s)
  })

  it('the room has gone, and the plan is not saved: they press again, and it is saved once', async () => {
    const cut: string[] = []
    const s: S = await choosing(
      { script: some('one'), commit: () => void cut.push(s.asItIs()) },
      1,
    )
    await s.choose('one', { answers })
    await agreed(s)
    s.files.clear()
    const next = await after(s, cut[0]!)
    expect(next.row().hasRoom).toBe(false)
    await chosenAgain(next)
    expect(next.commits).toHaveLength(1)
  })

  it('the plan is saved, and we had not heard so: they press again, and it is not saved a second time', async () => {
    const cut: string[] = []
    const s: S = await choosing(
      { script: some('one'), landed: () => void cut.push(s.asItIs()) },
      1,
    )
    await s.choose('one', { answers })
    await agreed(s)
    const next = await after(s, cut[0]!)
    await chosenAgain(next)
    expect(next.commits).toEqual([])
  })

  const LIST = [
    { id: 'S1', about: 'students', text: 'Book an item.', from: null, instead: null },
  ]
  it.each([
    ['the plan alone', PLAN, null, 1],
    ['the plan and the list', { ...PLAN, stories: LIST }, null, 1],
    ['and somebody changed the list since', { ...PLAN, stories: LIST }, '# Theirs\n', 2],
  ])('the same when its answer alone was lost: %s', async (_, plan, theirs, commits) => {
    let isLost = true
    const s = await choosing({
      landed() {
        if (isLost) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
      },
    })
    s.store.savePlan(s.id, { ...plan, changed: [] })
    await s.choose('one', { version: 2 })
    await over(s)
    expect(s.state()).toBe('choosing')
    isLost = false
    if (theirs !== null) s.files.set('docs/stories.md', theirs)
    await s.choose('one', { version: 2 })
    await agreed(s)
    expect(s.commits).toHaveLength(commits)
  })

  it('agreed, and the round not begun: no second yes; Carry on begins it (build/round/design.test.ts)', async () => {
    const cut: string[] = []
    const s: S = await choosing({ starts: () => void cut.push(s.asItIs()) })
    await s.choose('one')
    await agreed(s)
    const next = await after(s, cut[0]!)
    expect(next.state()).toBe('agreed')
    expect([ids(next), next.sent().mockups!.chosen]).toEqual([['one'], 'one'])
    expect(codeOf(await next.choose('one'))).toEqual([409, 'CONVERSATION_STATE'])
    expect(next.calls).toEqual([])
  })
})
