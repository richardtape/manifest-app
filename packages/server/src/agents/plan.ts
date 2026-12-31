import { z } from 'zod/v4'
import type { Check, Message, Model } from '../model/client.js'
import { alreadyKnown, WHAT_WE_KNOW } from './asking.js'
import {
  applyChanges,
  changesRefused,
  RULES_ALONE,
  storiesMarkdown,
  thousands,
  Story,
  StoryChange,
  storyLine,
  StoryMarks,
} from './stories.js'
import type { Understood } from './understanding.js'

/**
 * THE PLAN AGENT (walk-through moment 5; F2 Task 9): what we would build, as a description
 * of the finished thing, in five rows; what we assumed; and at most two things only the
 * person knows; and `detail`, the long half, for whoever builds it, which the page keeps behind
 * a button. It runs on the person's agent session, and its answer is structured, never
 * free text (Decision 5).
 */
export const ROWS = ['studentsSee', 'youSee', 'itKeeps', 'whoGetsIn', 'ai'] as const
export type Row = (typeof ROWS)[number]

/**
 * THE MOST A PLAN AND ITS LIST MAY BE TOGETHER, as they are committed, in characters (Rich,
 * 2026-12-22: no working limit on a plan, only a hard check at about 128K). Refused and said, never
 * cut: about 32,000 tokens.
 */
export const PLAN_MOST = 128_000

/** Why these files are too long to keep together, or null. Never a word of them (`ModelError.reason`). */
export function tooLong(...files: string[]): string | null {
  const size = files.reduce((sum, file) => sum + file.length, 0)
  return size <= PLAN_MOST
    ? null
    : `the plan and its list come to ${thousands(size)} characters, and the most is ${thousands(PLAN_MOST)}: say it in fewer words, and leave out nothing they asked for`
}

/**
 * A row has no `max`: strict output holds one as it writes, and `row(400)` cut a sentence in the
 * middle that the builder never saw the rest of (Rich, 2026-12-22). The prompt keeps it short.
 */
const row = z.string().min(1)

/** What the model is asked for. Every field is required, for gateways that hold a schema strictly. */
export const PlanAnswer = z.object({
  studentsSee: row,
  youSee: row,
  itKeeps: row,
  whoGetsIn: row,
  /** Whether students must sign in to use it: the hand-over's words. Never in docs/plan.md. */
  studentsSignIn: z.boolean(),
  ai: row,
  assumed: z.array(z.string().min(1)),
  onlyYouKnow: z
    .array(z.object({ id: z.string().min(1).max(40), ask: z.string().min(1).max(200) }))
    .max(2),
  // Last, so the short rows are written first. No most of its own: `tooLong` alone.
  detail: z.string().min(1),
})

/**
 * THE PIECES AN APP MAY BE GIVEN (better apps, Task 7), by name and what each is for: those this app
 * lacks and can take. With none, the prompt and the schema say nothing of pieces. The change
 * planner's too.
 */
export interface Pieces {
  offered: { name: string; description: string }[]
}
export const NO_PIECES: Pieces = { offered: [] }

/** The answer's own field, asked for only when a piece is offered; last, as `detail` was. */
export const PIECES = { pieces: z.array(z.string()) }

type Asked<S extends z.ZodRawShape> = Omit<z.infer<z.ZodObject<S>>, 'detail'> & {
  detail?: string
  pieces?: string[]
}

/**
 * WHAT IS ASKED FOR, of a whole answer's fields: `pieces` too when one is offered, and no `detail` when
 * whoever will build it wants none. It is left out, never asked for empty. The change planner's too.
 */
