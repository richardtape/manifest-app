// @vitest-environment jsdom
import type { MockupsView, PlanView } from '@manifest-app/server/progress'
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
import { words as all } from '../../words.js'
import { machineryIn } from '../machinery.js'
import {
  button,
  buttons,
  design,
  has,
  opened,
  press,
  pressOf,
  ready,
  SOMEBODY,
  stage,
  text,
  type Stage,
} from './stage.testing.js'

/**
 * SOMETHING TO CHANGE, through the whole App. The words are the design's and the plan's, approved by Rich, and written out
 * here; those of a correction and of a failure are the plan page's own.
 */
const TITLE = 'Anything missing, or not quite right?'
const HELP =
  "How it looks, or what people should be able to see or do. For example: the first one with the third's colours, or students should also see who has an item."
const CHANGE = 'Change it'
const PICK = 'Choose for me'
const READING = 'Reading what you said'
const NOTHING = 'Nothing changed.'
const NO_MORE =
  "That's as many mock-ups as we can draw for one app. Choose the closest: you can ask for changes once it's built."
const OLD = "Drawn before your last change. We'd still build what you asked for."
const ALSO = 'This also changes what you agreed'
const CHOOSE = 'Choose this one'
/** Approved by Rich, 2026-12-31. */
const COULDNT = "We couldn't make that change just now. Nothing is lost."
const CHANGED_ELSEWHERE =
  "Your plan changed in another window, so we haven't changed anything. Read it, then ask again."
const ELSEWHERE =
  "We're already working on a change from another window. Send this one when it's done."
const UNDRAWN = "We couldn't draw that one. It doesn't count as one of your changes."
const DETAILS = "We've changed the details of your plan."
const AGAIN = 'Drawing it with your change'
const TEN = 'This usually takes about ten minutes.'
const CANNOT = "One thing we can't do yet: send marks to Canvas. Everything else, we can."
const PAUSED = /carry on/

const at = { state: 'choosing' } as const
const ALL = ready('one', 'two', 'three')
const box = () => screen.getByLabelText<HTMLTextAreaElement>(TITLE)
const type = (words: string) =>
  act(async () => void fireEvent.change(box(), { target: { value: words } }))
const chooses = () => screen.getAllByRole<HTMLButtonElement>('button', { name: CHOOSE })
const starts = () => screen.queryByRole('radiogroup', { name: 'Start from:' })
const from = () =>
  within(starts()!)
    .getAllByRole('radio')
    .map((one) => [one.textContent, one.getAttribute('aria-checked')])
const step = (
  s: Stage,
  step: 'sorting' | 'reading' | 'writing',
  state: 'now' | 'done' | 'halted' | 'waiting',
) => s.say({ kind: 'step', step, state })
const change = (over: Partial<NonNullable<MockupsView['change']>> = {}) => ({
  ...{ from: 'one', words: 'Blue', cannot: [], done: null, ...over },
})
const done = { did: true, noneLeft: false }
/** The box's own, where what comes of it is said. */
const status = () =>
  box().closest('.change')!.querySelector<HTMLElement>('[role=status]')!
const times = (words: string) => text().split(words).length - 1
const missing = new OurRefusal('TOKEN_MISSING', 409)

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

