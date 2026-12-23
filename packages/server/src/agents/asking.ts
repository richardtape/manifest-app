import { z } from 'zod/v4'
import { ModelError, type Check, type Model } from '../model/client.js'

/**
 * HOW TO ASK WELL, IN ONE PLACE (asking better questions; Rich, 2026-12-21): the six things an app
 * turns on, what is never asked, the ceilings our code holds, and the second reader that drops a
 * poor question. Two answers to a good question would give two different apps, and we cannot tell
 * which they want. It names no kind of app: what is asked about one is the model's to see.
 */
export const TOPICS = ['sees', 'does', 'edges', 'amounts', 'instructor', 'kept'] as const
export type Topic = (typeof TOPICS)[number]

/**
 * RICH'S CEILINGS: questions a screen, rounds, and questions in all; `unread`, how many may be asked
 * when the second reader cannot be; `again`, how many more each *That's not it* may lead to. Limits,
 * never targets.
 */
export const MOST = { screen: 3, rounds: 6, questions: 15, unread: 8, again: 3 } as const

/**
 * For every prompt that may ask or plan. Rich's words: true of what an app can do on 2026-12-22
 * (FE-20, FE-32). Signing in is offered, never required of everyone.
 */
export const WHAT_WE_KNOW =
  "What we already know, so never ask it: the instructor is the person writing to you, and we know their CWL. People can sign in with CWL, and the app can show their names. An app can also have pages anyone can use without signing in, such as joining from a phone with a code. The instructor can let named colleagues or TAs in. The app can ask AI, make PowerPoint and spreadsheet files, show a QR code, and update everybody's screen as things happen. Sign-in cannot be limited to one class. The app's name and address are chosen later. The app cannot send email, or reach Canvas or any other university system."

/** A question's words, for telling one asked again: case, spacing and punctuation aside. */
export const gist = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

const KNOWN = /\b(?:cwl|netid|slug|sign in|log in)\b/
/** Somebody we do not know: how they sign in is a good question. */
const SOMEBODY_ELSE = /\b(?:tas?|assistants?|colleagues?|co ?instructors?)\b/

/**
 * WHETHER SOMEBODY SIGNS IN is a question (better apps, Task 3): how they do, and which account,
 * is known, but a page anyone can use is another app. Its forms: an alternative or nobody need,
 * however it is asked; and, unless it asks how, which or what, whether signing in is needed, or is
 * the way to get at something. Where unsure it is let through, for the second reader.
 */
const NEED_NOT = [
  /\b(?:sign|log) in\b.*\bor\b|\bor\b.*\b(?:sign|log) in\b/,
  /\bcwl\b.*\bor (?:just|only)\b/,
  /\b(?:without|anyone|anonymous|anonymously|guests?)\b.*\b(?:cwl|sign in|log in)\b/,
  /\b(?:cwl|sign in|log in)\b.*\b(?:without|anyone|anonymous|anonymously|guests?)\b/,
]
const ASKS_HOW = /^(?:how|which|what)\b/
const SIGNING_IN = /\b(?:cwl|sign in|log in)\b/
const WHETHER = [
  /\b(?:need|needs|needed|require|requires|required|must|have to|has to)\b/,
  /\b(?:cwl|sign in|log in) to (?:see|view|open|join|read|use|take|answer|vote)\b/,
]

/** Whether this asks if somebody need sign in at all. */
const needTheySignIn = (words: string) =>
  NEED_NOT.some((form) => form.test(words)) ||
  (!ASKS_HOW.test(words) &&
    SIGNING_IN.test(words) &&
    WHETHER.some((form) => form.test(words)))

/** The plainest questions we know the answer to, by form alone: the second reader judges the rest. */
export function alreadyKnown(ask: string): boolean {
  const words = gist(ask)
  return KNOWN.test(words) && !SOMEBODY_ELSE.test(words) && !needTheySignIn(words)
}

/** Why a question was not asked. `unread`: the second reader could not be, and enough were asked. */
export type Why =
  'said' | 'undoes' | 'known' | 'cannot' | 'does-not-matter' | 'repeated' | 'unread'
/** `by`: our own rules, or the second reader, whose call is worth what it drops (Task 8). */
export interface Dropped {
  ask: string
  why: Why
  by: 'us' | 'reader'
}

/** `usual`: what we go with if they leave it to us, as one short clause. */
export interface Question {
  id: string
  topic: Topic
  ask: string
  choices: string[] | null
  usual: string
}

const Verdicts = z.object({
  verdicts: z.array(
    z.object({
      id: z.string(),
      verdict: z.enum(['said', 'undoes', 'known', 'cannot', 'does-not-matter', 'ask']),
    }),
  ),
})

export const WORTH_ASKING_PROMPT = [
  'A university instructor described an app. A colleague of yours wants to ask them these questions. Instructors are busy, and a careless question spoils the app. For each, answer one word. said: they already told us. undoes: one of its answers would go against what they told us. known: it is in what we already know. cannot: it offers something we cannot do. does-not-matter: whatever they answered, people could do the same things. ask: none of these.',
  WHAT_WE_KNOW,
].join('\n')

/**
 * THE SECOND READER: a separate call, since a model judges its own questions poorly. `theirs` is all
 * they have told us; `asked`, how many questions they have been asked. When its answer cannot be had,
 * the first of the questions stand, up to the `MOST.unread`th they are asked, and none after it.
 */
export async function worthAsking(
  model: Model,
  theirs: string,
  questions: Question[],
  asked: number,
): Promise<{ ask: Question[]; dropped: Dropped[] }> {
  if (questions.length === 0) return { ask: [], dropped: [] }
  const everyOne: Check<z.infer<typeof Verdicts>> = ({ verdicts }) =>
    questions.every(({ id }) => verdicts.filter((v) => v.id === id).length === 1)
      ? null
      : 'every question needs one word, by its id'
  let read: z.infer<typeof Verdicts>
  try {
    read = await model.complete(
      'worth-asking',
      Verdicts,
      [
        { role: 'system', content: WORTH_ASKING_PROMPT },
        {
          role: 'user',
          content: [
            `What they told us:\n${theirs}`,
            `The questions:\n${questions
              .map(
                ({ id, ask, choices }) =>
                  `- ${id}: ${ask}${choices === null ? '' : ` (${choices.join(' / ')})`}`,
              )
              .join('\n')}`,
          ].join('\n\n'),
        },
      ],
      everyOne,
    )
  } catch (error) {
    if (!(error instanceof ModelError)) throw error
    const room = Math.max(0, MOST.unread - asked)
    return {
      ask: questions.slice(0, room),
      dropped: questions.slice(room).map(({ ask }) => ({ ask, why: 'unread', by: 'us' })),
    }
  }
  const verdictOf = (id: string) => read.verdicts.find((v) => v.id === id)!.verdict
  const ask: Question[] = []
  const dropped: Dropped[] = []
  for (const question of questions) {
    const verdict = verdictOf(question.id)
    if (verdict === 'ask') ask.push(question)
    else dropped.push({ ask: question.ask, why: verdict, by: 'reader' })
  }
  return { ask, dropped }
}
