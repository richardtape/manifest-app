import { describe, expect, it } from 'vitest'
import { Choices, type Drawn } from './choices.ts'

/** A group of cards, each `[words, classes]`, with elements numbered from `from`. */
const cards = (from: number, ...all: [words: string, marks: string][]): Drawn[] =>
  all.map(([words, marks], at) => ({
    id: from + at,
    tag: 'DIV',
    words,
    said: `clickable "${words}"`,
    group: '1|DIV',
    marks: marks.split(' ').filter(Boolean),
  }))
/** The marks by the words that carry them, after looks of which all but the first follow a press. */
const after = (...looks: Drawn[][]) => {
  const choices = new Choices()
  let last = choices.see(looks[0] as Drawn[], false, 0)
  for (const look of looks.slice(1)) last = choices.see(look, true, 0)
  return {
    marked: looks.at(-1)?.flatMap(({ id, words }) => {
      const marks = last.marks.get(id)
      return marks ? [`${words}: ${marks.join(' ')}`] : []
    }),
    changes: last.changes,
  }
}

describe('Choices', () => {
  it('says nothing of what the page draws from the start', () => {
    const look = cards(1, ['Save', 'primary'], ['Copy', ''], ['Close', ''])
    expect(after(look, look)).toEqual({ marked: [], changes: [] })
  })

  it('names what was chosen when a choice swaps two classes', () => {
    const drawn = (chosen: number) =>
      cards(
        1,
        ...['A', 'B', 'C'].map((w, at): [string, string] => [
          w,
          at === chosen ? 'blue' : 'white',
        ]),
      )
    const { marked, changes } = after(drawn(-1), drawn(0), drawn(1))
    expect(marked).toEqual(['B: blue'])
    expect(changes).toEqual([
      'clickable "A" no longer: blue',
      'clickable "B" now looks different: blue',
    ])
  })

  it('follows a choice the page had made itself', () => {
    const { marked, changes } = after(
      cards(1, ['A', 'on'], ['B', ''], ['C', '']),
      cards(1, ['A', ''], ['B', 'on'], ['C', '']),
    )
    expect(marked).toEqual(['B: on'])
    expect(changes).toContain('clickable "A" no longer: on')
  })

  it('knows cards drawn anew by their words, or by their place when those are the same', () => {
    expect(
      after(
        cards(1, ['10:00', ''], ['10:15', '']),
        cards(9, ['10:15', 'sel'], ['10:00', '']),
      ).marked,
    ).toEqual(['10:15: sel'])
    expect(
      after(cards(1, ['★', ''], ['★', '']), cards(9, ['★', 'on'], ['★', ''])).marked,
    ).toEqual(['★: on'])
  })

  it('says nothing when it cannot tell which was which', () => {
    const was = cards(1, ['Pick', 'x'], ['Pick', ''], ['Pick', ''])
    expect(after(was, cards(9, ['Pick', 'x'], ['Pick', ''])).marked).toEqual([])
  })

  it('knows a class that a press has added, on whatever carries it', () => {
    const { marked } = after(
      cards(1, ['A', ''], ['B', '']),
      cards(1, ['A', 'sel'], ['B', '']),
      cards(9, ['New words', 'sel'], ['Others', 'odd']),
    )
    expect(marked).toEqual(['New words: sel'])
  })

  it('says nothing of what a whole group gains with no press', () => {
    const choices = new Choices()
    choices.see(cards(1, ['A', ''], ['B', '']), false, 0)
    expect(choices.see(cards(1, ['A', 'in'], ['B', 'in']), false, 0).marks.size).toBe(0)
    expect(
      choices.see(cards(1, ['A', 'in sel'], ['B', 'in sel']), true, 0).marks.size,
    ).toBe(2)
  })
})
