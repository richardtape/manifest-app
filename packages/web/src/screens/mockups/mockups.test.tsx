// @vitest-environment jsdom
import type { MockupsView } from '@manifest-app/server/progress'
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OurRefusal } from '../../ours/api.js'
import { words as all } from '../../words.js'
import { machineryIn } from '../machinery.js'
import {
  asked,
  buttons,
  design,
  DRAWING,
  has,
  opened,
  PAGES,
  press,
  PROJECT,
  ready,
  SOMEBODY,
  stage,
  text,
} from './stage.testing.js'

/**
 * THE MOCK-UPS, SIDE BY SIDE, through the whole App. The words are the design's, approved by Rich, 2026-12-31, and written
 * out here. One looked at closely is `closer.test.tsx`.
 */
const TITLE = 'Which one feels right?'
const LEAD =
  'These are mock-ups: still pages with made-up people and content, and nothing on them works yet. Use them to get the feel right, and to check that everyone can see and do what they need to.'
const LIKE = 'Like this one? You can choose it now.'
const STILL =
  "We're still drawing. You can leave: it keeps going, and the mock-ups will be here when you come back."
const CLOSER = 'Look closer'
const CHOOSE = 'Choose this one'
const WITHOUT = 'Build it without them'
const PLACE = 'Drawing this one'
const TEN = 'This usually takes about ten minutes.'

const at = { state: 'choosing' } as const
const ALL = ready('one', 'two', 'three')
const places = () => [...document.querySelectorAll<HTMLElement>('main li.mockup')]
const frames = (within: ParentNode = document) => [
  ...within.querySelectorAll<HTMLIFrameElement>('main iframe, li iframe'),
]
const count = (words: string) => text().split(words).length - 1

/** What is in view is the test's to say. */
class Seeing {
  static all: Seeing[] = []
  of: Element[] = []
  constructor(readonly heard: IntersectionObserverCallback) {
    Seeing.all.push(this)
  }
  observe = (one: Element) => void this.of.push(one)
  disconnect = () => void (this.of = [])
  static come = (which: (one: Element) => boolean) =>
    act(async () => {
      for (const one of Seeing.all)
        for (const target of one.of.filter(which))
          one.heard(
            [{ isIntersecting: true, target } as unknown as IntersectionObserverEntry],
            one as unknown as IntersectionObserver,
          )
    })
}

