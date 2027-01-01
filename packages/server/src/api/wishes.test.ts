import { describe, expect, it, vi } from 'vitest'
import { held } from '../build/testing/fixtures.js'
import { designOf, IDEAS } from '../draw/drawings.testing.js'
import { answered, ModelError, type Model } from '../model/client.js'
import type { Said } from './intake-state.js'
import {
  all,
  codeOf,
  PLAN,
  planned,
  setUp,
  some,
  stopped,
  type S,
  type Script,
} from './mockups.testing.js'
import type { Progress } from './progress.js'
import { AS_BOB } from './testing.js'
import { isAltered } from './wishes.js'

/** SOMETHING TO CHANGE: what they say of a mock-up, or of the plan while we draw, and what comes of it, in which order. */
const NONE = { looks: null, does: null, cannot: [], redraw: false }
const BLUE = { ...NONE, looks: 'Blue', redraw: true }
const WHO = { ...NONE, does: 'students see who has it', redraw: true }
const KEEP = { ...NONE, does: 'keep loans for a year' }
const CORRECTED = { ...PLAN, studentsSee: 'The gear, and who has it.' }

// Of a plan that has one: pi's are written without, unless our server is told otherwise.
it.each([
  ['the same', '### One\n\nA page for the day’s loans.', false],
  ['spaced and quoted another way', "### One\nA page for the day's  loans. ", false],
  ['another', '### One\n\nA page for the year’s loans.', true],
  ['none', undefined, true],
])('a detail that is %s', (_, detail, altered) => {
  const plan = { ...PLAN, changed: [], detail: '### One\n\nA page for the day’s loans.' }
  expect(isAltered({ ...plan, detail }, plan)).toBe(altered)
})

/** What the three cost lands some seconds after them, and another session begins only then (draw/money.ts). */
const LANDS = { timeout: 9_000 }

/** Draws the three, and then whatever redraw is asked for. */
const each: Script = (on, n, orders) =>
  orders.from === undefined ? all(on, n, orders) : on.drawn(designOf(orders.from.id))

/** Each agent's answers in turn: a value, or what makes one, or throws. */
function answering(answers: Record<string, unknown[]>) {
  const calls: string[] = []
  const model: Model = {
    complete(agent, schema, _messages, check) {
      calls.push(agent)
      const one = answers[agent]?.shift()
      return answered(
        async () => (typeof one === 'function' ? (one as () => unknown)() : one),
        schema,
        check,
      )
    },
  }
  return { model, calls }
}

/** At the mock-ups, with the three drawn. */
async function choosing(
  answers: Record<string, unknown[]>,
  options: Parameters<typeof setUp>[0] = {},
  drawn = 3,
) {
  const asked = answering({ ...answers, plan: [PLAN, ...(answers['plan'] ?? [])] })
  const s = await planned({ script: each, model: asked.model, ...options }, drawn)
  await s.show({ version: 1, answers: { late: 'A day.' } })
  if (drawn === 3) await vi.waitFor(() => expect(s.row().status).toBe('done'))
  asked.calls.length = 0
  const frames: Progress[] = []
  s.hub.subscribe(s.id, (frame) => frames.push(frame))
  return { ...s, asks: asked.calls, frames }
}
type At = Awaited<ReturnType<typeof choosing>>

const version = (s: S) => s.store.latestPlan(s.id)!.version
const ids = (s: S) => s.store.mockups(s.id).map(({ id }) => id)
const change = (s: S) => s.sent().mockups!.change
/** Their words are seen to, and nothing is at work. */
const seenTo = async (s: At) => {
  await vi.waitFor(() => expect(change(s)?.done ?? null).not.toBeNull())
  await vi.waitFor(() => expect(s.hub.busy(s.id)).toBe(false))
}
const over = (s: S) => vi.waitFor(() => expect(s.hub.busy(s.id)).toBe(false))
const steps = (s: At) =>
  s.frames.flatMap((one) => (one.kind === 'step' ? [`${one.step}: ${one.state}`] : []))
const refusals = (s: At) =>
  s.frames.flatMap((one) => (one.kind === 'refusal' ? [one.code] : []))
const states = (s: At) =>
  new Set(
    s.frames.flatMap((one) => (one.kind === 'state' ? [one.conversation.state] : [])),
  )
const messages = (s: S, kind: Said['kind']) =>
  s.store.listMessages(s.id).filter(({ body }) => (body as Said).kind === kind)

