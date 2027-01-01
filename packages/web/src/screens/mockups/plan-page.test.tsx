// @vitest-environment jsdom
import { ManifestApiError, type Schemas } from '@manifest/contract'
import type {
  Conversation,
  Intake,
  MockupsView,
  PlanView,
  Progress,
} from '@manifest-app/server/progress'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../app.js'
import { OurRefusal, type Ours, type StreamSource } from '../../ours/api.js'
import type { Platform } from '../../platform/api.js'
import { words as all } from '../../words.js'
import { machineryIn } from '../machinery.js'

/**
 * THE PLAN'S PAGE WHILE THE MOCK-UPS ARE DRAWN, and the way on to them, through the whole App: our API and the stream stood
 * in for. The words are the design's and the plan's, approved by Rich, 2026-12-31, and written out here.
 */
const ME: Schemas['Me'] = {
  id: '11111111-1111-4111-8111-111111111111',
  puid: 'ins000001',
  displayName: 'Instructor One',
  email: 'instructor@example.test',
  role: 'member',
  mayBuild: true,
}
const SOMEBODY = '99999999-9999-4999-8999-999999999999'
const PROJECT = {
  id: '22222222-2222-4222-8222-222222222222',
  ...{ name: 'Gear', slug: 'gear', blueprint: 'node-ts-mongo@1' },
}
const CONVERSATION: Conversation = {
  ...{ id: 'c-1', personId: ME.id, projectId: PROJECT.id, title: 'First build' },
  ...{ state: 'plan-ready', description: 'Somewhere to book film gear.' },
  createdAt: '2026-12-31T20:00:00.000Z',
  updatedAt: '2026-12-31T20:00:00.000Z',
}
const INTAKE: Intake = {
  ...{ round: 1, understood: null, answers: {}, skipped: [], asked: [], stories: null },
  ...{ names: null, namesAsked: 0, blueprint: null, project: PROJECT },
  ...{ looks: null, asksLooks: false },
}
const PLAN: PlanView = {
  ...{ studentsSee: 'The gear.', youSee: 'Who has it.', itKeeps: 'Loans.' },
  ...{ whoGetsIn: 'Anyone with a CWL.', ai: 'None.', assumed: [], changed: [] },
  onlyYouKnow: [{ id: 'late', ask: 'May a loan be late?' }],
}
const DRAWING: MockupsView = {
  ...{ status: 'drawing', pages: [], designs: [], expected: 3, drawing: [] },
  ...{ coming: ['one', 'two', 'three'], redrawsLeft: 2, pick: null, failure: null },
}
const design = (id: string): MockupsView['designs'][number] => ({
  ...{ id, name: `The ${id}`, say: `What the ${id} is like.`, pages: [] },
  ...{ from: null, words: null, planVersion: 1, at: '', old: false },
})
const ready = (...ids: string[]): MockupsView => ({
  ...DRAWING,
  status: ids.length === 3 ? 'done' : 'drawing',
  designs: ids.map(design),
  coming: DRAWING.coming.filter((id) => !ids.includes(id)),
})

/** Rich's words. */
const TITLE = 'Say yes and choose how it looks'
const WE_DRAW = "We're drawing three mock-ups while you read."
const NEXT = 'Next you pick one, and then we build it.'
const YES = 'Yes, show me the mock-ups'
const WITHOUT = 'Build it without them'
const NOT_QUITE = 'Not quite — let me correct it'
const COULDNT = "We couldn't draw the mock-ups just now. Nothing is lost."
const IN_LINE =
  "We're building a few other apps just now. Yours is in line, and will start by itself."
const NO_ROOM =
  "We can't start work on your app just now. We'll keep trying, so there's nothing you need to do."
const STILL =
  "We're still drawing. You can leave: it keeps going, and the mock-ups will be here when you come back."
const FAR = [
  'Drawing three mock-ups',
  'The first mock-up is ready',
  'Two mock-ups are ready',
  'All three mock-ups are ready',
]

