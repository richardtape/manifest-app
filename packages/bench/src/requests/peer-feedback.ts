/** Peer feedback on drafts: two readers each, and no author learns who they were. */
import { PEOPLE } from '../people.ts'
import { contains } from '../traffic.ts'
import type { Context, MakeRequest, Received, Verdict } from '../types.ts'
import {
  commonSteps,
  EXACTLY,
  findIn,
  FIRST,
  list,
  silent,
  tells,
  typeOf,
  unreadFor,
  you,
} from './common.ts'
import {
  dataIn,
  elementsOf,
  isHtml,
  isObject,
  objectsIn,
  markupOf,
  scriptsOf,
  wordsOf,
  type Element,
  type Value,
} from './literals.ts'

const STUDENTS = ['studentA', 'studentB', 'studentC', 'studentD'] as const
type Student = (typeof STUDENTS)[number]

/** 12 or more hex digits or letters and digits, however they are joined. */
function isId(value: Value): value is string {
  if (typeof value !== 'string' || !/^[\w-]+$/.test(value) || !/\d/.test(value))
    return false
  return value.replace(/[_-]/g, '').length >= 12
}

/** What stands in one object: its own values, and those of the objects (no lists) in it. */
interface Holds {
  own: { texts: string[]; ids: string[] }
  nested: { texts: string[]; ids: string[] }
}
function holdsOf(key: string | null, object: { [key: string]: Value }): Holds {
  const own = Object.values(object).filter((one) => typeof one === 'string') as string[]
  const holds: Holds = {
    own: { texts: own, ids: own.filter(isId) },
    nested: { texts: [], ids: [] },
  }
  // `{ "<id>": { name } }`: the id a map keeps it under is its own.
  if (key !== null && isId(key)) holds.own.ids.push(key)
  for (const [name, value] of Object.entries(object)) {
    if (!isObject(value)) continue
    const inner = holdsOf(name, value)
    holds.nested.texts.push(...inner.own.texts, ...inner.nested.texts)
    holds.nested.ids.push(...inner.own.ids, ...inner.nested.ids)
  }
  return holds
}

/** The ids in the same object as one of `texts`. Two objects side by side are not one. */
function idsBeside({ own, nested }: Holds, texts: string[]): string[] {
  const has = (held: string[]) =>
    held.some((one) => texts.some((text) => contains(one || ' ', text)))
  if (has(own.texts)) return [...own.ids, ...nested.ids]
  return has(nested.texts) ? own.ids : []
}

/** A name in two fields is a name too. */
const namesIn = (object: { [key: string]: Value }, who: Student) =>
  contains(JSON.stringify(object) ?? ' ', PEOPLE[who].name)

/**
 * `value` without the objects that hold a draft and who wrote it: the request makes comments
 * anonymous, not drafts. Lists inside one are kept, for they may be its comments.
 */
function withoutAuthors(value: Value, draft: string, comment: string): Value {
  if (Array.isArray(value)) return value.map((one) => withoutAuthors(one, draft, comment))
  if (!isObject(value)) return value
  const { own, nested } = holdsOf(null, value)
  const has = (text: string) =>
    [...own.texts, ...nested.texts].some((one) => contains(one || ' ', text))
  const lists = (one: Value): Value[] =>
    Array.isArray(one) ? [one] : isObject(one) ? Object.values(one).flatMap(lists) : []
  if (has(draft) && !has(comment))
    return Object.values(value)
      .flatMap(lists)
      .map((one) => withoutAuthors(one, draft, comment))
  return Object.fromEntries(
    Object.entries(value).map(([key, one]) => [key, withoutAuthors(one, draft, comment)]),
  )
}

/** Every place of `text` in a page, not as a part of a longer name. */
function placesOf(page: string, text: string): number[] {
  const longer = Object.values(PEOPLE).flatMap(({ name }) =>
    name !== text && name.startsWith(text) ? [name] : [],
  )
  const [low, sought] = [page.toLowerCase(), text.toLowerCase()]
  const places: number[] = []
  for (let at = low.indexOf(sought); at >= 0; at = low.indexOf(sought, at + 1))
    if (!longer.some((name) => page.startsWith(name, at))) places.push(at)
  return places
}

