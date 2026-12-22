/**
 * The instructor who asked for the app, answering our product's questions from a fixed list
 * of facts. A choice is taken only word for word, and may be left blank, as the page allows:
 * a choice picked for it can reverse what was asked for.
 */
import { z } from 'zod'
import type { Question } from '../../../scripts/walk/making.ts'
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

/** The shape asked for: every id, and a choice only among its choices. */
function shape(questions: Question[]) {
  const nullable = (one: object) => ({ anyOf: [one, { type: 'null' }] })
  const object = (properties: Record<string, object>) => ({
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  })
  const entry = ({ choices }: Question) =>
    object({
      because: { type: 'string' },
      answer: nullable({ type: 'string', ...(choices?.length ? { enum: choices } : {}) }),
      note: nullable({ type: 'string', enum: NOTES }),
    })
  return {
    type: 'json_schema',
    json_schema: {
      name: 'answers',
      strict: true,
      schema: object({
        answers: object(Object.fromEntries(questions.map((q) => [q.id, entry(q)]))),
      }),
    },
  }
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
} {
  const asked: Asked[] = []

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
        const { answer } = settledOn
        asked.push({ ask: question.ask, choices: question.choices, ...settledOn })
        if (answer !== null) answers[question.id] = answer
      }
      return answers
    },
  }
}