class FakeSource implements StreamSource {
  readyState = 1
  onmessage: ((event: MessageEvent<string>) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  close() {
    this.readyState = 2
  }
}
const never = () => new Promise<never>(() => undefined)
/** Whatever this page never asks for waits for ever. */
const quiet = <T extends object>(its: Partial<T>): T =>
  new Proxy(its, { get: (of, key) => Reflect.get(of, key) ?? never }) as T

type Answer = (n: number) => unknown
function stage({ mint, ...answers }: Record<string, Answer | undefined> = {}) {
  let source = new FakeSource()
  let streams = 0
  const calls: [string, ...unknown[]][] = []
  const counts: Record<string, number> = {}
  const record = (name: string) =>
    (async (...args: unknown[]) => {
      calls.push([name, ...args])
      counts[name] = (counts[name] ?? 0) + 1
      const trouble = answers[name]?.(counts[name])
      if (trouble !== undefined) throw trouble
    }) as never
  const platform = quiet<Platform>({
    getMe: async () => ME,
    listProjects: async () => [],
    async mintToken(projectId) {
      calls.push(['mintToken', projectId])
      counts['mint'] = (counts['mint'] ?? 0) + 1
      const trouble = mint?.(counts['mint'])
      if (trouble !== undefined) throw trouble
      const n = counts['mint']
      return { token: { id: `t-${n}` }, secret: `mft_${n}` } as Schemas['MintedToken']
    },
  })
  const names = ['plan', 'correct', 'agree', 'handProject', 'stop'] as const
  const mockups = ['showMockups', 'skipMockups', 'resumeMockups'] as const
  const ours = quiet<Ours>({
    ...Object.fromEntries([...names, ...mockups].map((name) => [name, record(name)])),
    events: () => {
      streams += 1
      return (source = new FakeSource())
    },
  })
  const say = (frame: Progress) =>
    act(async () => {
      const data = JSON.stringify(frame)
      source.onmessage?.(new MessageEvent('message', { data }))
    })
  return {
    say,
    state: (
      mockups: MockupsView | null,
      over: Partial<Conversation> = {},
      plan: Partial<PlanView> = {},
      version = 1,
    ) =>
      say({
        ...{ kind: 'state', round: null, thread: [], piece: null, line: null, mockups },
        conversation: { ...CONVERSATION, byName: 'Sam', ...over },
        intake: INTAKE,
        plan: { version, plan: { ...PLAN, ...plan }, smaller: false },
      }),
    calls,
    called: (name: string) => calls.filter((c) => c[0] === name).map((c) => c.slice(1)),
    /** The stream is lost: 1, and the browser opens it again by itself; 2, and it has given up. */
    drops: (readyState: number) =>
      act(async () => {
        source.readyState = readyState
        source.onerror?.(new Event('error'))
      }),
    streams: () => streams,
    open: async () => {
      render(
        <App
          {...{ platform, ours, timeZone: 'America/Vancouver' }}
          now={() => new Date('2026-12-31T20:00:00Z')}
        />,
      )
      await act(async () => undefined)
    },
  }
}
type Stage = ReturnType<typeof stage>

const reports: { code: string; operation: string }[] = []
beforeEach(() => {
  reports.length = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      reports.push(JSON.parse(String(init?.body)))
      return new Response(null, { status: 204 })
    }),
  )
  window.history.pushState({}, '', '/new/c-1')
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const button = (name: string) => screen.queryByRole('button', { name })
const buttons = () =>
  [...document.querySelectorAll('main button')].map((one) => one.textContent)
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
  })
const text = () => document.querySelector('main')!.textContent ?? ''
const has = (words: string) => text().includes(words)
const missing = new OurRefusal('TOKEN_MISSING', 409)

async function opened(s: Stage, ...state: Parameters<Stage['state']>) {
  await s.open()
  await s.state(...state)
}