export function fieldsAsked<S extends z.ZodRawShape>(
  whole: z.ZodObject<S>,
  wantsDetail: boolean,
  { offered }: Pieces,
): z.ZodType<Asked<S>> {
  // In the order they are written in, as an answer is.
  const fields: Record<string, z.ZodRawShape[string]> = {
    ...whole.shape,
    ...(offered.length === 0 ? {} : PIECES),
  }
  if (!wantsDetail) delete fields['detail']
  // Made by name, so no type can follow which fields are left.
  return z.object(fields) as unknown as z.ZodType<Asked<S>>
}

/** The names answered that were offered, each once: any other is dropped. Nothing when none was. */
export const piecesNamed = (
  { offered }: Pieces,
  answered: string[] | undefined,
): { pieces?: string[] } =>
  offered.length === 0
    ? {}
    : {
        pieces: offered
          .map(({ name }) => name)
          .filter((name) => answered?.includes(name) === true),
      }

/** What the planner is told of them; `before`, those the plan it corrects named. */
export function piecesPart({ offered }: Pieces, before: string[] = []): string {
  if (offered.length === 0) return ''
  const named = before.filter((name) => offered.some((piece) => piece.name === name))
  return [
    'Pieces an app like this can be given. In "pieces", answer the names of those this app needs, or none. Name a piece only if the app cannot do what they asked without it. Never write a piece\'s name in any other part.',
    ...offered.map(({ name, description }) => `- ${name}: ${description}`),
    ...(named.length === 0 ? [] : [`The plan so far names: ${named.join(', ')}.`]),
  ].join('\n')
}

/** What it is asked for when they have agreed a list: its changes first, and nothing to ask. */
const FromListAnswer = z.object({
  storyChanges: z.array(StoryChange),
  ...PlanAnswer.omit({ onlyYouKnow: true }).shape,
})

/**
 * The plan as it is kept and shown: with the rows a correction changed, which the screen marks; and
 * the list it keeps to, with the lines it altered. A plan with no list, or kept from before there
 * was one, has neither.
 */
export const Plan = PlanAnswer.extend({
  /** Absent only on a plan kept from before there was one. */
  detail: z.string().optional(),
  /** Absent on a plan kept from before it was asked, and on one read back from docs/plan.md. */
  studentsSignIn: z.boolean().optional(),
  /** The pieces it needs, by name: our server's to commit, never the page's. Absent when none was offered. */
  pieces: z.array(z.string()).optional(),
  changed: z.array(z.enum(ROWS)),
  /** A change's, when its detail differs from the agreement's: the lead's to know, never the page's. */
  detailChanged: z.literal(true).optional(),
  /** A change's, when there is nothing to do in the app: why, for the page to say in place of a Yes. */
  nothing: z.string().optional(),
  stories: z.array(Story).nullable().optional(),
  storyMarks: StoryMarks.optional(),
  /** A change's: which docs/stories.md it was planned from, by its hash. Our server's to read. */
  storiesFrom: z.string().optional(),
})
export type Plan = z.infer<typeof Plan>

/**
 * WHO GETS IN, HONESTLY (FE-20): there is no sign-in limited to a class, and a plan must
 * never promise one. The walk-through's own sentence, less what only its example knows.
 */
export const HONEST_WHO_GETS_IN =
  "Anyone with a CWL can sign in. We can't limit it to your class yet."
/** The same, for an app students use without signing in (Rich, 2026-12-22, word for word). */
const HONEST_WITHOUT_SIGN_IN =
  "Anyone with the link can use it. We can't limit it to your class yet."

/**
 * THE DETAIL (better apps, Task 1): the whole plan, for whoever builds it. The five rows stay the
 * short version the instructor reads; `NEVER_PAD` is about them, never this. The change planner's too.
 */
export const DETAIL_IS = [
  'In "detail", write the whole plan for the person who will build it: each screen and who sees it; how it looks and feels, with everything they said of it, in full; every rule, with what happens when it is broken; what is kept and for how long; what happens when many people act at once, when something fails, and when somebody comes back later. Leave out nothing they told us, except what they took out. Say which things are your own choice.',
  '"detail" is plain Markdown, and may use headings of level 3 and below. It may name screens, never files or code.',
  'Sign-in cannot be limited to one class, course or section, so "detail" never promises that either.',
  '"detail" is not one of the short parts: write it as long as it needs. Answer it whole every time, in step with the five parts.',
]

