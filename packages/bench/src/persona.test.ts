import { describe, expect, it } from 'vitest'
import { CheckerDown, type Gateway } from './gateway.ts'
import { persona } from './persona.ts'

type Body = Parameters<Gateway['chat']>[0]
/** A gateway whose answers are given in turn, the last one again. */
function scripted(...answers: unknown[]) {
  const sent: Body[] = []
  const gateway: Gateway = {
    chat: async (body) => {
      sent.push(body)
      const next = answers[Math.min(sent.length, answers.length) - 1]
      if (next instanceof Error) throw next
      const content = typeof next === 'string' ? next : JSON.stringify({ answers: next })
      return { message: { content }, usd: 0 }
    },
    spent: () => 0,
    refused: () => 0,
    answeredBy: () => [],
  }
  return { gateway, sent }
}
const WHO = 'You are Test Colleague, CWL login colleague. You are its only instructor.'
const make = (gateway: Gateway) =>
  persona({
    gateway,
    words: 'I want to put up my times.',
    facts: ['15-minute slots.', 'They can cancel.'],
    who: WHO,
  })
const free = (id: string, ask = `${id}?`) => ({ id, ask, choices: null })
const choice = (id: string, ...choices: string[]) => ({ id, ask: `${id}?`, choices })
const user = (body: Body) => (body.messages[1] as { content: string }).content
const fine = (answer: string) => ({ answer, note: null })
const unsaid = { answer: 'You decide.', note: 'facts do not say' }

