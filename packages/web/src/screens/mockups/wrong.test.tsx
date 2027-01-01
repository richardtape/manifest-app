// @vitest-environment jsdom
import type { MockupsView, PieceView } from '@manifest-app/server/progress'
import {
  act,
  cleanup,
  configure,
  fireEvent,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OurRefusal } from '../../ours/api.js'
import { machineryIn } from '../machinery.js'
import {
  asked,
  button,
  buttons,
  CONVERSATION,
  design,
  DRAWING,
  has,
  INTAKE,
  opened,
  PAGES,
  PLAN,
  press,
  pressOf,
  ready,
  SOMEBODY,
  stage,
  text,
  type Stage,
} from './stage.testing.js'

/** WHEN SOMETHING GOES WRONG, through the whole App. Each sentence is the design's or the plan's, letter for letter. */
const NOT_LOADED = "This page didn't load."
const MISSING = 'Draw the missing ones'
const ELSEWHERE =
  "We're already working on a change from another window. Send this one when it's done."
const MAY_CHOOSE =
  "You can choose now. We'd build what's already agreed, and you can ask for this again once it's built."
const COULDNT_CHANGE = "We couldn't make that change just now. Nothing is lost."
const COULDNT_DRAW = "We couldn't draw the mock-ups just now. Nothing is lost."
const UNDRAWN = "We couldn't draw that one. It doesn't count as one of your changes."
const NO_MORE =
  "That's as many mock-ups as we can draw for one app. Choose the closest: you can ask for changes once it's built."
const STILL =
  "We're still drawing. You can leave: it keeps going, and the mock-ups will be here when you come back."
const AGAIN = 'Try again'
const CHANGE = 'Change it'
const WITHOUT = 'Build it without them'

const at = { state: 'choosing' } as const
const ALL = ready('one', 'two', 'three')
const done = { did: true, noneLeft: false }
const change = (over: Partial<NonNullable<MockupsView['change']>> = {}) => ({
  ...{ from: 'one', words: 'Blue', cannot: [], done: null, ...over },
})
const box = () =>
  screen.getByLabelText<HTMLTextAreaElement>('Anything missing, or not quite right?')
const type = (words: string) =>
  act(async () => void fireEvent.change(box(), { target: { value: words } }))
