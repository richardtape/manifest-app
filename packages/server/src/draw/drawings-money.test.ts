import { describe, expect, it, vi } from 'vitest'
import { ModelError } from '../model/client.js'
import { PlatformRefusal } from '../platform/refusal.js'
import type { Drawing } from '../store/drawings.js'
import { DRAWING_MOST_USD, redrawsLeft } from './drawings.js'
import {
  all,
  drawingSetUp,
  TOKEN,
  type Options,
  type Script,
} from './drawings.testing.js'

/** 8 US dollars for all the drawing of one app, however many sessions it takes. */
const spentOut = () => new ModelError('MODEL_BUDGET_EXHAUSTED', 429)
const caps = ({ starts }: ReturnType<typeof drawingSetUp>) =>
  starts.map(({ capUsd }) => Math.round(capUsd * 100) / 100)
const wish = (words = 'bigger') => ({ from: 'one', words })

describe('each session begins with what those before it left', () => {
  it('the three, and two redraws', async () => {
    const s = drawingSetUp({ costs: [2.3, 1.1] })
    s.start()
    await s.over()
    s.drawings.redraw(s.conversation(), TOKEN, wish())
    await started(s, 2)
    await s.over()
    s.drawings.redraw(s.conversation(), TOKEN, wish('smaller'))
    await started(s, 3)
    await s.over()
    expect(DRAWING_MOST_USD).toBe(8)
    expect(caps(s)).toEqual([8, 5.7, 4.6])
    expect(Object.values(s.row().agentSessions)).toEqual([2.3, 1.1, 0])
  })

  it('one that was given little counts as that little, and the next need not wait', async () => {
    const s = drawingSetUp({
      costs: [null],
      gives: (asked, n) => (n === 1 ? 2 : asked),
    })
    s.start()
    await s.over()
    s.drawings.redraw(s.conversation(), TOKEN, wish())
    await started(s, 2)
    expect(caps(s)).toEqual([8, 6])
  })

  it('what was known of one is never made less by what the platform says later (FE-66)', async () => {
    const s = drawingSetUp({
      costs: [0],
      script(here) {
        here.pays(0.9)
        here.pays(0.6)
        here.draws()
      },
    })
    s.start()
    await s.over()
    expect(Object.values(s.row().agentSessions)).toEqual([1.5])
  })

  it('its last answers have time to land before it is ended, but not when somebody waits for us', async () => {
    const s = drawingSetUp({ waits: { landsMs: 60 } })
    s.start()
    await s.until('done')
    await new Promise((done) => setTimeout(done, 20))
    const ended = () => s.calls.filter((one) => one.startsWith('end '))
    expect(ended()).toEqual([])
    await s.drawings.stop(s.conversation())
    await vi.waitFor(() => expect(ended()).toHaveLength(1), { timeout: 30, interval: 1 })
  })
})

/** The gateway stops answering the platform in the middle of the drawing, once all three are there. */
function goesAway(options: Options = {}) {
  const s = drawingSetUp({
    costs: [2.3],
    script(here) {
      here.pays()
      here.draws()
      s.platformSessions.isAway = true
    },
    ...options,
  })
  return s
}
const ends = (s: ReturnType<typeof drawingSetUp>) =>
  s.calls.filter((one) => one.startsWith('end '))
const lists = (s: ReturnType<typeof drawingSetUp>) =>
  s.calls.filter((one) => one === 'list').length

