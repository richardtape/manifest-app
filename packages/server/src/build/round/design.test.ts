import { describe, expect, it } from 'vitest'
import type { Said } from '../../api/intake-state.js'
import { IDEAS } from '../../draw/drawings.testing.js'
import type { Store } from '../../store/db.js'
import { withMockups } from '../testing/chosen.js'
import {
  ALICE,
  NEW_TOKEN,
  PLAN,
  TOKEN,
  agreed,
  harness,
  until,
} from '../testing/harness.js'
import { pretend } from '../testing/pretend.js'
import { designFor } from './design.js'

/** THE DESIGN THEY CHOSE, IN THE JOB: from our store, for an app's first build alone. */
type Kept = Parameters<typeof withMockups>[2]
async function jobs(
  kept: Kept | null,
  {
    name = 'pretend',
    after,
  }: { name?: string; after?: (store: Store, id: string) => void } = {},
) {
  const { builder, turns, did } = pretend(() => ({ kind: 'limit', reason: null }), {
    is: { name },
  })
  const h = harness({ script: {}, builder })
  const conversation = agreed(h)
  const { id } = conversation
  if (kept !== null) await withMockups(h.store, id, kept)
  after?.(h.store, id)
  const leg = async (n: number) => {
    await until(
      () => did.at(-1) === `close ${n}` && !h.hub.busy(id),
      () => did,
    )
    return turns[n - 1]!.job
  }
  h.tokens.put(id, TOKEN)
  h.rounds.start(conversation, TOKEN)
  return { h, id, leg, now: () => h.store.getConversation(id, ALICE.id)! }
}
const say = (store: Store, id: string, ...all: Said[]) => {
  for (const one of all) store.addMessage(id, 'person', one)
}
/** `looks`: what of their words was sorted as looks; all of them, where it is not said. */
const wish = (
  words: string,
  from: string,
  redraw: string | null,
  looks: string | null = words,
): Said[] => [
  { kind: 'wish', words, from },
  { kind: 'wish-sorted', sorted: { looks, does: null, cannot: [], redraw: true } },
  { kind: 'wish-done', did: true, noneLeft: false, redraw },
]

describe('the design in the job', () => {
  it('is the one they chose, with its own pages and its files', async () => {
    const s = await jobs({})
    const { design } = await s.leg(1)
    expect(design).toMatchObject({
      ...{ name: 'The one', organised: 'By date.', look: 'Blue.', pages: IDEAS.pages },
      ...{ asked: [], undrawn: [], isOld: false },
    })
    expect(design!.files).toEqual(s.h.store.drawnMockup(s.id, 'one')!.files)
  })

  it('is there again after Carry on, in the same round', async () => {
    const s = await jobs({})
    const first = (await s.leg(1)).design!
    s.h.rounds.carryOn(s.now(), NEW_TOKEN)
    const again = (await s.leg(2)).design!
    expect(first.files).toHaveLength(1)
    expect({ ...again }).toEqual({ ...first })
  })

  it('our server stopped between their yes and the round: Carry on begins the one round, with it', async () => {
    const { builder, turns, did } = pretend(() => ({ kind: 'limit', reason: null }))
    const h = harness({ script: {}, builder })
    const { id } = agreed(h)
    await withMockups(h.store, id)
    h.rounds.interruptedOnBoot()
    expect(h.store.latestRun(id)).toMatchObject({ round: 1, status: 'interrupted' })
    h.rounds.carryOn(h.store.getConversation(id, ALICE.id)!, NEW_TOKEN)
    await until(
      () => did.at(-1) === 'close 1',
      () => did,
    )
    expect(turns[0]!.job.design!.name).toBe('The one')
    expect(h.store.latestRun(id)!.round).toBe(1)
  })

  it.each([
    ['they have none', null, 'pretend'],
    ['none was chosen', { chosen: null }, 'pretend'],
    ['the chosen is not kept', { row: { chosen: 'three' } }, 'pretend'],
    ['it is ready-made, and has no files', { row: { readyMade: true } }, 'pretend'],
    ['our older builder builds', {}, 'ours'],
  ] satisfies [string, Kept | null, string][])('%s: none', async (_, kept, name) => {
    const s = await jobs(kept, { name })
    expect((await s.leg(1)).design).toBeNull()
  })

  it('not for a change asked where the app was first made: that reads docs/look.md', async () => {
    const s = await jobs(
      {},
      {
        after: (store, id) =>
          void store.addMessage(id, 'person', {
            ...{ kind: 'asked', change: 1, words: 'Louder.', fix: null },
          }),
      },
    )
    const { kind, design } = await s.leg(1)
    expect([kind, design]).toEqual(['change', null])
  })

  it('its files are read only when they are wanted, and once: a round in line asks every few seconds', async () => {
    const s = await jobs({})
    await s.leg(1)
    let reads = 0
    const store: Store = {
      ...s.h.store,
      mockupFiles: (...of) => ((reads += 1), s.h.store.mockupFiles(...of)),
    }
    const design = designFor(store, s.id)!
    expect(reads).toBe(0)
    expect(design.files).toHaveLength(1)
    expect(design.files).toHaveLength(1)
    expect(reads).toBe(1)
  })
})

