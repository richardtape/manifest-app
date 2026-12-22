import { describe, expect, it } from 'vitest'
import { storiesMarkdown } from '../../server/src/agents/stories.js'
import { CheckerDown, type Gateway } from './gateway.ts'
import { factsHeld, storiesFile } from './persona.ts'

const answering = (...answers: string[]) => {
  let n = 0
  return {
    chat: async () => ({ message: { content: answers[n++] ?? '' }, usd: 0 }),
  } as unknown as Gateway
}
const LINES = [
  { id: 'S1', text: 'Take one 15-minute slot.' },
  { id: 'S2', text: 'Cancel it.' },
]
const said = (...lines: (string | null)[]) =>
  JSON.stringify({
    held: Object.fromEntries(
      lines.map((line, n) => [`f${n + 1}`, { because: 'b', line }]),
    ),
  })
const FACTS = ['15 minutes', 'they can cancel', 'one each']

describe('which facts a list holds', () => {
  it('is each fact with the line that states it', async () => {
    const gateway = answering(said('S1', 'S2', null))
    expect(await factsHeld({ gateway, facts: FACTS, lines: LINES })).toEqual([
      { fact: '15 minutes', line: 'S1' },
      { fact: 'they can cancel', line: 'S2' },
    ])
  })

  it('does not count a line that is not there', async () => {
    const gateway = answering(said('S9', 'S2', 'S1 and S2'))
    const held = await factsHeld({ gateway, facts: FACTS, lines: LINES })
    expect(held.map((one) => one.fact)).toEqual(['they can cancel'])
  })

  it('is asked for once more when it cannot be read, or leaves a fact out, then is the checker’s fault', async () => {
    const twice = answering(said('S1'), said('S1', null, null))
    expect(await factsHeld({ gateway: twice, facts: FACTS, lines: LINES })).toHaveLength(
      1,
    )
    await expect(
      factsHeld({ gateway: answering('no', 'no'), facts: FACTS, lines: LINES }),
    ).rejects.toThrow(CheckerDown)
  })

  it('asks nobody about no facts, or no lines', async () => {
    const gateway = answering()
    expect(await factsHeld({ gateway, facts: [], lines: LINES })).toEqual([])
    expect(await factsHeld({ gateway, facts: FACTS, lines: [] })).toEqual([])
  })
})

describe('the list as the app holds it', () => {
  const story = (
    id: string,
    about: 'students' | 'edges',
    text: string,
    ours = false,
  ) => ({
    id,
    about,
    text,
    from: ours ? null : text,
    instead: null,
  })

  it('is read from the file our server writes', () => {
    const list = [
      story('S1', 'students', 'Post one.'),
      story('S4', 'edges', 'Late is fine.', true),
    ]
    expect(storiesFile({ 'docs/stories.md': storiesMarkdown('Notes', list) })).toEqual(
      list,
    )
  })

  it('is null when the app has none', () => {
    expect(storiesFile({ 'docs/plan.md': '# x' })).toBeNull()
  })
})
