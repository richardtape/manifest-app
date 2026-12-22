/**
 * The instructor who asked for the app, answering our product's questions from a fixed list
 * of facts. A choice is taken only word for word, and may be left blank, as the page allows:
 * a choice picked for it can reverse what was asked for.
 * It reads the list too, and VOLUNTEERS NOTHING: it puts right what a fact contradicts, adds a fact
 * no line holds in that fact's own words, and says yes to all else. Did it do more, a run would
 * measure the instructor and not our questions.
 */
import { z } from 'zod'
import type { Agreement, Question, Story } from '../../../scripts/walk/making.ts'
import { CheckerDown, type Gateway } from './gateway.ts'
import type { Asked } from './types.ts'

const SYSTEM =
  'You are a university instructor who asked for a web app. Answer each question in one short plain sentence, using only who you are and the facts below. First say in `because`, in a few words, which fact or which words of your request settle the question, or that none do. When the facts do not say, answer exactly "You decide." with the note "facts do not say". When a question offers choices, and the facts or what you asked for settle it, whether they say so outright or it plainly follows from them (a number falls within a range, say), answer with that choice, word for word. Never answer with a choice that goes against the facts or what you asked for: if every choice does, answer null with the note "no choice fits". If the facts and what you asked for say nothing about the question, answer null with the note "facts do not say".'

const NOTES = ['facts do not say', 'no choice fits'] as const
type Note = (typeof NOTES)[number]

const ANSWERS = z.object({ answers: z.record(z.unknown()) })
const ONE = z.object({
  because: z.string().nullish(),
  answer: z.string().nullable(),
  note: z.string().nullish(),
})

const LIST_SYSTEM =
  'You are a university instructor, checking a list of what people will be able to do in the web app you asked for. Go only by the numbered facts: they are all you have to say about it. For each line, give in `fact` the number of the fact it goes against, or null. A line goes against a fact only when both cannot be true of one app. A line that no fact speaks of goes against nothing, however odd you find it, and so does a line that only leaves something out. When a line goes against a fact, give in `instead` the same line changed only where the fact changes it, as one short plain sentence with nothing added; otherwise null. In `missing`, for each fact listed there, say only which part of the list it belongs in: students (what students can do), you (what you can do), or edges (when something is late, full, done twice, cancelled or changed).'

/** Edits in the whole conversation: never more than a person would make (the plan's limit). */
const MOST_EDITS = 3
/** Lines that go against the facts, for the whole list to be wrong (the plan's). */
const NOT_IT_FROM = 3
/** *That's not it* in the whole conversation. Ours: the plan sets none, and a run must end. */
const MOST_NOT_IT = 2

const HELD_SYSTEM =
  'You compare facts with a list of what people will be able to do in a web app. For each fact, give the id of the line that states it, whether in the same words or in others, or null when no line does. A line states a fact when somebody who built only what the line says would have built what the fact says. A line that is about the same thing and leaves the fact open does not state it. First say in `because`, in a few words, why.'

const ABOUT = ['students', 'you', 'edges'] as const

const nullable = (one: object) => ({ anyOf: [one, { type: 'null' }] })
const object = (properties: Record<string, object>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})
const jsonSchema = (name: string, schema: object) => ({
  type: 'json_schema',
  json_schema: { name, strict: true, schema },
})
/** A fact's key in an answer: `f1` is the first. */
const factKey = (n: number) => `f${n + 1}`
const numbered = (facts: string[]) =>
  facts.map((fact, n) => `${n + 1}. ${fact}`).join('\n')

/** An answer read by `schema`, asked for twice at most; then it is the checker that is down. */
async function readTwice<T>(
  gateway: Gateway,
  what: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  body: Parameters<Gateway['chat']>[0],
): Promise<T> {
  for (let n = 0; n < 2; n++) {
    const { message } = await gateway.chat(body)
    try {
      return schema.parse(JSON.parse(String(message.content)))
    } catch {
      // Asked again.
    }
  }
  throw new CheckerDown(`${what} could not be read, twice`)
}

/**
 * WHICH OF THE INSTRUCTOR'S FACTS A LIST HOLDS: did our questions find what they knew? The checker's
 * model names the line that states each, and code counts only a line that is there. It decides
 * nothing of whether an app works. Any lines can be read so: a plan's parts too.
 */
export async function factsHeld(o: {
  gateway: Gateway
  facts: string[]
  lines: { id: string; text: string }[]
}): Promise<{ fact: string; line: string }[]> {
  const { gateway, facts, lines } = o
  if (facts.length === 0 || lines.length === 0) return []
  const keys = facts.map((_, n) => factKey(n))
  const ids = lines.map(({ id }) => id)
  const one = z.object({ because: z.string().nullish(), line: z.string().nullable() })
  const entry = object({
    because: { type: 'string' },
    line: nullable({ type: 'string', enum: ids }),
  })
  const { held } = await readTwice(
    gateway,
    'which facts the list holds',
    z.object({ held: z.object(Object.fromEntries(keys.map((key) => [key, one]))) }),
    {
      messages: [
        { role: 'system', content: HELD_SYSTEM },
        {
          role: 'user',
          content: [
            `The facts, each answered under its key (f1 is the first):\n${numbered(facts)}`,
            `The lines:\n${lines.map(({ id, text }) => `${id}: ${text}`).join('\n')}`,
          ].join('\n\n'),
        },
      ],
      response_format: jsonSchema(
        'held',
        object({ held: object(Object.fromEntries(keys.map((key) => [key, entry]))) }),
      ),
    },
  )
  return facts.flatMap((fact, n) => {
    const line = held[factKey(n)]?.line ?? null
    return line !== null && ids.includes(line) ? [{ fact, line }] : []
  })
}