describe('what a session spent is not said', () => {
  it('it is not ended until it is: the platform would store that nobody knows, for good', async () => {
    const s = goesAway()
    s.start()
    await s.until('done')
    await vi.waitFor(() => expect(lists(s)).toBeGreaterThan(4))
    expect(ends(s)).toEqual([])
    s.platformSessions.isAway = false
    await s.over()
    expect(Object.values(s.row().agentSessions)).toEqual([2.3])
    expect(s.platformSessions.all[0]).toMatchObject({ endReason: 'ended', stored: 2.3 })
  })

  it('a redraw asked for meanwhile waits, and says so; then it has what is left', async () => {
    const s = goesAway()
    s.start()
    await s.until('done')
    s.script.now = all
    s.drawings.redraw(s.conversation(), TOKEN, wish())
    await s.until('away')
    const before = lists(s)
    await vi.waitFor(() => expect(lists(s)).toBeGreaterThan(before + 3))
    expect([s.starts.length, ends(s)]).toEqual([1, []])
    s.platformSessions.isAway = false
    await s.over()
    expect(caps(s)).toEqual([8, 5.7])
    expect(s.drawn()).toContain('redraw-1')
  })

  it('a Stop waits for nobody: it is asked once, and ended', async () => {
    const s = goesAway({ waits: { soonMs: [60_000] } })
    s.start()
    await s.until('done')
    await vi.waitFor(() => expect(lists(s)).toBe(1))
    await s.drawings.stop(s.conversation())
    await vi.waitFor(() => expect(ends(s)).toHaveLength(1))
  })

  it('our server’s own end does not wait for it either, and the next start may ask', async () => {
    const s = goesAway({ waits: { soonMs: [60_000] } })
    s.start()
    await s.until('done')
    await vi.waitFor(() => expect(lists(s)).toBe(1))
    await s.drawings.close()
    expect([ends(s), Object.values(s.row().agentSessions)]).toEqual([[], [null]])
  })

  // Each: what makes it so that nobody will ever say it.
  it.each([
    [
      'the platform ended it by itself while the gateway was away',
      (s: ReturnType<typeof drawingSetUp>) => {
        s.platformSessions.isAway = true
        s.platformSessions.ends(s.starts[0]!.id, 'models_withdrawn')
        s.platformSessions.isAway = false
      },
    ],
    [
      'the gateway holds its key no more',
      (s: ReturnType<typeof drawingSetUp>) => void (s.spent[s.starts[0]!.id] = null),
    ],
    [
      'it is past the 50 that the platform lists',
      (s: ReturnType<typeof drawingSetUp>) => s.platformSessions.others(50),
    ],
  ])(
    'for good (%s): it counts as all of its cap, and the drawing ends',
    async (_, happens) => {
      const s = drawingSetUp({
        script(here) {
          here.pays()
          here.draws()
          happens(s)
        },
      })
      s.start()
      await s.until('done')
      await vi.waitFor(() => expect(Object.values(s.row().agentSessions)).toEqual([8]))
      expect(redrawsLeft(s.row())).toBe(0)
      const none = drawingSetUp({
        script(here) {
          here.pays()
          happens(none)
          // So it goes on with another session, and there is no money for one.
          throw new ModelError('MODEL_KEY_REFUSED', 401)
        },
      })
      none.start()
      await none.until('failed')
      expect(none.row().failure?.code).toBe('DRAWING_MONEY_SPENT')
      expect(none.starts).toHaveLength(1)
    },
  )
})