describe('the box beside the plan', () => {
  it('says how far we are, as each comes', async () => {
    const s = stage()
    await opened(s, DRAWING)
    const said = [
      DRAWING,
      ready('two'),
      ready('one', 'two'),
      ready('one', 'two', 'three'),
    ]
    for (const [n, mockups] of said.entries()) {
      await s.state(mockups)
      for (const [m, words] of FAR.entries()) expect(has(words), words).toBe(n === m)
      expect(screen.getByText(FAR[n]!).closest('[role=status]')).toBeTruthy()
      expect(screen.getByRole('heading', { name: TITLE })).toBeTruthy()
      // Once they are all there, we draw no more.
      expect([has(WE_DRAW), has(NEXT)]).toEqual([n < 3, true])
      expect([button(YES), button(NOT_QUITE), button('Yes, build that')]).toEqual([
        ...[expect.anything(), expect.anything(), null],
      ])
      expect(machineryIn(text())).toEqual([])
    }
  })

  it('one that will not come is not spoken of', async () => {
    const s = stage()
    await opened(s, { ...ready('one', 'two'), status: 'done', coming: [], expected: 2 })
    expect([has(FAR[2]!), has(COULDNT), has(WE_DRAW)]).toEqual([true, false, false])
  })

  it.each([
    ['in line', 'line', IN_LINE],
    ['with nothing to be had', 'away', NO_ROOM],
    ['before it has begun', 'waiting-for-plan', FAR[0]!],
    ['as it goes on by itself', 'interrupted', FAR[0]!],
  ] as const)('%s', async (_, status, words) => {
    const s = stage()
    await opened(s, { ...DRAWING, status })
    expect(has(words)).toBe(true)
    expect(button(YES)).toBeTruthy()
    await s.state({ ...ready('one'), status })
    expect(has(FAR[1]!)).toBe(true)
  })

  it('how far each page is, is not said yet: its words are to come', async () => {
    const s = stage()
    await opened(s, DRAWING)
    const before = text()
    await s.state({ ...DRAWING, drawing: [{ id: 'one', ready: 2, of: 7 }] })
    expect(text()).toBe(before)
  })

  it('what they type stays as the mock-ups come', async () => {
    const s = stage()
    await opened(s, DRAWING)
    const field = () => screen.getByLabelText<HTMLInputElement>('May a loan be late?')
    fireEvent.change(field(), { target: { value: 'Never' } })
    await s.state(ready('one'))
    expect(field().value).toBe('Never')
  })

  it('whoever has none sees and sends what they did', async () => {
    const s = stage()
    await opened(s, null)
    expect(screen.getByRole('heading', { name: 'Say yes and this happens' })).toBeTruthy()
    expect(has('We build it on your draft address, and you watch.')).toBe(true)
    expect(text()).not.toMatch(/mock-up/i)
    await press('Yes, build that')
    expect(s.calls).toEqual([['agree', 'c-1', { version: 1, answers: {} }]])
  })

  it('somebody else’s: read, and nothing to press; nothing is asked for them either', async () => {
    const s = stage()
    const theirs = { personId: SOMEBODY }
    await opened(s, DRAWING, theirs)
    await s.state({ ...DRAWING, status: 'interrupted' }, theirs)
    expect(has('The gear.')).toBe(true)
    await s.state(
      { ...ready('one'), status: 'interrupted' },
      { ...theirs, state: 'choosing' },
    )
    expect(has('The one')).toBe(true)
    expect(buttons()).toEqual([])
    expect(s.calls).toEqual([])
  })
})