/** What `studentsSignIn` says. The change planner's too. */
export const SIGN_IN_IS =
  'In "studentsSignIn", answer true when students sign in with their CWL to use it, false when they use it without signing in, even if the instructor signs in; if some of what students do needs a sign-in and some does not, answer true. If you are not sure, answer true.'

/** What *Who gets in* says. The change planner's too, so a change asks no sign-in of an app without one. */
export const WHO_GETS_IN_IS =
  'Who gets in: say who signs in and who need not. Anyone with a CWL can sign in. We cannot limit it to one class, course or section yet, so never promise that; say what each person can see instead.'

/** What *AI* may come to: a larger model is asked for as a change is. */
export const LARGER_AI =
  'If they ask for a larger AI model, it is a change like any other, and "AI" then says so. An app that keeps health, government ID or financial records, or passwords, has no larger model: if they ask for one, change nothing for it, and say so in "assumed", in plain words.'
/**
 * The same for a change, whose app says itself whether there is one (`larger.ts`). "nothing" only when nothing
 * else was asked, or the rest would go unbuilt.
 */
export const LARGER_AI_CHANGE =
  'If they ask for a larger AI model, go by what you are told of this app. Where there is one for it, that is a change like any other, and "AI" then says so. Where there is none, change nothing for it, and say why, in plain words: in "nothing" if that is all they ask for, in "assumed" if they ask for more besides.'

const planIs = (wantsDetail: boolean) => [
  'You write the plan for a small web app a university instructor has described. You are one of a team, and you always speak as "we".',
  'Describe the finished thing, not how to build it, in five short parts: what their students see; what they, the instructor, see; what it keeps; who gets in; and AI.',
  WHO_GETS_IN_IS,
  SIGN_IN_IS,
  'AI: say whether it asks an AI model anything, and only if they asked for it.',
  LARGER_AI,
  ...(wantsDetail ? DETAIL_IS : []),
]
/** What keeps a short request short, now that nothing cuts a long one. The change planner's too. */
export const NEVER_PAD =
  'Say each of the five short parts in as few words as hold what they asked for, usually two to four sentences, and more only when what they asked for needs it. Never pad, and never leave out something they told us to keep it short.'
/** How many assumptions: as many as there are, which is few. */
export const ASSUMED_FEW = 'one short line each, usually three or fewer'

const PLAN_KEEPS = [
  NEVER_PAD,
  WHAT_WE_KNOW,
  'You are also given the guide to how apps like this are built, and the files it starts with. They are for you to know what we build on: never name a file, a tool or any code.',
  'When they correct the plan, change only what their correction asks for, and keep every other part word for word.',
  'Never use technical words: say what people see and do.',
]

/** With no list: they named it themselves, or began before there was one. */
const planPrompt = (wantsDetail: boolean) =>
  [
    ...planIs(wantsDetail),
    `In "assumed", say what we assumed, ${ASSUMED_FEW}, including an answer for each question they skipped.`,
    'In "onlyYouKnow", ask at most two questions only the instructor can answer, each one short sentence ending in a question mark. Ask nothing we could decide ourselves.',
    ...PLAN_KEEPS,
  ].join('\n')
export const PLAN_PROMPT = planPrompt(true)

/** From the list they agreed to, line by line: it holds the plan, and nothing is left to ask. */
const planFromListPrompt = (wantsDetail: boolean) =>
  [
    ...planIs(wantsDetail),
    'You are given what we agreed the app does, line by line. Never say anything that goes against a line. Ask nothing: put what is still undecided in assumed.',
    `In "assumed", say what we assumed that no line says, ${ASSUMED_FEW}.`,
    'In "storyChanges", answer nothing, unless they correct the plan. Then give each line their correction alters, by its id with its new words, or null words to take it out, and each line it adds, with a null id; leave every other line alone. Never write a line\'s id anywhere else.',
    RULES_ALONE,
    ...PLAN_KEEPS,
  ].join('\n')