/** docs/stories.md's headings (`agents/stories.ts`): a test reads what our server writes. */
const HEADINGS: Record<string, Story['about']> = {
  'What your students can do': 'students',
  'What you can do': 'you',
  "When things don't go to plan": 'edges',
}

/** The list the app was built to, from its own code; null when it holds none. */
export function storiesFile(files: Record<string, string>): Story[] | null {
  const file = files['docs/stories.md']
  if (file === undefined) return null
  const stories: Story[] = []
  let about: Story['about'] | undefined
  for (const line of file.split('\n')) {
    if (line.startsWith('## ')) about = HEADINGS[line.slice(3)]
    const item = /^- (S\d+)\. (.+?)( \(our guess\))?$/.exec(line)
    if (item === null || about === undefined) continue
    const text = item[2]!
    const from = item[3] === undefined ? text : null
    stories.push({ id: item[1]!, about, text, from, instead: null })
  }
  return stories
}

/** The shape asked for: every id, and a choice only among its choices. */
function shape(questions: Question[]) {
  const entry = ({ choices }: Question) =>
    object({
      because: { type: 'string' },
      answer: nullable({ type: 'string', ...(choices?.length ? { enum: choices } : {}) }),
      note: nullable({ type: 'string', enum: NOTES }),
    })
  return jsonSchema(
    'answers',
    object({
      answers: object(Object.fromEntries(questions.map((q) => [q.id, entry(q)]))),
    }),
  )
}

/** The answers that came, by id; null when nothing of them can be read. */
function read(content: unknown): Record<string, unknown> | null {
  try {
    return ANSWERS.parse(JSON.parse(String(content))).answers
  } catch {
    return null
  }
}

interface Settled {
  answer: string | null
  note: Asked['note']
  because?: string
}

/** An answer as given, trimmed. The word "null" is no answer, unless it is a choice. */
function said(question: Question, answer: string | null): string | null {
  const words = answer?.trim() ?? null
  return words?.toLowerCase() === 'null' && !question.choices?.includes(words)
    ? null
    : words
}

/** What an entry answers, or undefined when it is still wanting. */
function settled(question: Question, entry: unknown): Settled | undefined {
  const parsed = ONE.safeParse(entry)
  if (!parsed.success) return undefined
  const answer = said(question, parsed.data.answer)
  const note = NOTES.find((one): one is Note => one === parsed.data.note) ?? null
  const why = parsed.data.because ? { because: parsed.data.because } : {}
  if (question.choices?.length) {
    // A note says why there is no answer: one that comes with a choice takes it back.
    if (answer === null || note !== null) return { answer: null, note, ...why }
    const chosen = question.choices.find((one) => one.trim() === answer)
    return chosen === undefined ? undefined : { answer: chosen, note: null, ...why }
  }
  if (!answer) return undefined
  const undecided = note === 'facts do not say' && /^you decide\b/i.test(answer)
  return { answer, note: undecided ? note : null, ...why }
}

/** What stands for a question that two answers did not settle. */
function givenUp(question: Question, entries: unknown[]): Settled {
  const came = entries.some((entry) => ONE.safeParse(entry).data?.answer != null)
  if (question.choices?.length)
    return { answer: null, note: came ? 'no choice fits' : null }
  // It said there was nothing to say, rather than nothing at all.
  const none = entries.some((entry) => {
    const parsed = ONE.safeParse(entry)
    return parsed.success && said(question, parsed.data.answer) === null
  })
  return { answer: 'You decide.', note: none ? 'facts do not say' : null }
}

