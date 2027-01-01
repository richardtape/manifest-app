import { z } from 'zod/v4'
import { LIMITS } from '../api/progress.js'
import type { Check, Message, Model } from '../model/client.js'
import {
  alreadyKnown,
  gist,
  MOST,
  TOPICS,
  WHAT_WE_KNOW,
  worthAsking,
  type Dropped,
  type Question,
} from './asking.js'

/**
 * THE UNDERSTANDING AGENT (agents.md; walk-through moment 3): where each of the six things an app
 * turns on stands, the follow-up questions about the open ones, then a one-sentence restatement, a guess at who it is for with the words it guessed from, and
 * anything no blueprint can do. Every field is required (`choices` is null when there are
 * none), so a gateway that holds a schema strictly takes this one as it is.
 */
export const Understanding = z.object({
  // First, as strict output writes in this order: what is open is decided before what to ask.
  topics: z.array(
    z.object({
      topic: z.enum(TOPICS),
      state: z.enum(['said', 'usual', 'open', 'none']),
    }),
  ),
  questions: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        topic: z.enum(TOPICS),
        // Twice what one should run to, so that a long one is long and never cut.
        ask: z.string().min(1).max(400),
        choices: z.array(z.string().min(1).max(160)).max(4).nullable(),
        // Past USUAL_MOST it is refused, not cut: a tight ceiling here cuts mid-word (m189).
        usual: z.string().min(1).max(300),
      }),
    )
    .max(MOST.screen),
  // No ceiling: a strict schema's is a cut in the middle of a word (Live Poll, 2026-12-22: "you and,8").
  // One sentence is what the prompt asks for.
  restatement: z.string().min(1),
  audience: z.object({
    scale: z.enum(['solo', 'class', 'large_course', 'public']),
    burst: z.enum(['steady', 'synchronised']),
    from: z.string().max(80),
  }),
  // As many as there are (Rich, 2026-12-22): a fourth held out here was never said to anyone.
  cannot: z.array(z.string().min(1).max(320)),
})
type Answer = z.infer<typeof Understanding>
/** For somebody who will have mock-ups (draw/): what they said of how it looks, too. No ceiling, as above. */
const WithLooks = Understanding.extend({ looks: z.string().nullable() })
/**
 * What we made of it: the questions left to ask, and those dropped, with why, for us to learn from. `looks`: their own
 * words on how it looks, as they wrote them, or null.
 */
export type Understood = Answer & { looks: string | null; dropped: Dropped[] }

/** A question already put to them. `answer` null: they left it to us, and we go with `usual`. */
export interface Asked {
  ask: string
  answer: string | null
  usual: string
  /** What we offered, when their answer is one of them: "Use any of these" says nothing alone. */
  choices?: string[]
}

/** The longest guess: it is read in passing, under its question. */
const USUAL_MOST = 120

/** What the prompt adds for somebody who will have mock-ups. Nobody else's has a word of it. */
const LOOKS =
  'In "looks", copy the words of theirs that say how they want it to look or feel, such as a colour, a mood, a site they like, or something they do not want: one passage, exactly as they wrote it, and under 400 characters. null when they said nothing of that. We cannot open a site they name, and go by their words about it: never put that in "cannot".'

/** How a restatement begins, as the prompt shows it: never a restatement by itself (m188). */
const EXAMPLE = 'A page where your students'

const promptFor = (asksLooks: boolean) =>
  [
    'You help a university instructor describe a small web app they need. You are one of a team, and you always speak as "we".',
    'Read what they wrote.',
    'Six things decide what we build: who sees what, and when; who may do what, and who puts things in; what happens at the edges, when something is late, done twice, full, cancelled or changed; how many, how long and how often; what the instructor needs to do their job; and what is kept. For each, say whether they told us (said), there is a usual answer nobody would mind (usual), it does not arise (none), or it is open: two answers would give two different apps, and you cannot tell which they want.',
    `Ask only about what is open, the one that would change the app most first. Never ask something whose answer would undo what they said. Never ask how it looks${asksLooks ? ' (we ask that ourselves)' : ''}, or anything technical. When most people would give one of a few answers, offer two to four choices that cover them, the opposite included; otherwise offer none. Each choice says all of itself, so that it is clear without the others: "Text, a link or a file", never "Any of these". In "usual", say in a few words what we would do if they leave it to us.`,
    'Ask at most three questions at a time, each one short sentence ending in a question mark. "usual" is under 120 characters, and never a question. Never offer a choice like "something else": our page adds that itself.',
    WHAT_WE_KNOW,
    `Say back what you understood in one sentence, to them, beginning "${EXAMPLE}" and finishing with what they asked for. Say only what they asked for, and add nothing they did not say.`,
    'Guess who it is for, by how many people and these rough ceilings. scale: solo (just them, or them and a few colleagues: up to about 25), class (one course section: up to about 400), large_course (a large course, or several sections: up to about 5,000), public (anyone with the link, people outside UBC included). burst: synchronised when everyone arrives at once, as for a deadline or a class; steady otherwise. In "from", copy the few words of theirs you guessed from, exactly as they wrote them.',
    'In "cannot", list anything they asked for that we cannot do, such as sending marks to Canvas, emailing students, or reaching any other university system. Leave it empty when there is nothing.',
    ...(asksLooks ? [LOOKS] : []),
    'Never use technical words: say what people see and do.',
  ].join('\n')
