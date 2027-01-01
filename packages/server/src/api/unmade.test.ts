import { describe, expect, it } from 'vitest'
import type { Said } from './intake-state.js'
import { unmadeOf } from './unmade.js'

/** WHAT A CHOICE LEAVES UNMADE: their last words, when it stops what was to come of them. */
const wish = (words: string, from = 'one'): Said => ({ kind: 'wish', words, from })
const sorted = (over: object = {}): Said => ({
  kind: 'wish-sorted',
  sorted: { looks: 'Blue', does: null, cannot: [], redraw: true, ...over },
})
const done = (redraw: string | null): Said => ({
  ...{ kind: 'wish-done', did: true, noneLeft: false, redraw },
})
const choice = (unmade: { from: string; words: string[] } | null): Said => ({
  ...{ kind: 'to-mockups', version: 1, answers: [], unmade },
})
const BLUE = { from: 'one', words: ['Blue'] }

function unmade(
  said: Said[],
  {
    coming = [],
    isWaiting = false,
    drawnAt = [0],
  }: { coming?: string[]; isWaiting?: boolean; drawnAt?: number[] } = {},
) {
  const when = (n: number) => new Date(n * 1_000).toISOString()
  return unmadeOf(
    {
      listMessages: () =>
        said.map((body, n) => ({ from: 'person' as const, body, at: when(n + 1) })),
      mockups: () => drawnAt.map((n) => ({ at: when(n) })) as never,
    },
    {
      conversationId: 'c',
      wishes: coming.map((id) => ({ id, from: 'one', words: 'w' })),
    },
    isWaiting,
  )
}

describe('what a choice leaves unmade', () => {
  it('a redraw still to come: what they said of looks, and not the whole of it', () => {
    const said = [wish('Blue, and marks to Canvas'), sorted(), done('redraw-1')]
    expect(unmade(said, { coming: ['redraw-1'] })).toEqual(BLUE)
    // Drawn for what the app does alone: that is in the plan.
    const does = [wish('who has it'), sorted({ looks: null }), done('redraw-1')]
    expect(unmade(does, { coming: ['redraw-1'] })).toBeNull()
  })

  it('nothing asked for; or drawn; or failed, as they have been told', () => {
    expect(unmade([])).toBeNull()
    expect(unmade([wish('Blue'), sorted(), done('redraw-1')])).toBeNull()
    expect(unmade([wish('Blue'), sorted(), done(null)])).toBeNull()
    expect(unmade([wish('Blue')])).toBeNull()
  })

  it('words that wait for our models: as they wrote them, or as they were sorted', () => {
    const isWaiting = true
    const all = 'Blue, who has it, and marks to Canvas'
    expect(unmade([wish(all)], { isWaiting })).toEqual({ from: 'one', words: [all] })
    expect(unmade([wish(all), sorted({ does: 'who has it' })], { isWaiting })).toEqual({
      ...{ from: 'one', words: ['Blue', 'who has it'] },
    })
    // What belongs in both is in both: said once.
    for (const does of ['Blue', 'Blue, who has it'])
      expect(unmade([wish(all), sorted({ does })], { isWaiting })!.words).toEqual([does])
  })

  describe('a choice before this one stopped it, and was not saved', () => {
    const said = [wish('Blue'), sorted(), done('redraw-1'), choice(BLUE)]
    it('the same again: still unmade', () => {
      expect(unmade(said)).toEqual(BLUE)
      expect(unmade([...said, choice(BLUE)])).toEqual(BLUE)
    })
    it('asked for something since: that is the last', () => {
      const since = [...said, wish('Blue'), sorted(), done('redraw-2')]
      expect(unmade(since)).toBeNull()
    })
    it('another was drawn since: they have seen more, and chose', () => {
      expect(unmade(said, { drawnAt: [0, 9] })).toBeNull()
      expect(unmade([...said, choice(null)])).toBeNull()
    })
  })
})
