// @vitest-environment jsdom
import { act, cleanup, fireEvent, renderHook, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { machineryIn } from '../machinery.js'
import { useLookedAt } from './looked-at.js'
import { askOf } from './model.js'
import {
  design,
  has,
  opened,
  PAGES,
  press,
  ready,
  SOMEBODY,
  stage,
  text,
} from './stage.testing.js'

/** ONE MOCK-UP, LOOKED AT CLOSELY, through the whole App. The words are the design's. */
const FROM = 'Where does all this come from? Who adds it, and who changes it?'
/** What our label says over each page, whole. */
const LABELS: Record<string, string> = {
  welcome:
    'Mock-up. Nothing here can be pressed yet. Is everything here that somebody new needs to see and do?',
  front: `Mock-up. Nothing here can be pressed yet. Is everything here that everybody needs to see and do?${FROM}`,
  student: `Mock-up. Nothing here can be pressed yet. Is everything here that students need to see and do?${FROM}`,
  desk: `Mock-up. Nothing here can be pressed yet. Is everything here that you need to see and do?${FROM}`,
}
const LIKE = 'Like this one? You can choose it now.'
const BACK = 'Back to the mock-ups'
const SCROLL = 'Scroll this page with the arrow keys'

const at = { state: 'choosing' } as const
const ALL = ready('one', 'two', 'three')
const frame = () => {
  const all = [...document.querySelectorAll('iframe')]
  expect(all).toHaveLength(1)
  return all[0]!
}
const tab = (name: string) => screen.getByRole('tab', { name })
const title = () => screen.getByRole('heading', { name: 'Which one feels right?' })
const size = (name: string) => screen.getByRole('radio', { name })
/** As the keyboard does it: from where the focus is. */
const key = (key: string) =>
  act(async () => {
    fireEvent.keyDown(document.activeElement!, { key })
  })
const click = (one: HTMLElement) =>
  act(async () => {
    one.focus()
    fireEvent.click(one)
  })
/** A step in the browser's history, which it takes a moment later. */
const step = async (go: () => unknown) => {
  const taken = new Promise((done, fail) => {
    window.addEventListener('popstate', done, { once: true })
    setTimeout(() => fail(new Error('no step was taken')), 500)
  })
  await go()
  await act(async () => void (await taken))
}
const goBack = () =>
  step(() => fireEvent.click(screen.getByRole('button', { name: BACK })))
/** The [Look closer] of one of them. */
const closerOf = (name: string) =>
  screen
    .getAllByRole('button', { name: 'Look closer' })
    .find(
      (one) =>
        document.getElementById(one.getAttribute('aria-describedby')!)?.textContent ===
        name,
    )!

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 204 })),
  )
  window.history.pushState({}, '', '/new/c-1')
})
afterEach(async () => {
  // A screen that goes takes its step back, a moment later: never the next test's.
  window.history.replaceState({}, '', '/')
  cleanup()
  await new Promise((done) => setTimeout(done, 5))
  vi.unstubAllGlobals()
})

describe('the label', () => {
  it('stands outside the frame, on every page and at every size, before it', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await click(closerOf('The one'))
    for (const page of PAGES)
      for (const which of ['Laptop', 'Phone']) {
        await click(tab(page.title))
        await click(size(which))
        const label = screen.getByText('Mock-up.').closest('div')!
        expect(label.textContent).toBe(LABELS[page.key])
        expect(label.contains(frame())).toBe(false)
        expect(frame().compareDocumentPosition(label)).toBe(
          Node.DOCUMENT_POSITION_PRECEDING,
        )
        expect(frame().getAttribute('aria-describedby')).toBe(label.id)
        expect(frame().getAttribute('srcdoc')).toBe(
          `<p>one/${page.key}/${which.toLowerCase()}</p>`,
        )
        expect(frame().getAttribute('sandbox')).toBe('')
        expect(machineryIn(text())).toEqual([])
      }
  })

  it.each([
    ['you', 'Is everything here that you need to see and do?'],
    ['students', 'Is everything here that students need to see and do?'],
    ['you and students', 'Is everything here that you and students need to see and do?'],
    ['everybody', 'Is everything here that everybody needs to see and do?'],
    ['everyone', 'Is everything here that everyone needs to see and do?'],
    ['each judge', 'Is everything here that each judge needs to see and do?'],
    [
      'people who haven’t signed in',
      'Is everything here that people who haven’t signed in need to see and do?',
    ],
  ])('read aloud for %s', (who, sentence) => {
    expect(askOf({ key: 'front', title: 't', who })).toBe(sentence)
  })

  it('before you sign in, it asks of somebody new, whomever the page names', () => {
    expect(askOf({ key: 'welcome', title: 't', who: 'people new to it' })).toBe(
      'Is everything here that somebody new needs to see and do?',
    )
  })
})

