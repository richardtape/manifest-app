// @vitest-environment jsdom
import type { MockupsView, PieceView } from '@manifest-app/server/progress'
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OurRefusal } from '../../ours/api.js'
import { machineryIn } from '../machinery.js'
import {
  button,
  buttons,
  CONVERSATION,
  design,
  DRAWING,
  has,
  INTAKE,
  ME,
  opened,
  PLAN,
  press,
  pressOf,
  ready,
  SOMEBODY,
  stage,
  text,
  type Stage,
} from './stage.testing.js'

/** CHOOSING ONE, and the one they chose beside the build: through the whole App, by the words that Rich approved. */
const CHOOSE = 'Choose this one'
const WITHOUT = 'Build it without them'
const SAVING = 'Saving the plan with your app'
const CHOSEN = 'The mock-up you chose'
const COULDNT = "We couldn't save the plan with your app just now. Nothing is lost."
const CHANGED = 'The plan changed in another window. Read it again, then say yes.'
const at = { state: 'choosing' } as const
const ALL = ready('one', 'two', 'three')
const missing = new OurRefusal('TOKEN_MISSING', 409)
const sent = (s: Stage) => s.called('chooseMockup')
const two = ['c-1', { version: 1, design: 'two', answers: {} }]
const agreeing = (s: Stage, state: 'now' | 'done' | 'halted') =>
  s.say({ kind: 'step', step: 'agreeing', state })
const refused = async (s: Stage, code: string, reference = 'AAAA-0001') => {
  await agreeing(s, 'now')
  await agreeing(s, 'halted')
  await s.say({ kind: 'refusal', code, reference })
}
const alert = () => screen.queryByRole('alert')

let reports: unknown[] = []
beforeEach(() => {
  reports = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: { body?: string }) => {
      reports.push(init?.body)
      return new Response(null, { status: 204 })
    }),
  )
  window.history.pushState({}, '', '/new/c-1')
})
afterEach(() => {
  window.history.replaceState({}, '', '/')
  cleanup()
  vi.unstubAllGlobals()
})