describe('persona', () => {
  it('asks with the exact prompt, the person, the words, the facts and the questions', async () => {
    const { gateway, sent } = scripted({ length: fine('15 minutes.') })
    const answers = await make(gateway).answer([free('length', 'How long is a slot?')])
    expect(answers).toEqual({ length: '15 minutes.' })
    expect((sent[0]!.messages[0] as { content: string }).content).toBe(
      'You are a university instructor who asked for a web app. Answer each question in one short plain sentence, using only who you are and the facts below. First say in `because`, in a few words, which fact or which words of your request settle the question, or that none do. When the facts do not say, answer exactly "You decide." with the note "facts do not say". When a question offers choices, and the facts or what you asked for settle it, whether they say so outright or it plainly follows from them (a number falls within a range, say), answer with that choice, word for word. Never answer with a choice that goes against the facts or what you asked for: if every choice does, answer null with the note "no choice fits". If the facts and what you asked for say nothing about the question, answer null with the note "facts do not say".',
    )
    for (const part of [
      `Facts about you:\n${WHO}`,
      'Facts about the app you asked for:\n- ',
      'I want to put up my times.',
      '15-minute slots.',
      'They can cancel.',
      'How long is a slot?',
      '"length"',
    ])
      expect(user(sent[0]!)).toContain(part)
    expect(sent[0]!.response_format).toMatchObject({
      type: 'json_schema',
      json_schema: {
        strict: true,
        schema: {
          properties: { answers: { required: ['length'], additionalProperties: false } },
        },
      },
    })
  })

  it('keeps every question in order with its note, across calls', async () => {
    const { gateway } = scripted(
      { a: unsaid, b: { answer: null, note: 'no choice fits' } },
      { c: fine(' Yes ') },
    )
    const p = make(gateway)
    expect(await p.answer([free('a'), choice('b', 'x', 'y')])).toEqual({
      a: 'You decide.',
    })
    expect(await p.answer([choice('c', 'No', 'Yes')])).toEqual({ c: 'Yes' })
    expect(p.asked).toEqual([
      { ask: 'a?', choices: null, answer: 'You decide.', note: 'facts do not say' },
      { ask: 'b?', choices: ['x', 'y'], answer: null, note: 'no choice fits' },
      { ask: 'c?', choices: ['No', 'Yes'], answer: 'Yes', note: null },
    ])
  })

  it.each(['yes', 'Yes.', 'Yes, please', 'You decide.'])(
    'asks once more about the choice "%s" answers, then leaves it blank',
    async (wrong) => {
      const { gateway, sent } = scripted(
        { c: fine(wrong), a: fine('Ann.') },
        { c: fine(wrong) },
      )
      const p = make(gateway)
      expect(await p.answer([choice('c', 'Yes', 'No'), free('a')])).toEqual({ a: 'Ann.' })
      expect(sent).toHaveLength(2)
      expect(user(sent[1]!)).toContain('"c"')
      expect(user(sent[1]!)).not.toContain('"a"')
      expect(p.asked[0]).toMatchObject({ answer: null, note: 'no choice fits' })
    },
  )

  it.each(['no choice fits', 'facts do not say'])(
    'leaves blank a choice that comes with the note "%s"',
    async (note) => {
      const { gateway, sent } = scripted({ c: { answer: 'Yes', note } })
      const p = make(gateway)
      expect(await p.answer([choice('c', 'Yes', 'No')])).toEqual({})
      expect(sent).toHaveLength(1)
      expect(p.asked[0]).toMatchObject({ answer: null, note })
    },
  )

  it('keeps "facts do not say" for "You decide." only', async () => {
    const { gateway } = scripted({
      a: { answer: '15 minutes.', note: 'facts do not say' },
      b: unsaid,
    })
    const p = make(gateway)
    await p.answer([free('a'), free('b')])
    expect(p.asked.map((one) => one.note)).toEqual([null, 'facts do not say'])
  })

  it('asks for the reason first, keeps it in `asked`, and sends none of it', async () => {
    const { gateway, sent } = scripted({
      c: { because: '25 students is under 30.', answer: 'Under 30', note: null },
      a: { because: 'none do', answer: 'You decide.', note: 'facts do not say' },
    })
    const p = make(gateway)
    expect(await p.answer([choice('c', 'Under 30', '30 to 100'), free('a')])).toEqual({
      c: 'Under 30',
      a: 'You decide.',
    })
    expect(p.asked.map((one) => one.because)).toEqual([
      '25 students is under 30.',
      'none do',
    ])
    const entry = (
      sent[0]!.response_format as {
        json_schema: {
          schema: {
            properties: {
              answers: { properties: { c: { properties: object; required: string[] } } }
            }
          }
        }
      }
    ).json_schema.schema.properties.answers.properties.c
    expect(Object.keys(entry.properties)).toEqual(['because', 'answer', 'note'])
    expect(entry.required).toEqual(['because', 'answer', 'note'])
  })

  // Seen live: asked for the instructor's email, the model wrote the string "null".
  it.each(['null', ' Null ', null])(
    'takes the word "%s" for no answer: "You decide." for free text, blank for a choice',
    async (word) => {
      const none = { answer: word, note: null }
      const { gateway } = scripted({ a: none, c: none })
      const p = make(gateway)
      expect(await p.answer([free('a'), choice('c', 'Yes', 'No')])).toEqual({
        a: 'You decide.',
      })
      expect(p.asked).toMatchObject([
        { answer: 'You decide.', note: 'facts do not say' },
        { answer: null, note: null },
      ])
    },
  )

  it('keeps "null" where it is one of the choices', async () => {
    const { gateway } = scripted({ c: fine('null') })
    expect(await make(gateway).answer([choice('c', 'null', 'zero')])).toEqual({
      c: 'null',
    })
  })

  it('takes the choice given the second time', async () => {
    const { gateway } = scripted({ c: fine('Maybe') }, { c: fine('No') })
    expect(await make(gateway).answer([choice('c', 'Yes', 'No')])).toEqual({ c: 'No' })
  })

  it('takes a null for a choice at once, with the note it came with', async () => {
    const { gateway, sent } = scripted({ c: { answer: null, note: 'facts do not say' } })
    const p = make(gateway)
    expect(await p.answer([choice('c', 'Yes', 'No')])).toEqual({})
    expect(sent).toHaveLength(1)
    expect(p.asked[0]).toMatchObject({ answer: null, note: 'facts do not say' })
  })

  it('asks once more for a missing id, then "You decide.", or blank for a choice', async () => {
    const { gateway, sent } = scripted({ a: fine('Ann.') }, {})
    const p = make(gateway)
    expect(await p.answer([free('a'), free('b'), choice('c', 'x')])).toEqual({
      a: 'Ann.',
      b: 'You decide.',
    })
    expect(sent).toHaveLength(2)
    expect(sent[1]!.response_format).toMatchObject({
      json_schema: { schema: { properties: { answers: { required: ['b', 'c'] } } } },
    })
    expect(p.asked.map((one) => one.answer)).toEqual(['Ann.', 'You decide.', null])
  })

  it('asks again for an entry that is not the shape', async () => {
    const { gateway } = scripted({ a: 'Ann.', b: fine('Bo.') }, { a: fine('Ann.') })
    expect(await make(gateway).answer([free('a'), free('b')])).toEqual({
      a: 'Ann.',
      b: 'Bo.',
    })
  })

  it('is down when it can be read neither time, and passes a down gateway on', async () => {
    const unread = scripted('I would say yes.')
    await expect(make(unread.gateway).answer([free('a')])).rejects.toBeInstanceOf(
      CheckerDown,
    )
    expect(unread.sent).toHaveLength(2)
    const down = scripted(new CheckerDown('gone'))
    await expect(make(down.gateway).answer([free('a')])).rejects.toThrow('gone')
  })

  it('asks nothing when there is nothing to ask', async () => {
    const { gateway, sent } = scripted({})
    expect(await make(gateway).answer([])).toEqual({})
    expect(sent).toEqual([])
  })
})

