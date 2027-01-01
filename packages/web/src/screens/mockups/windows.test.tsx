// @vitest-environment jsdom
import type { MockupsView } from '@manifest-app/server/progress'
import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OurRefusal } from '../../ours/api.js'
import { button, opened, press, ready, stage, type Stage } from './stage.testing.js'

/**
 * ONE CHANGE, AND MORE THAN ONE WINDOW: what is said in this one, and what stands in its box, as another window asks, or as
 * our server stops, while they type here. Our server tells every window the same.
 */
const ELSEWHERE =
  "We're already working on a change from another window. Send this one when it's done."
const COULDNT = "We couldn't make that change just now. Nothing is lost."
const AGAIN = 'Try again'
const CHANGE = 'Change it'

const at = { state: 'choosing' } as const
const ALL = ready('one', 'two', 'three')
const done = { did: true, noneLeft: false }
const change = (over: Partial<NonNullable<MockupsView['change']>> = {}) => ({
  ...{ from: 'two', words: 'Blue', cannot: [], done: null, ...over },
})
const asked = (over: Parameters<typeof change>[0] = {}): MockupsView => ({
  ...ALL,
  change: change(over),
})
const box = () =>
  screen.getByLabelText<HTMLTextAreaElement>('Anything missing, or not quite right?')
const type = (words: string) =>
  act(async () => void fireEvent.change(box(), { target: { value: words } }))
const means = (name: string) =>
  act(async () => void fireEvent.click(screen.getByRole('radio', { name })))
const isMeant = (name: string) =>
  screen.getByRole('radio', { name }).getAttribute('aria-checked') === 'true'
const step = (
  s: Stage,
  step: 'sorting' | 'writing',
  state: 'now' | 'done' | 'halted' | 'waiting',
) => s.say({ kind: 'step', step, state })
const refused = (s: Stage, reference = 'AAAA-0001') =>
  s.say({ kind: 'refusal', code: 'MODEL_TOO_LONG', reference })
const alerts = () => screen.queryAllByRole('alert').map((one) => one.textContent)
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
/** Our server begins again, and says what it has. */
async function restarts(s: Stage, mockups: MockupsView) {
  await s.drops(1)
  await s.state(mockups, at)
}
/** An answer that comes when the test lets it. */
function later() {
  let comes: (trouble: unknown) => void = () => undefined
  const answer = new Promise((its) => (comes = its))
  return {
    answer: () => answer,
    comes: (trouble: unknown) => act(async () => comes(trouble)),
  }
}
const busy = () => new OurRefusal('CONVERSATION_BUSY', 409)

beforeEach(() => {
  vi.useFakeTimers()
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
  vi.useRealTimers()
})

describe('what they type here is never written over', () => {
  it('another window’s change is cut off by a restart, and they type within the two seconds', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await step(s, 'sorting', 'now')
    await s.state(asked(), at)
    await restarts(s, asked())
    await wait(500)
    await means('The third')
    await type('A long thing of mine')
    await wait(2_500)
    expect([box().value, alerts()]).toEqual(['A long thing of mine', [COULDNT + AGAIN]])
    expect(isMeant('The third')).toBe(true)
  })

  it('a change is sent again by itself, and refused once they have typed', async () => {
    const { answer, comes } = later()
    const s = stage({ changeMockup: answer })
    await opened(s, ALL, at)
    await s.state(asked(), at)
    await step(s, 'sorting', 'waiting')
    await restarts(s, asked())
    await wait(2_500)
    expect([s.called('changeMockup').length, box().value]).toEqual([1, ''])
    await means('The third')
    await type('Mine')
    await comes(new OurRefusal('INTERNAL', 500))
    expect([box().value, isMeant('The third')]).toEqual(['Mine', true])
    expect(alerts()[0]).toContain(COULDNT)
  })

  it('with nothing typed, its words are put back, from the one that it was of', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await s.state(asked(), at)
    await wait(2_500)
    expect([box().value, isMeant('The second')]).toEqual(['Blue', true])
  })

  const first = { id: 'redraw-1', from: 'one', words: 'Blue' }
  const second = { id: 'redraw-2', from: 'three', words: 'Bigger' }
  const lastly = { from: 'one', done }
  it.each([
    ['before our server has told of it', asked(lastly)],
    ['while it is read', asked({ from: 'one' })],
  ])(
    'a lost one is sent again, and another is lost meanwhile, %s: its words stay, also when it fails',
    async (_, meanwhile) => {
      const s = stage()
      await opened(s, { ...asked(lastly), undrawn: first }, at)
      expect(box().value).toBe('Blue')
      await press(CHANGE)
      await s.state({ ...meanwhile, undrawn: second }, at)
      expect([box().value, isMeant('The first')]).toEqual(['Blue', true])
      await s.state({ ...asked({ from: 'one' }), undrawn: second }, at)
      await step(s, 'sorting', 'now')
      await step(s, 'sorting', 'halted')
      await refused(s)
      expect([box().value, isMeant('The first')]).toEqual(['Blue', true])
      // And once it is made, the box is ours again.
      await press(AGAIN)
      await s.state({ ...asked(lastly), undrawn: second }, at)
      expect([box().value, isMeant('The third')]).toEqual(['Bigger', true])
    },
  )
})