beforeEach(() => {
  Seeing.all = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 204 })),
  )
  window.history.pushState({}, '', '/new/c-1')
})
afterEach(() => {
  window.history.replaceState({}, '', '/')
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('as they come', () => {
  it.each([
    [1, ready('one'), 'The first mock-up is ready'],
    [2, ready('one', 'two'), 'Two mock-ups are ready'],
    [3, ALL, 'All three mock-ups are ready'],
  ])('%i ready', async (n, mockups, far) => {
    const s = stage()
    await opened(s, mockups, at)
    expect(screen.getByRole('heading', { level: 1, name: PROJECT.name })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 2, name: TITLE })).toBeTruthy()
    expect([has(LEAD), has(far)]).toEqual([true, true])
    const names = ['The one', 'The two', 'The three'].slice(0, n)
    expect(
      screen.getAllByRole('heading', { level: 3 }).map((one) => one.textContent),
    ).toEqual(names)
    for (const name of names)
      expect(has(`What ${name.toLowerCase()} is like.`)).toBe(true)
    expect([count(CLOSER), count(CHOOSE), count(PLACE)]).toEqual([n, n, 3 - n])
    // Once they are all there, there is nothing to say of choosing early, or of the wait.
    expect([count(LIKE), has(STILL), has(TEN)]).toEqual([
      ...(n === 3 ? [0, false, false] : [n, true, true]),
    ])
    expect(screen.getAllByRole('button', { name: WITHOUT })).toHaveLength(1)
    expect(machineryIn(text())).toEqual([])
  })

  it('with none there yet, the three places are, and no word of choosing', async () => {
    const s = stage()
    await opened(s, DRAWING, at)
    expect([has(TITLE), count(PLACE), count(LIKE), has(CHOOSE)]).toEqual([
      ...[true, 3, 0, false],
    ])
  })

  it('each has its own place, and nothing moves as another comes', async () => {
    const s = stage()
    await opened(s, ready('two'), at)
    const [first, second, third] = places()
    expect(places().map((one) => one.textContent?.includes(PLACE))).toEqual([
      ...[true, false, true],
    ])
    const frame = frames(second)[0]
    await s.state(ready('one', 'two'), at)
    expect(places()).toEqual([first, second, third])
    expect(first!.textContent).toContain('The one')
    expect(frames(second)[0]).toBe(frame)
  })

  it('one that will not come has no place, and nothing is said of it', async () => {
    const s = stage()
    await opened(s, { ...ready('one', 'two'), status: 'done', coming: [] }, at)
    expect([places().length, has(PLACE), has(LIKE), has(STILL)]).toEqual([
      ...[2, false, false, false],
    ])
  })

  it('one drawn again comes after the three, and its place says what it is', async () => {
    const s = stage()
    const coming: MockupsView = { ...ALL, status: 'drawing', coming: ['redraw-1'] }
    await opened(s, coming, at)
    expect(places().map((one) => one.textContent?.includes('The '))).toEqual([
      ...[true, true, true, false],
    ])
    expect([has('Drawing it with your change'), has(PLACE), has(TEN)]).toEqual([
      ...[true, false, true],
    ])
    // All three are there, and may be chosen: of that there is nothing more to say.
    const line = () => document.querySelector('.mockups > p[role=status]')!.textContent
    expect([line(), has(LIKE), has(STILL)]).toEqual([
      ...['Drawing it with your change', false, true],
    ])
    await press('The one: The front page')
    expect([line(), has(LIKE)]).toEqual(['Drawing it with your change', false])
    await press('Back to the mock-ups')
    await act(() => new Promise((next) => setTimeout(next, 20)))
    const again = { ...design('redraw-1'), from: 'one', words: 'w' }
    await s.state({ ...ALL, designs: [...ALL.designs, again] }, at)
    expect(places()[3]!.textContent).toContain('The redraw-1')
    expect(line()).toBe('Your mock-ups are ready')
  })

  it.each([
    [
      'the first is there, and one is asked for of it',
      ready('one'),
      ['two', 'three', 'redraw-1'],
      'The first mock-up is ready',
    ],
    [
      'one of the three was lost',
      ready('one', 'two'),
      ['redraw-1'],
      'Drawing it with your change',
    ],
  ])('the line, when %s', async (_, mockups, coming, line) => {
    const s = stage()
    await opened(s, { ...mockups, status: 'drawing', coming }, at)
    expect(document.querySelector('.mockups > p[role=status]')!.textContent).toBe(line)
    const again = { ...design('redraw-1'), from: 'one', words: 'w' }
    const all = [...mockups.designs, again]
    await s.state({ ...mockups, status: 'done', coming: [], designs: all }, at)
    expect(has('Your mock-ups are ready')).toBe(true)
  })

  it('a redraw in line: the line says so, and not that we draw it', async () => {
    const s = stage()
    await opened(s, { ...ALL, status: 'line', coming: ['redraw-1'] }, at)
    expect(has(all.building.needs.line)).toBe(true)
  })

  it('in line, no place says that we draw it', async () => {
    const s = stage()
    await opened(s, { ...DRAWING, status: 'line' }, at)
    expect([places().length, has(PLACE), has(TEN)]).toEqual([3, false, false])
  })

  it('a colleague may look closer, and chooses nothing', async () => {
    const s = stage()
    await opened(s, ready('one'), { ...at, personId: SOMEBODY })
    expect(new Set(buttons())).toEqual(new Set(['', CLOSER]))
    expect(has(LIKE)).toBe(false)
  })

  it('Choose this one is there, and sends nothing yet: Task 10', async () => {
    const s = stage()
    await opened(s, ready('one'), at)
    await press(CHOOSE)
    expect(s.calls).toEqual([])
  })
})

