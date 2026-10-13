import { describe, expect, it } from 'vitest'
import { words } from './words'

/**
 * Every sentence a person reads, wherever it sits in `words`: a plain string, or a sentence made
 * from its parts, read as its function's source (its template's words are there).
 */
function sentences(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (typeof value === 'function') return [value.toString()]
  if (value === null || typeof value !== 'object') return []
  return Object.values(value).flatMap(sentences)
}

describe('the words (the U1 adoption)', () => {
  it("name no app's data by a class UBC's U1 levels replaced: the platform answers in U1's names", () => {
    const all = sentences(words)
    expect(all.length).toBeGreaterThan(100)
    expect(all.filter((sentence) => /confidential/i.test(sentence))).toEqual([])
  })
})

/** Each sentence as a person reads it: a sentence made from its parts, made from two of ours. */
function said(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (typeof value === 'function')
    return [String((value as (...parts: string[]) => unknown)('X', 'Y'))]
  if (value === null || typeof value !== 'object') return []
  return Object.values(value).flatMap(said)
}

describe('one card, one apostrophe; one act, one working word (minors m180, m185)', () => {
  it('the new detail’s card writes the apostrophe as F5b’s wait lines and its chips do: curly, never straight', () => {
    const card = [
      ...said(words.building.detail),
      ...said(words.building.chip.waitingOn),
      ...said(words.goingLive.steps),
    ]
    expect(card.length).toBeGreaterThan(20)
    expect(card.filter((sentence) => sentence.includes("'"))).toEqual([])
  })

  it('sending it to the Manifest team is one working word, on the assessment’s, a registration’s and the new detail’s cards', () => {
    expect(words.goingLive.assessment.sending).toBe(words.building.detail.asking)
  })
})