export const UNDERSTANDING_PROMPT = promptFor(false)
export const UNDERSTANDING_WITH_LOOKS_PROMPT = promptFor(true)

/** Lower case, one kind of apostrophe, single spaces. */
export const plain = (text: string) =>
  text.toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim()
/** Without the quotes around it or the punctuation after it. */
export const bare = (text: string) =>
  plain(text)
    .replace(/^["'“”]+/, '')
    .replace(/["'“”.,;:!?]+$/, '')
    .trim()

/**
 * WHAT THE SCHEMA CANNOT SAY (F2 M3: every one of the 4B model's ten answers parsed, and
 * several were wrong). Each is a rule about form, never about meaning: reading intent out of
 * the model's text is what `agents.md` rule 3 forbids. So a restatement that invents a word
 * passes here; a question that is not a question, or a guess from words nobody wrote, does not.
 */
function checkedAgainst(theirs: string): Check<Answer> {
  return (understood) => {
    if (
      understood.topics.length !== TOPICS.length ||
      !TOPICS.every((topic) => understood.topics.some((t) => t.topic === topic))
    )
      return 'each of the six things must be said once'
    const ids = new Set(understood.questions.map((q) => q.id))
    if (ids.size !== understood.questions.length) return 'two questions share an id'
    for (const { ask, choices, usual } of understood.questions) {
      if (!ask.trim().endsWith('?') || ask.trim().split(/\s+/).length < 3)
        return 'a question is not a question'
      if (
        choices !== null &&
        (choices.length < 2 || new Set(choices.map(plain)).size !== choices.length)
      )
        return 'a choice is not a choice'
      if (tidied(usual) === '' || tidied(usual).endsWith('?'))
        return 'a guess is not a guess'
      if (tidied(usual).length > USUAL_MOST)
        return `a guess is longer than ${USUAL_MOST} characters`
    }
    if (understood.restatement.trim() === '') return 'no restatement'
    // m188 (A8's walk on 7100): our own example copied is none: the person would read our
    // words. However it is quoted, stopped or trailed off (the review's M2); a restatement of
    // theirs that trails off is still theirs (its I2: never refused for its ending alone).
    const said = plain(understood.restatement).replace(/^["'“”]+|["'“”.…\s]+$/g, '')
    if (said === plain(EXAMPLE)) return 'the restatement is our example'
    const from = bare(understood.audience.from)
    if (from === '' || !plain(theirs).includes(from))
      return 'the guess is not from their words'
    return null
  }
}

/**
 * WHAT A MODEL SAYS THEY WROTE, AS THEY WROTE IT; null for anything that is not in their words, so that nothing a model made
 * up is shown as theirs. Case, spaces and apostrophes may differ, as for `audience.from`; but whole words alone, and in
 * one of their texts.
 */
function theirOwn(said: string | null, theirs: string[]): string | null {
  // As it was copied; else without the quotes a model puts around it.
  for (const words of [plain(said ?? ''), bare(said ?? '')]) {
    // More than the box takes is none: cut, it could say the opposite.
    if (words === '' || words.length > LIMITS.sentence) return null
    const pattern = words
      .replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')
      .replaceAll(' ', '\\s+')
      .replaceAll("'", "['‘’]")
    const whole = new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, 'iu')
    for (const text of theirs) {
      const found = whole.exec(text)?.[0]
      if (found !== undefined) return found.length > LIMITS.sentence ? null : found
    }
  }
  return null
}

/** A guess as the page puts it in a sentence of its own: without its full stop. */
const tidied = (usual: string) => usual.trim().replace(/[\s.;,]+$/, '')

export const askedLine = ({ ask, answer, usual, choices }: Asked) =>
  answer !== null
    ? `- ${ask} ${answer}${choices === undefined ? '' : ` (chosen from: ${choices.join('; ')})`}`
    : `- ${ask} (left to us${usual === '' ? '' : `: ${usual}`})`

/** A list with no numbers: what a model says of it is never by one. */
export const listLines = (list: { about: string; text: string }[]) =>
  list.map(({ about, text }) => `- (${about}) ${text}`).join('\n')

/**
 * ONE READING OF ALL THEY HAVE SAID, as many times as our server asks for one (`api/intake.ts` holds
 * the rounds). The model proposes; our code drops what was asked before, what we know, and what is
 * not open; the second reader drops the rest that is poor; and the room left cuts from the end.
 * - `wrong`: what they said we got wrong, in order. It wins over everything before it, and has room
 *   of its own, whatever was asked (Rich).
 * - `restatement`: the first reading's, kept for good: written again, it lost what they had said.
 */
export async function understand(
  model: Model,
  input: {
    description: string
    asked: Asked[]
    restatement: string | null
    wrong: string[]
    /** The list they were reading when they said so, as they had left it. */
    list: { about: string; text: string }[]
    /** Whether they will have mock-ups (`Drawings.draws`). Absent or false: the model is asked nothing of looks. */
    asksLooks?: boolean
  },
): Promise<Understood> {
  const { description, asked, wrong, list, asksLooks = false } = input
  const told = [
    `What they wrote:\n${description}`,
    ...(asked.length === 0
      ? []
      : [`Their answers to our questions:\n${asked.map(askedLine).join('\n')}`]),
    ...(wrong.length === 0 || list.length === 0
      ? []
      : [`What we understood, line by line, as they read it:\n${listLines(list)}`]),
    ...(wrong.length === 0
      ? []
      : [
          `They read what we understood and said it is wrong, in these words. They are right: where these words differ from anything above, these win.\n${wrong.map((words) => `- ${words}`).join('\n')}`,
        ]),
  ]
  const user = [
    ...told,
    ...(asked.length === 0
      ? []
      : ['Those questions are settled: never ask one of them again, in any words.']),
    ...(wrong.length === 0
      ? []
      : [
          'Whatever their last words touch is open, unless those words settle it themselves.',
        ]),
  ].join('\n\n')
  const messages: Message[] = [
    {
      role: 'system',
      content: asksLooks ? UNDERSTANDING_WITH_LOOKS_PROMPT : UNDERSTANDING_PROMPT,
    },
    { role: 'user', content: user },
  ]
  // Their words are all they wrote, answered or put right: a guess may come from any of them.
  const theirs = [
    description,
    ...asked.flatMap(({ answer }) => (answer === null ? [] : [answer])),
    ...wrong,
  ]
  const check = checkedAgainst(theirs.join('\n'))
  const answer = asksLooks
    ? await model.complete('understanding', WithLooks, messages, check)
    : {
        ...(await model.complete('understanding', Understanding, messages, check)),
        looks: null,
      }

  const stateOf = (question: Question) =>
    answer.topics.find(({ topic }) => topic === question.topic)!.state
  const before = new Set(asked.map(({ ask }) => gist(ask)))
  const dropped: Dropped[] = []
  const left: Question[] = []
  for (const question of answer.questions) {
    const { ask } = question
    const state = stateOf(question)
    if (before.has(gist(ask))) dropped.push({ ask, why: 'repeated', by: 'us' })
    else if (alreadyKnown(ask)) dropped.push({ ask, why: 'known', by: 'us' })
    else if (state !== 'open')
      dropped.push({ ask, why: state === 'said' ? 'said' : 'does-not-matter', by: 'us' })
    else left.push({ ...question, usual: tidied(question.usual) })
    before.add(gist(ask))
  }
  const read = await worthAsking(model, told.join('\n\n'), left, asked.length)
  const room =
    wrong.length > 0 ? MOST.again : Math.min(MOST.screen, MOST.questions - asked.length)
  return {
    ...answer,
    restatement: input.restatement ?? answer.restatement,
    looks: theirOwn(answer.looks, theirs),
    questions: read.ask.slice(0, Math.max(0, room)),
    dropped: [...dropped, ...read.dropped],
  }
}