describe('the box', () => {
  it('stands in both views, under its own words; with nothing typed there is nothing to send', async () => {
    const s = stage()
    await opened(s, ALL, at)
    expect([has(TITLE), has(HELP), has('Start from:')]).toEqual([true, true, true])
    expect(button(CHANGE)).toHaveProperty('disabled', true)
    await type('   ')
    expect(button(CHANGE)).toHaveProperty('disabled', true)
    await type('a'.repeat(501))
    expect(button(CHANGE)).toHaveProperty('disabled', true)
    await type('Blue')
    // What they typed goes with them from the one view to the other.
    await press('The two: The front page')
    expect([box().value, has(HELP), starts()]).toEqual(['Blue', true, null])
    expect(machineryIn(text())).toEqual([])
  })

  it('is not there before there is one to start from, nor for a colleague', async () => {
    const s = stage()
    await opened(s, ready(), at)
    expect(has(TITLE)).toBe(false)
    await s.state(ready('one'), at)
    expect([has(TITLE), starts()]).toEqual([true, null])
    await s.state(ALL, { ...at, personId: SOMEBODY })
    expect([has(TITLE), buttons().includes(CHANGE)]).toEqual([false, false])
  })

  it('side by side they say which one they mean: the one opened last is picked already', async () => {
    const s = stage()
    await opened(s, ALL, at)
    expect(from()).toEqual([
      ['The first', 'true'],
      ['The second', 'false'],
      ['The third', 'false'],
    ])
    await press('The three: The front page')
    await press('Back to the mock-ups')
    await act(() => new Promise((next) => setTimeout(next, 20)))
    expect(from()[2]).toEqual(['The third', 'true'])
    await act(
      async () => void fireEvent.click(screen.getByRole('radio', { name: 'The second' })),
    )
    await type(' Blue ')
    await press(CHANGE)
    expect(s.called('changeMockup')).toEqual([
      ['c-1', { version: 1, from: 'two', words: 'Blue' }],
    ])
  })

  it('looked at closely it is the one on the screen', async () => {
    const s = stage()
    await opened(s, ALL, at, {}, 3)
    await press('The two: The front page')
    await type('Blue')
    await press(CHANGE)
    expect(s.called('changeMockup')).toEqual([
      ['c-1', { version: 3, from: 'two', words: 'Blue' }],
    ])
  })

  it('one drawn again goes by its own name; with one lost, all do', async () => {
    const s = stage()
    const again = { ...design('redraw-1'), from: 'one', words: 'w' }
    await opened(s, { ...ALL, designs: [...ALL.designs, again] }, at)
    expect(from().map(([name]) => name)).toEqual([
      ...['The first', 'The second', 'The third', 'The redraw-1'],
    ])
    await s.state({ ...ready('one', 'three'), status: 'done', coming: [] }, at)
    expect(from().map(([name]) => name)).toEqual(['The one', 'The three'])
    // One that is to come has its place, so the others keep their numbers; and there is nothing to start from yet.
    await s.state(ready('one', 'three'), at)
    expect(from().map(([name]) => name)).toEqual(['The first', 'The third'])
  })
})

describe('as we are at it', () => {
  it('what is done is said, nobody says yes meanwhile, and once it is drawn the box is empty', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await type('Blue')
    await press(CHANGE)
    const isOff = (name: string) =>
      screen
        .getAllByRole<HTMLButtonElement>('button', { name })
        .every((one) => one.disabled)
    expect([has(READING), isOff(CHANGE), isOff(CHOOSE)]).toEqual([true, true, true])
    await step(s, 'sorting', 'now')
    await s.state({ ...ALL, change: change() }, at)
    expect([has(READING), box().value]).toEqual([true, 'Blue'])
    await step(s, 'sorting', 'done')
    await step(s, 'reading', 'now')
    expect([has(READING), has('Reading how apps like this are built')]).toEqual([
      false,
      true,
    ])
    await step(s, 'reading', 'done')
    await step(s, 'writing', 'now')
    expect(has('Writing the plan')).toBe(true)
    await step(s, 'writing', 'done')
    await s.state({ ...ALL, coming: ['redraw-1'], change: change({ done }) }, at)
    expect([box().value, isOff(CHOOSE)]).toEqual(['', false])
    expect([has('Writing the plan'), has(NOTHING)]).toEqual([false, false])
    expect(has('Drawing it with your change')).toBe(true)
    expect(has('This usually takes about ten minutes.')).toBe(true)
  })

  it('what they typed since stays', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await type('Blue')
    await press(CHANGE)
    await step(s, 'sorting', 'now')
    await type('And bigger')
    await step(s, 'sorting', 'done')
    await s.state({ ...ALL, change: change({ done }) }, at)
    expect(box().value).toBe('And bigger')
  })

  it('opened meanwhile, or in another window: it is at work there too', async () => {
    const s = stage()
    await opened(s, { ...ALL, change: change() }, at)
    await step(s, 'sorting', 'now')
    expect([has(READING), chooses()[0]]).toMatchObject([true, { disabled: true }])
  })

  it('pressed in two windows: the second shows how far the first one’s is, and keeps its own words (wrong.test.tsx: what it is told)', async () => {
    const s = stage({ changeMockup: () => new OurRefusal('CONVERSATION_BUSY', 409) })
    await opened(s, ALL, at)
    await type('Bigger')
    await press(CHANGE)
    const its = () => [
      box().value,
      screen.queryByRole('alert')?.textContent ?? null,
      status().textContent,
    ]
    expect(its()).toEqual(['Bigger', ELSEWHERE, ''])
    await step(s, 'sorting', 'now')
    await s.state({ ...ALL, change: change() }, at)
    expect(its()).toEqual(['Bigger', ELSEWHERE, READING])
    await step(s, 'sorting', 'done')
    await s.state({ ...ALL, coming: ['redraw-1'], change: change({ done }) }, at)
    expect(its()).toEqual(['Bigger', null, AGAIN + TEN])
    // Nothing of theirs was sent: it may be now.
    expect(button(CHANGE)).toHaveProperty('disabled', false)
    const nothing = { did: false, noneLeft: false }
    await s.state({ ...ALL, change: change({ done: nothing }) }, at)
    expect(its()).toEqual(['Bigger', null, ''])
  })
})