describe('at the mock-ups', { timeout: 15_000 }, () => {
  it('looks alone: one is drawn from the one they mean, with their words, and the plan stays as it was', async () => {
    const s = await choosing({ wish: [BLUE] })
    expect((await s.wish('  Blue, please ', { from: 'two' })).statusCode).toBe(202)
    await vi.waitFor(() => expect(ids(s)).toContain('redraw-1'), LANDS)
    await seenTo(s)
    expect([version(s), s.asks]).toEqual([1, ['wish']])
    expect(s.draws.at(-1)!.from).toMatchObject({
      ...{ from: 'two', id: 'redraw-1', words: 'Blue, please' },
    })
    expect(s.row()).toMatchObject({ redraws: 1, planChanged: false })
    const { change, corrected, redrawsLeft, designs } = s.sent().mockups!
    expect(change).toEqual({
      ...{ from: 'two', words: 'Blue, please', cannot: [] },
      done: { did: true, noneLeft: false },
    })
    expect([corrected, redrawsLeft]).toEqual([null, 1])
    expect(designs.map(({ old }) => old)).toEqual([false, false, false, false])
    expect(steps(s)).toEqual(['sorting: now', 'sorting: done'])
  })

  it('whatever they say of looks is drawn, also where the model would draw nothing', async () => {
    const s = await choosing({ wish: [{ ...BLUE, redraw: false }] })
    await s.wish('Blue')
    await vi.waitFor(() => expect(ids(s)).toContain('redraw-1'), LANDS)
    await seenTo(s)
    expect([version(s), s.row().redraws]).toEqual([1, 1])
    expect(change(s)!.done).toMatchObject({ did: true, noneLeft: false })
  })

  it('looks, and what no page would show: the plan is corrected, and one is drawn for the looks', async () => {
    const words = 'Make it blue, and keep loans for a year'
    const s = await choosing({
      wish: [{ ...KEEP, looks: 'Make it blue' }],
      plan: [{ ...PLAN, itKeeps: 'A year.' }],
    })
    await s.wish(words)
    await vi.waitFor(() => expect(ids(s)).toContain('redraw-1'), LANDS)
    await seenTo(s)
    expect([version(s), s.row().redraws]).toEqual([2, 1])
    expect(s.draws.at(-1)!.from).toMatchObject({ id: 'redraw-1', words })
    expect(s.draws.at(-1)!.brief).toContain('A year.')
  })

  it('what the app does, with nothing to see: the plan is corrected, none is drawn, and it is no redraw', async () => {
    const s = await choosing({ wish: [KEEP], plan: [{ ...PLAN, itKeeps: 'A year.' }] })
    await s.wish('And keep loans for a year')
    await seenTo(s)
    expect([version(s), s.asks, s.draws.length]).toEqual([2, ['wish', 'plan'], 1])
    expect(s.row()).toMatchObject({ redraws: 0, planChanged: true, status: 'done' })
    const { designs, redrawsLeft } = s.sent().mockups!
    expect([designs.map(({ old }) => old), redrawsLeft]).toEqual([[true, true, true], 2])
    // Of their own words, those that are of it; kept as any correction of theirs is.
    expect(messages(s, 'correction').map(({ from, body }) => [from, body])).toEqual([
      ['person', { kind: 'correction', text: 'keep loans for a year', after: 1 }],
    ])
    expect(steps(s)).toEqual([
      ...['sorting: now', 'sorting: done', 'reading: now', 'reading: done'],
      ...['writing: now', 'writing: done'],
    ])
    // Or the screen they are on would go, and what they typed with it.
    expect(states(s)).toEqual(new Set(['choosing']))
  })

  it('both: the plan first, and one is drawn by it', async () => {
    const both = { ...WHO, looks: 'Blue' }
    const s = await choosing({ wish: [both], plan: [CORRECTED] })
    await s.wish('Blue, and students see who has it')
    await vi.waitFor(() => expect(ids(s)).toContain('redraw-1'), LANDS)
    await seenTo(s)
    const { brief, from } = s.draws.at(-1)!
    expect(brief).toContain('The gear, and who has it.')
    expect(from!.words).toBe('Blue, and students see who has it')
    expect(s.sent().mockups!.designs.map(({ id, old }) => [id, old])).toEqual([
      ...[
        ['one', true],
        ['two', true],
        ['three', true],
      ],
      ['redraw-1', false],
    ])
    expect(s.row()).toMatchObject({ redraws: 1, planChanged: true })
  })

  it.each([
    ['nothing to do', NONE, []],
    [
      'what we cannot do',
      { ...NONE, cannot: ['send marks to Canvas'] },
      ['send marks to Canvas'],
    ],
  ])(
    '%s: nothing is drawn, used or corrected, and it is said',
    async (_, sorted, cannot) => {
      const s = await choosing({ wish: [sorted] })
      await s.wish('Blue: looks great!')
      await seenTo(s)
      expect([version(s), s.asks, s.draws.length]).toEqual([1, ['wish'], 1])
      expect(s.row()).toMatchObject({ redraws: 0, planChanged: false })
      expect(change(s)).toMatchObject({ cannot, done: { did: false, noneLeft: false } })
    },
  )

  // The planner writes these anew each time. (Its detail: above.)
  const KEPT = { ...PLAN, assumed: ['Two at a time.', 'Nobody pays.'] }
  it.each([
    ['as it was', PLAN, PLAN],
    [
      'in another form',
      KEPT,
      {
        ...{ ...KEPT, assumed: ['nobody pays', ' Two at a  time. '] },
        onlyYouKnow: [
          { id: 'at-the-desk', ask: 'Who is at  the desk?' },
          { id: 'late', ask: 'May a loan be late?' },
        ],
      },
    ],
  ])(
    'a correction that the plan comes back from %s: nothing changed',
    async (_, was, plan) => {
      const s = await choosing({ wish: [KEEP], plan: [plan] })
      s.store.savePlan(s.id, { ...was, detail: undefined, changed: [] })
      await s.wish('keep loans for a year', { version: 2 })
      await seenTo(s)
      expect([version(s), change(s)!.done]).toEqual([2, { did: false, noneLeft: false }])
      expect(s.row().planChanged).toBe(false)
    },
  )

  it.each([
    ['what we assumed', { assumed: ['For a year.'] }],
    ['what only they know', { onlyYouKnow: [{ id: 'late', ask: 'For how long?' }] }],
  ])('a correction that alters only %s is one', async (_, its) => {
    const s = await choosing({ wish: [KEEP], plan: [{ ...PLAN, ...its }] })
    await s.wish('keep loans for a year')
    await seenTo(s)
    expect([version(s), change(s)!.done]).toEqual([2, { did: true, noneLeft: false }])
    expect(s.row().planChanged).toBe(true)
    expect(s.sent().mockups!.designs.every(({ old }) => old)).toBe(true)
  })

  it('the press is told at once, to every window; and what we cannot do as soon as it is sorted', async () => {
    const [read, written] = [held<unknown>(), held<unknown>()]
    const s = await choosing({
      ...{ wish: [() => read.promise], plan: [() => written.promise] },
    })
    const told = () =>
      s.frames
        .flatMap((one) => (one.kind === 'state' ? [one.mockups!.change] : []))
        .at(-1)
    await s.wish('keep loans for a year, and send marks to Canvas')
    expect(told()).toMatchObject({
      words: 'keep loans for a year, and send marks to Canvas',
      cannot: [],
      done: null,
    })
    read.resolve({ ...KEEP, cannot: ['send marks to Canvas'] })
    await vi.waitFor(() => expect(s.asks).toEqual(['wish', 'plan']))
    expect(told()).toMatchObject({ cannot: ['send marks to Canvas'], done: null })
    written.resolve(CORRECTED)
    await seenTo(s)
  })

  describe('after two', () => {
    const twice = async (answers: Parameters<typeof choosing>[0]) => {
      const s = await choosing(answers)
      s.change((its) => void (its.redraws = 2))
      return s
    }
    it('looks alone are refused: nothing is drawn and nothing changed', async () => {
      const s = await twice({ wish: [BLUE] })
      await s.wish('Blue')
      await seenTo(s)
      expect(change(s)!.done).toEqual({ did: false, noneLeft: true })
      expect([version(s), s.draws.length, s.row().redraws]).toEqual([1, 1, 2])
      expect(refusals(s)).toEqual([])
    })

    it.each([
      ['that no page shows', KEEP, false],
      ['that a page would show', WHO, true],
    ])(
      'a correction %s is taken still, and none is drawn',
      async (_, sorted, noneLeft) => {
        const s = await twice({ wish: [sorted], plan: [CORRECTED] })
        await s.wish('students see who has it, and keep loans for a year')
        await seenTo(s)
        expect(change(s)!.done).toEqual({ did: true, noneLeft })
        expect([version(s), s.draws.length, s.row().planChanged]).toEqual([2, 1, true])
      },
    )
  })

  it('while two are still being drawn: it is drawn after them, in the same room', async () => {
    const two = held<void>()
    const script: Script = async (on, _n, orders) => {
      if (orders.from !== undefined) return on.drawn(designOf(orders.from.id))
      on.ideas(IDEAS)
      on.drawn(designOf('one'))
      await two.promise
      for (const id of ['two', 'three']) on.drawn(designOf(id))
    }
    const s = await choosing({ wish: [BLUE] }, { script }, 1)
    await s.wish('Blue')
    await seenTo(s)
    expect(s.sent().mockups).toMatchObject({
      ...{ coming: ['two', 'three', 'redraw-1'], redrawsLeft: 1, status: 'drawing' },
    })
    expect(s.draws).toHaveLength(1)
    two.resolve()
    await vi.waitFor(() => expect(s.row().status).toBe('done'))
    expect(ids(s)).toEqual(['one', 'two', 'three', 'redraw-1'])
    expect(s.draws.map(({ from }) => from?.id)).toEqual([undefined, 'redraw-1'])
    expect(s.rooms.did().filter((one) => one === 'remove')).toHaveLength(1)
  })

  it('two presses at once, in two windows: one is taken, and it is one redraw', async () => {
    const read = held<unknown>()
    const s = await choosing({ wish: [() => read.promise] })
    const both = await Promise.all([s.wish('Blue'), s.wish('Blue')])
    expect(both.map(codeOf).sort()).toEqual([
      [202, null],
      [409, 'CONVERSATION_BUSY'],
    ])
    read.resolve(BLUE)
    await seenTo(s)
    expect([s.asks, s.row().redraws, messages(s, 'wish').length]).toEqual([
      ['wish'],
      1,
      1,
    ])
  })

  it('while it is read nobody says yes to the plan; a drawing goes on all the same', async () => {
    const read = held<unknown>()
    const s = await choosing({ wish: [() => read.promise] })
    await s.wish('Blue')
    expect(codeOf(await s.skip())).toEqual([409, 'CONVERSATION_BUSY'])
    expect((await s.resume()).statusCode).toBe(202)
    read.resolve(NONE)
    await seenTo(s)
  })

  it('a plan corrected in another window meanwhile: refused, and nothing is kept', async () => {
    const s = await choosing({ wish: [BLUE] })
    s.store.savePlan(s.id, { ...CORRECTED, changed: ['studentsSee'] })
    expect(codeOf(await s.wish('Blue'))).toEqual([409, 'PLAN_CHANGED'])
    expect([s.asks, messages(s, 'wish')]).toEqual([[], []])
  })

  it.each([
    ['no words', { words: '  ' }, 400, 'CHANGE_INVALID'],
    ['too many', { words: 'a'.repeat(501) }, 400, 'CHANGE_INVALID'],
    ['something more', { more: 1 }, 400, 'CHANGE_INVALID'],
    ['one that is not there', { from: 'redraw-1' }, 409, 'MOCKUP_UNKNOWN'],
  ])('%s: refused', async (_, over, status, code) => {
    const s = await choosing({})
    expect(codeOf(await s.wish('Blue', over))).toEqual([status, code])
    expect(s.asks).toEqual([])
  })

  it('somebody else’s, before the mock-ups, and with no token', async () => {
    const s = await choosing({})
    expect(codeOf(await s.wish('Blue', {}, AS_BOB))).toEqual([404, 'NOT_FOUND'])
    s.tokens.drop(s.id)
    expect(codeOf(await s.wish('Blue'))).toEqual([409, 'TOKEN_MISSING'])
    const early = await planned()
    expect(codeOf(await early.wish('Blue'))).toEqual([409, 'CONVERSATION_STATE'])
  })

  it('set aside while it is read: nothing comes of it', async () => {
    const read = held<unknown>()
    const s = await choosing({ wish: [() => read.promise] })
    await s.wish('students see who has it')
    s.store.setState(s.id, 'set-aside')
    read.resolve(WHO)
    await over(s)
    // Nor is a plan written for it, and paid for.
    expect(s.asks).toEqual(['wish'])
    expect([s.state(), s.row().redraws, refusals(s)]).toEqual(['set-aside', 0, []])
  })
})