const step = (
  s: Stage,
  step: 'sorting' | 'writing' | 'agreeing',
  state: 'now' | 'done' | 'halted' | 'waiting',
) => s.say({ kind: 'step', step, state })
const alerts = () => screen.queryAllByRole('alert').map((one) => one.textContent)
const agains = (name = AGAIN) => screen.queryAllByRole('button', { name })
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const frames = () => [...document.querySelectorAll('iframe')].map((one) => one.srcdoc)
const closer = (n = 0) => pressOf('Look closer', n)

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 204 })),
  )
  window.history.pushState({}, '', '/new/c-1')
})
afterEach(() => {
  configure({ reactStrictMode: false })
  window.history.replaceState({}, '', '/')
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('a page that did not load', () => {
  /** Those that fail, while they do. */
  function failing(...which: string[]) {
    const fails = new Set(which)
    const s = stage({}, async (of) => {
      if (fails.has(asked(of))) throw new OurRefusal('INTERNAL', 500)
      return `<p>${asked(of)}</p>`
    })
    return { s, fails }
  }

  it('looked at closely: said in its place, and asked for again by a press alone, which keeps the keyboard there', async () => {
    vi.useFakeTimers()
    const { s, fails } = failing('one/front/laptop')
    await opened(s, ALL, at)
    await closer()
    expect(alerts()).toEqual([NOT_LOADED + AGAIN])
    expect([frames(), button('Scroll this page with the arrow keys')]).toEqual([[], null])
    const before = s.pages.length
    await wait(600_000)
    await s.state(ALL, at)
    expect(s.pages).toHaveLength(before)
    // Again in vain, and then not.
    await press(AGAIN)
    expect([alerts(), s.pages.length]).toEqual([[NOT_LOADED + AGAIN], before + 1])
    fails.clear()
    await press(AGAIN)
    expect([alerts(), frames()]).toEqual([[], ['<p>one/front/laptop</p>']])
    expect(document.activeElement).toBe(screen.getByRole('tabpanel'))
    expect(machineryIn(text())).toEqual([])
  })

  it('as it is asked for again, it is not said that it did not load', async () => {
    let n = 0
    const s = stage({}, async () => {
      if ((n += 1) < 2) throw new OurRefusal('INTERNAL', 500)
      return new Promise<string>(() => undefined)
    })
    await opened(
      s,
      { ...ready('one'), designs: [{ ...design('one'), pages: [PAGES[1]!] }] },
      at,
    )
    await press(AGAIN)
    expect([has(NOT_LOADED), s.pages.length]).toEqual([false, 2])
  })

  it('another page of it, or another size, is as it was', async () => {
    const { s } = failing('one/front/laptop')
    await opened(s, ALL, at)
    await closer()
    await act(
      async () => void fireEvent.click(screen.getByRole('radio', { name: 'Phone' })),
    )
    expect([has(NOT_LOADED), frames()]).toEqual([false, ['<p>one/front/phone</p>']])
  })

  it('in a small view: in its place alone, the others stand, and it still opens', async () => {
    const { s, fails } = failing('one/welcome/laptop', 'two/front/laptop')
    await opened(s, ALL, at)
    const [welcome, front] = agains()
    expect([
      agains().length,
      frames().length,
      text().split(NOT_LOADED).length - 1,
    ]).toEqual([2, 7, 2])
    // Nine may fail at once: none of them is called out.
    expect(alerts()).toEqual([])
    // Each says which it is of, and is no part of what a screen reader is not told.
    const open = screen.getByRole('button', { name: 'The one: Before you sign in' })
    expect(welcome!.getAttribute('aria-describedby')).toBe(open.id)
    expect(front!.closest('[aria-hidden=true]')).toBeNull()
    fails.clear()
    await act(async () => void fireEvent.click(welcome!))
    expect([agains().length, frames().length]).toEqual([1, 8])
    expect(document.activeElement).toBe(open)
    await press('The two: The front page')
    expect(frames()).toEqual(['<p>two/front/laptop</p>'])
  })

  it('beside the build: in the place of the one they chose', async () => {
    const { s, fails } = failing('two/front/laptop')
    const piece: PieceView = { kind: 'first', change: 0, asked: [], stopped: null }
    await s.open()
    await s.say({
      ...{ kind: 'state', round: null, thread: [], line: null, piece },
      mockups: { ...ALL, designs: [design('two')], chosen: 'two' },
      conversation: { ...CONVERSATION, byName: 'Sam', state: 'building' },
      intake: INTAKE,
      plan: { version: 1, plan: PLAN, smaller: false },
    })
    await act(async () => undefined)
    const its = screen.getByRole('region', { name: 'The mock-up you chose' })
    expect(its.textContent).toContain(NOT_LOADED)
    fails.clear()
    await act(async () => void fireEvent.click(within(its).getByRole('button')))
    expect([its.textContent?.includes(NOT_LOADED), frames()]).toEqual([
      ...[false, ['<p>two/front/laptop</p>']],
    ])
    expect(document.activeElement).toBe(its)
  })
})

describe('some are there and some are missing', () => {
  const STOPPED: MockupsView = { ...ready('one'), status: 'stopped', coming: [] }

  it('the drawing’s own button says what it does; with none there it is Try again', async () => {
    const s = stage()
    await opened(s, STOPPED, at)
    expect([agains().length, agains(MISSING).length]).toEqual([0, 1])
    await press(MISSING)
    expect(s.calls).toEqual([['resumeMockups', 'c-1']])
    const failure = { reference: 'AAAA-0001', allowance: null }
    await s.state({ ...DRAWING, status: 'failed', coming: [], failure }, at)
    expect([agains().length, agains(MISSING).length]).toEqual([1, 0])
  })

  it('beside a save that failed, each says its own', async () => {
    const s = stage()
    await opened(s, ready('one'), at)
    await press('Choose this one')
    await step(s, 'agreeing', 'now')
    await s.state(STOPPED, at)
    await step(s, 'agreeing', 'halted')
    await s.say({ kind: 'refusal', code: 'SOURCE_CONFLICT', reference: 'AAAA-0001' })
    expect([agains().length, agains(MISSING).length]).toEqual([1, 1])
  })

  it('and the save keeps its own, however often it fails: no other press does that', async () => {
    const s = stage()
    await opened(s, ALL, at)
    for (let n = 1; n < 4; n += 1) {
      await press(n === 1 ? 'The one: The front page' : AGAIN)
      if (n === 1) await press('Choose this one')
      await step(s, 'agreeing', 'now')
      await step(s, 'agreeing', 'halted')
      await s.say({ kind: 'refusal', code: 'SOURCE_CONFLICT', reference: `AAAA-000${n}` })
      expect(agains()).toHaveLength(1)
    }
  })

  /** Of a button that has the keyboard, and goes, or is off, as it is pressed. */
  async function pressedByKeyboard(name: string) {
    button(name)!.focus()
    await press(name)
    const its = document.activeElement!
    return [its.getAttribute('role'), its.textContent, its.isConnected]
  }
  const NONE: MockupsView = {
    ...{ ...DRAWING, status: 'failed', coming: [], expected: 0 },
    failure: { reference: 'ABCD-1234', allowance: null },
  }
  it.each([
    ['choosing', MISSING, STOPPED, ready('one'), STILL],
    ['choosing', AGAIN, NONE, DRAWING, 'Drawing three mock-ups'],
    ['plan-ready', AGAIN, NONE, DRAWING, 'Drawing three mock-ups'],
    [
      'plan-ready',
      MISSING,
      { ...ready('one'), status: 'interrupted' },
      ready('one'),
      STILL,
    ],
  ] as const)(
    'at %s, [%s]: the keyboard is taken to where it is said that we draw, and stays there',
    async (state, name, before, after, said) => {
      vi.useFakeTimers()
      // That of the last is there once we could not go on by ourselves: three times in vain.
      const s = stage({
        resumeMockups: (n) =>
          before.status === 'interrupted' && n === 1
            ? new OurRefusal('INTERNAL', 500)
            : undefined,
      })
      await opened(s, before, { state })
      expect(await pressedByKeyboard(name)).toEqual(['status', said, true])
      const its = document.activeElement
      if (state === 'choosing') expect(its?.className).toBe('is-only-heard')
      await s.state(after, { state })
      expect([document.activeElement, button(name)]).toEqual([its, null])
      // Once: whoever reads the page on finds it where it stands.
      await wait(6_000)
      expect([document.activeElement, its?.textContent]).toEqual([its, ''])
      expect(its?.classList.contains('is-only-heard')).toBe(false)
    },
  )

  it('and when that cannot be asked for, it is not said that we draw', async () => {
    const s = stage({ resumeMockups: () => new OurRefusal('INTERNAL', 500) })
    await opened(s, NONE, at)
    expect(await pressedByKeyboard(AGAIN)).toEqual(['status', '', true])
    expect(has(COULDNT_DRAW)).toBe(true)
  })

  it('whoever has no mock-ups has nothing more on the plan’s page', async () => {
    const s = stage()
    await opened(s, null)
    expect(document.querySelectorAll('main [role=status]')).toHaveLength(0)
  })

  it('one or two that failed: the others are there, and nothing is said', async () => {
    const s = stage()
    await opened(s, { ...STOPPED, status: 'done' }, at)
    expect([agains(), agains(MISSING), alerts()]).toEqual([[], [], []])
    expect(has("couldn't")).toBe(false)
  })
})

it.each(['line', 'away'] as const)(
  'at %s nothing is drawn, and nothing says so, on either page, with some ready or none',
  async (status) => {
    const s = stage()
    const WHILE = "We're drawing three mock-ups while you read."
    for (const mockups of [DRAWING, ready('one')]) {
      if (mockups === DRAWING) await opened(s, { ...mockups, status })
      else await s.state({ ...mockups, status })
      expect([has(WHILE), has('Next you pick one')]).toEqual([false, true])
      await s.state({ ...mockups, status }, at)
      expect([has(STILL), has('This usually takes')]).toEqual([false, false])
      await s.state(mockups, at)
      expect(has(STILL)).toBe(true)
      await s.state(mockups)
      expect(has(WHILE)).toBe(true)
    }
  },
)

describe.each([
  [
    'line',
    "We're building a few other apps just now. Yours is in line, and will start by itself.",
  ],
  [
    'away',
    "We can't start work on your app just now. We'll keep trying, so there's nothing you need to do.",
  ],
] as const)('at %s', (status, waits) => {
  const times = () => text().split(waits).length - 1

  it('with some ready, what the rest waits for is said where it was said that we draw, and once', async () => {
    const s = stage()
    const some = ready('one')
    await opened(s, { ...some, status }, at)
    expect([has('The first mock-up is ready'), times(), has(STILL)]).toEqual([
      ...[true, 1, false],
    ])
    await s.state(some, at)
    expect([times(), has(STILL)]).toEqual([0, true])
    // Said already, by the line above: with none there, and while one drawn again waits.
    await s.state({ ...DRAWING, status }, at)
    expect(times()).toBe(1)
    await s.state({ ...ALL, status, coming: ['redraw-1'] }, at)
    expect(times()).toBe(1)
    await s.state({ ...some, status: 'done', coming: [] }, at)
    expect(times()).toBe(0)
  })

  it.each<['choosing' | 'plan-ready', string, MockupsView, string]>([
    ['choosing', MISSING, { ...ready('one'), status: 'stopped', coming: [] }, STILL],
    [
      'plan-ready',
      AGAIN,
      {
        ...{ ...DRAWING, status: 'failed', coming: [], expected: 0 },
        failure: { reference: 'ABCD-1234', allowance: null },
      },
      'Drawing three mock-ups',
    ],
  ])(
    'on %s, what a screen reader was told of [%s] is taken away, for nothing is drawn',
    async (state, name, before, said) => {
      const s = stage()
      await opened(s, before, { state })
      await press(name)
      const its = document.activeElement
      expect(its?.textContent).toBe(said)
      const after = before.designs.length > 0 ? ready('one') : DRAWING
      await s.state({ ...after, status }, { state })
      expect([document.activeElement, its?.textContent]).toEqual([its, ''])
    },
  )
})

describe('none could be drawn, and the build without them is not saved', () => {
  const FAILED: MockupsView = {
    ...{ ...DRAWING, status: 'failed', coming: [], expected: 0 },
    failure: { reference: 'ABCD-1234', allowance: null },
  }
  it.each([
    ['plan-ready', 'agree'],
    ['choosing', 'skipMockups'],
  ] as const)(
    'at %s, the second time the drawing’s own button is there again, and the build is asked for by its own',
    async (state, sends) => {
      const s = stage()
      await opened(s, FAILED, { state })
      const fails = async (n: number) => {
        await step(s, 'agreeing', 'now')
        await step(s, 'agreeing', 'halted')
        await s.say({
          kind: 'refusal',
          code: 'SOURCE_CONFLICT',
          reference: `AAAA-000${n}`,
        })
      }
      await press(WITHOUT)
      await fails(1)
      expect([agains().length, screen.getByRole('alert').contains(agains()[0]!)]).toEqual(
        [1, true],
      )
      await press(AGAIN)
      await fails(2)
      // Still one of that name at a time, and it is said again that it was not saved.
      expect([agains().length, screen.getByRole('alert').contains(agains()[0]!)]).toEqual(
        [1, false],
      )
      expect(alerts()[0]).toMatch(/We couldn't save the plan.*AAAA-0002/)
      await press(AGAIN)
      expect(s.called('resumeMockups')).toHaveLength(1)
      const before = s.called(sends).length + s.called('skipMockups').length
      await press(WITHOUT)
      expect(s.called(sends).length + s.called('skipMockups').length).toBeGreaterThan(
        before,
      )
    },
  )
})

describe('a change, asked as another window’s is under way', () => {
  const busy = { changeMockup: () => new OurRefusal('CONVERSATION_BUSY', 409) }

  it('said, their words stay, and it is over as the other is', async () => {
    const s = stage(busy)
    await opened(s, ALL, at)
    await type('Bigger')
    await press(CHANGE)
    expect([alerts(), box().value, button(AGAIN)]).toEqual([[ELSEWHERE], 'Bigger', null])
    await step(s, 'sorting', 'now')
    await s.state({ ...ALL, change: change() }, at)
    await step(s, 'sorting', 'done')
    await step(s, 'writing', 'now')
    expect(alerts()).toEqual([ELSEWHERE])
    await s.state({ ...ALL, coming: ['redraw-1'], change: change({ done }) }, at)
    await step(s, 'writing', 'done')
    expect([alerts(), box().value]).toEqual([[], 'Bigger'])
    expect(button(CHANGE)).toHaveProperty('disabled', false)
  })

  it('also where its first step was heard of before we pressed; or its end alone', async () => {
    const s = stage(busy)
    await opened(s, ALL, at)
    await type('Bigger')
    await press(CHANGE)
    await s.state({ ...ALL, change: change({ done }) }, at)
    expect(alerts()).toEqual([])
    await press(CHANGE)
    expect(alerts()).toEqual([ELSEWHERE])
  })

  it('the other’s fails: that is said in its place, and stays until it is made after all', async () => {
    const s = stage(busy)
    await opened(s, ALL, at)
    await type('Bigger')
    await press(CHANGE)
    await step(s, 'sorting', 'now')
    await s.state({ ...ALL, change: change() }, at)
    await step(s, 'sorting', 'halted')
    await s.say({ kind: 'refusal', code: 'MODEL_TOO_LONG', reference: 'AAAA-0001' })
    await s.state({ ...ALL, change: change() }, at)
    expect(alerts()).toHaveLength(1)
    expect(alerts()[0]).toMatch(/We couldn't make that change.*AAAA-0001/)
    await s.state({ ...ALL, change: change({ done }) }, at)
    expect([alerts(), box().value]).toEqual([[], 'Bigger'])
  })

  it('our server stops as the other’s is under way: then nobody is at it, and that is said', async () => {
    vi.useFakeTimers()
    const s = stage(busy)
    await opened(s, ALL, at)
    await type('Bigger')
    await press(CHANGE)
    await step(s, 'sorting', 'now')
    await s.drops(1)
    await s.state({ ...ALL, change: change() }, at)
    await wait(2_500)
    expect([alerts(), box().value]).toEqual([[COULDNT_CHANGE + AGAIN], 'Bigger'])
  })

  it('the other window chose: then nothing is said of a change', async () => {
    const s = stage(busy)
    await opened(s, ALL, at)
    await type('Bigger')
    await press(CHANGE)
    await step(s, 'agreeing', 'now')
    expect(has(ELSEWHERE)).toBe(false)
  })
})

describe('a change that waits for our models', () => {
  const waiting = async (
    s: Stage,
    mockups = ALL,
    over: Parameters<Stage['state']>[1] = at,
  ) => {
    await opened(s, { ...mockups, change: change() }, over)
    await step(s, 'sorting', 'waiting')
  }

  it('they may choose, and read what becomes of it, under its card, in both views', async () => {
    const s = stage()
    await waiting(s)
    expect(has(MAY_CHOOSE)).toBe(true)
    const said = screen.getByText(MAY_CHOOSE)
    expect(said.closest('[role=status]')!.textContent).toMatch(
      /carry on.*You can choose now/,
    )
    await closer()
    expect(has(MAY_CHOOSE)).toBe(true)
    await step(s, 'sorting', 'now')
    expect(has(MAY_CHOOSE)).toBe(false)
  })

  it('not once they have chosen', async () => {
    const s = stage()
    await waiting(s)
    await pressOf('Choose this one', 0)
    expect(has(MAY_CHOOSE)).toBe(false)
  })

  it('nor for a colleague, nor while none is ready', async () => {
    const s = stage()
    await waiting(s, ALL, { ...at, personId: SOMEBODY })
    expect(has(MAY_CHOOSE)).toBe(false)
    await s.state({ ...DRAWING, change: change() }, at)
    expect(has(MAY_CHOOSE)).toBe(false)
  })
})

describe('our server stopped in the middle of a change', () => {
  const cut = { ...ALL, change: change({ from: 'two' }) }

  it('under an open page: said, with their words in the box, and nothing is sent by itself', async () => {
    vi.useFakeTimers()
    const s = stage()
    await opened(s, ALL, at)
    await type('Blue')
    await press(CHANGE)
    await step(s, 'sorting', 'now')
    await s.state(cut, at)
    await s.drops(1)
    await s.state(cut, at)
    expect([box().value, alerts()]).toEqual(['Blue', []])
    await wait(2_500)
    expect([box().value, alerts()]).toEqual(['Blue', [COULDNT_CHANGE + AGAIN]])
    await wait(600_000)
    expect(s.called('changeMockup')).toHaveLength(1)
    await press(AGAIN)
    expect(s.called('changeMockup')).toHaveLength(2)
    expect(alerts()).toEqual([])
  })

  it('opened again, or in another window whose box was empty: the same', async () => {
    // As it runs while we build: every effect twice.
    configure({ reactStrictMode: true })
    vi.useFakeTimers()
    const s = stage()
    await opened(s, cut, at)
    expect(box().value).toBe('Blue')
    await wait(2_500)
    expect([box().value, alerts()]).toEqual(['Blue', [COULDNT_CHANGE + AGAIN]])
    expect(
      screen.getByRole('radio', { name: 'The second' }).getAttribute('aria-checked'),
    ).toBe('true')
    expect(s.calls).toEqual([])
  })

  it('one that failed, and was said: that stays, with its reference', async () => {
    vi.useFakeTimers()
    const s = stage()
    await opened(s, cut, at)
    await step(s, 'sorting', 'now')
    await step(s, 'sorting', 'halted')
    await s.say({ kind: 'refusal', code: 'MODEL_TOO_LONG', reference: 'AAAA-0001' })
    await s.drops(1)
    await s.state(cut, at)
    await wait(10_000)
    expect(alerts()).toHaveLength(1)
    expect(alerts()[0]).toContain('AAAA-0001')
  })

  it('a stream that only blinks: our server is at it still, and says so at once', async () => {
    vi.useFakeTimers()
    const s = stage()
    await opened(s, cut, at)
    await step(s, 'writing', 'now')
    await s.drops(1)
    await s.state(cut, at)
    await step(s, 'writing', 'now')
    await wait(10_000)
    expect(alerts()).toEqual([])
  })

  it('a colleague reads nothing of it', async () => {
    vi.useFakeTimers()
    const s = stage()
    await opened(s, cut, { ...at, personId: SOMEBODY })
    await wait(10_000)
    expect([alerts(), buttons().includes(AGAIN)]).toEqual([[], false])
  })
})

describe('two redraws lost', () => {
  const first = { id: 'redraw-1', from: 'one', words: 'Blue' }
  const both = { id: 'redraw-2', from: 'three', words: 'Blue\nBigger' }

  it('one after the other: the words of both are in the box, in order; but not over what they typed since', async () => {
    const s = stage()
    await opened(s, { ...ALL, coming: ['redraw-1', 'redraw-2'] }, at)
    await s.state({ ...ALL, coming: ['redraw-2'], undrawn: first }, at)
    expect(box().value).toBe('Blue')
    await s.state({ ...ALL, undrawn: both }, at)
    expect(box().value).toBe('Blue\nBigger')
    expect(
      screen.getByRole('radio', { name: 'The third' }).getAttribute('aria-checked'),
    ).toBe('true')
  })

  it('what they made of the first stays', async () => {
    const s = stage()
    await opened(s, { ...ALL, coming: ['redraw-2'], undrawn: first }, at)
    await type('Bluer')
    await s.state({ ...ALL, undrawn: both }, at)
    expect(box().value).toBe('Bluer')
  })
})

it('a redraw lost with the last of the money: there are no more, and not that it does not count', async () => {
  const s = stage()
  const undrawn = { id: 'redraw-1', from: 'one', words: 'Blue' }
  await opened(s, { ...ALL, change: change({ done }), undrawn, redrawsLeft: 0 }, at)
  expect([has(UNDRAWN), text().split(NO_MORE).length - 1, box().value]).toEqual([
    false,
    1,
    'Blue',
  ])
  // Heard as it comes.
  expect(screen.getByText(NO_MORE).closest('[role=status]')).toBeTruthy()
  await s.state({ ...ALL, change: change({ done }), undrawn, redrawsLeft: 2 }, at)
  expect([has(UNDRAWN), has(NO_MORE)]).toEqual([true, false])
})

describe('a colleague, and a drawing that waits for its own person', () => {
  const theirs = { ...at, personId: SOMEBODY }

  it('does not read that it keeps going, nor that one is being drawn', async () => {
    const s = stage()
    await opened(s, { ...ready('one'), status: 'interrupted' }, theirs)
    expect([has(STILL), has('Drawing this one'), has('The one')]).toEqual([
      false,
      false,
      true,
    ])
    await s.state(ready('one'), theirs)
    expect([has(STILL), has('Drawing this one')]).toEqual([true, true])
  })

  it('with none there, that there are none yet; and not that we could not', async () => {
    const s = stage()
    await opened(s, { ...DRAWING, status: 'interrupted' }, theirs)
    expect(screen.getByRole('heading', { name: 'No mock-ups yet' })).toBeTruthy()
    expect([has(STILL), has('Drawing three'), has(COULDNT_DRAW)]).toEqual([
      false,
      false,
      false,
    ])
    expect([buttons(), s.calls]).toEqual([[], []])
  })
})