describe('what comes of it', () => {
  const after = async (
    { cannot = [], ...over }: Partial<typeof done> & { cannot?: string[] },
    more: Partial<MockupsView> = {},
  ) => {
    const s = stage()
    await opened(s, ALL, at)
    await type('Blue')
    await press(CHANGE)
    await step(s, 'sorting', 'now')
    await step(s, 'sorting', 'done')
    const its = { ...done, did: false, ...over }
    await s.state({ ...ALL, ...more, change: change({ cannot, done: its }) }, at)
    return s
  }

  it('nothing to do: said, beside what they wrote; and gone as they write something else', async () => {
    await after({})
    expect([has(NOTHING), box().value]).toEqual([true, 'Blue'])
    await type('Bluer')
    expect(has(NOTHING)).toBe(false)
  })

  it('what we cannot do, by the words that we have for it', async () => {
    const s = await after({ cannot: ['send marks to Canvas'] })
    expect(has(CANNOT)).toBe(true)
    expect(has(NOTHING)).toBe(false)
    const cannot = ['send marks to Canvas', 'email students']
    await s.state({ ...ALL, change: change({ done, cannot }) }, at)
    expect(
      has("Some things we can't do yet: send marks to Canvas; email students."),
    ).toBe(true)
  })

  it('after two: as many as we can draw, and the plan can still be corrected', async () => {
    await after({ noneLeft: true }, { redrawsLeft: 0 })
    expect([has(NO_MORE), has(NOTHING), box().value]).toEqual([true, false, 'Blue'])
    expect(button(CHANGE)).toHaveProperty('disabled', false)
  })

  it('and that is heard as a wish ends by it, and stands there once', async () => {
    const s = stage()
    await opened(s, { ...ALL, redrawsLeft: 0 }, at)
    expect([times(NO_MORE), status().textContent]).toEqual([1, ''])
    await type('Blue')
    await press(CHANGE)
    await step(s, 'sorting', 'now')
    await step(s, 'sorting', 'done')
    const its = { ...ALL, redrawsLeft: 0 }
    await s.state(
      { ...its, change: change({ done: { did: false, noneLeft: true } }) },
      at,
    )
    expect([times(NO_MORE), status().textContent]).toEqual([1, NO_MORE])
  })

  it('what we cannot do is said as soon as it is sorted, whatever becomes of the rest', async () => {
    const s = stage()
    const cannot = ['send marks to Canvas']
    await opened(s, { ...ALL, change: change({ words: 'Old', cannot, done }) }, at)
    expect(status().textContent).toContain(CANNOT)
    await type('Blue')
    await press(CHANGE)
    // Of what they said before: it is over.
    expect(has(CANNOT)).toBe(false)
    await step(s, 'sorting', 'now')
    await s.state({ ...ALL, change: change({ cannot }) }, at)
    await step(s, 'sorting', 'done')
    await step(s, 'reading', 'now')
    expect(status().textContent).toContain(CANNOT)
    await step(s, 'reading', 'done')
    await step(s, 'writing', 'waiting')
    expect([has(CANNOT), PAUSED.test(text())]).toEqual([true, true])
    await step(s, 'writing', 'halted')
    await s.say({ kind: 'refusal', code: 'MODEL_ANSWER_INVALID', reference: 'AAAA-0001' })
    expect([has(CANNOT), has(COULDNT)]).toEqual([true, true])
  })

  it('not before', async () => {
    const s = stage()
    await opened(s, { ...ALL, redrawsLeft: 1 }, at)
    expect(has(NO_MORE)).toBe(false)
  })
})

