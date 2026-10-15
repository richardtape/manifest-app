import { afterEach, describe, expect, it } from 'vitest'
import { openStore, type Store } from './db.js'

/**
 * F5b TASK 5: THE PRIVACY ASSESSMENT'S ANSWERS, OUR WORK IN PROGRESS (the design's §4; store version
 * 9). Each gap of a draft (keyed on the draft's `generatedAt` and the gap's id, FE-46), our agent's
 * suggestion, and the person's answer as they type it: so leaving the page never pays twice, and a
 * collaborator sees the same answers. What counts is what the platform keeps at the send.
 */
const P = '22222222-2222-4222-8222-222222222222'
const OTHER = '33333333-3333-4333-8333-333333333333'
const FIRST = '2026-10-03T16:30:00.000Z'
const SECOND = '2026-10-04T09:00:00.000Z'
const ALICE = { id: 'u-alice', displayName: 'Alice Owner', email: 'alice@ubc.ca' }
const BOB = { id: 'u-bob', displayName: 'Bob Helper', email: 'bob@ubc.ca' }

const GAPS = [
  { key: 'collected.app-data', section: 'collected', ask: 'What the app keeps.' },
  { key: 'retention.removal', section: 'retention', ask: 'How it removes old data.' },
  { key: 'hosting.production', section: 'hosting', ask: 'Where UBC will host it.' },
]

const stores: Store[] = []
afterEach(() => {
  for (const store of stores.splice(0)) store.close()
})
function fresh(): Store {
  const store = openStore(':memory:')
  stores.push(store)
  store.rememberPerson(ALICE)
  store.rememberPerson(BOB)
  return store
}

describe('a draft held: its gaps, in its order, nothing suggested or answered yet', () => {
  it('answers its rows in the draft’s order; a draft never held answers none', () => {
    const store = fresh()
    store.holdDraft(P, FIRST, GAPS)
    expect(store.answersFor(P, FIRST)).toEqual(
      GAPS.map((gap) => ({
        ...gap,
        suggested: null,
        answer: null,
        editedBy: null,
        updatedAt: expect.any(String),
      })),
    )
    expect(store.suggestedFor(P, FIRST)).toBe(false)
    expect(store.answersFor(P, SECOND)).toEqual([])
    expect(store.answersFor(OTHER, FIRST)).toEqual([])
  })

  it('held again, it keeps what it has: a suggestion and an answer survive', () => {
    const store = fresh()
    store.holdDraft(P, FIRST, GAPS)
    store.keepSuggestions(P, FIRST, [{ key: 'collected.app-data', suggested: 'Names.' }])
    expect(
      store.editAnswer(P, FIRST, 'retention.removal', 'At term’s end.', ALICE.id),
    ).toBe(true)
    store.holdDraft(P, FIRST, GAPS)
    const rows = store.answersFor(P, FIRST)
    expect(rows[0]?.suggested).toBe('Names.')
    expect(rows[1]?.answer).toBe('At term’s end.')
  })
})

describe('m183: an app’s drafts are kept to the newest few, and the carry-over’s source', () => {
  const day = (n: number) => `2026-10-${String(n).padStart(2, '0')}T09:00:00.000Z`

  it('holding a new draft drops the app’s older ones beyond the newest three held, but the newest a person answered in', () => {
    const store = fresh()
    const OTHERS = GAPS.map((gap) => ({ ...gap, key: `${gap.key}-2` }))
    store.holdDraft(P, day(1), GAPS)
    expect(
      store.editAnswer(P, day(1), 'retention.removal', 'At term’s end.', ALICE.id),
    ).toBe(true)
    for (const n of [2, 3, 4, 5]) store.holdDraft(P, day(n), OTHERS)
    store.holdDraft(OTHER, day(2), GAPS)
    const held = (projectId: string, n: number) =>
      store.answersFor(projectId, day(n)).length
    expect([1, 2, 3, 4, 5].map((n) => held(P, n))).toEqual([3, 0, 3, 3, 3])
    // Another app's are its own.
    expect(held(OTHER, 2)).toBe(3)
    // The carry-over's source is kept: the answer comes back with its gap.
    store.holdDraft(P, day(6), GAPS)
    expect(store.answersFor(P, day(6))[1]?.answer).toBe('At term’s end.')
  })

  it('newest by when it was held, never by the time the caller hands', () => {
    const store = fresh()
    for (const n of [10, 11, 12]) store.holdDraft(P, day(n), GAPS)
    // A draft handed with an old time is the newest held.
    store.holdDraft(P, day(1), GAPS)
    expect([1, 10, 11, 12].map((n) => store.answersFor(P, day(n)).length)).toEqual([
      3, 0, 3, 3,
    ])
  })
})