describe('what is said of it', () => {
  const at = async (kept: Kept, said: (store: Store, id: string) => void) => {
    const h = harness({ script: {} })
    const { id } = agreed(h)
    await withMockups(h.store, id, kept)
    said(h.store, id)
    return designFor(h.store, id)!
  }

  it('one drawn before the plan last changed is old; of the first list, it is the first plan’s', async () => {
    const more = (store: Store, id: string) => void store.savePlan(id, PLAN)
    expect((await at({ of: { planVersion: 1 } }, () => {})).isOld).toBe(false)
    expect((await at({ of: { planVersion: null } }, () => {})).isOld).toBe(false)
    expect((await at({ of: { planVersion: 1 } }, more)).isOld).toBe(true)
    expect((await at({ of: { planVersion: 2 } }, more)).isOld).toBe(false)
  })

  it('what they asked for and it was drawn with, the first first; and nothing that is another’s', async () => {
    const design = await at(
      { chosen: 'redraw-2', of: { from: 'redraw-1', words: 'Bigger' } },
      (store, id) =>
        say(
          store,
          id,
          ...wish('Blue', 'two', 'redraw-1'),
          ...wish('Keep it a year', 'two', null),
          ...wish('Bigger', 'redraw-1', 'redraw-2'),
        ),
    )
    expect(design).toMatchObject({ asked: ['Blue', 'Bigger'], undrawn: [] })
    const other = await at({ chosen: 'three' }, (store, id) =>
      say(store, id, ...wish('Blue', 'two', 'redraw-1')),
    )
    expect(other).toMatchObject({ asked: [], undrawn: [] })
  })

  it('of what it was drawn with, what they said of looks alone: the plan has the rest, or we cannot do it', async () => {
    const design = await at(
      { chosen: 'redraw-2', of: { from: 'redraw-1' } },
      (store, id) =>
        say(
          store,
          id,
          ...wish('Blue, and send marks to Canvas', 'two', 'redraw-1', 'Blue'),
          ...wish('students see who has it', 'redraw-1', 'redraw-2', null),
        ),
    )
    expect(design.asked).toEqual(['Blue'])
  })

  it('what their last choice left unmade, of the one they chose, and of no other', async () => {
    const choice = (...unmade: [from: string, ...words: string[]][]): Said => ({
      ...{ kind: 'to-mockups', version: 1, answers: [] },
      unmade: unmade.map(([from, ...words]) => ({ from, words })),
    })
    const undrawn = async (...all: Said[]) =>
      (await at({}, (store, id) => say(store, id, ...all))).undrawn
    expect(await undrawn()).toEqual([])
    expect(await undrawn(choice(['one', 'Blue']))).toEqual(['Blue'])
    expect(await undrawn(choice(['two', 'Blue']))).toEqual([])
    const three = choice(['one', 'Blue'], ['two', 'Red'], ['one', 'Bigger', 'Calm'])
    expect(await undrawn(three)).toEqual(['Blue', 'Bigger', 'Calm'])
    expect(await undrawn(choice(['one', 'Blue']), choice())).toEqual([])
  })
})
