import { z } from 'zod/v4'
import { LIMITS } from '../api/progress.js'
import type { Check, Message, Model } from '../model/client.js'
import { WHAT_WE_KNOW } from './asking.js'
import { askedLine, bare, listLines, plain, type Asked } from './understanding.js'

/**
 * WHAT PEOPLE WILL BE ABLE TO DO, A LINE EACH (asking better questions; Rich, 2026-12-21): the list
 * the instructor checks before anything has a name, saved in the app as `docs/stories.md`, which the
 * plan, the builder and every later change work from. A model writes it and proposes changes to it;
 * the numbers, whose words a line is, and what may change are our code's.
 */
export const ABOUT = ['students', 'you', 'edges'] as const

/** The three headings: Rich's words, on the page (`words.ts`) and in the file. */
export const STORY_HEADINGS: Record<(typeof ABOUT)[number], string> = {
  students: 'What your students can do',
  you: 'What you can do',
  edges: "When things don't go to plan",
}

/**
 * NO LIMIT ON A LINE, OR ON HOW MANY (Rich, 2026-12-22): strict output holds a `max` as it writes, so
 * one here would cut a sentence, or drop a line, and nobody would be told. What keeps a list short is
 * the prompt; what keeps it possible is `LIST_MOST`, checked by code, which refuses and says why.
 */
export const LIST_MOST: number = LIMITS.list

export const Story = z.object({
  id: z.string().regex(/^S\d+$/),
  about: z.enum(ABOUT),
  text: z.string().min(1),
  /** Their words it comes from; null: our guess. A line they wrote is its own. */
  from: z.string().nullable(),
  /** Their earlier words it departs from. */
  instead: z.string().nullable(),
})
export type Story = z.infer<typeof Story>

/** What the person did to the list: each line's new words by its id, lines out, lines added. */
export interface Edits {
  changed: Record<string, string>
  removed: string[]
  added: { about: Story['about']; text: string }[]
}

/** What a change altered of the list: the lines, by id, and the words of those taken out. */
export const StoryMarks = z.object({
  changed: z.array(z.string()),
  removed: z.array(z.string()),
})

/** `id` null: a new line. `text` null: the line taken out. */
export const StoryChange = z.object({
  id: z.string().nullable(),
  about: z.enum(ABOUT),
  text: z.string().min(1).nullable(),
})
export type StoryChange = z.infer<typeof StoryChange>

const LINE = Story.omit({ id: true })
const linesFrom = (fewest: number) => z.object({ stories: z.array(LINE).min(fewest) })

/** Why a list is too long to keep, or null. */
export function listTooLong(lines: { text: string }[]): string | null {
  const size = lines.reduce((sum, { text }) => sum + text.length, 0)
  return size <= LIST_MOST
    ? null
    : `the list comes to ${thousands(size)} characters, and the most is ${thousands(LIST_MOST)}: say it in fewer words, and leave out nothing they asked for`
}
export const thousands = (n: number) => n.toLocaleString('en-CA')

const TEAM = 'You are one of a team, and you always speak as "we".'
const PLAINLY = 'Never use technical words: say what people see and do.'

/**
 * A RULE ABOUT NAMES OR PRIVACY STANDS ALONE (Rich, 2026-12-23): taking out "Hide an unsuitable
 * response …, where names are never shown" took the rule out with the feature, and nobody was told.
 * In the words of everyone who writes a line of the list.
 */
export const RULES_ALONE =
  'A rule about names, or about what stays private and from whom, is always a line of its own, never part of a line about something else: "Nobody sees who added a song." So when what somebody can do is taken out, the rule stays.'

export const STORIES_PROMPT = [
  TEAM,
  'Write what people will be able to do in this app, as lines the instructor will check: as few as say what they asked, usually six or seven, and more only when what they wrote needs it. Never pad. Each line is one thing somebody could watch happen, in one plain sentence, usually of 25 words or fewer: "Add one song to the class playlist." Say who sees what and when wherever it matters, and what somebody is told when they cannot do something. Put it under students, you (the instructor), or edges, for when something is late, done twice, full, cancelled or changed. Cover everything they told us, each answer to our questions too: where they chose several things, a line names them all. In "from", copy the few words of theirs it comes from, exactly; when it is our guess, or a question they left to us, answer null. If an answer of theirs goes against what they wrote at first, follow the answer, and copy the earlier words into "instead". Never add a feature they did not ask for, and never promise anything we cannot do.',
  RULES_ALONE,
  WHAT_WE_KNOW,
  PLAINLY,
].join('\n')