describe('choosing one', () => {
  it('side by side: the one it stands under, with the plan on screen; and we say that it is saved', async () => {
    const s = stage()
    await opened(s, ALL, at, {}, 3)
    await pressOf(CHOOSE, 1)
    expect(s.calls).toEqual([
      ['chooseMockup', 'c-1', { version: 3, design: 'two', answers: {} }],
    ])
    expect(has(SAVING)).toBe(true)
    // What was pressed is off, so the keyboard is where it is said.
    expect(document.activeElement?.textContent).toBe(SAVING)
    expect(
      screen
        .queryAllByRole<HTMLButtonElement>('button', { name: CHOOSE })
        .every((one) => one.disabled),
    ).toBe(true)
    await agreeing(s, 'now')
    expect([has(SAVING), screen.queryAllByRole('button', { name: CHOOSE })]).toEqual([
      true,
      [],
    ])
  })

  it('looked at closely: the one on the screen', async () => {
    const s = stage()
    await opened(s, ready('one', 'two'), at)
    await press('The two: The front page')
    await press(CHOOSE)
    expect(sent(s)).toEqual([two])
  })

  it('a second press before the first is answered sends nothing', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await pressOf(CHOOSE, 1)
    await pressOf(CHOOSE, 0)
    expect(sent(s)).toEqual([two])
  })

  it('a token that our server has not, or that the platform refuses: another, once, without a word', async () => {
    const s = stage({ chooseMockup: (n) => (n === 1 ? missing : undefined) })
    await opened(s, ALL, at)
    await pressOf(CHOOSE, 1)
    const once = ['chooseMockup', 'mintToken', 'handProject', 'chooseMockup']
    expect(s.calls.map(([name]) => name)).toEqual(once)
    expect(sent(s)).toEqual([two, two])
    await refused(s, 'TOKEN_REFUSED')
    expect([s.calls.length, alert()?.textContent?.includes('AAAA-0001')]).toEqual([
      4,
      true,
    ])
  })

  it('refused on the stream first: the same one again, with another token', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await pressOf(CHOOSE, 1)
    await refused(s, 'TOKEN_REFUSED')
    expect([sent(s), alert()]).toEqual([[two, two], null])
  })

  it('not saved: said with its reference, and Try again is the same one; or they choose another', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await pressOf(CHOOSE, 1)
    await refused(s, 'SOURCE_CONFLICT')
    expect(alert()!.textContent).toContain(COULDNT)
    expect([button(WITHOUT), s.called('skipMockups')]).toEqual([null, []])
    await press('Try again')
    expect([sent(s), alert()]).toEqual([[two, two], null])
    await refused(s, 'SOURCE_CONFLICT', 'AAAA-0002')
    await pressOf(CHOOSE, 0)
    expect(sent(s)[2]).toMatchObject(['c-1', { design: 'one' }])
  })

  it('a plan corrected in another window: said, nothing is reported, and nothing is pressed for them', async () => {
    const s = stage({ chooseMockup: () => new OurRefusal('PLAN_CHANGED', 409) })
    await opened(s, ALL, at)
    await pressOf(CHOOSE, 0)
    expect([alert()?.textContent, reports, button('Try again')]).toEqual([
      CHANGED,
      [],
      null,
    ])
  })

  it.each(['CONVERSATION_BUSY', 'CONVERSATION_STATE'])(
    'another window was first (%s): nothing is said, and the stream leads on',
    async (code) => {
      const s = stage({ chooseMockup: () => new OurRefusal(code, 409) })
      await opened(s, ALL, at)
      await pressOf(CHOOSE, 0)
      expect([alert(), reports, has(SAVING)]).toEqual([null, [], false])
    },
  )

  it('our server began again in the middle: they are at the mock-ups, and may press again; nothing is sent by itself', async () => {
    const s = stage()
    await opened(s, ready('one'), at)
    await press(CHOOSE)
    await agreeing(s, 'now')
    await s.drops(1)
    await s.state({ ...ready('one'), status: 'stopped', coming: [] }, at)
    expect([has(SAVING), button(CHOOSE), sent(s).length]).toMatchObject([
      false,
      { disabled: false },
      1,
    ])
  })
})

describe('of two things they pressed, each answer goes to its own: a build is begun by its own press alone', () => {
  const change = { from: 'one', words: 'Blue', cannot: [], done: null }
  const type = (words: string) =>
    act(
      async () =>
        void fireEvent.change(screen.getByRole('textbox'), { target: { value: words } }),
    )

  it('what another window chose was not saved: said, and nothing here sends it again, nor builds without them', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await refused(s, 'SOURCE_CONFLICT')
    expect(alert()!.textContent).toContain(COULDNT)
    expect([button('Try again'), s.calls]).toEqual([null, []])
  })

  it('cut off as it was saved; then a change whose token is refused: that is sent again, and nothing is chosen', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await pressOf(CHOOSE, 1)
    await agreeing(s, 'now')
    await s.drops(1)
    await s.state(ALL, at)
    await type('Blue')
    await press('Change it')
    await s.say({ kind: 'step', step: 'sorting', state: 'now' })
    await s.say({ kind: 'step', step: 'sorting', state: 'halted' })
    await s.say({ kind: 'refusal', code: 'TOKEN_REFUSED', reference: 'AAAA-0001' })
    expect([sent(s).length, s.called('changeMockup').length]).toEqual([1, 2])
  })

  it('cut off as it was saved; then a change of another window’s is refused: nothing is chosen for it', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await pressOf(CHOOSE, 1)
    await s.drops(1)
    await s.state({ ...ALL, change }, at)
    await s.say({ kind: 'step', step: 'sorting', state: 'now' })
    await s.say({ kind: 'step', step: 'sorting', state: 'halted' })
    await s.say({ kind: 'refusal', code: 'TOKEN_REFUSED', reference: 'AAAA-0001' })
    expect(sent(s)).toHaveLength(1)
  })

  it('a change cut off as it was read; then a choice that is not saved: that is what is said, and sent again', async () => {
    const s = stage()
    await opened(s, ALL, at)
    await type('Blue')
    await press('Change it')
    await s.say({ kind: 'step', step: 'sorting', state: 'now' })
    await s.drops(1)
    await s.state({ ...ALL, change }, at)
    await pressOf(CHOOSE, 1)
    await refused(s, 'TOKEN_REFUSED')
    expect([sent(s).length, s.called('changeMockup').length]).toEqual([2, 1])
    await refused(s, 'SOURCE_CONFLICT')
    expect(alert()!.textContent).toContain(COULDNT)
  })
})