export function persona(o: {
  gateway: Gateway
  words: string
  facts: string[]
  who: string
}): {
  answer(questions: Question[]): Promise<Record<string, string>>
  asked: Asked[]
  /** What it does with a list. */
  list(stories: Story[]): Promise<Agreement>
  /** The facts the FIRST list held, before any edit of its own; null while it has read none. */
  held(): string[] | null
} {
  const asked: Asked[] = []
  let firstHeld: string[] | null = null
  let editsLeft = MOST_EDITS
  let notItLeft = MOST_NOT_IT

  /** Which fact each line goes against, and where each missing fact belongs. */
  function reading(stories: Story[], missing: number[]) {
    const line = z.object({
      fact: z.number().nullable(),
      instead: z.string().nullable(),
    })
    const asks = object({
      fact: nullable({ type: 'integer', enum: o.facts.map((_, n) => n + 1) }),
      instead: nullable({ type: 'string' }),
    })
    const eachMissing = <T>(one: T) =>
      Object.fromEntries(missing.map((n) => [factKey(n), one]))
    const eachLine = <T>(one: T) => Object.fromEntries(stories.map(({ id }) => [id, one]))
    return readTwice(
      o.gateway,
      'what the instructor makes of the list',
      z.object({
        lines: z.object(eachLine(line)),
        // Where a fact is put is worth no app made again: with none said, under what you can do.
        missing: z.object(eachMissing(z.enum(ABOUT).catch('you'))),
      }),
      {
        messages: [
          { role: 'system', content: LIST_SYSTEM },
          {
            role: 'user',
            content: [
              `What you asked for, in your own words, so that you know what the facts are about:\n"${o.words}"`,
              `The facts:\n${numbered(o.facts)}`,
              `The list, each line answered under its id:\n${stories.map(({ id, text }) => `${id}: ${text}`).join('\n')}`,
              `Missing: ${missing.map((n) => `${factKey(n)} (fact ${n + 1})`).join(', ') || 'none'}`,
            ].join('\n\n'),
          },
        ],
        response_format: jsonSchema(
          'list',
          object({
            lines: object(eachLine(asks)),
            missing: object(eachMissing({ type: 'string', enum: ABOUT })),
          }),
        ),
      },
    )
  }

  async function ask(questions: Question[], again: boolean) {
    const { message } = await o.gateway.chat({
      messages: [
        { role: 'system', content: SYSTEM },
        {
          role: 'user',
          content: [
            `Facts about you:\n${o.who}`,
            `What you asked for, in your own words:\n"${o.words}"`,
            `Facts about the app you asked for:\n${o.facts.map((fact) => `- ${fact}`).join('\n')}`,
            `${again ? 'These questions still want an answer. A choice is copied exactly as written, or is null.' : 'The questions'}, each answered under its id:\n${JSON.stringify(
              questions.map(({ id, ask, choices }) => ({ id, ask, choices })),
              null,
              2,
            )}`,
          ].join('\n\n'),
        },
      ],
      response_format: shape(questions),
    })
    return read(message.content)
  }

  return {
    asked,
    held: () => firstHeld,
    async list(stories) {
      const nothing = { changed: {}, removed: [], added: [] }
      const held = await factsHeld({
        gateway: o.gateway,
        facts: o.facts,
        lines: stories,
      })
      firstHeld ??= held.map(({ fact }) => fact)
      if (o.facts.length === 0 || stories.length === 0 || editsLeft + notItLeft === 0)
        return nothing
      const missing = o.facts.flatMap((fact, n) =>
        held.some((one) => one.fact === fact) ? [] : [n],
      )
      const read = await reading(stories, missing)
      // Code holds it to its facts: a line that is there, against a fact that is one.
      const against = stories.flatMap(({ id, text }) => {
        const { fact, instead } = read.lines[id]!
        const words = instead?.trim() ?? ''
        return fact !== null && o.facts[fact - 1] !== undefined && words && words !== text
          ? [{ id, fact: fact - 1, words }]
          : []
      })
      if (against.length >= NOT_IT_FROM && notItLeft > 0) {
        notItLeft--
        const facts = [...new Set(against.map(({ fact }) => o.facts[fact]!))]
        return { ...nothing, wrong: `${facts.join('. ')}.` }
      }
      const changes = against.slice(0, editsLeft)
      editsLeft -= changes.length
      const added = missing
        // A fact that put a line right is in the list by it.
        .filter((n) => !changes.some(({ fact }) => fact === n))
        .slice(0, editsLeft)
        .map((n) => ({ about: read.missing[factKey(n)]!, text: o.facts[n]! }))
      editsLeft -= added.length
      return {
        changed: Object.fromEntries(changes.map(({ id, words }) => [id, words])),
        removed: [],
        added,
      }
    },
    async answer(questions) {
      if (questions.length === 0) return {}
      const first = await ask(questions, false)
      const got = new Map<Question, Settled>()
      const take = (from: Record<string, unknown> | null) => {
        for (const question of questions) {
          if (got.has(question)) continue
          const one = settled(question, from?.[question.id])
          if (one) got.set(question, one)
        }
      }
      take(first)
      const wanting = questions.filter((question) => !got.has(question))
      let second: Record<string, unknown> | null = null
      if (wanting.length) {
        second = await ask(wanting, true)
        // Answering "You decide." to everything would make the app without the facts.
        if (!first && !second)
          throw new CheckerDown('the persona could not be read, twice')
        take(second)
      }
      const answers: Record<string, string> = {}
      for (const question of questions) {
        const settledOn =
          got.get(question) ??
          givenUp(question, [first?.[question.id], second?.[question.id]])
        // The page says what a blank means: with nothing to say, it is left blank, as by a person.
        const blank =
          question.usual !== undefined && settledOn.note === 'facts do not say'
        const answer = blank ? null : settledOn.answer
        asked.push({
          ask: question.ask,
          choices: question.choices,
          ...settledOn,
          answer,
        })
        if (answer !== null) answers[question.id] = answer
      }
      return answers
    },
  }
}