describe('by keyboard alone', () => {
  it('to a design, a page, a size, its words, and back to where they were', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await click(closerOf('The one'))
    // On the name of what came, which is the next heading after the app's.
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 2, name: 'The one' }),
    )
    expect(frame().title).toBe('The one: The front page')

    tab('The one').focus()
    await key('ArrowRight')
    expect(document.activeElement).toBe(tab('The two'))
    expect(frame().title).toBe('The two: The front page')
    tab('The front page').focus()
    await key('ArrowRight')
    expect(frame().title).toBe('The two: What students see')
    size('Laptop').focus()
    await key('ArrowRight')
    expect(frame().getAttribute('srcdoc')).toBe('<p>two/student/phone</p>')

    // Tab passes a cleaned page by: this is the way to its words.
    await press(SCROLL)
    expect(document.activeElement).toBe(frame())

    await goBack()
    // They went on to the second, so that is the one they come back to.
    expect(document.activeElement).toBe(closerOf('The two'))
  })

  it('back to the very view that was pressed', async () => {
    const s = stage()
    await opened(s, ALL, at)
    const name = 'The three: Before you sign in'
    await click(screen.getByRole('button', { name }))
    await goBack()
    expect(document.activeElement).toBe(screen.getByRole('button', { name }))
  })
})

describe('going about', () => {
  it('the focus stays on its tab as another comes before it', async () => {
    const s = stage()
    await opened(s, ready('two', 'three'), at)
    await click(closerOf('The two'))
    tab('The two').focus()
    await s.state(ALL, at)
    expect(tab('The one')).toBeTruthy()
    expect(document.activeElement).toBe(tab('The two'))
  })

  it('the switches lead to a panel, named by its page', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await click(closerOf('The one'))
    await click(tab('What you see'))
    const panel = screen.getByRole('tabpanel', { name: 'What you see' })
    expect(panel.contains(frame())).toBe(true)
    for (const name of ['The one', 'What you see'])
      expect(tab(name).getAttribute('aria-controls')).toBe(panel.id)
  })

  it('what they would change comes after the page, in the order it is read and gone through', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await click(closerOf('The one'))
    const box = screen.getByLabelText('Anything missing, or not quite right?')
    expect(frame().compareDocumentPosition(box)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('with no page there yet, there is nothing to scroll', async () => {
    let come: (html: string) => void = () => undefined
    const s = stage({}, () => new Promise((done) => (come = done)))
    await opened(s, ready('one'), at)
    await click(closerOf('The one'))
    await click(tab('What you see'))
    expect(screen.queryByRole('button', { name: SCROLL })).toBeNull()
    await act(async () => come('<p>here</p>'))
    await press(SCROLL)
    expect(document.activeElement).toBe(frame())
  })

  it('each page is fetched once, and kept as they come and go', async () => {
    const s = stage()
    await opened(s, ready('one'), at)
    await click(closerOf('The one'))
    await click(tab('What you see'))
    await goBack()
    await click(closerOf('The one'))
    await click(tab('What you see'))
    expect(s.pages).toEqual([
      ...['one/front/laptop', 'one/welcome/laptop', 'one/student/laptop'],
      'one/desk/laptop',
    ])
  })

  it('another design without that page opens at its front page', async () => {
    const s = stage()
    const again = { ...design('redraw-1'), from: 'one', pages: PAGES.slice(0, 2) }
    await opened(s, { ...ALL, designs: [...ALL.designs, again] }, at)
    await click(closerOf('The one'))
    await click(tab('What you see'))
    await click(tab('The redraw-1'))
    expect(frame().title).toBe('The redraw-1: The front page')
    await click(tab('The two'))
    expect(frame().title).toBe('The two: The front page')
  })

  it('it stays open as another comes; with one alone there is no other to go to', async () => {
    const s = stage()
    await opened(s, ready('one'), at)
    await click(closerOf('The one'))
    expect(screen.queryByRole('tab', { name: 'The one' })).toBeNull()
    expect(has(LIKE)).toBe(true)
    const before = frame()
    await s.state(ready('one', 'two'), at)
    expect(frame()).toBe(before)
    expect(has('Two mock-ups are ready')).toBe(true)
    expect(tab('The two')).toBeTruthy()
    await s.state(ALL, at)
    expect(has(LIKE)).toBe(false)
  })

  it('one that is taken away leads back to the others', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await click(closerOf('The one'))
    const before = window.history.length
    await step(() => s.state(ready('two'), at))
    expect(document.activeElement).toBe(title())
    // Its step is taken back with it, and forward leads to no page that is not there.
    expect(window.history.length).toBe(before)
    await step(() => window.history.forward())
    await act(async () => undefined)
    expect(title()).toBeTruthy()
  })

  it('a colleague looks, and has nothing to choose', async () => {
    const s = stage()
    await opened(s, ALL, { ...at, personId: SOMEBODY })
    await click(closerOf('The one'))
    expect(frame()).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Choose this one' })).toBeNull()
  })

  it('choosing is there, and sends nothing yet: Task 10', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await click(closerOf('The one'))
    await press('Choose this one')
    expect(s.calls).toEqual([])
  })
})