describe('building without them', () => {
  it('goes once the first has come, for that is the way on; and is there when none could be drawn', async () => {
    const s = stage()
    await opened(s, DRAWING, at)
    expect(button(WITHOUT)).toBeTruthy()
    await s.state(ready('two'), at)
    expect([button(WITHOUT), button(CHOOSE) !== null]).toEqual([null, true])
    const failure = { reference: 'AAAA-0001', allowance: null }
    await s.state({ ...DRAWING, status: 'failed', coming: [], failure }, at)
    expect(button(WITHOUT)).toBeTruthy()
  })
})

describe('the one they chose, as it is built', () => {
  const FIRST: PieceView = { kind: 'first', change: 0, asked: [], stopped: null }
  const chosen: MockupsView = { ...ALL, designs: [design('two')], chosen: 'two' }
  const building = async (
    s: Stage,
    mockups: MockupsView | null,
    { piece = FIRST, personId = ME.id }: { piece?: PieceView; personId?: string } = {},
  ) => {
    await s.open()
    await s.say({
      ...{ kind: 'state', round: null, thread: [], line: null, piece, mockups },
      conversation: { ...CONVERSATION, byName: 'Sam', state: 'building', personId },
      intake: INTAKE,
      plan: { version: 1, plan: PLAN, smaller: false },
    })
    await act(async () => undefined)
  }

  it('its front page, small and sealed as every mock-up is, under its name', async () => {
    const s = stage()
    await building(s, chosen)
    const its = screen.getByRole('region', { name: CHOSEN })
    expect(within(its).getByRole('heading', { name: CHOSEN })).toBeTruthy()
    expect(its.textContent).toContain('The two')
    const frames = [...its.querySelectorAll('iframe')]
    expect(frames).toHaveLength(1)
    expect(frames[0]!.getAttribute('sandbox')).toBe('')
    expect(frames[0]!.getAttribute('srcdoc')).toBe('<p>two/front/laptop</p>')
    // To look at, and not to press or to go into.
    expect(frames[0]!.getAttribute('tabindex')).toBe('-1')
    expect(frames[0]!.closest('[aria-hidden=true]')).toBeTruthy()
    expect(within(its).queryAllByRole('button')).toEqual([])
    expect(s.pages).toEqual(['two/front/laptop'])
    expect(machineryIn(text())).toEqual([])
  })

  it('a colleague sees it too', async () => {
    const s = stage()
    await building(s, chosen, { personId: SOMEBODY })
    expect([has(CHOSEN), s.pages]).toEqual([true, ['two/front/laptop']])
  })

  it.each([
    ['no mock-ups', null, FIRST],
    ['built without them', { ...DRAWING, status: 'stopped', coming: [] }, FIRST],
    ['a later change', chosen, { ...FIRST, kind: 'change', change: 1 }],
    ['one that is not kept', { ...chosen, designs: [] }, FIRST],
  ] as [string, MockupsView | null, PieceView][])(
    '%s: the page is as it was',
    async (_, mockups, piece) => {
      const s = stage()
      await building(s, mockups, { piece })
      expect([has(CHOSEN), s.pages, document.querySelector('iframe')]).toEqual([
        ...[false, [], null],
      ])
      expect(buttons()).not.toContain(CHOOSE)
    },
  )
})