describe('a redraw that comes to nothing', { timeout: 25_000 }, () => {
  /** Each redraw in turn: lost, at once or when the test lets it; or drawn until somebody stops it. */
  const redraws =
    (...its: (true | 'stays' | Promise<void>)[]): Script =>
    async (on, n, orders) => {
      if (orders.from === undefined) return all(on, n, orders)
      const one = its.shift()
      if (one === 'stays') return stopped(on)
      if (one !== true) await one
      on.lost(orders.from.id, 'it was the same')
    }
  const undrawn = (s: S) => s.sent().mockups!.undrawn

  it('their words come back with it, until they ask again; and what is then drawn is none', async () => {
    const script: Script = (on, n, orders) =>
      orders.from?.id === 'redraw-1'
        ? on.lost('redraw-1', 'it was the same')
        : each(on, n, orders)
    const s = await choosing({ wish: [BLUE, BLUE] }, { script })
    await s.wish('Blue', { from: 'two' })
    await seenTo(s)
    expect(change(s)!.done).toMatchObject({ did: true })
    await vi.waitFor(
      () => expect(undrawn(s)).toEqual({ id: 'redraw-1', from: 'two', words: 'Blue' }),
      LANDS,
    )
    expect(s.sent().mockups!.redrawsLeft).toBe(2)
    await s.wish('Blue')
    expect(undrawn(s)).toBeNull()
    await vi.waitFor(() => expect(ids(s)).toContain('redraw-2'), LANDS)
    await seenTo(s)
    expect(undrawn(s)).toBeNull()
  })

  /** Its first redraw comes to nothing. */
  const lostOnce: Script = (on, n, orders) =>
    orders.from?.id === 'redraw-1'
      ? on.lost('redraw-1', 'it was the same')
      : each(on, n, orders)
  it('sent again as it was: one is drawn, and the plan is not corrected a second time', async () => {
    const more = { ...PLAN, studentsSee: 'One more item each.' }
    const s = await choosing(
      {
        wish: [WHO, WHO],
        plan: [more, { ...PLAN, studentsSee: 'Two more items each.' }],
      },
      { script: lostOnce },
    )
    const words = 'students see who has it, one more item each'
    await s.wish(words, { from: 'two' })
    await vi.waitFor(() => expect(undrawn(s)).not.toBeNull(), LANDS)
    await over(s)
    expect([version(s), s.asks]).toEqual([2, ['wish', 'plan']])
    s.frames.length = 0
    await s.wish(words, { from: 'two', version: 2 })
    await vi.waitFor(() => expect(ids(s)).toContain('redraw-2'), LANDS)
    await seenTo(s)
    expect([version(s), s.asks]).toEqual([2, ['wish', 'plan']])
    expect(s.draws.at(-1)!.from).toMatchObject({ from: 'two', id: 'redraw-2', words })
    expect(change(s)!.done).toEqual({ did: true, noneLeft: false })
    // Nothing is read of how apps are built: no plan is written.
    expect(steps(s)).toEqual(['sorting: now', 'sorting: done'])
  })

  it('sent again in other words: it is another, and sorted anew', async () => {
    const s = await choosing(
      {
        wish: [WHO, { ...NONE, looks: 'see who has it', redraw: false }],
        plan: [CORRECTED],
      },
      { script: lostOnce },
    )
    await s.wish('students see who has it', { from: 'two' })
    await vi.waitFor(() => expect(undrawn(s)).not.toBeNull(), LANDS)
    await over(s)
    await s.post('mockups/change', {
      ...{ version: 2, from: 'two', words: 'students see who has it now' },
    })
    await seenTo(s)
    expect(s.asks).toEqual(['wish', 'plan', 'wish'])
  })

  // "Start from" changes by itself as they open another one.
  it('sent again from another mock-up: drawn from that one, and the plan is not corrected a second time', async () => {
    const s = await choosing(
      { wish: [WHO, WHO], plan: [CORRECTED, CORRECTED] },
      { script: lostOnce },
    )
    await s.wish('students see who has it', { from: 'two' })
    await vi.waitFor(() => expect(undrawn(s)).not.toBeNull(), LANDS)
    await over(s)
    await s.wish('students see who has it', { from: 'three', version: 2 })
    await vi.waitFor(() => expect(ids(s)).toContain('redraw-2'), LANDS)
    await seenTo(s)
    expect([version(s), s.asks]).toEqual([2, ['wish', 'plan']])
    expect(s.draws.at(-1)!.from).toMatchObject({ from: 'three', id: 'redraw-2' })
  })

  it('sent again, and that fails before it is drawn: the next is no second correction either', async () => {
    const month = { monthlyUsd: 50, remainingUsd: 40, resetsAt: null }
    const s = await choosing(
      { wish: [WHO], plan: [CORRECTED] },
      { script: lostOnce, budget: () => ({ ...month }) },
    )
    const again = () => s.wish('students see who has it', { version: 2 })
    await s.wish('students see who has it')
    await vi.waitFor(() => expect(undrawn(s)).not.toBeNull(), LANDS)
    await over(s)
    month.remainingUsd = 0
    await again()
    await over(s)
    expect(refusals(s)).toEqual(['MODEL_BUDGET_EXHAUSTED'])
    month.remainingUsd = 40
    await again()
    await seenTo(s)
    expect([version(s), s.asks]).toEqual([2, ['wish', 'plan']])
  })

  it('one that was drawn, asked for once more, is asked of the plan too', async () => {
    const more = { ...PLAN, studentsSee: 'Two more items each.' }
    const s = await choosing({ wish: [WHO, WHO], plan: [CORRECTED, more] })
    await s.wish('students see who has it')
    await vi.waitFor(() => expect(ids(s)).toContain('redraw-1'), LANDS)
    await seenTo(s)
    await s.wish('students see who has it', { version: 2 })
    await seenTo(s)
    expect([version(s), s.asks]).toEqual([3, ['wish', 'plan', 'wish', 'plan']])
  })

  it('the first of two, lost after they asked for the second: told all the same; and both, when both are', async () => {
    const [first, second] = [held<void>(), held<void>()]
    const s = await choosing(
      { wish: [BLUE, { ...BLUE, looks: 'Bigger' }] },
      { script: redraws(first.promise, second.promise) },
    )
    await s.wish('Blue')
    await seenTo(s)
    await s.wish('Bigger', { from: 'three' })
    await vi.waitFor(() => expect(change(s)).toMatchObject({ words: 'Bigger' }))
    await seenTo(s)
    expect(undrawn(s)).toBeNull()
    first.resolve()
    await vi.waitFor(() => expect(undrawn(s)).toMatchObject({ words: 'Blue' }), LANDS)
    second.resolve()
    await vi.waitFor(
      () =>
        expect(undrawn(s)).toEqual({
          ...{ id: 'redraw-2', from: 'three', words: 'Blue\nBigger' },
        }),
      LANDS,
    )
  })

  it.each([
    ['the one text we put back', 'two'],
    ['it, from another mock-up', 'three'],
  ])(
    'two lost together, and sent again as %s: one is drawn, and nothing is corrected twice',
    async (_, from) => {
      const more = { ...PLAN, studentsSee: 'One more item each.' }
      const s = await choosing(
        { wish: [WHO, { ...BLUE, cannot: ['send email'] }], plan: [more] },
        { script: redraws(true, true, 'stays') },
      )
      await s.wish('students see who has it')
      await seenTo(s)
      await s.wish('Blue', { from: 'two', version: 2 })
      const words = 'students see who has it\nBlue'
      await vi.waitFor(() => expect(undrawn(s)).toMatchObject({ words }), LANDS)
      await seenTo(s)
      expect(s.row().redraws).toBe(0)
      await s.wish(words, { from, version: 2 })
      await vi.waitFor(
        () => expect(s.draws.at(-1)!.from).toMatchObject({ from, words }),
        LANDS,
      )
      await seenTo(s)
      expect([version(s), s.asks]).toEqual([2, ['wish', 'plan', 'wish']])
      expect(change(s)!.cannot).toEqual(['send email'])
      expect(s.row()).toMatchObject({ redraws: 1, wishes: [{ id: 'redraw-3', words }] })
    },
  )

  it('the first of two lost together, sent again by itself, is not corrected twice either', async () => {
    const s = await choosing(
      { wish: [WHO, BLUE], plan: [CORRECTED] },
      { script: redraws(true, true, 'stays') },
    )
    await s.wish('students see who has it')
    await seenTo(s)
    await s.wish('Blue', { version: 2 })
    await vi.waitFor(() => expect(undrawn(s)).toMatchObject({ id: 'redraw-2' }), LANDS)
    await seenTo(s)
    await s.wish('students see who has it', { version: 2 })
    await seenTo(s)
    expect([version(s), s.asks]).toEqual([2, ['wish', 'plan', 'wish']])
  })
})