describe('a redraw', () => {
  const coming = (over: Partial<MockupsView> = {}): MockupsView => ({
    ...{ ...ALL, status: 'drawing', coming: ['redraw-1'], redrawsLeft: 1 },
    ...{ change: change({ done }), ...over },
  })
  /** Where a screen reader is told of it. */
  const told = (words: string) =>
    [...document.querySelectorAll('main [role=status]')].filter((one) =>
      [one, ...one.querySelectorAll('*')].some(
        (part) =>
          [...part.childNodes].some(
            (node) => node.nodeType === Node.TEXT_NODE && node.textContent === words,
          ) && part.closest('[aria-hidden=true]') === null,
      ),
    )

  it('under way is shown by the box in both views, with its pages and how long; and told once', async () => {
    const s = stage()
    const drawing = [{ id: 'redraw-1', ready: 3, of: 6 }]
    await opened(s, coming({ drawing }), at)
    const shown = () => {
      for (const one of [AGAIN, 'Three of six pages drawn so far', TEN])
        expect(status().textContent).toContain(one)
      expect([told(AGAIN), times(TEN)]).toEqual([[status()], 1])
      // Every 15 seconds another: that is told apart, and seldom.
      const pages = [...status().querySelectorAll('p')].find((one) =>
        one.textContent?.includes('pages drawn'),
      )
      expect(pages?.getAttribute('aria-live')).toBe('off')
    }
    shown()
    await press('The two: The front page')
    shown()
    await s.state({ ...ALL, designs: [...ALL.designs, design('redraw-1')] }, at)
    expect(has(AGAIN)).toBe(false)
  })

  it('as our server takes it up while their words are still read: told once, by the box', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await type('Blue')
    await press(CHANGE)
    await step(s, 'sorting', 'now')
    const heard: string[] = []
    const watching = new MutationObserver(() => {
      const now = told(AGAIN).length > 0
      if (now && heard.at(-1) !== 'told') heard.push('told')
      if (!now && heard.at(-1) === 'told') heard.push('not')
    })
    const all = { subtree: true, childList: true, characterData: true, attributes: true }
    watching.observe(document.body, all)
    // The redraw is in the frame before its step is over.
    await s.state(coming(), at)
    expect(told(AGAIN)).toEqual([])
    await step(s, 'sorting', 'done')
    watching.disconnect()
    expect([told(AGAIN), heard]).toEqual([[status()], ['told']])
  })

  it('the last of two: that there are no more is said once it has come, and not as it is drawn', async () => {
    const s = stage()
    await opened(s, coming({ redrawsLeft: 0 }), at)
    expect([has(AGAIN), has(NO_MORE)]).toEqual([true, false])
    await s.state(coming({ redrawsLeft: 0, status: 'line' }), at)
    expect(has(NO_MORE)).toBe(false)
    // A third, asked meanwhile, is refused by it.
    const refused = change({ done: { did: false, noneLeft: true } })
    await s.state(coming({ redrawsLeft: 0, change: refused }), at)
    expect(times(NO_MORE)).toBe(1)
    const designs = [...ALL.designs, design('redraw-1')]
    await s.state({ ...ALL, designs, redrawsLeft: 0, change: change({ done }) }, at)
    expect([has(AGAIN), times(NO_MORE)]).toEqual([false, 1])
  })

  it('looked at closely, a screen reader hears of its pages too', async () => {
    vi.useFakeTimers()
    const s = stage()
    const at3 = (ready: number) => coming({ drawing: [{ id: 'redraw-1', ready, of: 6 }] })
    await opened(s, at3(1), at)
    await press('The two: The front page')
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    await s.state(at3(3), at)
    await act(() => vi.advanceTimersByTimeAsync(51_000))
    const said = [...document.querySelectorAll('main .visually-hidden[role=status]')]
    expect(said.map((one) => one.textContent)).toEqual([
      'Three of six pages drawn so far',
    ])
  })

  it.each(['line', 'away'] as const)(
    'at %s, nothing says that we draw it',
    async (which) => {
      const s = stage()
      await opened(s, coming({ status: which }), at)
      expect([has(AGAIN), has(TEN)]).toEqual([false, false])
    },
  )

  it('a colleague, who has no box, is told by the line above', async () => {
    const s = stage()
    await opened(s, coming(), { ...at, personId: SOMEBODY })
    expect([told(AGAIN).length, times(TEN)]).toEqual([1, 1])
    expect(
      [...document.querySelectorAll('main [role=status]')].map((one) => one.textContent),
    ).toContain(AGAIN)
  })

  const undrawn = { id: 'redraw-1', from: 'two', words: 'Blue' }
  it('that came to nothing: said, and their words are back in the box, from the one they meant', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await type('Blue')
    await press(CHANGE)
    await s.state(coming(), at)
    expect(box().value).toBe('')
    await s.state({ ...ALL, change: change({ done }), undrawn }, at)
    expect([status().textContent, box().value]).toEqual([UNDRAWN, 'Blue'])
    expect(from()[1]).toEqual(['The second', 'true'])
    // Taken away by them, it stays away.
    await type('')
    await s.state({ ...ALL, change: change({ done }), undrawn }, at)
    expect(box().value).toBe('')
    await type('Bluer')
    await press(CHANGE)
    expect(has(UNDRAWN)).toBe(false)
  })

  it('what they have typed since stays', async () => {
    const s = stage()
    await opened(s, coming(), at)
    await type('Bigger')
    await s.state({ ...ALL, change: change({ done }), undrawn }, at)
    expect([has(UNDRAWN), box().value]).toEqual([true, 'Bigger'])
  })

  it('their words come back once the next has been taken', async () => {
    const s = stage()
    await opened(s, coming(), at)
    await type('Bigger')
    await press(CHANGE)
    const next = { from: 'one', words: 'Bigger' }
    await s.state({ ...ALL, change: change(next), undrawn }, at)
    expect(box().value).toBe('Bigger')
    await s.state({ ...ALL, change: change({ ...next, done }), undrawn }, at)
    expect(box().value).toBe('Blue')
  })

  it('found as they come back; and nothing of it for a colleague', async () => {
    // As it runs while we build: every effect twice.
    configure({ reactStrictMode: true })
    const s = stage()
    await opened(s, { ...ALL, change: change({ done }), undrawn }, at)
    expect([status().textContent, box().value]).toEqual([UNDRAWN, 'Blue'])
    await s.state({ ...ALL, undrawn }, { ...at, personId: SOMEBODY })
    expect(has(UNDRAWN)).toBe(false)
  })
})