describe('a question with a guess under it', () => {
  it('is left blank when the facts do not say, as the page invites, and is still recorded', async () => {
    const { gateway } = scripted({ a: unsaid, b: unsaid })
    const person = make(gateway)
    const answers = await person.answer([{ ...free('a'), usual: 'one each' }, free('b')])
    // Where the product says nothing of a blank (a round's question), it is answered in words.
    expect(answers).toEqual({ b: 'You decide.' })
    expect(person.asked.map((one) => [one.answer, one.note])).toEqual([
      [null, 'facts do not say'],
      ['You decide.', 'facts do not say'],
    ])
  })

  it('is answered when they do', async () => {
    const { gateway } = scripted({ a: fine('15 minutes.') })
    expect(await make(gateway).answer([{ ...free('a'), usual: 'an hour' }])).toEqual({
      a: '15 minutes.',
    })
  })
})

describe('the list, read by someone who knows only their facts', () => {
  const FACTS = ['15-minute slots', 'they can cancel', 'one each', 'a list for the day']
  const line = (id: string, text: string) => ({
    id,
    about: 'students' as const,
    text,
    from: null,
    instead: null,
  })
  const LIST = [
    line('S1', 'Take a 30-minute slot.'),
    line('S2', 'Nobody can cancel.'),
    line('S3', 'Take as many as they like.'),
    line('S4', 'See them in blue.'),
  ]
  const NONE = { changed: {}, removed: [], added: [] }
  /** Which line holds each fact, then what the instructor makes of each line. */
  const reads = (
    held: Record<string, string | null>,
    against: Record<string, [number, string]> = {},
    about: Record<string, string> = {},
  ) => [
    JSON.stringify({
      held: Object.fromEntries(
        FACTS.map((_, n) => [
          `f${n + 1}`,
          { because: 'b', line: held[`f${n + 1}`] ?? null },
        ]),
      ),
    }),
    JSON.stringify({
      lines: Object.fromEntries(
        LIST.map(({ id }) => [
          id,
          { fact: against[id]?.[0] ?? null, instead: against[id]?.[1] ?? null },
        ]),
      ),
      missing: about,
    }),
  ]
  const reader = (...answers: string[]) => {
    const { gateway, sent } = scripted(...answers)
    const person = persona({ gateway, words: 'My times.', facts: FACTS, who: WHO })
    return { person, sent }
  }
  const ALL = { f1: 'S1', f2: 'S2', f3: 'S3', f4: 'S4' }

  it('says yes when nothing goes against a fact and every fact is there', async () => {
    const { person } = reader(...reads(ALL))
    expect(await person.list(LIST)).toEqual(NONE)
    expect(person.held()).toEqual(FACTS)
  })

  it('changes a line a fact contradicts, and adds a fact no line holds, in the fact’s own words', async () => {
    const { person } = reader(
      ...reads(
        { f2: 'S2', f3: 'S3' },
        { S1: [1, 'Take a 15-minute slot.'] },
        { f4: 'you' },
      ),
    )
    expect(await person.list(LIST)).toEqual({
      changed: { S1: 'Take a 15-minute slot.' },
      removed: [],
      added: [{ about: 'you', text: 'a list for the day' }],
    })
    // Read before its own edits: what our questions found, never what it put in.
    expect(person.held()).toEqual(['they can cancel', 'one each'])
  })

  it('volunteers nothing else: a line no fact speaks of is left, and so is one it rewrote for no fact', async () => {
    const [held, lines] = reads(ALL, {
      S4: [9, 'See them in red.'],
      S9: [1, 'x'],
    } as never)
    const { person } = reader(held!, lines!)
    expect(await person.list(LIST)).toEqual(NONE)
  })

  it('three edits at most in the whole conversation: the fourth is dropped, contradictions first', async () => {
    const against = { S1: [1, 'Take 15.'], S2: [2, 'They can cancel.'] } as never
    const { person } = reader(
      ...reads({}, against, { f3: 'students', f4: 'you' }),
      ...reads({}, { S3: [3, 'Take one.'] }),
    )
    expect(await person.list(LIST)).toEqual({
      changed: { S1: 'Take 15.', S2: 'They can cancel.' },
      removed: [],
      added: [{ about: 'students', text: 'one each' }],
    })
    expect(await person.list(LIST)).toEqual(NONE)
  })

  it('three lines against the facts is "That’s not it", with those facts and no other; never a missing one', async () => {
    const against = { S1: [1, 'a'], S2: [2, 'b'], S3: [3, 'c'] } as never
    const { person } = reader(...reads({}, against, { f4: 'you' }))
    expect(await person.list(LIST)).toEqual({
      ...NONE,
      wrong: '15-minute slots. they can cancel. one each.',
    })
  })

  it('says so twice at most, then puts right what it can', async () => {
    const against = { S1: [1, 'a'], S2: [2, 'b'], S3: [3, 'c'] } as never
    const { person } = reader(
      ...reads({}, against),
      ...reads({}, against),
      ...reads({}, against),
    )
    const said = [
      await person.list(LIST),
      await person.list(LIST),
      await person.list(LIST),
    ]
    expect(said.map((one) => one.wrong !== undefined)).toEqual([true, true, false])
    expect(said[2]!.changed).toEqual({ S1: 'a', S2: 'b', S3: 'c' })
    // What the first list held is what is kept.
    expect(person.held()).toEqual([])
  })

  it('is told to go by its facts alone, and is not told our guesses from its own words', async () => {
    const { person, sent } = reader(...reads(ALL))
    await person.list(LIST)
    const system = (sent[1]!.messages[0] as { content: string }).content
    expect(system).toMatch(/Go only by the numbered facts/)
    expect(user(sent[1]!)).toContain('1. 15-minute slots')
    expect(user(sent[1]!)).not.toMatch(/guess/i)
  })

  it('an answer that cannot be read is asked for once more, then is the checker’s fault', async () => {
    const [held, lines] = reads(ALL)
    expect(await reader(held!, 'not JSON', lines!).person.list(LIST)).toEqual(NONE)
    await expect(reader(held!, 'no', 'no').person.list(LIST)).rejects.toThrow(CheckerDown)
  })

  it('with no facts there is nothing to say, and nobody is asked', async () => {
    const { gateway, sent } = scripted()
    const person = persona({ gateway, words: 'x', facts: [], who: WHO })
    expect(await person.list(LIST)).toEqual(NONE)
    expect(sent).toEqual([])
  })
})
