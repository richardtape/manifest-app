// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { machineryIn } from '../machinery.js'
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

/** ONE MOCK-UP, LOOKED AT CLOSELY, through the whole App. The words are the design's; those marked PROPOSED are not approved. */
const LABEL = 'Mock-up. Nothing here can be pressed yet.'
const FROM = 'Where does all this come from? Who adds it, and who changes it?'
const LIKE = 'Like this one? You can choose it now.'
/** PROPOSED. */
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
afterEach(() => {
  cleanup()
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
        expect(label.textContent).toContain(LABEL)
        expect(label.textContent).toContain('to see and do?')
        expect(label.textContent!.includes(FROM)).toBe(page.key !== 'welcome')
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

    await press(BACK)
    // They went on to the second, so that is the one they come back to.
    expect(document.activeElement).toBe(closerOf('The two'))
  })

  it('back to the very view that was pressed', async () => {
    const s = stage()
    await opened(s, ALL, at)
    const name = 'The three: Before you sign in'
    await click(screen.getByRole('button', { name }))
    await press(BACK)
    expect(document.activeElement).toBe(screen.getByRole('button', { name }))
  })
})

describe('going about', () => {
  it('each page is fetched once, and kept as they come and go', async () => {
    const s = stage()
    await opened(s, ready('one'), at)
    await click(closerOf('The one'))
    await click(tab('What you see'))
    await press(BACK)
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
    await s.state(ready('two'), at)
    const title = screen.getByRole('heading', { name: 'Which one feels right?' })
    expect(document.activeElement).toBe(title)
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
