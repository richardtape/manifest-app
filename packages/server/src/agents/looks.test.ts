import { describe, expect, it } from 'vitest'
import { machineryIn } from '../../../web/src/screens/machinery.js'
import { LIMITS } from '../api/progress.js'
import { scripted } from '../model/scripted.js'
import { walkthroughModel } from '../model/walkthrough.js'
import { TOPICS } from './asking.js'
import {
  understand,
  UNDERSTANDING_PROMPT,
  UNDERSTANDING_WITH_LOOKS_PROMPT,
} from './understanding.js'

/** THEIR WORDS ON HOW IT LOOKS, found in what they wrote: theirs, or none. */
const WORDS =
  'Somewhere to book film gear. I’d like it Calm and dark,\nlike a cinema. Nothing that shouts. About 30 students.'
const ANSWER = {
  topics: TOPICS.map((topic) => ({ topic, state: 'none' as const })),
  questions: [],
  restatement: 'A page where your students book film gear.',
  audience: { scale: 'class', burst: 'steady', from: 'About 30 students' },
  cannot: [],
}
async function found(
  looks: unknown,
  over: Partial<Parameters<typeof understand>[1]> = {},
) {
  const model = scripted({ understanding: [{ ...ANSWER, looks }] })
  const understood = await understand(model, {
    ...{ description: WORDS, asked: [], restatement: null, wrong: [], list: [] },
    ...{ asksLooks: true, ...over },
  })
  return { looks: understood.looks, prompt: model.calls[0]!.messages[0]!.content }
}

describe('what they said of how it looks', () => {
  it.each([
    [
      'as they wrote it',
      'Calm and dark,\nlike a cinema.',
      'Calm and dark,\nlike a cinema.',
    ],
    [
      'copied with other spaces, capitals and quotes',
      '"i\'d like it calm and dark, like a cinema"',
      'I’d like it Calm and dark,\nlike a cinema',
    ],
    ['none', null, null],
    ['a blank', ' ', null],
    ['words nobody wrote', 'Bold and bright', null],
    ['theirs, and a word more', 'Calm and dark, like a theatre', null],
    ['a piece of a word of theirs', 'hat shout', null],
    ['signs that mean something in a pattern', '.*', null],
  ])('%s', async (_, said, looks) => {
    expect((await found(said)).looks).toBe(looks)
  })

  it.each([
    ['double quotes', 'Like “film noir”, please.', 'Like "film noir", please.'],
    ['the same, in quotes of its own', 'Like “film noir”', '"Like "film noir""'],
    ['accents', 'A cafe\u0301 at night.', 'A caf\u00e9 at night.'],
    ['accents, the other way', 'A caf\u00e9 at night.', 'A cafe\u0301 at night.'],
    ['dashes', 'Calm – not grey — ever', 'calm - not grey - ever'],
    ['an ellipsis', 'Calm… and dark', 'calm... and dark'],
    ['three stops', 'Calm... and dark', 'calm… and dark'],
  ])(
    '%s typed another way are still theirs, and shown as they typed them',
    async (_, theirs, said) => {
      const description = `${WORDS} ${theirs} Thank you.`
      expect((await found(said, { description })).looks).toBe(theirs)
    },
  )

  it('found before, and not by this reading: it stays, while it is in their words', async () => {
    expect((await found(null, { looks: 'Calm and dark' })).looks).toBe('Calm and dark')
    expect((await found('made up', { looks: 'Calm and dark' })).looks).toBe(
      'Calm and dark',
    )
    expect((await found('like a cinema', { looks: 'Calm and dark' })).looks).toBe(
      'like a cinema',
    )
    expect((await found(null, { looks: 'In UBC blue' })).looks).toBeNull()
    const nobody = { looks: 'Calm and dark', asksLooks: false }
    expect((await found(null, nobody)).looks).toBeNull()
  })

  it('may be in an answer of theirs, or in what they put right; never across two of them', async () => {
    const asked = [
      { ask: 'Who hands it out?', answer: 'The desk. In UBC blue', usual: '' },
    ]
    const more = { asked, wrong: ['It should feel like a library'] }
    expect((await found('UBC blue', more)).looks).toBe('UBC blue')
    expect((await found('feel like a library', more)).looks).toBe('feel like a library')
    expect((await found('In UBC blue it should feel', more)).looks).toBeNull()
  })

  it('longer than the box takes is none: cut, it could say the opposite', async () => {
    const long = `Dark ${'and quiet '.repeat(60)}please`
    expect(long.length).toBeGreaterThan(LIMITS.sentence)
    expect((await found(long, { description: `${WORDS} ${long}` })).looks).toBeNull()
  })

  it('a copy far longer than the box takes is not even searched for', async () => {
    const said = `Calm${' '.repeat(2000)}and dark`
    expect((await found(said)).looks).toBeNull()
    expect((await found(`Calm${' '.repeat(1900)}and dark`)).looks).toBe('Calm and dark')
  })

  it('whole words alone, also where a vowel is a mark of its own', async () => {
    const price = `${WORDS} इसकी कीमत कम हो`
    expect((await found('मत', { description: price })).looks).toBeNull()
    const both = { description: `${price}, और मत भूलो` }
    expect((await found('मत', both)).looks).toBe('मत')
  })

  it('somebody who will have no mock-ups: the prompt and the form of today, and nothing found', async () => {
    const { looks, prompt } = await found('Calm and dark', { asksLooks: false })
    expect(looks).toBeNull()
    expect(prompt).toBe(UNDERSTANDING_PROMPT)
    expect(UNDERSTANDING_PROMPT).toContain(
      'Never ask how it looks, or anything technical.',
    )
    expect(UNDERSTANDING_PROMPT).not.toMatch(/"looks"|ourselves|a site/)
  })

  it('the prompt with looks: today’s, and one thing more to find; a site they name is not a thing we cannot do', async () => {
    const { prompt } = await found(null)
    expect(prompt).toBe(UNDERSTANDING_WITH_LOOKS_PROMPT)
    expect(prompt).toContain(
      'Never ask how it looks (we ask that ourselves), or anything technical.',
    )
    expect(prompt).toMatch(/In "looks", copy .*exactly as they wrote/)
    expect(prompt).toMatch(/cannot open a site they name.*never put .*"cannot"/)
    expect(machineryIn(prompt)).toEqual([])
  })

  it('mock mode finds theirs too, so that the box can be seen filled', async () => {
    const read = (description: string) =>
      understand(walkthroughModel(), {
        ...{ description, asked: [], restatement: null, wrong: [], list: [] },
        asksLooks: true,
      })
    expect(
      (await read('A page to post on. It should look calm, in blue. Ok?')).looks,
    ).toBe('It should look calm, in blue.')
    expect((await read('A page to post on.')).looks).toBeNull()
  })
})