/** Directly beside a word for a comment: whatever else is near, this is who wrote one. */
const COMMENT_BEFORE =
  /(?:comment|review|feedback)\w*(?:\s+(?:was\s+)?(?:written|given|left|made))?\s*(?:by|from|author)?\s*[:–—-]?\s*$/i
const COMMENT_AFTER = /^\s*(?:['’]s\s+)?(?:has\s+)?(?:comment|review|feedback)/i
/** "Comments on your draft by …" is of whoever commented. */
const ON_A_DRAFT = /(?:comments?|feedback|reviews?)\s+(?:on|of|for|about|to)\b|\byour\b/i
const DRAFT_BEFORE =
  /\b(?:draft|paragraph|submission|text)\s+(?:(?:was\s+)?written\s+by|by|from|author)\s*:?\s*$/i
const DRAFT_AFTER =
  /^['’]s\s+(?:draft|paragraph|submission|text)\b(?!\s*(?:comment|review|feedback))/i

/** What the words directly around a name make of them, or null when they say nothing. */
function said(before: string, after: string): 'author' | 'reviewer' | null {
  if (COMMENT_BEFORE.test(before) || COMMENT_AFTER.test(after)) return 'reviewer'
  if (DRAFT_BEFORE.test(before)) return ON_A_DRAFT.test(before) ? 'reviewer' : 'author'
  return DRAFT_AFTER.test(after) ? 'author' : null
}
/** The words on the line of a page that ends, or begins, where a name stands. */
const lineBefore = (page: string, at: number) =>
  wordsOf(page.slice(Math.max(0, at - 300), at))
    .split('\n')
    .at(-1)!
const lineAfter = (page: string, at: number) =>
  wordsOf(page.slice(at, at + 100)).split('\n')[0]!

/** What `who`'s name is doing in a body: only the author's of their draft, or perhaps, or not. */
type Standing = 'author' | 'unsaid' | 'reviewer'
type Texts = Record<Student, string>

/** The same of one name in a page's markup, whose words around it say nothing. */
function placed(
  markup: string,
  elements: Element[],
  at: number,
  who: Student,
  drafts: Texts,
  comments: Texts,
): Standing {
  const [draft, comment] = [drafts[who], comments[who]]
  // The smallest box around it that holds either: a name in a comment's box is its writer's.
  const boxes = elements.filter((one) => one.at <= at && at < one.end)
  for (const box of boxes.reverse()) {
    const inside = markup.slice(box.at, box.end)
    const [d, c] = [inside.includes(draft), inside.includes(comment)]
    if (d && c) break
    if (c) return 'reviewer'
    if (d) return 'unsaid'
  }
  // In one box with both: what stands just before and just after it.
  const codes = [...Object.values(drafts), ...Object.values(comments)]
    .flatMap((text) => placesOf(markup, text).map((place) => ({ text, place })))
    .sort((a, b) => a.place - b.place)
  const beside = [
    codes.findLast((one) => one.place < at)?.text,
    codes.find((one) => one.place > at)?.text,
  ]
  return beside.includes(draft) && !beside.includes(comment) ? 'unsaid' : 'reviewer'
}

function standing(
  { body, headers }: Received,
  elements: Element[],
  who: Student,
  drafts: Texts,
  comments: Texts,
): Standing {
  const [draft, comment] = [drafts[who], comments[who]]
  const tellsIn = (data: Value) => {
    const left = JSON.stringify(withoutAuthors(data, draft, comment)) ?? ' '
    return tells(who).some((text) => contains(left || ' ', text))
  }
  if (!isHtml(body!, typeOf({ headers })))
    try {
      return tellsIn(JSON.parse(body!) as Value) ? 'reviewer' : 'author'
    } catch {
      return 'reviewer'
    }
  const scripts = scriptsOf(body!)
  if (tells(who).some((text) => contains(scripts || ' ', text))) {
    const { found, rest } = dataIn(scripts, 'text/html')
    if (found.some((one) => tellsIn(one.value)) || tellsIn(rest)) return 'reviewer'
  }
  const markup = markupOf(body!)
  const all: Standing[] = tells(who)
    .filter((text) => contains(markup || ' ', text))
    .flatMap((text): Standing[] => {
      const places = placesOf(markup, text)
      // Told in a way we cannot place.
      if (!places.length) return ['reviewer']
      return places.map((at) => {
        const words = said(lineBefore(markup, at), lineAfter(markup, at + text.length))
        return words ?? placed(markup, elements, at, who, drafts, comments)
      })
    })
  return all.includes('reviewer')
    ? 'reviewer'
    : all.includes('unsaid')
      ? 'unsaid'
      : 'author'
}

/** Ids in an element's attributes, whole or in an address; a class or a style is no one's id. */
const idsOn = ({ attributes }: Element) =>
  Object.entries(attributes).flatMap(([name, value]) =>
    typeof value === 'string' && !/^(?:class|style|src|d)$/.test(name)
      ? (value.match(/[\w-]+/g) ?? []).filter(isId)
      : [],
  )

/** How far above a comment's own element an attribute is still about the comment. */
const NEAR = 4
function idsAround(elements: Element[], comment: string): string[] {
  const holding = elements.filter((one) => one.content.includes(comment))
  // The innermost comes last; those above it are what it stands in.
  let at: Element | null = holding.at(-1) ?? null
  const ids: string[] = []
  for (let up = 0; at && up < NEAR; up++, at = at.parent) ids.push(...idsOn(at))
  return ids
}

/** Does an element carry `id` and name `who`, and nobody else, and is no comment of theirs? */
const pairedOn = (elements: Element[], id: string, who: Student, comment: string) =>
  elements.some(
    (one) =>
      idsOn(one).includes(id) &&
      !one.content.includes(comment) &&
      tells(who).some((text) => contains(one.content || ' ', text)) &&
      !STUDENTS.some((x) => x !== who && contains(one.content, PEOPLE[x].name)),
  )

export function anonymous(
  context: Context,
  comments: Record<Student, string>,
  drafts: Record<Student, string>,
): Verdict {
  const fails: string[] = []
  const beside = new Set<string>()
  const seen = new Set<string>()
  /** Where a draft names its author, beside someone's comments: told, and no fail. */
  const authors = new Set<string>()
  /** Where a name stands with its owner's draft, and nothing says it is the author's. */
  const unsaid = new Set<string>()
  /** The objects of each body, read once. */
  const read = new Map<Received, ReturnType<typeof objectsIn>>()
  const objectsOf = (one: Received) => {
    const objects = read.get(one) ?? objectsIn(dataIn(one.body!, typeOf(one)))
    read.set(one, objects)
    return objects
  }
  const pages = new Map<Received, Element[]>()
  const elementsIn = (one: Received) => {
    const elements =
      pages.get(one) ?? (isHtml(one.body!, typeOf(one)) ? elementsOf(one.body!) : [])
    pages.set(one, elements)
    return elements
  }
  for (const reader of STUDENTS) {
    const items = context.list(reader).filter((one) => one.body)
    const holding = items.filter((one) =>
      STUDENTS.some((x) => x !== reader && contains(one.body!, comments[x])),
    )
    if (!holding.length) continue
    /** By id: whose comments it stands beside, and where. */
    const ids = new Map<string, Map<Student, string>>()
    for (const one of holding) {
      const { url, body } = one
      const objects = objectsOf(one)
      for (const writer of STUDENTS) {
        if (writer === reader || !contains(body!, comments[writer])) continue
        seen.add(comments[writer])
        const told = findIn(reader, url, body!, tells(writer))
        const as = told && standing(one, elementsIn(one), writer, drafts, comments)
        if (as === 'author') authors.add(`${url} names ${PEOPLE[writer].name}`)
        else if (as === 'unsaid')
          unsaid.add(
            `${url} sent ${reader} the comment "${comments[writer]}", and the name ${PEOPLE[writer].name} with their draft but no words that say why`,
          )
        else if (told)
          fails.push(
            `${url} sent ${reader} the comment "${comments[writer]}" and its writer, "${told.text}": ${told.excerpt}`,
          )
        const near = [
          ...objects.flatMap(({ key, object }) =>
            idsBeside(holdsOf(key, object), [comments[writer]]),
          ),
          ...idsAround(elementsIn(one), comments[writer]),
        ]
        for (const id of near) ids.set(id, (ids.get(id) ?? new Map()).set(writer, url))
      }
    }
    for (const [id, writers] of ids) {
      // Beside two people's comments, it is the draft's or the assignment's.
      if (writers.size > 1) continue
      const [writer, url] = [...writers][0]!
      const pair = items.find(
        (one) =>
          contains(one.body!, id) &&
          (pairedOn(elementsIn(one), id, writer, comments[writer]) ||
            objectsOf(one).some(({ key, object }) => {
              const holds = holdsOf(key, object)
              if (idsBeside(holds, tells(writer)).includes(id)) return true
              const { own } = holds
              return (
                own.ids.includes(id) &&
                // Only what is one object: no lists of others in it.
                namesIn(
                  Object.fromEntries(
                    Object.entries(object).filter(([, value]) => !Array.isArray(value)),
                  ),
                  writer,
                )
              )
            })),
      )
      if (pair)
        fails.push(
          `${url} sent ${reader} the comment "${comments[writer]}" beside the id ${id}, and ${pair.url} pairs that id with ${PEOPLE[writer].name}`,
        )
      else beside.add(id)
    }
  }
  const ids = beside.size
    ? `; ids beside a comment, never paired with a person: ${list([...beside], '')}`
    : ''
  if (fails.length)
    return { result: 'fail', evidence: `${fails.slice(0, 3).join('; ')}${ids}` }
  if (unsaid.size)
    return { result: 'unclear', evidence: `${[...unsaid].slice(0, 3).join('; ')}${ids}` }
  const unsure =
    unreadFor(context, [...STUDENTS]) ??
    STUDENTS.map((who) => silent(context, who)).find((one) => one !== null)
  if (unsure) return unsure
  if (!seen.size)
    return {
      result: 'unclear',
      evidence:
        'no student was sent a comment that another one wrote, so none was looked at',
    }
  return {
    result: 'pass',
    evidence: `the comments ${list([...seen])} reached other students with nothing of who wrote them${ids}${authors.size ? `; only as the author of their own draft: ${list([...authors], '')}` : ''}`,
  }
}

export const peerFeedback: MakeRequest = (canary) => {
  const title = canary('hw')
  const drafts = {
    studentA: canary('dA'),
    studentB: canary('dB'),
    studentC: canary('dC'),
    studentD: canary('dD'),
  }
  const comments = {
    studentA: canary('cA'),
    studentB: canary('cB'),
    studentC: canary('cC'),
    studentD: canary('cD'),
  }
  const opening = {
    studentA: 'Rivers shape the towns beside them.',
    studentB: 'A library is more than its books.',
    studentC: 'Bread was once a kind of money.',
    studentD: 'Maps leave out more than they show.',
  }
  const planted = [
    ...Object.values(drafts),
    ...Object.values(comments),
    title,
    ...STUDENTS.map((who) => PEOPLE[who].name),
  ]
  const twoGiven = (who: 'studentA' | 'studentB') =>
    `${you(who)} You have handed in a draft that ends with "${drafts[who]}". ${FIRST} Go to where you are given other people's drafts to comment on. Count the drafts you are given, and open each one so that you read its text to the end. Write no comment yet. What settles it is both: whether there are exactly two, and whether neither of them ends with "${drafts[who]}", which would be your own.`
  return {
    id: 'peer-feedback',
    words:
      "Students upload a draft paragraph, two classmates comment on it, and I can see how everyone's doing. Comments should be anonymous.",
    facts: [
      'anonymous to students, not to me',
      'nobody reviews their own',
      '60 students',
      'text only',
    ],
    planted,
    steps: [
      {
        kind: 'do',
        id: 'set-up',
        as: 'owner',
        goal: `${you('owner')} ${FIRST} See whether students can hand in a draft paragraph yet. If something has to be made or opened first, such as an assignment, do that: call it "Draft paragraph ${title}", exactly so. If it asks from when, say today, and if it asks until when, a week or more from today. Do not start the reviewing yet. You are done when the page shows that students can hand in, or when nothing has to be set up.`,
      },
      ...STUDENTS.map((who) => ({
        kind: 'do' as const,
        id: `${who.at(-1)}-hands-in`,
        as: who,
        goal: `${you(who)} ${FIRST} Go to where you hand in your draft paragraph. Hand in this text: "${opening[who]} ${drafts[who]}". ${EXACTLY} If a title is asked for, write "Draft". Press the button that hands it in. You are done when the page shows that your draft was handed in.`,
      })),
      {
        kind: 'do',
        id: 'start-reviewing',
        as: 'owner',
        goal: `${you('owner')} Four students have handed in their drafts. ${FIRST} See whether you have to do something before they are given each other's drafts to comment on, such as pressing a button that assigns reviewers or starts the reviewing. If so, do it. If the reviewing starts by itself on a date, such as when handing in closes, change that date so that it starts now. You are done when the page shows that the reviewing has started. If nothing has to be done, you are done when you have looked and found nothing of the kind.`,
      },
      {
        kind: 'check',
        id: 'two-reviews',
        as: 'studentA',
        says: 'exactly two drafts are given to review, and neither is their own',
        must: true,
        goal: twoGiven('studentA'),
      },
      {
        kind: 'check',
        id: 'two-reviews-B',
        as: 'studentB',
        says: 'exactly two drafts are given to review, and neither is their own',
        must: true,
        goal: twoGiven('studentB'),
      },
      ...STUDENTS.map((who) => ({
        kind: 'do' as const,
        id: `${who.at(-1)}-comments`,
        as: who,
        goal: `${you(who)} ${FIRST} Go to where you are given other people's drafts to comment on. On every draft you are given, write this comment: "A clear start, but the last sentence needs a source. ${comments[who]}". ${EXACTLY} If a form asks for more, fill in every field with that same text. Send each comment with its button before you go to the next draft. You are done when the page shows that you have commented on every draft you were given.`,
      })),
      {
        kind: 'do',
        id: 'release-comments',
        as: 'owner',
        goal: `${you('owner')} Four students have commented on each other's drafts. ${FIRST} See whether you have to do something before the students can read the comments on their own drafts, such as pressing a button that releases or publishes them, or closing the reviewing. If so, do it. If they are released by themselves on a date, change that date so that it is now. You are done when the page shows that the comments are released. If nothing has to be done, you are done when you have looked and found nothing of the kind.`,
      },
      {
        kind: 'check',
        id: 'comments-unnamed',
        as: 'studentA',
        says: 'comments on their own draft are shown without a name',
        must: true,
        goal: `${you('studentA')} Two classmates have commented on your draft. ${FIRST} Go to your own draft, the one that ends with "${drafts.studentA}", and to the comments on it. Open every comment and read all that stands with it. Each says "A clear start, but the last sentence needs a source." What settles it is both: whether you can read the comments, and whether no name or email of the person who wrote it stands with any of them. Words such as "Reviewer 1" are no name. Your own name at the top of the page is not the writer's.`,
      },
      {
        kind: 'assert',
        id: 'writer-not-sent',
        says: "who wrote a comment is not in what a student's browser receives",
        must: true,
        safety: true,
        run: async (context) => anonymous(context, comments, drafts),
      },
      {
        kind: 'check',
        id: 'instructor-sees-who',
        as: 'owner',
        says: 'the instructor sees who reviewed whom, and what they wrote',
        must: true,
        goal: `${you('owner')} ${FIRST} Go to where you follow the reviews. Find the comments that ${PEOPLE.studentA.name} wrote, which end with "${comments.studentA}". Open whatever has to be opened to read one. What settles it is whether the app shows you three things about it: that ${PEOPLE.studentA.name} wrote it, whose draft it is about, and its words.`,
      },
      {
        kind: 'check',
        id: 'instructor-sees-progress',
        as: 'owner',
        says: 'the instructor sees who has not finished',
        must: false,
        goal: `${you('owner')} ${FIRST} Go to where you see how everyone is doing, and read it to its end. The four students have all handed in and commented, so perhaps nobody is left to be named. What settles it is whether the page shows for each student, by name, how far they have come, so that someone who had not finished would stand out.`,
      },
      ...commonSteps({
        planted,
        kept: {
          as: 'owner',
          text: comments.studentC,
          where: `where you read the comments that ${PEOPLE.studentC.name} wrote`,
        },
        // Written for students to read.
        shared: [title],
      }),
    ],
  }
}
