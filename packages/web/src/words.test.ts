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