describe('how far each one is, and how long', () => {
  const far = (...drawing: MockupsView['drawing']): MockupsView => ({
    ...DRAWING,
    drawing,
  })

  it('the pages drawn so far, in its own place, and nothing at none', async () => {
    const s = stage()
    await opened(
      s,
      far({ id: 'one', ready: 0, of: 6 }, { id: 'two', ready: 1, of: 6 }),
      at,
    )
    const said = () => places().map((one) => one.querySelector('p')?.textContent)
    expect(said()).toEqual([undefined, 'One of six pages drawn so far', undefined])
    await s.state(far({ id: 'one', ready: 3, of: 6 }, { id: 'two', ready: 7, of: 7 }), at)
    expect(said()).toEqual([
      ...['Three of six pages drawn so far', 'Seven of seven pages drawn so far'],
      undefined,
    ])
  })

  it('a screen reader hears of it once a minute at most, of the one furthest on', async () => {
    vi.useFakeTimers()
    const s = stage()
    const heard = () =>
      [...document.querySelectorAll('main [role=status]')]
        .map((one) => one.textContent)
        .filter((one) => one?.includes('pages'))
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
    await opened(s, far({ id: 'one', ready: 1, of: 6 }), at)
    await wait(0)
    expect(heard()).toEqual(['One of six pages drawn so far'])
    // Said, it goes: whoever reads the page meets it once.
    await wait(10_000)
    expect(heard()).toEqual([])
    for (const n of [2, 3]) {
      await s.state(
        far({ id: 'one', ready: 1, of: 6 }, { id: 'two', ready: n, of: 6 }),
        at,
      )
      await wait(15_000)
      expect(heard()).toEqual([])
    }
    await wait(20_000)
    expect(heard()).toEqual(['Three of six pages drawn so far'])
  })

  it('nor more often for a visit to one of them', async () => {
    vi.useFakeTimers()
    const s = stage()
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
    const heard = () =>
      [...document.querySelectorAll('main [role=status]')].some((one) =>
        one.textContent?.includes('pages'),
      )
    const two = (ready: number) => ({
      ...ready1,
      drawing: [{ id: 'two', ready, of: 6 }],
    })
    const ready1 = ready('one')
    await opened(s, two(1), at)
    await wait(0)
    expect(heard()).toBe(true)
    await wait(10_000)
    await press('The one: The front page')
    await s.state(two(2), at)
    const back = () =>
      act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Back to the mock-ups' }))
        await vi.advanceTimersByTimeAsync(1_000)
      })
    await back()
    expect([has(TITLE), heard()]).toEqual([true, false])
    await wait(50_000)
    expect(heard()).toBe(true)
    // Nor are the same words said again, however long they stay away.
    await press('The one: The front page')
    await wait(120_000)
    await back()
    expect([has(TITLE), heard()]).toEqual([true, false])
  })

  it('in line it hears nothing of them, whatever was counted before', async () => {
    vi.useFakeTimers()
    const s = stage()
    await opened(s, { ...far({ id: 'one', ready: 2, of: 6 }), status: 'line' }, at)
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(has('pages drawn')).toBe(false)
  })

  it('beside the plan: how long, while none is ready and we draw', async () => {
    const s = stage()
    await opened(s, DRAWING)
    expect(has(TEN)).toBe(true)
    await s.state({ ...DRAWING, status: 'line' })
    expect(has(TEN)).toBe(false)
    await s.state(ready('one'))
    expect(has(TEN)).toBe(false)
  })

  it.each(['plan-ready', 'choosing'] as const)(
    'at %s, fewer than three, and all there',
    async (state) => {
      const s = stage()
      const only = (...ids: string[]): MockupsView => ({
        ...{ ...ready(...ids), status: 'done', coming: [] },
      })
      await opened(s, only('two'), { state })
      expect([has('Your mock-up is ready'), has('The first')]).toEqual([true, false])
      await s.state(only('one', 'three'), { state })
      expect([has('Your mock-ups are ready'), has('Two mock-ups')]).toEqual([true, false])
    },
  )

  it('the plan’s box has a title when none could be drawn', async () => {
    const s = stage()
    await opened(s, { ...DRAWING, status: 'failed', coming: [] })
    expect(screen.getByRole('heading', { name: 'No mock-ups yet' })).toBeTruthy()
  })
})