export const REVISE_PROMPT = [
  'A university instructor is checking a list of what people will be able to do in a small web app, a line each, and has changed some of the lines.',
  TEAM,
  'The lines marked as theirs are what they want, exactly as they wrote them: never change one. In "changes", answer only what must change in the other lines so that none goes against theirs: the line by its id with its new words, or null words to take it out. Add a line, with a null id, only when one of theirs cannot happen without it. Most edits change nothing else: then answer no changes.',
  'Each line is one thing somebody could watch happen, in one plain sentence, usually of 25 words or fewer.',
  RULES_ALONE,
  'In "cannot", give each line of theirs that asks for something we cannot do, by its id, and what that is in a few words that finish the sentence "One thing we can\'t do yet: ". Leave it empty when there is nothing.',
  WHAT_WE_KNOW,
  PLAINLY,
].join('\n')

const numberOf = (id: string) => Number(id.slice(1))
/** The number after the highest in use, so no line of a list is ever given another's. */
const after = (stories: Story[]) =>
  Math.max(0, ...stories.map((story) => numberOf(story.id))) + 1

/** Under their headings, in order: as the page shows them and the file holds them. */
const inOrder = <T extends { about: Story['about'] }>(lines: T[]): T[] =>
  ABOUT.flatMap((about) => lines.filter((line) => line.about === about))

/** A quotation of theirs without the marks round it, or null when they never wrote it. */
function quoted(words: string | null, theirs: string): string | null {
  if (words === null) return null
  const said = bare(words)
  return said !== '' && plain(theirs).includes(said)
    ? words.trim().replace(/^["“”]+|["“”]+$/g, '')
    : null
}

/** `S3 (…): text`, as the plan's prompt and a change's are given the list. */
export const storyLine = ({ id, about, text }: Story) => `- ${id} (${about}): ${text}`

/**
 * THE LIST, WRITTEN: the first time, and again after *That's not it*, when `kept` (every line they
 * wrote themselves) comes back word for word, and `removed` (lines they took out) never does. `list`
 * is the one they were reading, as they had left it: a line of it written again as it was is the same
 * line, its number and where it came from kept, and no number of it is ever another line's. A
 * quotation that is not theirs makes the line a guess; it never refuses the answer.
 */
export async function writeStories(
  model: Model,
  input: {
    description: string
    asked: Asked[]
    cannot: string[]
    wrong: string[]
    kept: Story[]
    removed: string[]
    list: Story[]
  },
): Promise<Story[]> {
  const { description, asked, cannot, wrong, kept, removed, list } = input
  const others = list.filter(({ id }) => !kept.some((line) => line.id === id))
  const listed = (title: string, lines: string[]) =>
    lines.length === 0 ? [] : [`${title}\n${lines.join('\n')}`]
  const messages: Message[] = [
    { role: 'system', content: STORIES_PROMPT },
    {
      role: 'user',
      content: [
        `What they wrote:\n${description}`,
        ...listed('Their answers to our questions:', asked.map(askedLine)),
        ...listed(
          'What they asked for that we cannot do, so no line says it:',
          cannot.map((thing) => `- ${thing}`),
        ),
        ...listed(
          'The lines they were reading when they said what comes next. Write again, word for word, every one of these that their words do not touch.',
          others.length === 0 ? [] : [listLines(others)],
        ),
        ...listed(
          'They read an earlier list and said it is wrong, in these words. They are right: where these words differ from anything above, these win.',
          wrong.map((words) => `- ${words}`),
        ),
        ...listed(
          'Lines they wrote themselves. They stay as they are: do not write them again, and write nothing that goes against them.',
          kept.map(({ text }) => `- ${text}`),
        ),
        ...listed(
          'Lines they took out: never write one of them again.',
          removed.map((text) => `- ${text}`),
        ),
      ].join('\n\n'),
    },
  ]
  const { stories } = await model.complete(
    'stories',
    linesFrom(kept.length > 0 ? 0 : 1),
    messages,
    ({ stories }) =>
      stories.some(({ text }) => text.trim() === '')
        ? 'a blank line'
        : listTooLong([...kept, ...stories]),
  )
  const answers = asked.flatMap(({ answer }) => (answer === null ? [] : [answer]))
  const theirs = [description, ...answers, ...wrong].join('\n')
  // What a line departs from is what they first wrote; put right since, an answer of theirs too.
  const earlier = [description, ...(wrong.length > 0 ? answers : [])].join('\n')
  let next = after([...kept, ...list])
  const again = new Map(others.map((line) => [line.text, line]))
  const written = inOrder(stories).map((line): Story => {
    const text = line.text.trim()
    const before = again.get(text)
    // Once: the same words written twice are two lines.
    if (before !== undefined && again.delete(text)) return before
    return {
      id: `S${next++}`,
      about: line.about,
      text,
      from: quoted(line.from, theirs),
      instead: quoted(line.instead, earlier),
    }
  })
  return inOrder([...kept, ...written])
}