export const PLAN_FROM_LIST_PROMPT = planFromListPrompt(true)

/**
 * A sign-in promised to one class, course or section: FE-20 says we cannot give it. *Only* reaches
 * the class within one sentence, unless somebody else signs in or joins on the way: *"Only the
 * presenter signs in; your students join with a code"* promises no such thing. *"Only people who
 * sign in from your class"* does. *"Only you can see the results, and your students vote"* is true
 * and replaced all the same: accepted, as it was before.
 */
const CLASS_ONLY = [
  /\b(only|just)\b(?:(?!\s-{1,2}\s|(?<!\bwho (?:(?:can|may|will) )?)\b(?:(?:sign|log)s? in|joins?)\b)[^.;—–]){0,40}?\b(your|the|their)\s+(own\s+)?(class|course|section|students|seminar|group)\b/i,
  /\b(enrolled|enrolment|enrollment)\b|(?<!\bno )\b(class list|roster)\b/i,
  /\brestrict\w*\b[^.]{0,40}\b(class|course|section)\b/i,
]

export const plainly = (text: string) => text.replace(/\s+/g, ' ').trim()

/** FE-20: a sign-in promised to one class becomes the honest sentence. */
export function honestWhoGetsIn(text: string): string {
  return CLASS_ONLY.some((promise) => promise.test(text)) ? HONEST_WHO_GETS_IN : text
}

/** A row's words, spacing and apostrophes aside. */
const said = (row: string) => plainly(row).replace(/’/g, "'")
/** A row whose first sentence is that anyone with a CWL signs in. */
const SIGNS_IN = /^anyone with a CWL can sign in\./i

/** What a plan says of who gets in, and whether students sign in when it says. */
interface GetsIn {
  whoGetsIn: string
  studentsSignIn?: boolean | undefined
}

/**
 * THE ANSWER, HONEST ABOUT WHO GETS IN. Both planners'; `before` is what the answer was written
 * from, latest first: none, for a first plan.
 * - **A row left as it was keeps what was agreed with it**, whatever the planner answered of signing
 *   in: a change of something else never opens an app, nor closes one. Where nothing was agreed of
 *   it, a *false* the row contradicts goes.
 * - **A row that promises a class** (FE-20) is rewritten: where students need not sign in, that
 *   anyone with the link can use it; else the honest sentence, and what was said of signing in goes.
 * - **The honest sentence beside *false*** is the first of those where a change wrote it, and in a
 *   first plan loses the *false*: we never open an app on a contradiction.
 */
export function honestly<T extends GetsIn>(answer: T, before: GetsIn[] = []): T {
  const same = before.find((was) => said(was.whoGetsIn) === said(answer.whoGetsIn))
  const row = same?.whoGetsIn ?? answer.whoGetsIn
  const promised = honestWhoGetsIn(row) !== row
  const contradicted = promised || SIGNS_IN.test(said(row))
  const signIn =
    same === undefined
      ? answer.studentsSignIn
      : (same.studentsSignIn ??
        (answer.studentsSignIn === false && contradicted
          ? undefined
          : answer.studentsSignIn))
  const kept = (whoGetsIn: string, studentsSignIn?: boolean): T => {
    const plan = { ...answer, whoGetsIn }
    delete plan.studentsSignIn
    return studentsSignIn === undefined ? plan : { ...plan, studentsSignIn }
  }
  const own = same === undefined && said(row) === HONEST_WHO_GETS_IN
  if (signIn === false && (promised || (own && before.length > 0)))
    return kept(HONEST_WITHOUT_SIGN_IN, false)
  if (promised) return kept(HONEST_WHO_GETS_IN)
  return kept(row, signIn === false && own ? undefined : signIn)
}