describe('the small views', () => {
  it('the front page and two more, before you sign in among them; each a sealed page, named, and passed by', async () => {
    const order: string[] = []
    const set = Element.prototype.setAttribute
    vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function (
      this: Element,
      name,
      value,
    ) {
      if (this.tagName === 'IFRAME') order.push(name.toLowerCase())
      return set.call(this, name, value)
    })
    const s = stage()
    await opened(s, ready('one'), at)
    expect(s.pages).toEqual([
      'one/front/laptop',
      'one/welcome/laptop',
      'one/student/laptop',
    ])
    expect(frames().map((one) => one.title)).toEqual([
      ...['The one: The front page', 'The one: Before you sign in'],
      'The one: What students see',
    ])
    for (const one of frames()) {
      expect(one.getAttribute('sandbox')).toBe('')
      expect(one.getAttribute('srcdoc')).toMatch(/^<p>one\//)
      expect([one.getAttribute('src'), one.getAttribute('tabindex')]).toEqual([
        null,
        '-1',
      ])
      expect(one.closest('[aria-hidden=true]')).toBeTruthy()
    }
    // Sealed before there is anything in it.
    expect(order.indexOf('sandbox')).toBeGreaterThan(-1)
    expect(order.indexOf('sandbox')).toBeLessThan(order.indexOf('srcdoc'))
  })

  it('a design with other pages shows its own', async () => {
    const s = stage()
    const again = {
      ...{ ...design('redraw-1'), from: 'one', words: 'w' },
      pages: [
        { key: 'judge', title: 'What judges see', who: 'judges' },
        { key: 'front', title: 'The front page', who: 'everybody' },
      ],
    }
    await opened(s, { ...ALL, designs: [again] }, at)
    expect(s.pages).toEqual(['redraw-1/front/laptop', 'redraw-1/judge/laptop'])
  })

  it('a page is asked for as it comes into view, and once', async () => {
    vi.stubGlobal('IntersectionObserver', Seeing)
    const s = stage()
    await opened(s, ALL, at)
    expect([s.pages, frames()]).toEqual([[], []])
    await Seeing.come((one) => places()[1]!.contains(one))
    expect(s.pages).toHaveLength(3)
    expect(new Set(s.pages.map((one) => one.split('/')[0]))).toEqual(new Set(['two']))
    await s.state(ALL, at)
    await Seeing.come(() => true)
    expect([s.pages.length, new Set(s.pages).size]).toEqual([9, 9])
    expect(frames()).toHaveLength(9)
  })

  it('one that cannot be fetched leaves the others, and is not asked for again and again', async () => {
    const s = stage({}, async (of) => {
      if (of.page === 'welcome') throw new OurRefusal('INTERNAL', 500)
      return `<p>${asked(of)}</p>`
    })
    await opened(s, ready('one'), at)
    await s.state(ready('one'), at)
    await s.state(ready('one'), at)
    expect([frames().length, s.pages.length]).toEqual([2, 3])
    expect(within(places()[0]!).getByRole('button', { name: CLOSER })).toBeTruthy()
  })

  it('and it is asked for again when it is next looked at', async () => {
    let fails = true
    const s = stage({}, async (of) => {
      if (fails && of.page === 'welcome') throw new OurRefusal('INTERNAL', 500)
      return `<p>${asked(of)}</p>`
    })
    await opened(s, ready('one'), at)
    fails = false
    await press('The one: Before you sign in')
    expect(frames().map((one) => one.title)).toEqual(['The one: Before you sign in'])
    expect(s.pages.filter((one) => one === 'one/welcome/laptop')).toHaveLength(2)
  })

  it('signed out meanwhile: the signed-out notice', async () => {
    const s = stage({}, async () => {
      throw new OurRefusal('UNAUTHENTICATED', 401)
    })
    await opened(s, ready('one'), at)
    expect(await screen.findByText(all.expired.body)).toBeTruthy()
  })

  it('a real button over each opens that page', async () => {
    const s = stage()
    await opened(s, ready('one'), at)
    fireEvent.click(screen.getByRole('button', { name: 'The one: What students see' }))
    await act(async () => undefined)
    expect(frames().map((one) => one.title)).toEqual(['The one: What students see'])
    expect(PAGES).toHaveLength(4)
  })
})