describe('our agent’s suggestions', () => {
  it('kept by key; a gap it could not tell keeps none; the draft is suggested from then on', () => {
    const store = fresh()
    store.holdDraft(P, FIRST, GAPS)
    store.keepSuggestions(P, FIRST, [
      {
        key: 'collected.app-data',
        suggested: 'Each student’s name and their responses.',
      },
      { key: 'retention.removal', suggested: null },
      { key: 'hosting.production', suggested: null },
    ])
    expect(store.suggestedFor(P, FIRST)).toBe(true)
    expect(store.answersFor(P, FIRST).map((row) => row.suggested)).toEqual([
      'Each student’s name and their responses.',
      null,
      null,
    ])
  })
})

describe('a person’s answer, as they type it', () => {
  it('kept with who wrote it; an empty answer is theirs too (they cleared the field)', () => {
    const store = fresh()
    store.holdDraft(P, FIRST, GAPS)
    expect(
      store.editAnswer(P, FIRST, 'collected.app-data', 'Names only.', ALICE.id),
    ).toBe(true)
    expect(store.editAnswer(P, FIRST, 'hosting.production', '', BOB.id)).toBe(true)
    const rows = store.answersFor(P, FIRST)
    expect(rows[0]).toMatchObject({ answer: 'Names only.', editedBy: ALICE.id })
    expect(rows[2]).toMatchObject({ answer: '', editedBy: BOB.id })
  })

  it('a gap the draft does not hold, or a draft never held, is refused (false), and nothing is written', () => {
    const store = fresh()
    store.holdDraft(P, FIRST, GAPS)
    expect(store.editAnswer(P, FIRST, 'flows.unknown-model', 'Words.', ALICE.id)).toBe(
      false,
    )
    expect(store.editAnswer(P, SECOND, 'collected.app-data', 'Words.', ALICE.id)).toBe(
      false,
    )
    expect(store.editAnswer(OTHER, FIRST, 'collected.app-data', 'Words.', ALICE.id)).toBe(
      false,
    )
    expect(store.answersFor(P, FIRST).every((row) => row.answer === null)).toBe(true)
    expect(store.answersFor(P, SECOND)).toEqual([])
  })
})

describe('a new draft (Decision 9): an answer carried to a gap unchanged, never to one changed', () => {
  it('the same id and the same words keep the person’s answer; changed words, or a new gap, start empty', () => {
    const store = fresh()
    store.holdDraft(P, FIRST, GAPS)
    store.editAnswer(P, FIRST, 'collected.app-data', 'Names only.', ALICE.id)
    store.editAnswer(P, FIRST, 'retention.removal', 'At term’s end.', BOB.id)
    store.holdDraft(P, SECOND, [
      GAPS[0]!,
      { ...GAPS[1]!, ask: 'How it removes data older than 30 days.' },
      { key: 'flows.unknown-model', section: 'flows', ask: 'Where a model sends it.' },
    ])
    expect(store.answersFor(P, SECOND)).toEqual([
      expect.objectContaining({
        key: 'collected.app-data',
        answer: 'Names only.',
        editedBy: ALICE.id,
        suggested: null,
      }),
      expect.objectContaining({ key: 'retention.removal', answer: null, editedBy: null }),
      expect.objectContaining({ key: 'flows.unknown-model', answer: null }),
    ])
    expect(store.suggestedFor(P, SECOND)).toBe(false)
  })

  it('carries the latest draft’s answer, never another app’s', () => {
    const store = fresh()
    store.holdDraft(OTHER, FIRST, GAPS)
    store.editAnswer(OTHER, FIRST, 'collected.app-data', 'Another app’s words.', ALICE.id)
    store.holdDraft(P, FIRST, GAPS)
    store.editAnswer(P, FIRST, 'collected.app-data', 'The first words.', ALICE.id)
    store.holdDraft(P, SECOND, GAPS)
    store.editAnswer(P, SECOND, 'collected.app-data', 'The second words.', BOB.id)
    const third = '2026-10-05T09:00:00.000Z'
    store.holdDraft(P, third, GAPS)
    expect(store.answersFor(P, third)[0]).toMatchObject({
      answer: 'The second words.',
      editedBy: BOB.id,
    })
  })
})