/** A line whose words are its own source is theirs: typed by them, this time or before. */
const isTheirs = (story: Story) => story.from === story.text

/** THE PERSON'S EDITS: their words exactly as typed, trimmed only. `theirs`: every line they have written. */
export function applyEdits(
  stories: Story[],
  edits: Edits,
): { stories: Story[]; theirs: string[] } {
  const typed = (id: string, about: Story['about'], words: string): Story => {
    const text = words.trim()
    return { id, about, text, from: text, instead: null }
  }
  const kept = stories
    .filter((story) => !edits.removed.includes(story.id))
    .map((story) => {
      const words = edits.changed[story.id]?.trim()
      return words === undefined || words === story.text
        ? story
        : typed(story.id, story.about, words)
    })
  const next = after(stories)
  const edited = inOrder([
    ...kept,
    ...edits.added.map(({ about, text }, n) => typed(`S${next + n}`, about, text)),
  ])
  return { stories: edited, theirs: edited.filter(isTheirs).map(({ id }) => id) }
}

/** Why a model's changes cannot be used, or null: by form alone, and never a word of theirs or its own. */
export function changesRefused(stories: Story[], changes: StoryChange[]): string | null {
  const ids = changes.flatMap(({ id }) => (id === null ? [] : [id]))
  if (ids.some((id) => !stories.some((story) => story.id === id)))
    return 'a change to a line that is not there'
  if (new Set(ids).size !== ids.length) return 'two changes to one line'
  if (changes.some(({ id, text }) => id === null && text === null))
    return 'a new line with no words'
  if (changes.some(({ text }) => text !== null && text.trim() === ''))
    return 'a blank line'
  const out = changes.filter(({ id, text }) => id !== null && text === null).length
  if (out === stories.length && !changes.some(({ id }) => id === null))
    return 'every line taken out'
  const long = listTooLong(applyChanges(stories, changes).stories)
  if (long !== null) return long
  return null
}

/**
 * A MODEL'S CHANGES, MADE: which lines changed or are new (by id), and the words of those taken out.
 * `from`: their words that asked for it, or null when it only follows from something else.
 */
export function applyChanges(
  stories: Story[],
  changes: StoryChange[],
  from: string | null = null,
): { stories: Story[]; changed: string[]; removed: string[] } {
  const changed: string[] = []
  const removed: string[] = []
  const written = (id: string, about: Story['about'], text: string): Story => {
    changed.push(id)
    return { id, about, text, from, instead: null }
  }
  const kept = stories.flatMap((story) => {
    const change = changes.find(({ id }) => id === story.id)
    if (change === undefined || change.text?.trim() === story.text) return [story]
    if (change.text !== null) return [written(story.id, story.about, change.text.trim())]
    removed.push(story.text)
    return []
  })
  const next = after(stories)
  const added = changes
    .flatMap(({ id, about, text }) =>
      id === null && text !== null ? [{ about, text }] : [],
    )
    .map(({ about, text }, n) => written(`S${next + n}`, about, text.trim()))
  return { stories: inOrder([...kept, ...added]), changed, removed }
}