describe('Yes, show me the mock-ups', () => {
  it('sends their answers, agrees to nothing, and leads to them', async () => {
    const s = stage()
    await opened(s, DRAWING)
    fireEvent.change(screen.getByLabelText('May a loan be late?'), {
      target: { value: ' Never ' },
    })
    await press(YES)
    expect(s.calls).toEqual([
      ['showMockups', 'c-1', { version: 1, answers: { late: 'Never' } }],
    ])
    // Nothing is saved, so nothing says so; and it cannot be pressed twice.
    expect(has('Saving the plan with your app')).toBe(false)
    expect((button(YES) as HTMLButtonElement).disabled).toBe(true)
    await s.state(ready('one'), { state: 'choosing' })
    expect([has('The one'), has('What the one is like.'), has(STILL)]).toEqual([
      ...[true, true, true],
    ])
  })

  it('a plan corrected in another window: said, and the plan as it is now may be agreed', async () => {
    const s = stage({
      showMockups: (n) => (n === 1 ? new OurRefusal('PLAN_CHANGED', 409) : undefined),
    })
    await opened(s, DRAWING)
    await press(YES)
    expect(screen.getByRole('alert').textContent).toContain('another window')
    expect(reports).toEqual([])
    await s.state(DRAWING, {}, {}, 2)
    await press(YES)
    expect(s.called('showMockups')[1]).toEqual(['c-1', { version: 2, answers: {} }])
  })

  it('another window went first: nothing is said, and the stream leads there', async () => {
    const s = stage({ showMockups: () => new OurRefusal('CONVERSATION_STATE', 409) })
    await opened(s, DRAWING)
    await press(YES)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(reports).toEqual([])
  })
})