describe('the browser’s own Back', () => {
  it('leads to the three, with the focus on what was pressed; forward opens it again; a second Back leaves', async () => {
    window.history.replaceState({}, '', '/new')
    window.history.pushState({}, '', '/new/c-1')
    const s = stage()
    await opened(s, ALL, at)
    const name = 'The two: Before you sign in'
    await click(screen.getByRole('button', { name }))
    expect(window.location.pathname).toBe('/new/c-1')
    await step(() => window.history.back())
    expect(document.activeElement).toBe(screen.getByRole('button', { name }))
    await step(() => window.history.forward())
    expect(frame().title).toBe(name)
    await step(() => window.history.back())
    expect([title() !== null, window.location.pathname]).toEqual([true, '/new/c-1'])
    await step(() => window.history.back())
    expect(window.location.pathname).toBe('/new')
  })

  it('pages, sizes and designs looked at add no steps', async () => {
    const s = stage()
    await opened(s, ALL, at)
    const before = window.history.length
    await click(closerOf('The one'))
    for (const page of PAGES) await click(tab(page.title))
    await click(size('Phone'))
    await click(tab('The three'))
    expect(window.history.length).toBe(before + 1)
    await step(() => window.history.back())
    expect(document.activeElement).toBe(closerOf('The three'))
  })

  it('our Back pressed twice is one step', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await click(closerOf('The one'))
    const back = vi.spyOn(window.history, 'back')
    await step(() => {
      const button = screen.getByRole('button', { name: BACK })
      fireEvent.click(button)
      fireEvent.click(button)
    })
    expect(back).toHaveBeenCalledTimes(1)
    back.mockRestore()
  })

  it('a reload opens the same page, and Back still leads to the three', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await click(closerOf('The one'))
    await click(tab('What you see'))
    await click(size('Phone'))
    const kept: unknown = window.history.state
    window.history.replaceState({}, '')
    cleanup()
    // A reload takes nothing back: here the screen is taken away first, and asks a moment later.
    await new Promise((done) => setTimeout(done, 5))
    window.history.replaceState(kept, '')
    const again = stage()
    await opened(again, ALL, at)
    expect(frame().getAttribute('srcdoc')).toBe('<p>one/desk/phone</p>')
    await goBack()
    expect(document.activeElement).toBe(closerOf('The one'))
  })

  it('React’s strict mode, which takes a screen away and puts it back, closes nothing', async () => {
    const mockup = { conversation: 'c-1', design: 'one', page: 'desk', size: 'phone' }
    window.history.replaceState({ mockup }, '')
    const back = vi.spyOn(window.history, 'back')
    const { result } = renderHook(() => useLookedAt('c-1'), { wrapper: StrictMode })
    await new Promise((done) => setTimeout(done, 20))
    expect(back).not.toHaveBeenCalled()
    expect(result.current.at).toMatchObject({ design: 'one', page: 'desk' })
    back.mockRestore()
  })

  it.each([
    ['another conversation’s', { conversation: 'c-2', design: 'one', size: 'laptop' }],
    ['something else', 'one'],
    ['a size there is none of', { conversation: 'c-1', design: 'one', size: 'wall' }],
  ])('%s is never taken for this one’s', async (_, mockup) => {
    window.history.replaceState({ mockup }, '')
    const s = stage()
    await opened(s, ALL, at)
    expect(title()).toBeTruthy()
  })

  it('the build begins as they look: the step is taken back, so none is left that leads nowhere', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await click(closerOf('The one'))
    expect(window.history.state).toHaveProperty('mockup')
    await step(() => s.state(ALL, { state: 'agreed' }))
    expect(window.history.state).not.toHaveProperty('mockup')
    expect(window.location.pathname).toBe('/new/c-1')
  })
})
