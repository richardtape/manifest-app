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

  /** The answer and the marks, after a first look and then presses, each `[by, look]`; 0 is no press. */
  const pressing = (first: Drawn[], ...then: [by: number, look: Drawn[]][]) => {
    const choices = new Choices()
    choices.see(first, false, 0)
    return then.map(([by, look]) => {
      const { marks, changes } = choices.see(look, by !== 0, by)
      return {
        changes,
        marked: look.flatMap(({ id, words }) =>
          marks.has(id) ? [`${words}: ${marks.get(id)?.join(' ')}`] : [],
        ),
      }
    })
  }
  const now = (words: string, mark: string) =>
    `clickable "${words}" now looks different: ${mark}`
  const gone = (words: string, mark: string) => `clickable "${words}" no longer: ${mark}`

  it('tells the right answer shown beside the wrong one that was pressed', () => {
    const shown = cards(1, ['Rome', 'o wrong'], ['Paris', 'o correct'], ['Oslo', 'o'])
    const marked = ['Rome: wrong', 'Paris: correct']
    expect(
      pressing(
        cards(1, ['Rome', 'o'], ['Paris', 'o'], ['Oslo', 'o']),
        [1, shown],
        [0, shown],
      ),
    ).toEqual([
      { changes: [now('Rome', 'wrong'), now('Paris', 'correct')], marked },
      { changes: [], marked },
    ])
  })

  it('tells what another gains with no press, once a choice was made', () => {
    const slots = (a: string, c: string) =>
      cards(1, ['10:00', a], ['10:15', ''], ['10:30', c])
    expect(
      pressing(slots('', ''), [1, slots('sel', '')], [0, slots('sel', 'taken')])[1],
    ).toEqual({
      changes: [now('10:30', 'taken')],
      marked: ['10:00: sel', '10:30: taken'],
    })
  })

  it('tells who is next when the one pressed is done with', () => {
    expect(
      pressing(cards(1, ['One', 'active'], ['Two', 'todo']), [
        1,
        cards(1, ['One', 'done'], ['Two', 'active']),
      ])[0]?.marked,
    ).toEqual(['One: done', 'Two: active'])
  })

  it.each([
    ['kept', 1, 1],
    ['drawn anew', 10, 20],
  ])(
    'says nothing of the plain look coming back to one of two (%s)',
    (_, second, third) => {
      const a = (from: number) => cards(from, ['A', 'blue'], ['B', 'white'])
      const b = (from: number) => cards(from, ['A', 'white'], ['B', 'blue'])
      expect(
        pressing(a(1), [2, b(second)], [0, b(second)], [second, a(third)], [0, a(third)]),
      ).toEqual([
        // What was pressed comes first.
        { changes: [now('B', 'blue'), gone('A', 'blue')], marked: ['B: blue'] },
        { changes: [], marked: ['B: blue'] },
        { changes: [now('A', 'blue'), gone('B', 'blue')], marked: ['A: blue'] },
        { changes: [], marked: ['A: blue'] },
      ])
    },
  )

  it('nor when both were chosen and are cleared from outside', () => {
    expect(
      pressing(
        cards(1, ['A', 'blue'], ['B', 'white']),
        [2, cards(1, ['A', 'blue'], ['B', 'blue'])],
        [9, cards(1, ['A', 'white'], ['B', 'white'])],
      )[1]?.marked,
    ).toEqual([])
  })

  it('nor when most had it from the start and the choice is made from outside', () => {
    expect(
      pressing(cards(1, ['A', 'blue'], ['B', 'white'], ['C', 'white']), [
        9,
        cards(1, ['A', 'white'], ['B', 'blue'], ['C', 'white']),
      ])[0]?.marked,
    ).toEqual(['B: blue'])
  })

  it('tells what was pressed before the others', () => {
    const { changes } = pressing(cards(1, ['A', ''], ['B', ''], ['C', '']), [
      3,
      cards(1, ['A', 'dim'], ['B', 'dim'], ['C', 'sel']),
    ])[0] as { changes: string[] }
    expect(changes).toEqual([now('C', 'sel'), now('A', 'dim'), now('B', 'dim')])
  })
})
