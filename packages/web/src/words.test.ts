import { describe, expect, it } from 'vitest'
import { words } from './words'

/** Every sentence a person reads that is a plain string, wherever it sits in `words`. */
function sentences(value: unknown): string[] {
  if (typeof value === 'string') return [value]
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