describe('when none could be drawn', () => {
  const failed: MockupsView = {
    ...{ ...DRAWING, status: 'failed', coming: [], expected: 0 },
    failure: { reference: 'ABCD-1234', allowance: null },
  }

  it.each(['plan-ready', 'choosing'] as const)(
    'at %s: it says so, with its reference, and both ways on',
    async (state) => {
      const s = stage()
      await opened(s, failed, { state })
      expect([has(COULDNT), has('ABCD-1234'), has(WE_DRAW), has(FAR[0]!)]).toEqual([
        ...[true, true, false, false],
      ])
      expect(button(YES)).toBeNull()
      await press('Try again')
      expect(s.calls).toEqual([['resumeMockups', 'c-1']])
      await press(WITHOUT)
      expect(s.called('skipMockups')).toEqual([['c-1', { version: 1, answers: {} }]])
    },
  )

  it('the month is spent: whose allowance, and when it comes back, as the plan says it', async () => {
    const s = stage()
    const allowance = { monthlyUsd: 50, resetsAt: '2027-01-01T00:00:00Z' }
    await opened(s, { ...failed, failure: { reference: 'ABCD-1234', allowance } })
    expect(text()).toMatch(/You've used your \$50\.00 AI allowance for this month\./)
    expect(has(COULDNT)).toBe(false)
  })

  it.each(['plan-ready', 'choosing'] as const)(
    'at %s: whose month it is, is not a colleague’s to read, and nor is a reference they cannot quote',
    async (state) => {
      const s = stage()
      const allowance = { monthlyUsd: 50, resetsAt: '2027-01-01T00:00:00Z' }
      const spent = { ...failed, failure: { reference: 'ABCD-1234', allowance } }
      await opened(s, spent, { state, personId: SOMEBODY })
      expect(text()).not.toMatch(/allowance|\$|ABCD-1234/)
      // The plan's page has no box for them at all.
      expect(has(COULDNT)).toBe(state === 'choosing')
      expect([buttons(), s.calls]).toEqual([[], []])
    },
  )

  it.each([
    ['plan-ready', 'agree'],
    ['choosing', 'skipMockups'],
  ] as const)(
    'at %s, and the build without them is not saved either: one Try again at a time, the save’s first',
    async (state, sends) => {
      const s = stage()
      await opened(s, failed, { state })
      await press(WITHOUT)
      await s.say({ kind: 'step', step: 'agreeing', state: 'now' })
      await s.say({ kind: 'step', step: 'agreeing', state: 'halted' })
      await s.say({ kind: 'refusal', code: 'SOURCE_CONFLICT', reference: 'AAAA-0001' })
      const agains = () => buttons().filter((one) => one === 'Try again')
      expect([agains().length, has(COULDNT)]).toEqual([1, true])
      expect(button(WITHOUT)).toBeTruthy()
      const before = s.called(sends).length
      await press('Try again')
      expect([s.called(sends).length, s.called('resumeMockups')]).toEqual([
        before + 1,
        [],
      ])
      // That is under way: what is left to try again is the drawing.
      await s.say({ kind: 'step', step: 'agreeing', state: 'now' })
      await s.say({ kind: 'step', step: 'agreeing', state: 'done' })
      expect(agains()).toHaveLength(1)
      await press('Try again')
      expect(s.called('resumeMockups')).toHaveLength(1)
    },
  )

  it('they built without them, and that was not saved: the plan offers the build it did', async () => {
    const s = stage()
    await opened(s, { ...DRAWING, status: 'stopped', coming: [], expected: 0 })
    expect(text()).not.toMatch(/mock-up/i)
    await press('Yes, build that')
    expect(s.called('agree')).toHaveLength(1)
  })
})

describe('a drawing that waits for their page', () => {
  const waits = { ...DRAWING, status: 'interrupted' } as const

  it.each(['planning', 'plan-ready', 'choosing'] as const)(
    'at %s it is asked to go on, with a new token when our server has none, and nobody presses',
    async (state) => {
      const s = stage({ resumeMockups: (n) => (n === 1 ? missing : undefined) })
      await opened(s, waits, { state })
      expect(s.calls).toEqual([
        ['resumeMockups', 'c-1'],
        ['mintToken', PROJECT.id],
        ['handProject', 'c-1', { projectId: PROJECT.id, token: 'mft_1', tokenId: 't-1' }],
        ['resumeMockups', 'c-1'],
      ])
      expect(screen.queryByRole('alert')).toBeNull()
      // It goes on: nothing more is asked, however many frames come.
      await s.state(DRAWING, { state })
      await s.state(ready('one'), { state })
      expect(s.calls).toHaveLength(4)
    },
  )

  it('with the token there, none is made', async () => {
    const s = stage()
    await opened(s, waits)
    expect(s.calls).toEqual([['resumeMockups', 'c-1']])
  })

  it('a token is made once: refused again, it is said, and Try again is theirs', async () => {
    const s = stage({ resumeMockups: (n) => (n < 3 ? missing : undefined) })
    await opened(s, waits)
    expect(s.called('mintToken')).toHaveLength(1)
    expect(has(COULDNT)).toBe(true)
    expect(reports).toMatchObject([{ code: 'TOKEN_MISSING', operation: 'resumeMockups' }])
    for (let n = 0; n < 5; n += 1) await s.state({ ...waits })
    expect(s.called('resumeMockups')).toHaveLength(2)
    await press('Try again')
    expect(s.called('resumeMockups')).toHaveLength(3)
    expect(has(COULDNT)).toBe(false)
  })

  it('a token that cannot be made: the same, and never again by itself', async () => {
    vi.useFakeTimers()
    const s = stage({
      resumeMockups: () => missing,
      mint: () =>
        new ManifestApiError(
          ...([
            503,
            { error: { code: 'DRAINING', message: 'm' } },
            'mintToken',
          ] as never as ConstructorParameters<typeof ManifestApiError>),
        ),
    })
    await opened(s, waits)
    expect([has(COULDNT), reports.length]).toEqual([true, 1])
    await s.state({ ...waits })
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    expect(s.called('mintToken')).toHaveLength(1)
    // Another window did it: what we said here is over.
    await s.state(DRAWING)
    expect([has(COULDNT), has(FAR[0]!)]).toEqual([false, true])
  })

  it.each(['plan-ready', 'choosing'] as const)(
    'at %s, with one ready and no going on: nothing says that we draw, and Try again is beside it',
    async (state) => {
      const s = stage({
        resumeMockups: (n) => (n < 3 ? missing : undefined),
        mint: (n) => (n === 1 ? new TypeError('Failed to fetch') : undefined),
      })
      const one = { ...ready('one'), status: 'interrupted' } as const
      await opened(s, one, { state })
      const drawn = state === 'choosing' ? STILL : WE_DRAW
      expect([has(FAR[1]!), has(drawn), has(COULDNT)]).toEqual([true, false, false])
      const on = state === 'choosing' ? [WITHOUT] : [YES, NOT_QUITE]
      expect(buttons().toSorted()).toEqual(['Try again', ...on].toSorted())
      await press('Try again')
      expect(s.called('mintToken')).toHaveLength(2)
      await s.state({ ...one, status: 'drawing' }, { state })
      expect([has(drawn), button('Try again')]).toEqual([true, null])
    },
  )

  it.each([1, 2])(
    'our server starts again under an open page (the stream’s state %i): it goes on without a press, once',
    async (readyState) => {
      vi.useFakeTimers()
      const s = stage({ resumeMockups: (n) => (n === 1 ? missing : undefined) })
      await opened(s, DRAWING)
      await s.drops(readyState)
      // 2 is closed: the page opens another by itself, a moment later.
      await act(() => vi.advanceTimersByTimeAsync(1_500))
      expect([s.streams(), s.calls]).toEqual([readyState, []])
      await s.state({ ...waits })
      await s.state({ ...waits })
      expect(s.calls.map(([name]) => name)).toEqual([
        ...['resumeMockups', 'mintToken', 'handProject', 'resumeMockups'],
      ])
      await s.state(DRAWING)
      await act(() => vi.advanceTimersByTimeAsync(10_000))
      expect(s.calls).toHaveLength(4)
      expect([has(FAR[0]!), screen.queryByRole('alert')]).toEqual([true, null])
    },
  )

  it('Try again pressed twice asks once', async () => {
    const s = stage()
    await opened(s, { ...DRAWING, status: 'failed', coming: [], expected: 0 })
    const again = screen.getByRole('button', { name: 'Try again' })
    await act(async () => {
      fireEvent.click(again)
      fireEvent.click(again)
    })
    expect(s.calls).toEqual([['resumeMockups', 'c-1']])
  })

  it('interrupted again and again with nothing drawn: three times, a little apart, and then it is theirs; one drawn counts anew', async () => {
    vi.useFakeTimers()
    const s = stage()
    await opened(s, waits)
    const asked = () => s.called('resumeMockups').length
    const again = async (mockups: MockupsView) => {
      await s.state({ ...mockups, status: 'drawing' })
      await s.state({ ...mockups, status: 'interrupted' })
      const before = asked()
      await act(() => vi.advanceTimersByTimeAsync(1_000))
      expect(asked()).toBe(before)
      await act(() => vi.advanceTimersByTimeAsync(5_000))
    }
    expect(asked()).toBe(1)
    await again(DRAWING)
    expect(asked()).toBe(2)
    await again(DRAWING)
    expect(asked()).toBe(3)
    await again(DRAWING)
    expect([asked(), has(COULDNT)]).toEqual([3, true])
    await press('Try again')
    expect(asked()).toBe(4)
    // One has come since: it is asked at once, as for the first time.
    await s.state({ ...ready('one'), status: 'interrupted' })
    expect(asked()).toBe(5)
  })

  it('work that has gone on meanwhile is no problem', async () => {
    const s = stage({ resumeMockups: () => new OurRefusal('CONVERSATION_STATE', 409) })
    await opened(s, waits)
    expect([has(COULDNT), reports.length]).toEqual([false, 0])
  })

  it('a build is never asked to', async () => {
    const s = stage()
    await opened(s, { ...ready('one'), status: 'interrupted' }, { state: 'agreed' })
    expect(s.called('resumeMockups')).toEqual([])
  })
})

describe('at the mock-ups, until they have a screen of their own', () => {
  const at = { state: 'choosing' } as const

  it('how far, those that are ready by name, and the build without them', async () => {
    const s = stage()
    await opened(s, DRAWING, at)
    expect(screen.getByRole('heading', { name: PROJECT.name })).toBeTruthy()
    expect([has(FAR[0]!), has(STILL)]).toEqual([true, true])
    // A redraw is one more to see, and none of the three.
    const redraw = { ...design('redraw-1'), from: 'one', words: 'w' }
    const one = ready('one')
    await s.state({ ...one, designs: [...one.designs, redraw] }, at)
    expect([has(FAR[1]!), has('The redraw-1')]).toEqual([true, true])
    await s.state(ready('one', 'two', 'three'), at)
    expect([has(FAR[3]!), has(STILL), has('The three')]).toEqual([true, false, true])
    // INTERIM: it stays after the first has come until [Choose this one] exists. Task 10 takes it away, and this line.
    expect(buttons()).toEqual([WITHOUT])
    expect(machineryIn(text())).toEqual([])
  })

  it('without them: a new token once when there is none; saved as the plan’s yes is', async () => {
    const s = stage({ skipMockups: (n) => (n === 1 ? missing : undefined) })
    await opened(s, DRAWING, at)
    await press(WITHOUT)
    expect(s.calls.map(([name]) => name)).toEqual([
      ...['skipMockups', 'mintToken', 'handProject', 'skipMockups'],
    ])
    await s.say({ kind: 'step', step: 'agreeing', state: 'now' })
    expect(has('Saving the plan with your app')).toBe(true)
    expect(buttons()).toEqual([])
    await s.say({ kind: 'step', step: 'agreeing', state: 'halted' })
    await s.say({ kind: 'refusal', code: 'SOURCE_CONFLICT', reference: 'AAAA-0001' })
    const said = screen.getByRole('alert').textContent
    expect(said).toContain("We couldn't save the plan with your app just now.")
    expect(said).toContain('AAAA-0001')
    await press('Try again')
    expect(s.called('skipMockups')).toHaveLength(3)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('without them, after a week: a token refused on the stream is renewed once, without a word; twice, it is said', async () => {
    const s = stage({ skipMockups: (n) => (n === 3 ? missing : undefined) })
    await opened(s, DRAWING, at)
    await press(WITHOUT)
    const refused = async (reference: string) => {
      await s.say({ kind: 'step', step: 'agreeing', state: 'now' })
      await s.say({ kind: 'step', step: 'agreeing', state: 'halted' })
      await s.say({ kind: 'refusal', code: 'TOKEN_REFUSED', reference })
    }
    await refused('AAAA-0001')
    const once = ['skipMockups', 'mintToken', 'handProject', 'skipMockups']
    expect(s.calls.map(([name]) => name)).toEqual(once)
    expect(screen.queryByRole('alert')).toBeNull()
    await refused('AAAA-0002')
    expect(s.calls).toHaveLength(4)
    expect(screen.getByRole('alert').textContent).toContain('AAAA-0002')
    // A press of theirs is another try, and may have a token of its own.
    await press('Try again')
    expect(s.calls.map(([name]) => name)).toEqual([...once, ...once])
  })

  it('a token refused for what was not pressed here builds nothing', async () => {
    const s = stage()
    await opened(s, DRAWING, at)
    await s.say({ kind: 'refusal', code: 'TOKEN_REFUSED', reference: 'AAAA-0001' })
    expect(s.calls).toEqual([])
  })

  it('a plan corrected in another window is said as it is on the plan’s page', async () => {
    const s = stage({ skipMockups: () => new OurRefusal('PLAN_CHANGED', 409) })
    await opened(s, DRAWING, at)
    await press(WITHOUT)
    expect(screen.getByRole('alert').textContent).toContain('another window')
    expect(reports).toEqual([])
  })

  it('what was refused before, on the plan’s page, is not said here', async () => {
    const s = stage()
    await opened(s, DRAWING)
    await s.say({ kind: 'refusal', code: 'SOURCE_CONFLICT', reference: 'AAAA-0001' })
    expect(screen.queryByRole('alert')).toBeTruthy()
    await s.state(DRAWING, at)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('with none to see there is still the way on', async () => {
    const s = stage()
    await opened(s, null, at)
    expect(buttons()).toEqual([WITHOUT])
  })

  it('signed out meanwhile: the signed-out notice', async () => {
    const s = stage({ skipMockups: () => new OurRefusal('UNAUTHENTICATED', 401) })
    await opened(s, DRAWING, at)
    await press(WITHOUT)
    expect(await screen.findByText(all.expired.body)).toBeTruthy()
  })
})