describe('when there is none left', () => {
  it('the session’s cap is used: all of it counts, whatever has landed, and the next has the rest', async () => {
    const s = drawingSetUp({
      gives: (asked, n) => (n === 1 ? 5 : asked),
      script(here) {
        here.pays()
        if (here.n > 1) return here.draws()
        here.draws('one')
        throw spentOut()
      },
    })
    s.start()
    await s.over()
    expect(caps(s)).toEqual([8, 3])
    expect([s.status(), s.drawn().length]).toEqual(['done', 3])
  })

  it('the budget cannot be read: it waits, asking no model, and only then knows whose money was spent', async () => {
    for (const [left, code, spent] of [
      [0, 'MODEL_BUDGET_EXHAUSTED', 2],
      [40, 'DRAWING_MONEY_SPENT', 8],
    ] as const) {
      for (const how of ['refused', 'unknown'] as const) {
        let isAway = false
        const s = drawingSetUp({
          costs: [2],
          budget() {
            if (isAway && how === 'refused')
              throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
            const remainingUsd = isAway ? null : isSpent ? left : 40
            return { monthlyUsd: 50, remainingUsd, resetsAt: null }
          },
          script(here) {
            here.pays()
            isAway = isSpent = true
            throw spentOut()
          },
        })
        let isSpent = false
        s.start()
        await s.until('away')
        const asked = () => s.calls.filter((one) => one === 'budget').length
        const before = asked()
        await vi.waitFor(() => expect(asked()).toBeGreaterThan(before + 3))
        expect([s.status(), s.draws.length]).toEqual(['away', 1])
        expect(Object.values(s.row().agentSessions)).toEqual([null])
        isAway = false
        await s.over()
        expect(s.row().failure?.code).toBe(code)
        expect(Object.values(s.row().agentSessions)).toEqual([spent])
        expect(s.draws).toHaveLength(1)
      }
    }
  })

  it('the 8 are spent: what is drawn stands; with nothing drawn it has failed, and nobody asks again', async () => {
    const spends =
      (...ids: string[]): Script =>
      (here) => {
        here.pays()
        if (ids.length > 0) here.draws(...ids)
        throw spentOut()
      }
    const some = drawingSetUp({ script: spends('two') })
    some.start()
    await some.over()
    expect([some.status(), some.drawn()]).toEqual(['done', ['two']])
    expect(some.row().failure).toBeNull()
    const none = drawingSetUp({ script: spends() })
    none.start()
    await none.over()
    expect(none.row()).toMatchObject({
      status: 'failed',
      failure: { code: 'DRAWING_MONEY_SPENT', allowance: null },
    })
    for (const s of [some, none]) {
      expect(s.starts).toHaveLength(1)
      expect(redrawsLeft(s.row())).toBe(0)
    }
    expect(() =>
      some.drawings.redraw(some.conversation(), TOKEN, { from: 'two', words: 'w' }),
    ).toThrow('NO_REDRAWS')
  })

  it('the month is spent, at the start: failed, with whose it is and when it comes back; and no session', async () => {
    const s = drawingSetUp({
      budget: () => ({ monthlyUsd: 50, remainingUsd: 0, resetsAt: null }),
    })
    s.start()
    await s.until('failed')
    expect(s.row().failure).toEqual({
      ...{ code: 'MODEL_BUDGET_EXHAUSTED', reference: 'REF-1' },
      allowance: { monthlyUsd: 50, resetsAt: null },
    })
    expect(s.starts).toEqual([])
  })

  it('the month as the start itself says it, and as it runs out in the middle', async () => {
    const refused = drawingSetUp({
      start() {
        const limit = { amountUsd: 40, resetsAt: '2027-01-01T00:00:00.000Z' }
        throw new ModelError('MODEL_BUDGET_EXHAUSTED', 409, null, 'r', limit)
      },
    })
    refused.start()
    await refused.until('failed')
    expect(refused.row().failure?.allowance).toEqual({
      ...{ monthlyUsd: 40, resetsAt: '2027-01-01T00:00:00.000Z' },
    })
    let remainingUsd = 2
    const s = drawingSetUp({
      budget: () => ({ monthlyUsd: 50, remainingUsd, resetsAt: null }),
      script(here) {
        here.pays()
        remainingUsd = 0
        s.spent[s.starts[0]!.id] = 2
        throw spentOut()
      },
    })
    s.start()
    await s.over()
    expect(s.row().failure?.code).toBe('MODEL_BUDGET_EXHAUSTED')
    // Next month there is the rest of the 8, and not nothing.
    expect(Object.values(s.row().agentSessions)).toEqual([2])
    remainingUsd = 50
    s.script.now = all
    s.drawings.resume(s.conversation(), TOKEN)
    await s.until('done')
    expect(caps(s)).toEqual([8, 6])
  })

  it('the month runs out with one drawn: that one stands, the rest will not come, and nothing is told', async () => {
    let remainingUsd = 2
    const s = drawingSetUp({
      budget: () => ({ monthlyUsd: 50, remainingUsd, resetsAt: null }),
      script(here) {
        here.pays()
        here.draws('one')
        remainingUsd = 0
        throw spentOut()
      },
    })
    s.start()
    await s.over()
    expect([s.draws.length, s.drawn()]).toEqual([1, ['one']])
    expect(s.row()).toMatchObject({ status: 'done', failure: null })
    expect(Object.keys(s.row().lost)).toEqual(['two', 'three'])
    expect(s.heard.problems).toEqual([])
  })

  it('what the sessions spent cannot be read: it waits, when that matters', async () => {
    let isAway = false
    const s = drawingSetUp({
      list: () => {
        if (isAway) throw new PlatformRefusal('PLATFORM_UNAVAILABLE', null)
      },
    })
    s.start()
    isAway = true
    await s.until('done')
    await vi.waitFor(() => expect(s.row().hasRoom).toBe(false))
    s.drawings.redraw(s.conversation(), TOKEN, wish())
    await s.until('away')
    isAway = false
    await s.until('done')
    expect(s.drawn()).toContain('redraw-1')
  })
})

it('a session with a gateway that is not ours, or no model that pi may use, is asked nothing', async () => {
  const s = drawingSetUp({ models: ['another'] })
  s.start()
  await s.over()
  expect(s.draws).toEqual([])
  expect(s.row()).toMatchObject({
    status: 'failed',
    failure: { code: 'DRAW_MODEL_NONE' },
  })
})

it('redraws that are left: two, less those drawn or under way', () => {
  const of = (redraws: number, spent: number | null, lost = {}) =>
    redrawsLeft({
      redraws,
      agentSessions: { a: spent },
      ...{ caps: { a: 8 }, lost },
    } as unknown as Drawing)
  expect([of(0, 1), of(1, 1), of(2, 1), of(3, 1)]).toEqual([2, 1, 0, 0])
  // Not said is not spent: they may ask, and it waits until it is said.
  expect([of(0, null), of(0, 7.7), of(0, 7.8)]).toEqual([2, 2, 0])
  // One that came to nothing was given back, but its id is used up, and there are nine.
  const came = (n: number) =>
    Object.fromEntries(Array.from({ length: n }, (_, i) => [`redraw-${i + 1}`, 'no']))
  expect([of(0, 1, came(7)), of(0, 1, came(8)), of(1, 1, came(8))]).toEqual([2, 1, 0])
  expect(of(0, 1, { one: 'no', two: 'no' })).toBe(2)
})

async function started(s: ReturnType<typeof drawingSetUp>, n: number): Promise<string> {
  await vi.waitFor(() => expect(s.starts.length).toBeGreaterThanOrEqual(n), {
    interval: 1,
  })
  return s.starts[n - 1]!.id
}