describe('when the plan changed', () => {
  const STORIES: PlanView['stories'] = [
    { id: 'S1', about: 'students', text: 'See who has it.', from: null, instead: null },
    { id: 'S2', about: 'you', text: 'Add an item.', from: null, instead: null },
  ]
  const plan: Partial<PlanView> = {
    studentsSee: 'Who has it.',
    changed: ['studentsSee'],
    stories: STORIES,
    storyMarks: { changed: ['S1'], removed: ['Book two.'] },
  }
  const old = (mockups: MockupsView): MockupsView => ({
    ...mockups,
    designs: mockups.designs.map((one) => ({ ...one, old: true })),
  })

  it('what changed stands above the mock-ups, marked as it is today, and each older one says that it is', async () => {
    const s = stage()
    await opened(s, { ...old(ALL), corrected: { asks: [] } }, at, plan, 2)
    const said = screen.getByRole('heading', { name: ALSO }).closest('section')!
    expect(said.textContent).toContain('Changed See who has it.')
    expect(said.textContent).toContain('Taken out Book two.')
    expect(said.textContent).toContain('What students see')
    expect(said.textContent).not.toMatch(/Add an item|What you see/)
    const first = document.querySelector('li.mockup')!
    expect(said.compareDocumentPosition(first)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(text().split(OLD)).toHaveLength(4)
    await press('The two: The front page')
    expect(text().split(OLD)).toHaveLength(2)
  })

  it('in its detail or what we assumed alone: said, above the mock-ups', async () => {
    const s = stage()
    await opened(s, { ...old(ALL), corrected: { asks: [] } }, at, { changed: [] }, 2)
    expect([times(DETAILS), has(ALSO)]).toEqual([1, false])
    expect(screen.getByText(DETAILS).closest('[role=status]')).toBeTruthy()
    await s.state({ ...old(ALL), corrected: { asks: [] } }, at, plan, 3)
    expect([has(DETAILS), has(ALSO)]).toEqual([false, true])
  })

  it('on the plan’s own page already read: nothing of it is said again', async () => {
    const s = stage()
    await opened(s, ALL, at, plan, 2)
    expect([has(ALSO), has(OLD), has(DETAILS)]).toEqual([false, false, false])
  })

  it('what only they know is asked there by the plan’s own fields, and goes where its answers go', async () => {
    const s = stage()
    const asks = [{ id: 'new', ask: 'How many at a time?' }]
    await opened(s, { ...ALL, corrected: { asks } }, at, plan, 2)
    expect(has('One thing only you know')).toBe(true)
    const field = screen.getByLabelText('How many at a time?')
    await act(async () => void fireEvent.change(field, { target: { value: ' Three ' } }))
    await press('The two: The front page')
    await press('Back to the mock-ups')
    await act(() => new Promise((next) => setTimeout(next, 20)))
    await act(
      async () =>
        void fireEvent.change(screen.getByLabelText('How many at a time?'), {
          target: { value: 'a'.repeat(501) },
        }),
    )
    expect(chooses()[0]).toHaveProperty('disabled', true)
    await act(
      async () =>
        void fireEvent.change(screen.getByLabelText('How many at a time?'), {
          target: { value: ' Three ' },
        }),
    )
    await pressOf(CHOOSE, 1)
    expect(s.called('chooseMockup')).toEqual([
      ['c-1', { version: 2, design: 'two', answers: { new: 'Three' } }],
    ])
  })

  it('a colleague reads it, and answers nothing', async () => {
    const s = stage()
    const asks = [{ id: 'new', ask: 'How many at a time?' }]
    await opened(
      s,
      { ...old(ALL), corrected: { asks } },
      { ...at, personId: SOMEBODY },
      plan,
      2,
    )
    expect([has(ALSO), has('How many at a time?'), has(OLD)]).toEqual([true, true, true])
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})

describe('Choose for me', () => {
  const pick = { id: 'two', why: 'It starts from the day, as you do.' }

  it('opens the one that we would pick, with why, and chooses nothing', async () => {
    const s = stage()
    await opened(s, { ...ALL, pick }, at)
    await press(PICK)
    expect(document.activeElement?.textContent).toBe('The two')
    expect(has("We'd pick this one: It starts from the day, as you do.")).toBe(true)
    expect([button(CHOOSE) !== null, s.calls]).toEqual([true, []])
  })

  it('from another that is looked at, too; and why is said of that one alone', async () => {
    const s = stage()
    await opened(s, { ...ALL, pick }, at)
    await press('The two: The front page')
    expect(has("We'd pick")).toBe(false)
    await act(
      async () => void fireEvent.click(screen.getByRole('tab', { name: 'The one' })),
    )
    button(PICK)!.focus()
    await press(PICK)
    expect([document.activeElement?.textContent, has("We'd pick")]).toEqual([
      ...['The two', true],
    ])
    await act(
      async () => void fireEvent.click(screen.getByRole('tab', { name: 'The one' })),
    )
    expect(has("We'd pick")).toBe(false)
  })

  it('with that one lost, or still to come, there is no such button', async () => {
    const s = stage()
    await opened(s, { ...ALL, pick: null }, at)
    expect(button(PICK)).toBeNull()
    await s.state({ ...ready('one'), pick }, at)
    expect(button(PICK)).toBeNull()
  })
})

describe('when it goes wrong', () => {
  const failed = async (
    s: Stage,
    code = 'MODEL_ANSWER_INVALID',
    reference = 'AAAA-0001',
  ) => {
    await step(s, 'sorting', 'now')
    await s.state({ ...ALL, change: change() }, at)
    await step(s, 'sorting', 'halted')
    await s.say({ kind: 'refusal', code, reference })
  }

  it('said, with what they typed still there, and the same again by a press', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await type('Blue')
    await press(CHANGE)
    await failed(s)
    const said = screen.getByRole('alert').textContent
    expect([said?.includes(COULDNT), said?.includes('AAAA-0001')]).toEqual([true, true])
    expect([box().value, has(READING)]).toEqual(['Blue', false])
    await press('Try again')
    const wish = ['c-1', { version: 1, from: 'one', words: 'Blue' }]
    expect(s.called('changeMockup')).toEqual([wish, wish])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('by the plan as it is now, when that was corrected before it failed', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await type('Blue')
    await press(CHANGE)
    await failed(s, 'INTERNAL')
    await s.state({ ...ALL, change: change() }, at, {}, 2)
    await press('Try again')
    expect(s.called('changeMockup')[1]).toEqual([
      'c-1',
      { version: 2, from: 'one', words: 'Blue' },
    ])
  })

  it('found when they come back: their words are in the box, from the one they meant', async () => {
    const s = stage()
    await opened(s, { ...ALL, change: change({ from: 'three' }) }, at)
    expect([box().value, from()[2]]).toEqual(['Blue', ['The third', 'true']])
    expect(button(CHANGE)).toHaveProperty('disabled', false)
  })

  it('a token that is missing, or refused on the way, is renewed once without a word', async () => {
    const s = stage({ changeMockup: (n) => (n === 1 ? missing : undefined) })
    await opened(s, ALL, at)
    await type('Blue')
    await press(CHANGE)
    const once = ['changeMockup', 'mintToken', 'handProject', 'changeMockup']
    expect(s.calls.map(([name]) => name)).toEqual(once)
    await failed(s, 'TOKEN_REFUSED')
    expect(s.calls).toHaveLength(4)
    expect(screen.getByRole('alert').textContent).toContain('AAAA-0001')
  })

  it('a token refused on the stream first: a new one, and the same again', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await type('Blue')
    await press(CHANGE)
    await failed(s, 'TOKEN_REFUSED')
    expect(s.calls.map(([name]) => name)).toEqual([
      ...['changeMockup', 'mintToken', 'handProject', 'changeMockup'],
    ])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('the plan corrected in another window: said, and what they typed is still there', async () => {
    const s = stage({ changeMockup: () => new OurRefusal('PLAN_CHANGED', 409) })
    const before = change({ words: 'Old', cannot: ['send marks to Canvas'], done })
    await opened(s, { ...ALL, change: before }, at)
    await type('Blue')
    await press(CHANGE)
    expect(screen.getByRole('alert').textContent).toBe(CHANGED_ELSEWHERE)
    // What was said of the one before is over.
    expect(status().textContent).toBe('')
    expect([box().value, button('Try again')]).toEqual(['Blue', null])
  })

  it('no model to be reached: it says that we wait, and they may choose all the same', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await type('Blue')
    await press(CHANGE)
    await step(s, 'sorting', 'now')
    await s.state({ ...ALL, change: change() }, at)
    await step(s, 'sorting', 'waiting')
    expect(text()).toMatch(PAUSED)
    expect([has(READING), button(CHANGE)]).toMatchObject([false, { disabled: true }])
    expect(chooses().map(({ disabled }) => disabled)).toEqual([false, false, false])
    await pressOf(CHOOSE, 0)
    expect(s.called('chooseMockup')).toHaveLength(1)
    // It is over, and nothing of it is sent by itself; not saved, the words are still in the box.
    await step(s, 'sorting', 'halted')
    await s.say({ kind: 'step', step: 'agreeing', state: 'now' })
    await s.say({ kind: 'step', step: 'agreeing', state: 'halted' })
    await s.say({ kind: 'refusal', code: 'SOURCE_CONFLICT', reference: 'AAAA-0002' })
    expect(screen.getByRole('alert').textContent).toContain("We couldn't save the plan")
    expect([box().value, s.called('changeMockup').length]).toEqual(['Blue', 1])
  })

  it('a model reads it at last: then nobody chooses', async () => {
    const s = stage()
    await opened(s, { ...ALL, change: change() }, at)
    await step(s, 'sorting', 'waiting')
    await step(s, 'sorting', 'now')
    expect(chooses().every(({ disabled }) => disabled)).toBe(true)
  })

  it('another window chose as it waited, and that was not saved: said as a save, and the change is not sent again', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await type('Blue')
    await press(CHANGE)
    await s.state({ ...ALL, change: change() }, at)
    await step(s, 'sorting', 'waiting')
    await step(s, 'sorting', 'halted')
    await s.say({ kind: 'step', step: 'agreeing', state: 'now' })
    await s.say({ kind: 'step', step: 'agreeing', state: 'halted' })
    await s.say({ kind: 'refusal', code: 'TOKEN_REFUSED', reference: 'AAAA-0002' })
    expect(screen.getByRole('alert').textContent).toContain("We couldn't save the plan")
    expect([box().value, s.called('changeMockup').length]).toEqual(['Blue', 1])
  })

  it('our server began again as it waited: the page asks once more by itself', async () => {
    vi.useFakeTimers()
    const s = stage()
    await opened(s, { ...ALL, change: change() }, at)
    await step(s, 'sorting', 'waiting')
    await s.drops(1)
    await s.state({ ...ALL, change: change() }, at)
    await act(() => vi.advanceTimersByTimeAsync(2_500))
    expect(s.called('changeMockup')).toEqual([
      ['c-1', { version: 1, from: 'one', words: 'Blue' }],
    ])
    await act(() => vi.advanceTimersByTimeAsync(60_000))
    expect(s.called('changeMockup')).toHaveLength(1)
  })

  it('a save that fails is said as a save, whatever was asked before', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await type('Blue')
    await press(CHANGE)
    await failed(s)
    await pressOf(CHOOSE, 0)
    expect(has(COULDNT)).toBe(false)
    await s.say({ kind: 'step', step: 'agreeing', state: 'now' })
    await s.say({ kind: 'step', step: 'agreeing', state: 'halted' })
    await s.say({ kind: 'refusal', code: 'SOURCE_CONFLICT', reference: 'AAAA-0002' })
    expect(screen.getByRole('alert').textContent).toContain("We couldn't save the plan")
    expect(box().value).toBe('Blue')
  })

  it('and what is asked after a save that failed is said as that', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await pressOf(CHOOSE, 0)
    await s.say({ kind: 'step', step: 'agreeing', state: 'now' })
    await s.say({ kind: 'step', step: 'agreeing', state: 'halted' })
    await s.say({ kind: 'refusal', code: 'SOURCE_CONFLICT', reference: 'AAAA-0002' })
    await type('Blue')
    await press(CHANGE)
    await failed(s)
    expect(has(COULDNT)).toBe(true)
  })

  it('pressed in another window, and failed: said here too, and may be asked again from here', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await failed(s)
    expect(screen.getByRole('alert').textContent).toContain(COULDNT)
    // What [Try again] sends is never out of sight.
    expect(box().value).toBe('Blue')
    await press('Try again')
    expect(s.called('changeMockup')).toHaveLength(1)
  })

  it('Try again sends what is in the box now, from the one they mean now', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await type('Blue')
    await press(CHANGE)
    await failed(s)
    await type(' Green ')
    await act(
      async () => void fireEvent.click(screen.getByRole('radio', { name: 'The third' })),
    )
    await press('Try again')
    expect(s.called('changeMockup')[1]).toEqual([
      'c-1',
      { version: 1, from: 'three', words: 'Green' },
    ])
    await failed(s)
    await type(' ')
    expect(button('Try again')).toHaveProperty('disabled', true)
  })

  it.each([
    'MODEL_STALLED',
    'MODEL_TOO_LONG',
    'MODEL_UNREACHABLE',
    'PLATFORM_UNAVAILABLE',
    'SOMETHING_ELSE',
  ])('%s is said by the one sentence', async (code) => {
    const s = stage()
    await opened(s, ALL, at)
    await type('Blue')
    await press(CHANGE)
    await failed(s, code)
    expect(has(COULDNT)).toBe(true)
  })

  it('what somebody must wait for is said as the plan’s page says it', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await failed(s, 'MODEL_NOT_AVAILABLE')
    expect(has(all.plan.waitingOnAdmin)).toBe(true)
    await step(s, 'sorting', 'now')
    await step(s, 'sorting', 'halted')
    const allowance = { monthlyUsd: 50, resetsAt: null }
    const code = 'MODEL_BUDGET_EXHAUSTED'
    await s.say({ kind: 'refusal', code, reference: 'AAAA-0003', allowance })
    expect(has("You've used your $50.00 AI allowance")).toBe(true)
  })

  it('the focus is never lost: after either press it is where what comes of it is said', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await type('Blue')
    button(CHANGE)!.focus()
    await press(CHANGE)
    expect(document.activeElement).toBe(status())
    await failed(s)
    button('Try again')!.focus()
    await press('Try again')
    expect(document.activeElement).toBe(status())
  })

  it('signed out meanwhile: the signed-out notice', async () => {
    const s = stage({ changeMockup: () => new OurRefusal('UNAUTHENTICATED', 401) })
    await opened(s, ALL, at)
    await type('Blue')
    await press(CHANGE)
    expect(await screen.findByText(all.expired.body)).toBeTruthy()
  })
})