describe('when it goes wrong', () => {
  const fails = (code: ConstructorParameters<typeof ModelError>[0]) => () => {
    throw new ModelError(code)
  }

  it('the sorting: said, their words are kept, and the same press again is another try', async () => {
    const s = await choosing({ wish: [fails('MODEL_TOO_LONG'), BLUE] })
    await s.wish('Blue')
    await over(s)
    expect([refusals(s), s.state()]).toEqual([['MODEL_TOO_LONG'], 'choosing'])
    expect(change(s)).toEqual({ from: 'one', words: 'Blue', cannot: [], done: null })
    await s.wish('Blue')
    await seenTo(s)
    expect(s.row().redraws).toBe(1)
  })

  it('the correction: nothing is drawn by a plan that did not come, and their words are kept', async () => {
    const s = await choosing({
      ...{ wish: [WHO, WHO], plan: [fails('MODEL_TOO_LONG'), CORRECTED] },
    })
    await s.wish('students see who has it')
    await over(s)
    expect([refusals(s), version(s), s.row().redraws]).toEqual([['MODEL_TOO_LONG'], 1, 0])
    expect(change(s)).toMatchObject({ words: 'students see who has it', done: null })
    await s.wish('students see who has it')
    await seenTo(s)
    expect([version(s), s.row().redraws]).toEqual([2, 1])
  })

  it('a correction that failed is no part of the next thing they say', async () => {
    const s = await choosing({ wish: [WHO, BLUE], plan: [fails('MODEL_TOO_LONG')] })
    await s.wish('students see who has it')
    await over(s)
    await s.wish('Blue')
    await seenTo(s)
    expect([version(s), s.asks]).toEqual([1, ['wish', 'plan', 'wish']])
  })

  it('the month is spent: whose allowance, as for the plan', async () => {
    const month = { monthlyUsd: 50, remainingUsd: 40, resetsAt: null }
    const s = await choosing({}, { budget: () => ({ ...month }) })
    month.remainingUsd = 0
    await s.wish('Blue')
    await over(s)
    expect(s.frames.find((one) => one.kind === 'refusal')).toMatchObject({
      ...{
        code: 'MODEL_BUDGET_EXHAUSTED',
        allowance: { monthlyUsd: 50, resetsAt: null },
      },
    })
  })

  const again = { againMs: [20], awayMs: 60_000 }
  it('no model to be reached: it waits at the mock-ups, and goes on by itself; what was sorted is not sorted again', async () => {
    const s = await choosing(
      {
        wish: [fails('MODEL_UNREACHABLE'), WHO],
        plan: [fails('MODEL_UNREACHABLE'), CORRECTED],
      },
      { again },
    )
    await s.wish('students see who has it')
    await seenTo(s)
    expect([refusals(s), version(s), s.row().redraws]).toEqual([[], 2, 1])
    expect(s.asks).toEqual(['wish', 'wish', 'plan', 'plan'])
    expect(steps(s)).toContain('sorting: waiting')
    expect(s.hub.working(s.id)).toEqual([])
  })

  it('the drawing that goes on beside it does not end the wait', async () => {
    const s = await choosing(
      { wish: [fails('MODEL_UNREACHABLE')] },
      { again: { againMs: [60_000], awayMs: 600_000 } },
    )
    await s.wish('Blue')
    await over(s)
    s.sent()
    expect(s.hub.working(s.id)).toMatchObject([{ step: 'sorting', state: 'waiting' }])
  })

  it('something else asked while one waits is in its place, and no step of the old one stays', async () => {
    const s = await choosing(
      { wish: [WHO, BLUE], plan: [fails('MODEL_UNREACHABLE')] },
      { again: { againMs: [60_000], awayMs: 600_000 } },
    )
    await s.wish('students see who has it')
    await over(s)
    expect(s.hub.working(s.id)).toMatchObject([{ step: 'writing', state: 'waiting' }])
    await s.wish('Blue')
    await seenTo(s)
    expect([s.hub.working(s.id), version(s), s.row().redraws]).toEqual([[], 1, 1])
  })
})