const Revised = z.object({
  changes: z.array(StoryChange),
  cannot: z.array(z.object({ id: z.string(), what: z.string().min(1).max(160) })),
})

/** WHAT THEIR EDITS FORCE ON THE OTHER LINES, and which of theirs we cannot do. Never a change to theirs. */
export async function reviseStories(
  model: Model,
  {
    description,
    stories,
    theirs,
  }: { description: string; stories: Story[]; theirs: string[] },
): Promise<z.infer<typeof Revised>> {
  const check: Check<z.infer<typeof Revised>> = ({ changes, cannot }) =>
    changesRefused(stories, changes) ??
    (changes.some(({ id }) => id !== null && theirs.includes(id))
      ? 'a change to a line that is theirs'
      : cannot.some(({ id }) => !theirs.includes(id))
        ? 'a line we cannot do that is not one of theirs'
        : null)
  return model.complete(
    'stories-revise',
    Revised,
    [
      { role: 'system', content: REVISE_PROMPT },
      {
        role: 'user',
        content: [
          `What they first wrote:\n${description}`,
          `The list now:\n${stories
            .map(({ id, about, text }) =>
              theirs.includes(id)
                ? `- ${id} (theirs, ${about}): ${text}`
                : `- ${id} (${about}): ${text}`,
            )
            .join('\n')}`,
        ].join('\n\n'),
      },
    ],
    check,
  )
}

const TITLE = ': what we agreed it does'
const LEAD =
  'Each line is something a person can do or see, and can be checked. Where a later change in docs/plan.md says otherwise, the later words win.'
const GUESS = ' (our guess)'

/**
 * One line of the file, whatever was typed: line breaks alone are taken out of their words, with the
 * separators a pasted document can hold (U+2028 and U+2029).
 */
const oneLine = (text: string) => text.trim().replace(/\s*[\r\n\u2028\u2029]+\s*/g, ' ')
/** Words of theirs that end as our mark does are never read back as it. */
const marked = (text: string) => text.replace(/\\*\(our guess\)$/, (end) => `\\${end}`)
const unmarked = (text: string) => text.replace(/\\(\\*\(our guess\))$/, '$1')

/** THE AGREED LIST, AS `docs/stories.md`: the same list always makes the same file. */
export function storiesMarkdown(title: string, stories: Story[]): string {
  const out = [`# ${oneLine(title)}${TITLE}`, '', LEAD, '']
  for (const about of ABOUT) {
    const lines = stories.filter((story) => story.about === about)
    if (lines.length === 0) continue
    out.push(
      `## ${STORY_HEADINGS[about]}`,
      '',
      ...lines.map(
        ({ id, text, from }) =>
          `- ${id}. ${marked(oneLine(text))}${from === null ? GUESS : ''}`,
      ),
      '',
    )
  }
  return out.join('\n')
}

/**
 * THE FILE, READ BACK, as `readPlanMarkdown` reads its own: one we would not write again byte for
 * byte was edited by hand, and is null. It carries no quotation, so a line that is no guess comes
 * back as its own words.
 */
export function readStoriesMarkdown(markdown: string): Story[] | null {
  const title = /^# (.+): what we agreed it does\n/.exec(markdown)?.[1]
  if (title === undefined) return null
  const stories: Story[] = []
  let about: Story['about'] | undefined
  for (const line of markdown.split('\n')) {
    if (line.startsWith('## '))
      about = ABOUT.find((key) => `## ${STORY_HEADINGS[key]}` === line)
    const item = /^- (S\d+)\. (.+)$/.exec(line)
    if (item === null || about === undefined) continue
    const guess = item[2]!.endsWith(GUESS)
    const text = unmarked(guess ? item[2]!.slice(0, -GUESS.length) : item[2]!)
    stories.push({ id: item[1]!, about, text, from: guess ? null : text, instead: null })
  }
  const once = new Set(stories.map(({ id }) => id)).size === stories.length
  return stories.length > 0 && once && storiesMarkdown(title, stories) === markdown
    ? stories
    : null
}