/**
 * MINORS m135 (F5b sitting 1's M7): a part of an app with no plan written down that the change does
 * not touch. Ours (Rich's *"approve, change on sight"*): we cannot see what it does from here, so
 * we say so rather than describe an app we would be guessing at, and build only the change.
 */
export const NOT_WRITTEN_DOWN = 'We don’t know this part yet: it was never written down.'

export const notWrittenDown = (text: string) =>
  text.replace(/\s+/g, ' ').trim().replace(/'/g, '’') === NOT_WRITTEN_DOWN

/** The rows whose words differ from `before`'s: a mark is a promise to the person. */
export function changedRows(
  plan: Record<Row, string>,
  before: Record<Row, string>,
): Row[] {
  return ROWS.filter((key) => plainly(plan[key]) !== plainly(before[key]))
}

/** Rules about form, never meaning (agents.md rule 3): a question is a question, a row has words. */
export const checked: Check<
  Omit<z.infer<typeof PlanAnswer>, 'onlyYouKnow' | 'detail'> & {
    /** Always there when it was asked for: its schema holds it to that. */
    detail?: string
    onlyYouKnow?: z.infer<typeof PlanAnswer>['onlyYouKnow']
  }
> = ({ onlyYouKnow = [], ...plan }) => {
  for (const key of ROWS) if (plainly(plan[key]) === '') return `an empty row: ${key}`
  if (plan.detail !== undefined && plainly(plan.detail) === '') return 'an empty detail'
  const ids = new Set(onlyYouKnow.map((q) => q.id))
  if (ids.size !== onlyYouKnow.length) return 'two questions share an id'
  for (const { ask } of onlyYouKnow)
    if (!ask.trim().endsWith('?') || ask.trim().split(/\s+/).length < 3)
      return 'a question is not a question'
  return null
}

export interface PlanInput {
  description: string
  restatement: string
  /** Each question asked, and their answer to it. */
  answers: Record<string, string>
  /** The questions they skipped: each becomes something we assumed. */
  skipped: string[]
  /** The blueprint's knowledge pack, as text. */
  knowledgePack: string
  /** The pieces it may be given; none, when absent. */
  pieces?: Pieces
  /** The paths the app starts with. */
  tree: string[]
  /** What we agreed the app does, a line each; null when there is no list. */
  stories: Story[] | null
  /**
   * Their own words on the list: the lines they took out, whether or not they then agreed to it; and
   * on one they went on without, the lines they typed and what they said we got wrong. Never that
   * list itself, which they did not agree to.
   */
  said?: { lines: string[]; removed: string[]; wrong: string[] }
  /** Who we guess it is for, and from which of their words. */
  audience?: Understood['audience']
  /** What they asked for that we cannot do, each once. */
  cannot?: string[]
  correction?: string
  previous?: Plan
  /** Whether whoever will build it wants the detail (`Builder.wantsDetail`): written, when absent. */
  wantsDetail?: boolean
}

/** The understanding prompt's ceilings, said to the planner in words. */
const FOR_WHOM: Record<Understood['audience']['scale'], string> = {
  solo: 'just them, or them and a few colleagues: up to about 25 people',
  class: 'one course section: up to about 400 people',
  large_course: 'a large course, or several sections: up to about 5,000 people',
  public: 'anyone with the link, people outside UBC included',
}
const ARRIVING: Record<Understood['audience']['burst'], string> = {
  steady: 'They arrive steadily, not all at once.',
  synchronised: 'Many arrive at once, as for a deadline or a class.',
}

const audienceLine = ({ scale, burst, from }: Understood['audience']) =>
  `Who we guess it is for, from their words "${from}": ${FOR_WHOM[scale]}. ${ARRIVING[burst]} This is our guess: where their own words differ, theirs win.`

export async function writePlan(model: Model, input: PlanInput): Promise<Plan> {
  const answered = Object.entries(input.answers)
  const pieces = input.pieces ?? NO_PIECES
  const wantsDetail = input.wantsDetail ?? true
  const theirs = (title: string, lines: string[] = []) =>
    lines.length === 0 ? '' : `${title}\n${lines.map((words) => `- ${words}`).join('\n')}`
  // A correction works on the list as the plan it corrects left it.
  const list = input.previous?.stories ?? input.stories
  // With the lines a correction took out since, and without any that is there again.
  const tookOut = [
    ...(input.said?.removed ?? []),
    ...(input.stories ?? [])
      .filter(({ id }) => list?.some((line) => line.id === id) === false)
      .map(({ text }) => text),
  ].filter((text) => list?.some((line) => line.text === text) !== true)
  const parts = [
    `What they wrote:\n${input.description}`,
    list === null
      ? `What we understood: ${input.restatement}`
      : `What we agreed the app does, line by line:\n${list.map(storyLine).join('\n')}`,
    answered.length === 0
      ? 'They answered none of our questions.'
      : `Their answers to our questions:\n${answered.map(([ask, answer]) => `- ${ask} ${answer}`).join('\n')}`,
    // With a list, each question they left to us is a line of it already.
    input.skipped.length === 0 || list !== null
      ? ''
      : `The questions they skipped (assume an answer for each):\n${input.skipped.map((ask) => `- ${ask}`).join('\n')}`,
    input.audience === undefined ? '' : audienceLine(input.audience),
    theirs(
      'What they asked for that we cannot do. Never promise any of it, in any part:',
      input.cannot,
    ),
    theirs('What they wrote themselves that the app does:', input.said?.lines),
    theirs(
      `What they took out. Never put any of it back, unless a line we agreed says it, in any part,${wantsDetail ? ' "detail" included,' : ''} even where what they first wrote asks for it:`,
      tookOut,
    ),
    theirs(
      'They read what we understood and said it is wrong, in these words. They are right: where these words differ from anything above, these win.',
      input.said?.wrong,
    ),
    `How apps like this are built:\n${input.knowledgePack}`,
    `The files it starts with:\n${input.tree.join('\n')}`,
    piecesPart(pieces, input.previous?.pieces),
  ]
  const correction = input.previous === undefined ? undefined : input.correction
  if (correction !== undefined) {
    // Which rows and lines changed last time is ours, not the model's to repeat; the list is above.
    const ours = [
      'storiesFrom',
      'changed',
      'pieces',
      'stories',
      'storyMarks',
      ...(list === null ? [] : ['onlyYouKnow']),
      ...(wantsDetail ? [] : ['detail']),
    ]
    const previous = JSON.stringify(
      input.previous,
      (key, value: unknown) => (ours.includes(key) ? undefined : value),
      2,
    )
    parts.push(`The plan so far:\n${previous}`, `Their correction: ${correction}`)
  }
  const messages: Message[] = [
    {
      role: 'system',
      content: (list === null ? planPrompt : planFromListPrompt)(wantsDetail),
    },
    { role: 'user', content: parts.filter((part) => part !== '').join('\n\n') },
  ]
  /** The rows marked are the rows whose words changed: a mark is a promise to the person. */
  const kept = <T extends Record<Row, string> & { pieces?: string[] }>(answer: T) => {
    const previous = input.previous
    const plan = honestly<T & { pieces?: string[]; studentsSignIn?: boolean }>(
      { ...answer, ...piecesNamed(pieces, answer.pieces) },
      previous === undefined ? [] : [previous],
    )
    return { ...plan, changed: previous === undefined ? [] : changedRows(plan, previous) }
  }
  if (list === null) {
    const answer = await model.complete(
      'plan',
      fieldsAsked(PlanAnswer, wantsDetail, pieces),
      messages,
      (plan) => checked(plan) ?? tooLong(planMarkdown('', { ...plan, changed: [] }, {})),
    )
    const onlyYouKnow = answer.onlyYouKnow.filter(({ ask }) => !alreadyKnown(ask))
    return kept({ ...answer, onlyYouKnow })
  }
  const { storyChanges, ...answer } = await model.complete(
    'plan',
    fieldsAsked(FromListAnswer, wantsDetail, pieces),
    messages,
    (plan) =>
      checked(plan) ??
      (correction === undefined && plan.storyChanges.length > 0
        ? 'a change to the lines they agreed to, which nobody asked for'
        : changesRefused(list, plan.storyChanges)) ??
      tooLong(
        planMarkdown('', { ...plan, onlyYouKnow: [], changed: [] }, {}),
        storiesMarkdown('', applyChanges(list, plan.storyChanges).stories),
      ),
  )
  const { stories, ...storyMarks } = applyChanges(list, storyChanges, correction)
  return { ...kept({ ...answer, onlyYouKnow: [] }), stories, storyMarks }
}

/** docs/plan.md's headings: ours, as the plan screen's are. */
export const HEADINGS: Record<Row, string> = {
  studentsSee: 'What students see',
  youSee: 'What you see',
  itKeeps: 'What it keeps',
  whoGetsIn: 'Who gets in',
  ai: 'AI',
}

/** One line, which can never open a heading, a list or a quotation. */
function line(text: string): string {
  const flat = plainly(text)
  return /^([#>*+-]|\d+[.)])/.test(flat) ? `\\${flat}` : flat
}

/** `line`'s escape, undone: what was written, read back. */
const unline = (text: string) => text.replace(/^\\(?=[#>*+-]|\d+[.)])/, '')

/** How many things only they know: said in words, as F2 said one and two. */
const COUNTED = [
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
]
const counted = (n: number) =>
  `## ${COUNTED[n - 1] ?? String(n)} ${n === 1 ? 'thing' : 'things'} only you know`

const CHANGES = '## Changes since we first agreed'
const NOT_ANSWERED = 'Not answered yet.'
/** The last section: everything after it is the detail, whatever its lines look like. */
const IN_DETAIL = '## In detail'

/**
 * A plan edited by hand, without its detail: that is the last section, and holds any line, so nothing after its
 * heading can be told from it.
 */
export function withoutItsDetail(markdown: string): string {
  const at = markdown.search(/^##[ \t]+In detail[ \t]*\r?$/im)
  return at === -1 ? markdown : markdown.slice(0, at)
}

/** One change since the plan was first agreed (F4 Decision 7): when, and their own words. */
export interface PlanChange {
  /** As it is written: "28 September 2026". */
  at: string
  words: string
}

/**
 * THE AGREED PLAN, AS `docs/plan.md` (walk-through D6): deterministic, so the same plan and
 * answers always make the same file. Any agent that ever works on the app reads it.
 */
export function planMarkdown(
  title: string,
  plan: Plan,
  onlyYouKnowAnswers: Record<string, string>,
  changes: PlanChange[] = [],
): string {
  const out = [
    `# ${line(title)}: the plan we agreed`,
    '',
    'Read it as a description of the finished thing, not as instructions.',
    '',
  ]
  for (const key of ROWS) out.push(`## ${HEADINGS[key]}`, '', line(plan[key]), '')
  if (plan.assumed.length > 0)
    out.push('## Things we assumed', '', ...plan.assumed.map((a) => `- ${line(a)}`), '')
  if (plan.onlyYouKnow.length > 0) {
    out.push(counted(plan.onlyYouKnow.length), '')
    for (const { id, ask } of plan.onlyYouKnow) {
      const answer = onlyYouKnowAnswers[id]?.trim()
      out.push(
        `- ${line(ask)}`,
        `  ${answer === undefined || answer === '' ? NOT_ANSWERED : line(answer)}`,
      )
    }
    out.push('')
  }
  // F4 Decision 7: the agreement as it now stands, and each change to it, in their words.
  if (changes.length > 0)
    out.push(CHANGES, '', ...changes.map((c) => `- ${line(`${c.at}: ${c.words}`)}`), '')
  // Last and verbatim, so it may hold any line at all, and reads back exactly as it was given.
  if (plan.detail !== undefined && plainly(plan.detail) !== '')
    out.push(IN_DETAIL, '', plan.detail, '')
  return out.join('\n')
}

/**
 * DOCS/PLAN.MD, READ BACK (F4 Decision 7): the inverse of `planMarkdown`. The questions only they
 * know come back apart from the parts, with their answers: settled, never asked again (S1: M5).
 * The file does not carry a question's id, so each is named by its place (`q1`, `q2`…). A file
 * that `planMarkdown` would not write again, byte for byte, is one someone edited by hand: null.
 * A file written before there was a detail has none.
 */
export function readPlanMarkdown(markdown: string): {
  title: string
  plan: Plan
  answers: Record<string, string>
  changes: PlanChange[]
} | null {
  const lines = markdown.split('\n')
  let at = 0
  const next = () => lines[at++]
  const blank = () => next() === ''

  const heading = /^# (.+): the plan we agreed$/.exec(next() ?? '')?.[1]
  if (heading === undefined || !blank()) return null
  const title = unline(heading)
  if (next() !== 'Read it as a description of the finished thing, not as instructions.')
    return null
  if (!blank()) return null
  const rows: Partial<Record<Row, string>> = {}
  for (const key of ROWS) {
    if (next() !== `## ${HEADINGS[key]}` || !blank()) return null
    const text = next()
    if (text === undefined || text === '' || !blank()) return null
    rows[key] = unline(text)
  }
  /** A list's items, each `- ` and its text, until a blank line. */
  const items = () => {
    const found: string[] = []
    while (lines[at]?.startsWith('- ')) found.push(unline(next()!.slice(2)))
    return blank() ? found : null
  }
  let assumed: string[] = []
  if (lines[at] === '## Things we assumed') {
    at++
    const list = blank() ? items() : null
    if (list === null) return null
    assumed = list
  }
  const onlyYouKnow: { id: string; ask: string }[] = []
  const answers: Record<string, string> = {}
  if (/^## \w+ things? only you know$/.test(lines[at] ?? '')) {
    at++
    if (!blank()) return null
    while (lines[at]?.startsWith('- ')) {
      const id = `q${onlyYouKnow.length + 1}`
      onlyYouKnow.push({ id, ask: unline(next()!.slice(2)) })
      const answer = next()
      if (answer === undefined || !answer.startsWith('  ')) return null
      if (answer !== `  ${NOT_ANSWERED}`) answers[id] = unline(answer.slice(2))
    }
    if (!blank()) return null
  }
  const changes: PlanChange[] = []
  if (lines[at] === CHANGES) {
    at++
    const list = blank() ? items() : null
    if (list === null) return null
    for (const item of list) {
      const split = /^(.+?): (.+)$/.exec(item)
      if (split === null) return null
      changes.push({ at: split[1]!, words: split[2]! })
    }
  }
  let detail: string | undefined
  if (lines[at] === IN_DETAIL) {
    at++
    if (!blank()) return null
    // All that is left, but for the file's own last line end.
    detail = lines.slice(at, -1).join('\n')
  }
  const plan: Plan = {
    ...(rows as Record<Row, string>),
    assumed,
    onlyYouKnow,
    ...(detail === undefined ? {} : { detail }),
    changed: [],
  }
  // Only what we would write again, byte for byte, is ours: anything else was edited by hand.
  return planMarkdown(title, plan, answers, changes) === markdown
    ? { title, plan, answers, changes }
    : null
}