it('what was asked to be drawn cannot be kept: the page is told at once that it is not', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const s = await choosing({ wish: [BLUE] })
  const add = s.store.addMessage
  s.store.addMessage = (id, from, said) => {
    if ((said as Said).kind === 'wish-done') throw new Error('the disk is full')
    return add(id, from, said)
  }
  await s.wish('Blue')
  await vi.waitFor(() => expect(refusals(s)).toEqual(['INTERNAL']))
  const before = s.frames.slice(
    0,
    s.frames.findIndex(({ kind }) => kind === 'refusal'),
  )
  const told = before.flatMap((one) => (one.kind === 'state' ? [one.mockups!] : []))
  expect(told.map(({ coming }) => coming)).toContainEqual(['redraw-1'])
  expect(told.at(-1)).toMatchObject({
    coming: [],
    redrawsLeft: 2,
    change: { done: null },
  })
  vi.restoreAllMocks()
})

describe('our server stops in the middle of it', { timeout: 15_000 }, () => {
  /** A server over what was stored at that moment, whose models answer these. */
  async function after(file: string, answers: Record<string, unknown[]>) {
    const asked = answering(answers)
    const s = setUp({ file, script: each, model: asked.model })
    await s.app.listen({ port: 0, host: '127.0.0.1' })
    await s.tie('mft_test_x_two')
    const next = { ...s, asks: asked.calls, frames: [] as Progress[] }
    // Nobody is at it, and their words are there, still to be seen to.
    expect(s.hub.working(s.id)).toEqual([])
    expect(change(s)).toMatchObject({ words: 'students see who has it', done: null })
    return next
  }
  const words = 'students see who has it'

  it.each([
    ['as it is sorted', 'wish', ['wish', 'plan']],
    ['as the plan is corrected', 'plan', ['wish', 'plan']],
  ])('%s: sent again it is corrected once, and drawn once', async (_, at, asks) => {
    const cut: string[] = []
    const stops = (agent: string, one: unknown) => () => {
      if (agent === at) cut.push(s.asItIs())
      return one
    }
    const s: At = await choosing({
      ...{ wish: [stops('wish', WHO)], plan: [stops('plan', CORRECTED)] },
    })
    await s.wish(words)
    await seenTo(s)
    const next = await after(cut[0]!, { wish: [WHO], plan: [CORRECTED] })
    expect([version(next), next.row().wishes]).toEqual([1, []])
    await next.wish(words)
    await seenTo(next)
    expect([version(next), next.asks]).toEqual([2, asks])
    expect(next.row().redraws).toBe(1)
  })

  it.each(['savePlan', 'keepDrawing'] as const)(
    'at %s: the corrected plan is kept with its being seen to, or not at all',
    async (at) => {
      const cut: string[] = []
      const s = await choosing({ wish: [WHO], plan: [CORRECTED] })
      const keep = s.store[at] as (...given: unknown[]) => unknown
      Object.assign(s.store, {
        [at](...given: unknown[]) {
          const kept = keep(...given)
          cut.push(s.asItIs())
          return kept
        },
      })
      await s.wish(words)
      await seenTo(s)
      expect(s.row().planChanged).toBe(true)
      const next = await after(cut[0]!, { wish: [WHO], plan: [CORRECTED] })
      expect([version(next), next.row().wishes]).toEqual([1, []])
      await next.wish(words)
      await seenTo(next)
      expect([version(next), next.row().redraws]).toEqual([2, 1])
      expect([next.row().planChanged, change(next)!.done]).toEqual([
        true,
        { did: true, noneLeft: false },
      ])
    },
  )
})