describe('a change that failed, and is asked again from another window', () => {
  const FAILS: [string, (s: Stage) => Promise<void>][] = [
    [
      'it could not be made',
      async (s) => {
        await step(s, 'sorting', 'now')
        await step(s, 'sorting', 'halted')
        await refused(s)
      },
    ],
    [
      'our server stopped',
      async (s) => {
        await restarts(s, asked())
        await wait(2_500)
      },
    ],
  ]
  it.each(FAILS)(
    '%s: that is over as it is begun again, said anew when it fails again, and over as it is made',
    async (_, fails) => {
      const s = stage()
      await opened(s, asked(), at)
      await fails(s)
      expect(alerts()).toEqual([expect.stringContaining(COULDNT)])
      await s.state(asked(), at)
      expect(alerts()).toHaveLength(1)
      await step(s, 'sorting', 'now')
      expect(alerts()).toEqual([])
      await fails(s)
      expect(alerts()).toEqual([expect.stringContaining(COULDNT)])
      await step(s, 'sorting', 'now')
      await s.state(asked({ done }), at)
      await step(s, 'sorting', 'done')
      expect(alerts()).toEqual([])
    },
  )

  it('its end alone is enough', async () => {
    const s = stage()
    await opened(s, asked(), at)
    await FAILS[0]![1](s)
    await s.state(asked({ done }), at)
    expect(alerts()).toEqual([])
  })

  it('a press here that never arrived stays said, though our page is connected anew', async () => {
    const s = stage({ changeMockup: () => new OurRefusal('INTERNAL', 500) })
    await opened(s, asked({ done }), at)
    await step(s, 'sorting', 'done')
    await type('Bigger')
    await press(CHANGE)
    await restarts(s, asked({ done }))
    await wait(5_000)
    expect([alerts().length, box().value]).toEqual([1, 'Bigger'])
  })
})

describe('refused, for another window’s is under way', () => {
  it.each(['CONVERSATION_BUSY', 'PLAN_CHANGED'])(
    'one that was sent again by itself: nobody pressed here, and nothing is said of %s',
    async (code) => {
      const s = stage({ changeMockup: () => new OurRefusal(code, 409) })
      await opened(s, asked(), at)
      await step(s, 'sorting', 'waiting')
      await restarts(s, asked())
      await wait(2_500)
      expect([s.called('changeMockup').length, alerts()]).toEqual([1, []])
      await step(s, 'sorting', 'now')
      await wait(10_000)
      await s.state(asked({ done }), at)
      await step(s, 'sorting', 'done')
      expect([alerts(), button(CHANGE) !== null]).toEqual([[], true])
    },
  )

  const pressed = async () => {
    const { answer, comes } = later()
    const s = stage({ changeMockup: answer })
    await opened(s, ALL, at)
    await type('Bigger')
    await step(s, 'sorting', 'now')
    await s.state(asked(), at)
    // Its step is heard as over, and then, before its end is, they press.
    await step(s, 'sorting', 'done')
    await press(CHANGE)
    return { s, comes: () => comes(busy()) }
  }

  it('its end was heard before our server’s answer: nothing is left to wait for', async () => {
    const { s, comes } = await pressed()
    await s.state(asked({ done }), at)
    await comes()
    expect([alerts(), box().value]).toEqual([[], 'Bigger'])
    expect(button(CHANGE)).toHaveProperty('disabled', false)
  })

  it('its end, and then the next one’s beginning: that one is said', async () => {
    const { s, comes } = await pressed()
    await s.state(asked({ done }), at)
    await step(s, 'sorting', 'now')
    await comes()
    expect(alerts()).toEqual([ELSEWHERE])
  })

  it('its failure was heard before: that stays said', async () => {
    const { s, comes } = await pressed()
    await step(s, 'writing', 'now')
    await step(s, 'writing', 'halted')
    await refused(s)
    await comes()
    expect(alerts()).toEqual([expect.stringContaining(COULDNT)])
  })
})