describe('what a corrected plan asks', () => {
  it('only what they have not answered; and their answers are saved with the plan', async () => {
    const third = { id: 'new', ask: 'How many at a time?' }
    const plan = { ...CORRECTED, onlyYouKnow: [PLAN.onlyYouKnow[0]!, third] }
    const s = await choosing({ wish: [KEEP], plan: [plan] })
    expect(s.sent().mockups!.corrected).toBeNull()
    await s.wish('keep loans for a year')
    await seenTo(s)
    expect(s.sent().mockups!.corrected).toEqual({ asks: [third] })
    await s.skip({ version: 2, answers: { new: 'Three.' } })
    await vi.waitFor(() => expect(s.state()).toBe('agreed'))
    expect(s.commits[0]).toContain('A day.')
    expect(s.commits[0]).toContain('Three.')
  })
})

describe('a correction on the plan’s own page', () => {
  const correct = async (s: S, correction: string) => {
    expect((await s.post('plan/correction', { correction })).statusCode).toBe(202)
    await vi.waitFor(() => expect(s.state()).toBe('plan-ready'))
  }
  const drawing = async (
    answers: Record<string, unknown[]>,
    options: Parameters<typeof setUp>[0] = {},
    drawn = 1,
  ) => {
    const asked = answering({ ...answers, plan: [PLAN, ...(answers['plan'] ?? [])] })
    const s = await planned(
      { script: some('one'), model: asked.model, ...options },
      drawn,
    )
    asked.calls.length = 0
    return { ...s, asks: asked.calls }
  }

  it('that a page would show: all is drawn anew by the plan as it now is, once; after that they are old', async () => {
    const more = { ...CORRECTED, youSee: 'All of it.' }
    const s = await drawing({
      wish: [{ ...WHO, looks: 'Blue' }],
      plan: [CORRECTED, more],
    })
    await correct(s, 'Blue, and students see who has it')
    await vi.waitFor(() => expect(s.draws).toHaveLength(2))
    await vi.waitFor(() => expect(ids(s)).toEqual(['one']))
    expect(s.asks).toEqual(['wish', 'plan'])
    // Their words on looks there reach whoever draws.
    expect(s.draws[1]!.brief).toContain('The gear, and who has it.')
    expect(s.draws[1]!.brief).toMatch(/## How it looks\n\n> Blue/)
    expect(s.row()).toMatchObject({ begunAgain: true, redraws: 0, planChanged: false })
    expect(s.sent().mockups!.designs[0]!.old).toBe(false)

    // No sorting for what could come to nothing.
    await correct(s, 'I see all of it')
    expect([s.asks, s.draws.length]).toEqual([['wish', 'plan', 'plan'], 2])
    expect(s.sent().mockups!.designs[0]!.old).toBe(true)
  })

  it('looks alone, there: begun again with them, whatever the model says of a page', async () => {
    const s = await drawing({ wish: [{ ...BLUE, redraw: false }], plan: [PLAN] })
    await correct(s, 'Blue')
    await vi.waitFor(() => expect(s.draws).toHaveLength(2))
    expect(s.draws[1]!.brief).toMatch(/## How it looks\n\n> Blue/)
  })

  it('that no page would show: it goes on', async () => {
    const s = await drawing({ wish: [KEEP], plan: [CORRECTED] })
    await correct(s, 'keep loans for a year')
    expect([s.asks, s.draws.length, ids(s)]).toEqual([['wish', 'plan'], 1, ['one']])
    expect(s.row().begunAgain).toBe(false)
  })

  it('that could not be sorted is a correction all the same', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const no = () => {
      throw new ModelError('MODEL_TOO_LONG')
    }
    const s = await drawing({ wish: [no], plan: [CORRECTED] })
    await correct(s, 'students see who has it')
    expect([version(s), s.draws.length]).toEqual([2, 1])
    expect(warned.mock.calls.flat().join()).not.toContain('students see')
    warned.mockRestore()
  })

  it('once the three are there it is not sorted, and they are old', async () => {
    const s = await drawing({ plan: [CORRECTED] }, { script: all }, 3)
    await vi.waitFor(() => expect(s.row().status).toBe('done'))
    await correct(s, 'students see who has it')
    expect([s.asks, s.draws.length]).toEqual([['plan'], 1])
    expect(s.sent().mockups!.designs.every(({ old }) => old)).toBe(true)
  })

  it('of somebody with no mock-ups is what it was: one call, and no message more', async () => {
    const asked = answering({ plan: [PLAN, CORRECTED] })
    const s = await planned({ builder: 'ours', model: asked.model }, 0)
    await correct(s, 'Blue, and students see who has it')
    expect(asked.calls).toEqual(['plan', 'plan'])
    expect(messages(s, 'wish-sorted')).toEqual([])
  })
})
